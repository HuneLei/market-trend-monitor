// One-off V1.1 transport audit; no raw series, no new recurring schedule.
import fs from 'node:fs';
import {runEquity} from './equity-analyze.mjs';
const cohort=['SH000001','SZ000001','SZ002555','SZ300007'];
const reports=[];
for(const symbol of cohort){
 const t=performance.now();
 try{
  const r=await runEquity({symbol,periods:[15,60,'D']});
  reports.push({symbol,version:r.version,generatedAt:r.generatedAt,elapsedMs:Math.round(performance.now()-t),periods:r.results.map(x=>({period:x.period,status:x.status,grade:x.grade,reason:x.reason,comparison:x.comparison,diagnostics:x.diagnostics}))});
 }catch(e){reports.push({symbol,error:e.name,periods:[]});}
 await new Promise(r=>setTimeout(r,1000));
}
const periods=reports.flatMap(r=>r.periods),sources=periods.flatMap(r=>r.diagnostics??[]);
const providers={};
for(const s of sources){const t=providers[s.provider]??={requests:0,valid:0,transportSuccess:0,firstAttemptSuccess:0,recovered:0,attempts:0,errors:{}};t.requests++;t.valid+=+(s.status==='OK');const a=s.transport?.attempts??[];t.attempts+=a.length;t.firstAttemptSuccess+=+(a[0]?.status==='OK');t.transportSuccess+=+(a.at(-1)?.status==='OK');t.recovered+=+(s.status==='OK'&&s.transport?.recovered===true);for(const x of a.filter(a=>a.status==='FAILED')){const k=x.error+(x.cause?':'+x.cause:'');t.errors[k]=(t.errors[k]??0)+1;}}
const out={version:'equity-1.1-research',expectedPeriods:cohort.length*3,receivedPeriods:periods.length,usablePeriods:periods.filter(x=>x.status==='PROVISIONAL').length,dualPeriods:periods.filter(x=>x.grade==='DUAL_SOURCE_CORROBORATED').length,blockedPeriods:periods.filter(x=>x.status==='BLOCKED').length,providers,reports,note:'One-off small cohort, not a long-run availability estimate. Same historical dates, no data quality thresholds changed.'};
fs.mkdirSync('equity-v11-audit',{recursive:true});fs.writeFileSync('equity-v11-audit/summary.json',JSON.stringify(out,null,2));
console.log('EQUITY_V11_AUDIT_BEGIN');console.log(JSON.stringify(out));console.log('EQUITY_V11_AUDIT_END');
if(periods.length!==out.expectedPeriods)process.exitCode=1;
