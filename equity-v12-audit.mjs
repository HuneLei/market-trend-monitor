// One-off V1.2 live three-provider audit; retain only derived diagnostics.
import fs from 'node:fs';
import {runEquity,compareOHLC,validateRows,sessionEnds} from './equity-analyze.mjs';
import {runSinaTests} from './test-equity-sina.mjs';
runSinaTests({compareOHLC,validateRows,sessionEnds});
const cohort=['SH000001','SZ000001','SZ002555','SZ300007','SH601179','SZ399001'];
const reports=[];
for(const symbol of cohort){
 const t=performance.now();
 try{
  const r=await runEquity({symbol,periods:[15,60,'D']});
  reports.push({symbol,version:r.version,generatedAt:r.generatedAt,elapsedMs:Math.round(performance.now()-t),periods:r.results.map(x=>({period:x.period,status:x.status,grade:x.grade,reason:x.reason,sourceGate:x.sourceGate,diagnostics:x.diagnostics}))});
 }catch(e){reports.push({symbol,error:e.name,periods:[]});}
 await new Promise(r=>setTimeout(r,1000));
}
const periods=reports.flatMap(r=>r.periods),providers={},pairs={};
for(const p of periods){
 for(const s of p.diagnostics??[]){
  const t=providers[s.provider]??={requests:0,valid:0,transportSuccess:0,firstAttemptSuccess:0,recovered:0,attempts:0,errors:{}};
  t.requests++;t.valid+=+(s.status==='OK');const a=s.transport?.attempts??[];t.attempts+=a.length;t.firstAttemptSuccess+=+(a[0]?.status==='OK');t.transportSuccess+=+(a.at(-1)?.status==='OK');t.recovered+=+(s.status==='OK'&&s.transport?.recovered===true);
  if(s.status!=='OK'){const k=(s.stage??'UNKNOWN')+':'+(s.error??'UNKNOWN');t.errors[k]=(t.errors[k]??0)+1;}
 }
 for(const c of p.sourceGate?.pairComparisons??[]){const k=c.providers.join('/')+':'+p.period;const t=pairs[k]??={comparisons:0,passed:0,overlap:0,matched:0,latestMatched:0};t.comparisons++;t.passed+=+c.passed;t.overlap+=c.overlap;t.matched+=c.matched;t.latestMatched+=+c.latestMatch;}
}
const out={version:'equity-1.2-research',expectedPeriods:cohort.length*3,receivedPeriods:periods.length,usablePeriods:periods.filter(x=>x.status==='PROVISIONAL').length,dualPeriods:periods.filter(x=>x.status==='PROVISIONAL'&&x.grade==='DUAL_SOURCE_CORROBORATED').length,triplePeriods:periods.filter(x=>x.status==='PROVISIONAL'&&x.grade==='TRIPLE_SOURCE_CORROBORATED').length,blockedPeriods:periods.filter(x=>x.status==='BLOCKED').length,legacyGatePass:periods.filter(x=>x.sourceGate?.legacyStatus==='PROVISIONAL').length,newGatePass:periods.filter(x=>x.sourceGate?.status==='PROVISIONAL').length,providers,pairs,reports,note:'Single run, not long-term availability. Legacy versus new comparison is source-gate only on identical responses, before daily-date gate. Sina payload has no symbol echo, requires corroboration; all source pairs must meet original threshold.'};
fs.mkdirSync('equity-v12-audit',{recursive:true});fs.writeFileSync('equity-v12-audit/summary.json',JSON.stringify(out,null,2));
console.log('EQUITY_V12_AUDIT_BEGIN');console.log(JSON.stringify(out));console.log('EQUITY_V12_AUDIT_END');
if(periods.length!==out.expectedPeriods||reports.some(r=>r.version!=='equity-1.2-research'))process.exitCode=1;
