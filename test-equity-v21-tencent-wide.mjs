import assert from 'node:assert/strict';
import fs from 'node:fs';
import {config,sanitizeReport,summarize} from './equity-v21-tencent-wide-report.mjs';
const old=JSON.parse(fs.readFileSync(new URL('./equity-v16-config.json',import.meta.url),'utf8'));
assert.deepEqual(config.cohort,old.cohort);assert.deepEqual(config.periods,old.periods);assert.deepEqual(config.providers,['TENCENT']);assert.equal(new Set(config.cohort.map(x=>x.symbol)).size,20);
function make(m){
 const r={version:config.engine,query:{symbol:m.symbol,periods:config.periods},sourceMode:'TENCENT_ONLY',providers:['TENCENT'],formalSignalsEnabled:false,productionEligible:false,independentOHLC:false,calendarVerified:false,chartPolicy:{status:'DISABLED_SINGLE_SOURCE',publicExport:false},cachePolicy:{status:'DISABLED_SINGLE_SOURCE',usedForAnalysis:false},collection:{providerCalls:5,requestAttempts:5,successfulPeriods:5},results:config.periods.map(period=>{const native=period===5||period==='D',grade=native?'TENCENT_SINGLE_SOURCE_NATIVE':'TENCENT_SINGLE_SOURCE_AGGREGATED_CHECK';return {period,source:'TENCENT',status:'PROVISIONAL',grade,formalSignalsEnabled:false,diagnostics:[{provider:'TENCENT',status:'OK',count:320,latest:'2026-12-11 15:00:00',transport:{elapsedMs:10,attempts:[{host:'ifzq.gtimg.cn',status:'OK',elapsedMs:10}]}}],sourceGate:{status:'PROVISIONAL',independentOHLC:false,aggregation:native?null:{status:'DIAGNOSTIC_MATCH',overlap:20,matched:19,latestMatch:true}},lastOHLC:{open:12345}};}),dailyReference:{aggregation:{overlap:6,matched:2,latestMatch:false}}};
 return r;
}
const reports=config.cohort.map(m=>sanitizeReport(make(m),m,50,5,0));const s=summarize(reports);
assert.equal(s.complete,true);assert.equal(s.total.usable,100);assert.equal(s.total.nativeValid,100);assert.equal(s.total.aggregation.overlap,1200);assert.equal(s.total.aggregation.matched,1140);assert.equal(s.groups.INDEX.usable,20);assert.equal(s.daily.overlap,120);assert.equal(s.daily.matched,40);assert.equal(s.daily.minimum20,0);assert.equal(s.transport.calls,100);assert.equal(s.transport.firstSuccess,100);assert.equal(s.transport.symbolLatency.p95Ms,50);assert.equal(JSON.stringify(reports).includes('12345'),false);
assert.equal(summarize(reports.slice(1)).complete,false);assert.equal(summarize([...reports,reports[0]]).complete,false);
const m=config.cohort[0],bad=make(m);bad.results[1].sourceGate.aggregation.matched=18;assert.throws(()=>sanitizeReport(bad,m,50,5,0),/AGGREGATION_GATE/);assert.throws(()=>sanitizeReport(make(m),m,50,5,1),/REPORT_GATE/);
const host=make(m);host.results[0].diagnostics[0].transport.attempts[0].host='example.org';assert.throws(()=>sanitizeReport(host,m,50,5,0),/HOST_GATE/);
console.log('EQUITY_TENCENT_WIDE_TESTS passed: fixed cohort, reports, aggregation, privacy, coverage, latency, duplicate/missing and host gates');
