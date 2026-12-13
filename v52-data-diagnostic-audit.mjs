import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {fileURLToPath} from 'node:url';import {randomBytes} from 'node:crypto';import {spawnSync} from 'node:child_process';
import {SYMBOLS,PERIODS,buildDiagnosticEntry} from './v52-data-diagnostic.mjs';
const root=path.dirname(fileURLToPath(import.meta.url)),symbol=process.env.AUDIT_SYMBOL;
if(!SYMBOLS.includes(symbol)||process.env.GITHUB_ACTIONS!=='true')throw Error('INVALID_AUDIT_CONTEXT');
const start=performance.now();let out;
try{
 const entry=buildDiagnosticEntry(fs.readFileSync(path.join(root,'analyze.mjs'),'utf8'));
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v52-private-')),script=path.join(root,'.v52-diag-'+randomBytes(12).toString('hex')+'.mjs'),file=path.join(dir,'report.json');
 try{
  fs.writeFileSync(script,entry,{flag:'wx',mode:0o600});
  const p=spawnSync(process.execPath,[script],{cwd:root,env:{...process.env,MARKET_PROVIDER:'TQSDK',MARKET_QUERY_TEXT:'',MARKET_QUERY_JSON:JSON.stringify({symbol,periods:PERIODS,profile:'QUICK',backtest:false,crossCheck:true,fundamentals:false}),V51_RESULT_PATH:file},stdio:'ignore',timeout:240000});
  if(p.error||p.status!==0||!fs.existsSync(file))throw Error(p.error?.code==='ETIMEDOUT'?'DIAGNOSTIC_TIMEOUT':'DIAGNOSTIC_PROCESS_FAILED');
  out=JSON.parse(fs.readFileSync(file,'utf8'));
  if(out.version!=='V5.2-stage1-diagnostic'||out.symbol!==symbol||out.mode!=='DIAGNOSTIC_ONLY'||out.periods?.length!==4||out.formalSignalsEnabled!==false||out.eligibleForPromotion!==false||out.rawHistoryExport!==false)throw Error('DIAGNOSTIC_REPORT_MISMATCH');
 }finally{fs.rmSync(script,{force:true});fs.rmSync(dir,{recursive:true,force:true});}
}catch(e){out={version:'V5.2-stage1-diagnostic',symbol,status:'FAILED',reason:['DIAGNOSTIC_TIMEOUT','DIAGNOSTIC_PROCESS_FAILED','DIAGNOSTIC_REPORT_MISMATCH','BASELINE_BLOB_MISMATCH','DIAGNOSTIC_ANCHOR_MISMATCH'].includes(e.message)?e.message:'DIAGNOSTIC_ERROR',periods:[],formalSignalsEnabled:false,eligibleForPromotion:false,rawHistoryExport:false};process.exitCode=1;}
out.elapsedMs=Math.round(performance.now()-start);
fs.mkdirSync('v52-diagnostic-results',{recursive:true});fs.writeFileSync(path.join('v52-diagnostic-results',symbol+'.json'),JSON.stringify(out,null,2));
console.log('V52_DIAGNOSTIC_BEGIN');console.log(JSON.stringify(out));console.log('V52_DIAGNOSTIC_END');
