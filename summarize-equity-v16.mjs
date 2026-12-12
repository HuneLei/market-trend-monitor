// Aggregate-only V1.6 metrics. Missing jobs never count as successful requests.
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
export const config=JSON.parse(fs.readFileSync(new URL('./equity-v16-config.json',import.meta.url),'utf8'));
const int=x=>Number.isInteger(x)&&x>=0;
const inc=(o,k)=>o[k]=(o[k]??0)+1;
const ratio=(a,b)=>b?a/b:null;
const percentile=(xs,p)=>xs.length?[...xs].sort((a,b)=>a-b)[Math.max(0,Math.ceil(xs.length*p)-1)]:null;
const timing=xs=>({n:xs.length,p50Ms:percentile(xs,.5),p95Ms:percentile(xs,.95),maxMs:xs.length?Math.max(...xs):null});
const newCoverage=()=>({expected:0,received:0,usable:0,dualOrTriple:0,single:0,blocked:0,missing:0,reasons:{}});
function addCoverage(t,p){t.received++;if(p.status==='PROVISIONAL'){t.usable++;if(p.grade==='SINGLE_SOURCE')t.single++;else t.dualOrTriple++;}else{t.blocked++;inc(t.reasons,p.reason??'UNKNOWN');}}
function finishCoverage(t){return {...t,missing:t.expected-t.received,coverage:ratio(t.usable,t.expected),observedCoverage:ratio(t.usable,t.received)};}
function validReport(r,cfg){
 const member=cfg.cohort.find(x=>x.symbol===r?.symbol);
 if(!member||r.version!==cfg.version||r.engine!==cfg.engine||r.group!==member.group||r.status!=='COMPLETED'||!Array.isArray(r.periods)||r.periods.length!==cfg.periods.length||!int(r.elapsedMs)||!Number.isFinite(Date.parse(r.generatedAt)))return false;
 return cfg.periods.every(k=>{
  const p=r.periods.filter(x=>x.period===k);if(p.length!==1)return false;
  const a=p[0];
  if(!['PROVISIONAL','BLOCKED'].includes(a.status)||a.chartStatus!=='DISABLED_CI'||a.cacheStatus!=='DISABLED_CI'||(a.status==='PROVISIONAL'&&!['SINGLE_SOURCE','DUAL_SOURCE_CORROBORATED','TRIPLE_SOURCE_CORROBORATED'].includes(a.grade)))return false;
  if(!Array.isArray(a.diagnostics)||a.diagnostics.length!==cfg.providers.length||!cfg.providers.every(v=>a.diagnostics.filter(d=>d.provider===v).length===1))return false;
  if(!a.diagnostics.every(d=>['OK','FAILED'].includes(d.status)&&Array.isArray(d.attempts)&&d.attempts.length<=3&&d.attempts.every(t=>['OK','FAILED'].includes(t.status))))return false;
  return Array.isArray(a.pairs)&&a.pairs.every(c=>Array.isArray(c.providers)&&c.providers.length===2&&c.providers.every(v=>cfg.providers.includes(v))&&c.providers[0]!==c.providers[1]&&int(c.overlap)&&int(c.matched)&&c.matched<=c.overlap&&typeof c.latestMatch==='boolean'&&c.passed===(c.overlap>=20&&c.matched/c.overlap>=.95&&c.latestMatch));
 });
}
export function summarize(reports,cfg=config){
 const accepted=[],invalid=[],failed=[],seen=new Set();
 for(const r of reports){
  if(r?.status==='FAILED'){failed.push({symbol:r.symbol,error:r.error});continue;}
  if(!validReport(r,cfg)||seen.has(r.symbol)){invalid.push(r?.symbol??'UNKNOWN');continue;}
  seen.add(r.symbol);accepted.push(r);
 }
 const total=newCoverage(),groups={},periods={},providers={},pairs={},fields={},aggregation={},calendar={},bySymbol=[];
 total.expected=cfg.cohort.length*cfg.periods.length;
 for(const m of cfg.cohort){const g=groups[m.group]??=newCoverage();g.expected+=cfg.periods.length;}
 for(const p of cfg.periods)periods[p]={...newCoverage(),expected:cfg.cohort.length};
 for(const p of cfg.providers)providers[p]={expected:total.expected,observed:0,valid:0,transportSuccess:0,firstAttemptSuccess:0,recoveredValid:0,attempts:0,failures:{},attemptErrors:{},latencies:[],successfulLatencies:[]};
 for(const r of accepted){
  const row={symbol:r.symbol,group:r.group,elapsedMs:r.elapsedMs,periods:[]};
  for(const p of r.periods){
   addCoverage(total,p);addCoverage(groups[r.group],p);addCoverage(periods[p.period],p);
   row.periods.push({period:p.period,status:p.status,grade:p.grade,reason:p.reason});
   for(const d of p.diagnostics){
    const t=providers[d.provider],a=d.attempts;t.observed++;t.valid+=+(d.status==='OK');t.transportSuccess+=+(a.at(-1)?.status==='OK');t.firstAttemptSuccess+=+(a[0]?.status==='OK');t.recoveredValid+=+(d.status==='OK'&&a.length>1);t.attempts+=a.length;
    if(int(d.elapsedMs)){t.latencies.push(d.elapsedMs);if(d.status==='OK')t.successfulLatencies.push(d.elapsedMs);}
    if(d.status!=='OK')inc(t.failures,(d.stage??'UNKNOWN')+':'+(d.error??'UNKNOWN'));
    for(const x of a.filter(x=>x.status==='FAILED'))inc(t.attemptErrors,(x.error??'UNKNOWN')+(x.cause?':'+x.cause:''));
   }
   for(const a of p.pairs){const k=a.providers.join('/')+':'+p.period,t=pairs[k]??={comparisons:0,passed:0,overlap:0,matched:0,latestMatched:0};t.comparisons++;t.passed+=+a.passed;t.overlap+=a.overlap;t.matched+=a.matched;t.latestMatched+=+a.latestMatch;}
   for(const a of p.fields??[]){const k=a.providers.join('/')+':'+p.period,t=fields[k]??={overlap:0,open:0,high:0,low:0,close:0};if(!int(a.overlap)||!['open','high','low','close'].every(k=>int(a.mismatches?.[k])&&a.mismatches[k]<=a.overlap))continue;t.overlap+=a.overlap;for(const f of ['open','high','low','close'])t[f]+=a.mismatches[f];}
   for(const a of p.aggregation??[]){const k=a.provider+':'+p.period,t=aggregation[k]??={comparisons:0,passed:0,overlap:0,matched:0,complete:0,incomplete:0};t.comparisons++;t.passed+=+(a.status==='DIAGNOSTIC_MATCH');for(const f of ['overlap','matched','complete','incomplete'])if(int(a[f]))t[f]+=a[f];}
   for(const a of p.calendar??[]){const k=a.provider+':'+p.period,t=calendar[k]??={comparisons:0,missingDates:0,extraDates:0,latestSlotFailures:0};t.comparisons++;t.missingDates+=a.missingDailyDates??0;t.extraDates+=a.extraIntradayDates??0;t.latestSlotFailures+=+(a.latestSlotOK===false);}
  }
  bySymbol.push(row);
 }
 const sourceStats=Object.fromEntries(Object.entries(providers).map(([k,{latencies,successfulLatencies,...p}])=>[k,{...p,missing:p.expected-p.observed,validRate:ratio(p.valid,p.observed),validRateOfPlan:ratio(p.valid,p.expected),transportRate:ratio(p.transportSuccess,p.observed),allLatency:timing(latencies),validLatency:timing(successfulLatencies)}]));
 return {version:cfg.version,engine:cfg.engine,freeze:cfg.freeze,expectedReports:cfg.cohort.length,receivedReports:accepted.length,missing:cfg.cohort.filter(m=>!seen.has(m.symbol)).map(m=>m.symbol),invalid,failed,complete:accepted.length===cfg.cohort.length&&!invalid.length&&!failed.length,coverage:finishCoverage(total),groups:Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,finishCoverage(v)])),periods:Object.fromEntries(Object.entries(periods).map(([k,v])=>[k,finishCoverage(v)])),providers:sourceStats,pairs:Object.fromEntries(Object.entries(pairs).map(([k,v])=>[k,{...v,matchRate:ratio(v.matched,v.overlap)}])),fields,aggregation,calendar,queryLatency:timing(accepted.map(r=>r.elapsedMs)),bySymbol,firstSnapshot:accepted.map(r=>r.generatedAt).sort()[0]??null,lastSnapshot:accepted.map(r=>r.generatedAt).sort().at(-1)??null,formalSignalsEnabled:false,publicRawExport:false,note:'One-off cross-sectional audit of current frozen engine; not longitudinal reliability, independent exchange certification or proof of data license. Rates conditional on observed jobs unless denominator explicitly planned. OHLC overlap counts include overlapping timeframes.'};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const walk=d=>fs.existsSync(d)?fs.readdirSync(d,{withFileTypes:true}).flatMap(x=>x.isDirectory()?walk(path.join(d,x.name)):[path.join(d,x.name)]):[];
 const reports=[];for(const f of walk('v16-artifacts').filter(x=>x.endsWith('.json'))){try{reports.push(JSON.parse(fs.readFileSync(f,'utf8')));}catch{reports.push(null);}}
 const out=summarize(reports),pct=x=>x===null?'—':(100*x).toFixed(2)+'%';
 fs.mkdirSync('equity-v16-summary',{recursive:true});fs.writeFileSync('equity-v16-summary/summary.json',JSON.stringify(out,null,2));
 const md=['# Equity V1.6 一次性稳定性测试','','有效报告 '+out.receivedReports+'/'+out.expectedReports,'可用周期 '+out.coverage.usable+'/'+out.coverage.expected+'；缺失 '+out.coverage.missing,'','| 来源 | 观察/计划 | 有效采集 | 传输成功率 | 有效采集率 | 耗时P50/P95 ms |','|---|---:|---:|---:|---:|---:|',...Object.entries(out.providers).map(([k,p])=>'| '+[k,p.observed+'/'+p.expected,p.valid,pct(p.transportRate),pct(p.validRate),(p.allLatency.p50Ms??'—')+'/'+(p.allLatency.p95Ms??'—')].join(' | ')+' |'),'','| 周期 | 有效/计划 | 双/三源 | 单源 | 封锁 |','|---|---:|---:|---:|---:|',...Object.entries(out.periods).map(([k,p])=>'| '+[k,p.usable+'/'+p.expected,p.dualOrTriple,p.single,p.blocked].join(' | ')+' |'),'','仅统计派生信息；不公开原始行情；不代表长期可用性或官方数据验证。'].join('\n');
 fs.writeFileSync('equity-v16-summary/report.md',md);if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,md);
 console.log('EQUITY_V16_SUMMARY_BEGIN');console.log(JSON.stringify(out));console.log('EQUITY_V16_SUMMARY_END');if(!out.complete)process.exitCode=1;
}
