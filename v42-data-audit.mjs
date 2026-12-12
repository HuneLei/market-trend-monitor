// V4.2 diagnostic-only audit; never logs raw OHLC or credentials.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const symbol=process.env.AUDIT_SYMBOL;
if(!/^[A-Z]{1,3}\d{4}$/.test(symbol??''))throw Error('Invalid symbol');
const periods=[5,15,30,60,120,240];
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v42-data-audit-')),file=path.join(dir,'data.json');
let report;
try{
 const p=spawnSync('python',['research-collect.py'],{env:{...process.env,TQ_QUERY_JSON:JSON.stringify({symbol,periods,backtest:true}),TQ_RESULT_PATH:file},timeout:240000,stdio:'ignore'});
 let d;
 if(p.error||p.status!==0||!fs.existsSync(file)){
  report={schema:'v42-data-audit',symbol,stage:'COLLECTOR_FAILED',error:p.error?.code==='ETIMEDOUT'?'TIMEOUT':'COLLECTOR_EXIT',periods:periods.map(period=>({period,status:'BLOCKED',error:'COLLECTOR_UNAVAILABLE'}))};
 }else{
  d=JSON.parse(fs.readFileSync(file,'utf8'));
  report={schema:'v42-data-audit',symbol,stage:d.stage,error:d.error??null,tests:d.tests,contract:d.contract,historyWindow:d.historyWindow,minuteValidation:d.minuteValidation,periods:periods.map(period=>{
   const p=d.periods?.find(x=>x.period===period),a=p?.aggregation;
   const ok=p?.status==='OK'&&p.missingCount===0&&a?.latest==='MATCH'&&a?.comparable>=10&&a.mismatch===0&&a.incomplete===0;
   return {period,status:ok?'OK':'BLOCKED',error:ok?null:p?.error??d.error??(p?.status==='OK'?'AGGREGATION_UNVERIFIED':'COLLECTOR_UNAVAILABLE'),count:p?.count??0,historyIdentity:p?.historyIdentity??null,missingCount:p?.missingCount??null,missingExamples:p?.missingExamples??[],unexpectedCount:p?.unexpectedCount??null,examples:p?.examples??[],aggregation:a??null};
  })};
 }
}catch(e){report={schema:'v42-data-audit',symbol,stage:'AUDIT_FAILED',error:e.name,periods:periods.map(period=>({period,status:'BLOCKED',error:'AUDIT_FAILED'}))};}
finally{fs.rmSync(dir,{recursive:true,force:true});}
fs.mkdirSync('v42-results',{recursive:true});fs.writeFileSync('v42-results/'+symbol+'.json',JSON.stringify(report,null,2));
console.log('V42_AUDIT_BEGIN');console.log(JSON.stringify(report));console.log('V42_AUDIT_END');
if(!report.periods.some(p=>p.status==='OK'))process.exitCode=1;
