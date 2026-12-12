// Isolated execution of pinned V4.1 source, with a single in-memory shadow hook.
// No edit to analyze.mjs, no chart/artifact/raw history export, no second collector.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
export const BASELINE_BLOB='dace663d04269c8217b723721455c065009fd4f8';
export const COHORT=['RU2705','SH2701','EG2701','AU2702'];
export const PERIODS=[15,60];
const root=path.dirname(fileURLToPath(import.meta.url));
export function buildShadowEntry(source){
 const bytes=Buffer.from(source,'utf8');
 const blob=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
 if(blob!==BASELINE_BLOB)throw Error('BASELINE_BLOB_MISMATCH');
 const anchor="fs.mkdirSync('reports',{recursive:true});";
 const at=source.indexOf(anchor);
 if(at<0||source.indexOf(anchor,at+1)>=0)throw Error('BASELINE_ANCHOR_MISMATCH');
 // All collection, release decisions, baseline context/opportunity and quick-mode
 // historical gates execute unchanged before this hook. No normal output tail.
 return "import {compareHybrid} from './price-action-v51-shadow.mjs';\n"+source.slice(0,at)+
  "const shadow=compareHybrid({symbol,query,results,reliability,history,spec:providerSpec,contextV4,opportunity,provider,asOf:new Date(NOW).toISOString()});\n"+
  "fs.writeFileSync(process.env.V51_RESULT_PATH,JSON.stringify(shadow),{flag:'wx',mode:0o600});\n}\n";
}
export function runShadow(symbol){
 if(!COHORT.includes(symbol))throw Error('INVALID_AUDIT_SYMBOL');
 const source=fs.readFileSync(path.join(root,'analyze.mjs'),'utf8');
 const entry=buildShadowEntry(source),dir=fs.mkdtempSync(path.join(os.tmpdir(),'v51-private-'));
 const script=path.join(root,'.v51-shadow-'+randomBytes(12).toString('hex')+'.mjs'),file=path.join(dir,'report.json');
 try{
  fs.writeFileSync(script,entry,{flag:'wx',mode:0o600});
  const p=spawnSync(process.execPath,[script],{cwd:root,env:{...process.env,MARKET_PROVIDER:'TQSDK',MARKET_QUERY_TEXT:'',MARKET_QUERY_JSON:JSON.stringify({symbol,periods:PERIODS,profile:'QUICK',backtest:false,crossCheck:true,fundamentals:false}),V51_RESULT_PATH:file},stdio:'ignore',timeout:240000});
  if(p.error||p.status!==0||!fs.existsSync(file))throw Error(p.error?.code==='ETIMEDOUT'?'SHADOW_TIMEOUT':'SHADOW_PROCESS_FAILED');
  const r=JSON.parse(fs.readFileSync(file,'utf8'));
  if(r.version!=='V5.1-shadow'||r.symbol!==symbol||r.formalSignalsEnabled!==false||r.eligibleForPromotion!==false||r.periods?.length!==PERIODS.length||!PERIODS.every(p=>r.periods.some(x=>x.period===p)))throw Error('SHADOW_REPORT_MISMATCH');
  return r;
 }finally{fs.rmSync(script,{force:true});fs.rmSync(dir,{recursive:true,force:true});}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const symbol=process.env.AUDIT_SYMBOL;
 let report;
 try{report=runShadow(symbol);}
 catch(e){report={version:'V5.1-shadow',symbol:COHORT.includes(symbol)?symbol:'INVALID',status:'FAILED',reason:/^[A-Z_]+$/.test(e.message)?e.message:'SHADOW_ERROR',periods:[],formalSignalsEnabled:false,eligibleForPromotion:false};process.exitCode=1;}
 fs.mkdirSync('v51-results',{recursive:true});
 fs.writeFileSync(path.join('v51-results',report.symbol+'.json'),JSON.stringify(report,null,2));
 console.log('V51_SHADOW_BEGIN');console.log(JSON.stringify(report));console.log('V51_SHADOW_END');
}
