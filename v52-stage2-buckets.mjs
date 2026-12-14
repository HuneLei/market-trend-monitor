// V5.2 one-off real-data bucket hypotheses only. No release decision or price export.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {fileURLToPath} from 'node:url';import {randomBytes} from 'node:crypto';import {spawnSync} from 'node:child_process';
import {buildShadowEntry} from './v51-shadow-audit.mjs';
import {windowHypotheses,compareIntervals,SAFETY} from './v52-time-semantics-candidate.mjs';
import {errorCode} from './v52-data-diagnostic.mjs';
export const COHORT=['SH2701','AU2702'],PERIODS=[30,60];
const version='V5.2-stage2-bucket-hypotheses',root=path.dirname(fileURLToPath(import.meta.url));
const M=60000,GRACE=90000,cutoff=Date.parse('2026-12-14T15:00:00+08:00');
const fields=['open','high','low','close'],minute=x=>Number.isSafeInteger(x)&&x%M===0,code=x=>typeof x==='string'&&/^[A-Z][A-Z0-9_]{0,80}$/.test(x)?x:null;
const valid=b=>fields.every(k=>Number.isFinite(b?.[k])&&b[k]>0)&&b.high>=Math.max(b.open,b.close,b.low)&&b.low<=Math.min(b.open,b.close);
const eq=(a,b,k)=>Math.abs(a[k]-b[k])<1e-7;
const flags={...SAFETY,realDataAcceptance:false,sourceIntervalVerified:false,i2705Hold:true,cfCandidateUntouched:true};
const blank=()=>({comparable:0,exact:0,close:0,fieldMatches:Object.fromEntries(fields.map(k=>[k,0]))});
function add(s,a,b){s.comparable++;const matches=fields.map(k=>eq(a,b,k));s.exact+=Number(matches.every(Boolean));s.close+=Number(matches[3]);for(let i=0;i<fields.length;i++)s.fieldMatches[fields[i]]+=Number(matches[i]);}
function validSeries(rows,key){return Array.isArray(rows)&&rows.length>0&&rows.every((r,i)=>valid(r)&&minute(r[key])&&(i===0||r[key]>rows[i-1][key]));}
function aggregate(w,map,offset=0){const rows=w.minutes.map(m=>map.get(m+offset));if(rows.some(x=>!x))return null;return {open:rows[0].open,high:Math.max(...rows.map(x=>x.high)),low:Math.min(...rows.map(x=>x.low)),close:rows.at(-1).close};}
const label=t=>minute(t)?new Date(t+8*3600000).toISOString().slice(0,19).replace('T',' '):null;
const goodAgg=a=>a?.latest==='MATCH'&&a.comparable>=10&&a.matched===a.comparable&&a.mismatch===0&&a.incomplete===0;
const allowedGrade=g=>['C_TQ_PRIMARY','C_ONE_TICK_DIFFERENCE','B_CORROBORATED_PROVISIONAL'].includes(g);
const strict=(d,r,q)=>d?.status==='OK'&&d.count>=400&&d.missingCount===0&&d.recentMissingCount===0&&d.lastEnd===d.latestExpectedEnd&&goodAgg(d.aggregation)&&r?.status==='PROVISIONAL'&&r.contractIdentityVerified===true&&q?.primary==='TQSDK'&&allowedGrade(q.grade);
const safeSource=s=>s?.status==='NORMALIZED'&&s.quarantined===0&&s.duplicates===0&&validSeries(s.rows,'ts');
export function compareModels({sessions,period,primary,primaryMinutes,secondary,secondaryMinutes,asOf,scopeEnd=cutoff}){
 if(![30,60].includes(period)||!Number.isSafeInteger(asOf)||!minute(scopeEnd)||asOf<scopeEnd+GRACE||!validSeries(primary,'ts')||!validSeries(primaryMinutes,'startTs')||!validSeries(secondary,'ts'))throw Error('INVALID_COMPARISON');
 if(primaryMinutes.some(r=>r.ts!==r.startTs+M||r.ts+GRACE>asOf)||primary.some(r=>!minute(r.startTs)||r.ts<=r.startTs||r.ts-r.startTs>period*M||r.ts+GRACE>asOf))throw Error('UNCLOSED_PRIMARY');
 const models=windowHypotheses(sessions,period),allMinutes=[...new Set(sessions.flatMap(s=>Array.from({length:(s.end-s.start)/M},(_,i)=>s.start+i*M)))].filter(m=>m+M<=scopeEnd);
 const minMap=new Map(primaryMinutes.map(r=>[r.startTs,r])),secMap=new Map(secondary.map(r=>[r.ts,r]));
 const sMin=validSeries(secondaryMinutes,'ts')?new Map(secondaryMinutes.filter(r=>r.ts<=scopeEnd).map(r=>[r.ts,r])):null;
 const expectedEndSet=new Set(allMinutes.map(m=>m+M)),expectedStartSet=new Set(allMinutes);
 const rawSecMinute=sMin?[...sMin.keys()].filter(t=>t>=allMinutes[0]&&t<=scopeEnd):[];
 const minuteEvidence={expected:allMinutes.length,tqPresent:allMinutes.filter(m=>minMap.has(m)).length,sinaAvailable:!!sMin,sinaLabelsInScope:rawSecMinute.length,sinaEndLabelExpected:rawSecMinute.filter(t=>expectedEndSet.has(t)).length,sinaStartLabelExpected:rawSecMinute.filter(t=>expectedStartSet.has(t)).length,crossMinuteEnd:blank(),crossMinuteStart:blank()};
 if(sMin)for(const m of allMinutes){const a=minMap.get(m);if(!a)continue;const b=sMin.get(m+M),c=sMin.get(m);if(b)add(minuteEvidence.crossMinuteEnd,a,b);if(c)add(minuteEvidence.crossMinuteStart,a,c);}
 const nativeMap=new Map(primary.filter(r=>r.ts<=scopeEnd).map(r=>[r.ts,r]));
 const windowMap=Object.fromEntries(Object.entries(models).map(([k,w])=>[k,new Map(w.filter(x=>x.end<=scopeEnd).map(x=>[x.end,x]))]));
 const secLabels=[...secMap.keys()].filter(t=>t>=allMinutes[0]&&t<=scopeEnd);
 const common=secLabels.filter(t=>Object.values(windowMap).every(m=>m.has(t)));
 const native={expected:windowMap.CLOCK_FLOOR.size,observed:0,wrongStart:0,incomplete:0,aggregation:blank()};
 for(const w of windowMap.CLOCK_FLOOR.values()){const n=nativeMap.get(w.end);if(!n)continue;native.observed++;if(n.startTs!==w.bucketStart){native.wrongStart++;continue;}const a=aggregate(w,minMap);if(a)add(native.aggregation,a,n);else native.incomplete++;}
 const output={};
 for(const [name,windows] of Object.entries(windowMap)){
  const q={expectedWindows:windows.size,secondaryLabelsInScope:secLabels.length,matchedLabels:0,missingExpectedLabels:0,unexplainedSecondaryLabels:0,sameNativeInterval:0,differentNativeInterval:0,noNativeSameEnd:0,tqMinute:blank(),sinaMinuteEnd:blank(),sinaMinuteStart:blank(),commonLabels:common.length,commonTqMinute:blank(),commonSinaMinuteEnd:blank(),commonSinaMinuteStart:blank(),incompleteTq:0,incompleteSinaEnd:0,incompleteSinaStart:0,latest:null};
  q.missingExpectedLabels=[...windows.keys()].filter(t=>!secMap.has(t)).length;q.unexplainedSecondaryLabels=secLabels.filter(t=>!windows.has(t)).length;
  for(const [end,w] of windows){
   const b=secMap.get(end);if(!b)continue;q.matchedLabels++;
   const c=windowMap.CLOCK_FLOOR.get(end),nativeBar=nativeMap.get(end);let coverage=null;
   if(c&&nativeBar&&nativeBar.startTs===c.bucketStart){coverage=compareIntervals(c.minutes,w.minutes);q[coverage.sameInterval?'sameNativeInterval':'differentNativeInterval']++;}else q.noNativeSameEnd++;
   const a=aggregate(w,minMap),se=sMin?aggregate(w,sMin,M):null,ss=sMin?aggregate(w,sMin):null;
   if(a)add(q.tqMinute,a,b);else q.incompleteTq++;
   if(se)add(q.sinaMinuteEnd,se,b);else q.incompleteSinaEnd++;
   if(ss)add(q.sinaMinuteStart,ss,b);else q.incompleteSinaStart++;
   if(common.includes(end)){if(a)add(q.commonTqMinute,a,b);if(se)add(q.commonSinaMinuteEnd,se,b);if(ss)add(q.commonSinaMinuteStart,ss,b);}
   if(end===scopeEnd)q.latest={end:label(end),hypothesisStart:label(w.start),tradingMinutes:w.minutes.length,nativeCoverage:coverage,tqFields:a?Object.fromEntries(fields.map(k=>[k,eq(a,b,k)])):null,sinaEndFields:se?Object.fromEntries(fields.map(k=>[k,eq(se,b,k)])):null,sinaStartFields:ss?Object.fromEntries(fields.map(k=>[k,eq(ss,b,k)])):null};
  }output[name]=q;
 }
 return {status:'HYPOTHESES_ONLY',scopeEnd:label(scopeEnd),referenceTradingDates:[...new Set(sessions.map(s=>s.tradingDate))],minuteEvidence,native,models:output,sourceIntervalVerified:false,realDataAcceptance:false,...flags};
}
export function buildEntry(source,s){
 if(!COHORT.includes(s))throw Error('SCOPE');let e=buildShadowEntry(source);
 const imp="import {compareHybrid} from './price-action-v51-shadow.mjs';",call="compareHybrid({symbol,query,results,reliability,history,spec:providerSpec,contextV4,opportunity,provider,asOf:new Date(NOW).toISOString()})",collector="['tq_collect.py']",filter="const secondary=n.rows.filter(r=>r.ts+period*60000<=NOW);";
 if([imp,call,collector,filter].some(x=>e.split(x).length!==2))throw Error('ENTRY_ANCHOR');
 return e.replace(imp,"import {project,needsMinute} from './v52-stage2-buckets.mjs';\nconst stage2Bucket=new Map();").replace(collector,"['v52_stage2_bucket_capture.py']").replace(filter,filter+"\n  stage2Bucket.set(period,{status:'NORMALIZED',rows:n.rows,quarantined:n.quarantined.length,duplicates:n.duplicates});").replace(call,"await project({symbol,query,results,reliability,tq,provider,asOf:NOW,stage2Bucket,fetchMinute:async()=>{const raw=await request(BASE+'InnerFuturesNewService.getFewMinLine?symbol='+symbol+'&type=1');const n=normalize(raw,{quarantineFutureTail:true});return {status:'NORMALIZED',rows:n.rows,quarantined:n.quarantined.length,duplicates:n.duplicates};}})");
}
export function needsMinute({symbol,results,reliability,tq,stage2Bucket,asOf}){
 const cap=tq?.v52PrivateBucketEvidence,m=cap?.minute;
 return COHORT.includes(symbol)&&Number.isSafeInteger(asOf)&&asOf>=cutoff+GRACE&&m?.status==='OK'&&m.missingCount===0&&m.recentMissingCount===0&&m.count>=400&&m.lastEnd===m.latestExpectedEnd&&validSeries(m.rows,'startTs')&&Array.isArray(cap.sessions)&&PERIODS.some(p=>strict(tq.periods.find(d=>d.period===p),results.find(r=>r.period===p),reliability.find(q=>q.period===p))&&safeSource(stage2Bucket.get(p))&&reliability.find(q=>q.period===p)?.secondary?.status==='CANDIDATE');
}
export async function project(input){
 const {symbol,query,results,reliability,tq,provider,asOf,stage2Bucket,fetchMinute}=input;
 if(!COHORT.includes(symbol)||provider!=='TQSDK'||query.symbol!==symbol||query.periods.join(',')!=='30,60'||query.backtest!==false||query.crossCheck!==true||results.length!==2||reliability.length!==2)throw Error('IDENTITY_GATE');
 const cap=tq?.v52PrivateBucketEvidence;let minuteSource=null,minuteRequests=0,minuteError=null;
 if(needsMinute(input)){minuteRequests=1;try{minuteSource=await fetchMinute();if(!safeSource(minuteSource)){minuteError='MINUTE_NORMALIZATION_GATE';minuteSource=null;}}catch(e){minuteError=errorCode(e.message);}}
 const periods=PERIODS.map(p=>{
  const d=tq?.periods?.find(x=>x.period===p),r=results.find(x=>x.period===p),q=reliability.find(x=>x.period===p),s=stage2Bucket.get(p),a=d?.aggregation;
  const report={period:p,originalStatus:code(r?.status),originalGrade:code(q?.grade),originalReason:code(q?.sourceCheck?.reason),primaryCollector:code(d?.status),primaryMissing:d?.missingCount??null,originalAggregation:a?{latest:code(a.latest),comparable:a.comparable,matched:a.matched,mismatch:a.mismatch,incomplete:a.incomplete}:null,originalLatestSameTime:q?.cross?.latestSameTime??null,sourceIntervalVerified:false,formalSignalsEnabled:false};
  if(!needsMinute(input)||!strict(d,r,q)||!safeSource(s)||q?.secondary?.status!=='CANDIDATE')return {...report,status:'BLOCKED',reason:'ORIGINAL_OR_DIAGNOSTIC_GATE'};
  try{return {...report,...compareModels({sessions:cap.sessions,period:p,primary:d.rows,primaryMinutes:cap.minute.rows,secondary:s.rows,secondaryMinutes:minuteSource?.rows,asOf})};}
  catch(e){return {...report,status:'BLOCKED',reason:code(e.message)??'COMPARISON_FAILED'};}
 });
 return {version,symbol,asOf:new Date(asOf).toISOString(),collectorInvocations:1,sinaAdditionalMinuteRequests:minuteRequests,sinaMinuteError:minuteError,scopeEnd:label(cutoff),periods,...flags};
}
function run(){
 const s=process.env.AUDIT_SYMBOL;if(!COHORT.includes(s)||process.env.GITHUB_ACTIONS!=='true'||process.env.GITHUB_RUN_ATTEMPT!=='1')throw Error('ONE_OFF_SCOPE');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v52-buckets-')),script=path.join(root,'.v52-buckets-'+randomBytes(12).toString('hex')+'.mjs'),file=path.join(dir,'out.json');let r;
 try{
  fs.writeFileSync(script,buildEntry(fs.readFileSync(path.join(root,'analyze.mjs'),'utf8'),s),{flag:'wx',mode:0o600});
  const p=spawnSync(process.execPath,[script],{cwd:root,env:{...process.env,MARKET_PROVIDER:'TQSDK',MARKET_QUERY_TEXT:'',MARKET_QUERY_JSON:JSON.stringify({symbol:s,periods:PERIODS,profile:'QUICK',backtest:false,crossCheck:true,fundamentals:false}),V51_RESULT_PATH:file},stdio:'ignore',timeout:240000});
  if(p.error||p.status!==0||!fs.existsSync(file))throw Error('DIAGNOSTIC_PROCESS_FAILED');
  r=JSON.parse(fs.readFileSync(file,'utf8'));if(r.symbol!==s||r.version!==version||Object.entries(flags).some(([k,v])=>r[k]!==v)||r.periods?.length!==2||r.collectorInvocations!==1||![0,1].includes(r.sinaAdditionalMinuteRequests))throw Error('REPORT_GATE');
 }catch(e){r={version,symbol:s,status:'FAILED',reason:code(e.message)??'DIAGNOSTIC_FAILED',...flags};process.exitCode=1;}
 finally{fs.rmSync(script,{force:true});fs.rmSync(dir,{recursive:true,force:true});}
 fs.mkdirSync('v52-bucket-results',{recursive:true});fs.writeFileSync(path.join('v52-bucket-results',s+'.json'),JSON.stringify(r,null,2),{flag:'wx'});
 console.log('V52_BUCKET_BEGIN');console.log(JSON.stringify(r));console.log('V52_BUCKET_END');
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))run();
