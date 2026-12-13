import fs from 'node:fs';
export const config=JSON.parse(fs.readFileSync(new URL('./equity-v21-tencent-wide-config.json',import.meta.url),'utf8'));
const safe=x=>typeof x==='string'&&/^[A-Z0-9_]{1,80}$/.test(x)?x:null;
const count=x=>Number.isInteger(x)&&x>=0?x:null;
const ms=x=>Number.isFinite(x)&&x>=0?Math.round(x):null;
const stamp=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(x)?x:null;
const agg=a=>a?{status:safe(a.status),complete:count(a.complete),expected:count(a.expected),incomplete:count(a.incomplete),notClosed:count(a.notClosed),overlap:count(a.overlap),matched:count(a.matched),latestSameTime:a.latestSameTime===true,latestMatch:a.latestMatch===true,fieldMismatches:Object.fromEntries(['open','high','low','close'].map(k=>[k,count(a.fields?.[k]?.mismatched)]))}:null;
const cal=c=>c?{missingDailyDates:count(c.missingDailyDates),extraIntradayDates:count(c.extraIntradayDates),latestSlotOK:c.latestSlotOK===true?true:c.latestSlotOK===false?false:null}:null;
export function sanitizeReport(r,member,elapsedMs,calls,denied){
 if(r.version!==config.engine||r.query?.symbol!==member.symbol||JSON.stringify(r.query.periods)!==JSON.stringify(config.periods)||r.sourceMode!=='TENCENT_ONLY'||JSON.stringify(r.providers)!=='["TENCENT"]'||r.formalSignalsEnabled!==false||r.productionEligible!==false||r.independentOHLC!==false||r.calendarVerified!==false||r.chartPolicy?.status!=='DISABLED_SINGLE_SOURCE'||r.chartPolicy.publicExport!==false||r.cachePolicy?.status!=='DISABLED_SINGLE_SOURCE'||r.cachePolicy.usedForAnalysis!==false||r.collection?.providerCalls!==5||r.collection.requestAttempts!==calls||denied!==0||!Array.isArray(r.results)||r.results.length!==5||new Set(r.results.map(x=>x.period)).size!==5||!config.periods.every(p=>r.results.some(x=>x.period===p)))throw Error('AUDIT_REPORT_GATE');
 const results=r.results.map(p=>{
  const d=p.diagnostics?.[0],g=p.sourceGate;
  if(p.source!=='TENCENT'||p.formalSignalsEnabled!==false||p.diagnostics?.length!==1||d?.provider!=='TENCENT'||!['OK','FAILED'].includes(d.status)||!['PROVISIONAL','BLOCKED'].includes(p.status))throw Error('AUDIT_SOURCE_GATE');
  if(p.status==='PROVISIONAL'){
   const expected=p.period===5||p.period==='D'?'TENCENT_SINGLE_SOURCE_NATIVE':'TENCENT_SINGLE_SOURCE_AGGREGATED_CHECK';
   if(p.grade!==expected||g?.status!=='PROVISIONAL'||g.independentOHLC!==false||d.status!=='OK'||d.count<100)throw Error('AUDIT_GRADE_GATE');
   if(expected.endsWith('AGGREGATED_CHECK')&&(!(g.aggregation?.overlap>=20)||!(g.aggregation.matched/g.aggregation.overlap>=.95)||g.aggregation.latestMatch!==true||g.aggregation.status!=='DIAGNOSTIC_MATCH'))throw Error('AUDIT_AGGREGATION_GATE');
  }
  return {period:p.period,status:p.status,grade:safe(p.grade),reason:safe(p.reason),native:{status:d.status,stage:safe(d.stage),error:safe(d.error),count:count(d.count),excluded:count(d.excluded),lastTime:stamp(d.latest),elapsedMs:ms(d.transport?.elapsedMs),attempts:(d.transport?.attempts??[]).map(a=>{
   if(!['ifzq.gtimg.cn','web.ifzq.gtimg.cn'].includes(a.host))throw Error('AUDIT_HOST_GATE');
   return {host:a.host,status:safe(a.status),error:safe(a.error),cause:safe(a.cause),httpStatus:count(a.httpStatus),elapsedMs:ms(a.elapsedMs)};
  })},calendar:cal(g?.calendar),aggregation:agg(g?.aggregation)};
 });
 if(results.filter(p=>p.native.status==='OK').length!==r.collection.successfulPeriods||results.reduce((n,p)=>n+p.native.attempts.length,0)!==calls)throw Error('AUDIT_COUNT_GATE');
 return {version:config.version,engine:config.engine,symbol:member.symbol,group:member.group,status:'COMPLETED',generatedAt:r.generatedAt,elapsedMs,calls,denied,results,dailyAggregation:agg(r.dailyReference?.aggregation),formalSignalsEnabled:false,independentOHLC:false,productionEligible:false,calendarVerified:false,rawHistoryExport:false};
}
const inc=(o,k,n=1)=>o[k]=(o[k]??0)+n;
const percentile=(xs,p)=>{const a=[...xs].sort((a,b)=>a-b);return a.length?a[Math.ceil(a.length*p)-1]:null;};
const latency=xs=>({n:xs.length,p50Ms:percentile(xs,.5),p95Ms:percentile(xs,.95),maxMs:xs.length?Math.max(...xs):null});
const bucket=()=>({planned:0,reported:0,nativeValid:0,usable:0,blocked:0,missing:0,reasons:{},aggregation:{comparisons:0,overlap:0,matched:0,latestMatch:0}});
function add(b,p){
 b.reported++;b.nativeValid+=+(p.native.status==='OK');b.usable+=+(p.status==='PROVISIONAL');b.blocked+=+(p.status==='BLOCKED');
 if(p.status==='BLOCKED')inc(b.reasons,p.reason??'UNKNOWN');
 if(p.aggregation&&p.aggregation.overlap!==null){b.aggregation.comparisons++;b.aggregation.overlap+=p.aggregation.overlap;b.aggregation.matched+=p.aggregation.matched;b.aggregation.latestMatch+=+p.aggregation.latestMatch;}
}
export function summarize(reports){
 const total=bucket(),groups={},periods={},missing=[],invalid=[],failed=[],duplicates=[],symbols=[],nativeLatency=[],symbolLatency=[],attemptLatency=[],errors={},attemptErrors={},daily={comparisons:0,overlap:0,matched:0,latestMatch:0,minimum20:0,fields:{open:0,high:0,low:0,close:0}},bySymbol=[];
 let calls=0,firstSuccess=0,recovered=0,transportSuccess=0,transportFailed=0,noTransportEvidence=0,excluded=0;
 for(const m of config.cohort){for(const p of config.periods){total.planned++;(groups[m.group]??=bucket()).planned++;(periods[p]??=bucket()).planned++;}}
 for(const m of config.cohort){
  const candidates=reports.filter(r=>r?.symbol===m.symbol);
  if(candidates.length!==1){(candidates.length?duplicates:missing).push(m.symbol);continue;}
  const r=candidates[0];
  if(r.status==='FAILED'){failed.push(m.symbol);continue;}
  if(r.version!==config.version||r.engine!==config.engine||r.group!==m.group||r.status!=='COMPLETED'||r.formalSignalsEnabled!==false||r.independentOHLC!==false||r.productionEligible!==false||r.calendarVerified!==false||r.rawHistoryExport!==false||r.denied!==0||!Array.isArray(r.results)||r.results.length!==5||!config.periods.every(p=>r.results.filter(x=>x.period===p).length===1)||r.results.some(p=>!['OK','FAILED'].includes(p.native?.status)||!['PROVISIONAL','BLOCKED'].includes(p.status)||!Array.isArray(p.native.attempts)||p.native.attempts.some(a=>!['ifzq.gtimg.cn','web.ifzq.gtimg.cn'].includes(a.host)))||r.calls!==r.results.reduce((n,p)=>n+p.native.attempts.length,0)){invalid.push(m.symbol);continue;}
  symbols.push(m.symbol);calls+=r.calls;if(Number.isFinite(r.elapsedMs))symbolLatency.push(r.elapsedMs);
  for(const p of r.results){
   add(total,p);add(groups[m.group],p);add(periods[p.period],p);
   const n=p.native,a=n.attempts;excluded+=n.excluded??0;
   if(Number.isFinite(n.elapsedMs))nativeLatency.push(n.elapsedMs);
   if(n.error)inc(errors,n.stage+':'+n.error);
   if(!a.length)noTransportEvidence++;
   else if(a.at(-1).status==='OK'){transportSuccess++;if(a.length===1)firstSuccess++;else recovered++;}
   else transportFailed++;
   for(const x of a){if(Number.isFinite(x.elapsedMs))attemptLatency.push(x.elapsedMs);if(x.error)inc(attemptErrors,x.error+':'+(x.cause??'UNKNOWN'));}
  }
  const d=r.dailyAggregation;
  if(d&&d.overlap!==null){daily.comparisons++;daily.overlap+=d.overlap;daily.matched+=d.matched;daily.latestMatch+=+d.latestMatch;daily.minimum20+=+(d.overlap>=20);for(const k of Object.keys(daily.fields))daily.fields[k]+=d.fieldMismatches[k]??0;}
  bySymbol.push({symbol:m.symbol,group:m.group,generatedAt:r.generatedAt,elapsedMs:r.elapsedMs,calls:r.calls,periods:r.results.map(p=>({period:p.period,status:p.status,grade:p.grade,reason:p.reason,nativeStatus:p.native.status,count:p.native.count,lastTime:p.native.lastTime,aggregation:p.aggregation?{overlap:p.aggregation.overlap,matched:p.aggregation.matched,latestMatch:p.aggregation.latestMatch}:null,calendar:p.calendar})),dailyAggregation:d});
 }
 for(const b of [total,...Object.values(groups),...Object.values(periods)])b.missing=b.planned-b.reported;
 const unexpected=reports.filter(r=>!config.cohort.some(m=>m.symbol===r?.symbol)).length;
 return {version:config.version,engine:config.engine,expectedReports:20,receivedReports:reports.length,validReports:symbols.length,complete:symbols.length===20&&!unexpected&&!missing.length&&!invalid.length&&!failed.length&&!duplicates.length,missing,invalid,failed,duplicates,unexpected,total,groups,periods,transport:{calls,transportSuccess,transportFailed,noTransportEvidence,firstSuccess,recovered,errors,attemptErrors,excluded,nativeLatency:latency(nativeLatency),symbolLatency:latency(symbolLatency),attemptLatency:latency(attemptLatency)},daily,bySymbol,formalSignalsEnabled:false,independentOHLC:false,productionEligible:false,calendarVerified:false,rawHistoryExport:false,interpretation:'SINGLE_SOURCE_RESEARCH_ONLY_NOT_INDEPENDENT_VALIDATION'};
}
