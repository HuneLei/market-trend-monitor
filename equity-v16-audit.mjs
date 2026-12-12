// V1.6 bounded one-off audit. No OHLC, chart, cache, or price export.
import fs from 'node:fs';
import {runEquity} from './equity-analyze.mjs';
const cfg=JSON.parse(fs.readFileSync(new URL('./equity-v16-config.json',import.meta.url),'utf8'));
const symbol=process.env.AUDIT_SYMBOL,member=cfg.cohort.find(x=>x.symbol===symbol);
if(!member)throw Error('INVALID_AUDIT_SYMBOL');
if(!process.env.GITHUB_ACTIONS||!process.env.CI)throw Error('AUDIT_CI_ONLY');
const safe=x=>typeof x==='string'&&/^[A-Z0-9_]{1,80}$/.test(x)?x:'UNKNOWN';
const count=x=>Number.isInteger(x)&&x>=0?x:null;
const ms=x=>Number.isFinite(x)&&x>=0?Math.round(x):null;
const start=performance.now();
let out={version:cfg.version,engine:cfg.engine,symbol,group:member.group,periods:[],status:'FAILED'};
try{
 const r=await runEquity({symbol,periods:cfg.periods});
 if(r.version!==cfg.engine||r.query.symbol!==symbol||r.results.length!==cfg.periods.length||!cfg.periods.every(p=>r.results.some(x=>x.period===p))||r.formalSignalsEnabled!==false||r.cachePolicy?.status!=='DISABLED_CI'||r.chartPolicy?.status!=='DISABLED_CI'||r.chartPolicy?.publicExport!==false)throw Error('REPORT_OR_PRIVACY_GATE');
 out={...out,status:'COMPLETED',generatedAt:r.generatedAt,elapsedMs:ms(performance.now()-start),periods:r.results.map(p=>({
  period:p.period,status:safe(p.status),grade:p.grade?safe(p.grade):null,reason:p.reason?safe(p.reason):null,
  diagnostics:(p.diagnostics??[]).map(d=>({provider:safe(d.provider),status:safe(d.status),stage:d.stage?safe(d.stage):null,error:d.error?safe(d.error):null,count:count(d.count),elapsedMs:ms(d.transport?.elapsedMs),attempts:(d.transport?.attempts??[]).map(a=>({status:safe(a.status),elapsedMs:ms(a.elapsedMs),error:a.error?safe(a.error):null,cause:a.cause?safe(a.cause):null,httpStatus:count(a.httpStatus)}))})),
  pairs:(p.sourceGate?.pairComparisons??[]).map(c=>({providers:c.providers.map(safe),overlap:count(c.overlap),matched:count(c.matched),latestMatch:c.latestMatch===true,passed:c.passed===true})),
  fields:(p.accuracy?.pairs??[]).map(c=>({providers:c.providers.map(safe),overlap:count(c.overlap),mismatches:Object.fromEntries(['open','high','low','close'].map(k=>[k,count(c.fields?.[k]?.mismatched)]))})),
  aggregation:(p.accuracy?.sameSource??[]).map(a=>({provider:safe(a.provider),status:safe(a.status),overlap:count(a.overlap),matched:count(a.matched),complete:count(a.complete),incomplete:count(a.incomplete),latestMatch:a.latestMatch===true})),
  calendar:(p.accuracy?.calendar??[]).map(a=>({provider:safe(a.provider),missingDailyDates:count(a.missingDailyDates),extraIntradayDates:count(a.extraIntradayDates),latestSlotOK:a.latestSlotOK===null?null:a.latestSlotOK===true})),
  chartStatus:safe(p.chartStatus),cacheStatus:safe(p.cache?.status)
 }))};
}catch(e){out.error=safe(e.message);out.elapsedMs=ms(performance.now()-start);}
fs.mkdirSync('equity-v16-audit',{recursive:true});fs.writeFileSync('equity-v16-audit/'+symbol+'.json',JSON.stringify(out));
console.log('EQUITY_V16_AUDIT_BEGIN');console.log(JSON.stringify(out));console.log('EQUITY_V16_AUDIT_END');
if(out.status!=='COMPLETED')process.exitCode=1;
