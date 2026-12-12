// V5.1 wider audit uses the exact same pinned V4.1 entry and stricter research gate.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {fileURLToPath} from 'node:url';import {randomBytes} from 'node:crypto';import {spawnSync} from 'node:child_process';
import {buildShadowEntry} from './v51-shadow-audit.mjs';import {COHORT,PERIODS} from './price-action-v51-wide.mjs';
const root=path.dirname(fileURLToPath(import.meta.url)),symbol=process.env.AUDIT_SYMBOL;
if(!COHORT.includes(symbol))throw Error('INVALID_AUDIT_SYMBOL');
const start=performance.now();let out;
try{
 const source=fs.readFileSync(path.join(root,'analyze.mjs'),'utf8'),old="./price-action-v51-shadow.mjs",entry=buildShadowEntry(source);
 if(entry.split(old).length!==2)throw Error('SHADOW_IMPORT_ANCHOR_MISMATCH');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v51-wide-')),script=path.join(root,'.v51-wide-'+randomBytes(12).toString('hex')+'.mjs'),file=path.join(dir,'report.json');
 try{
  fs.writeFileSync(script,entry.replace(old,'./price-action-v51-wide.mjs'),{flag:'wx',mode:0o600});
  const p=spawnSync(process.execPath,[script],{cwd:root,env:{...process.env,MARKET_PROVIDER:'TQSDK',MARKET_QUERY_TEXT:'',MARKET_QUERY_JSON:JSON.stringify({symbol,periods:PERIODS,profile:'QUICK',backtest:false,crossCheck:true,fundamentals:false}),V51_RESULT_PATH:file},stdio:'ignore',timeout:240000});
  if(p.error||p.status!==0||!fs.existsSync(file))throw Error(p.error?.code==='ETIMEDOUT'?'SHADOW_TIMEOUT':'SHADOW_PROCESS_FAILED');
  out=JSON.parse(fs.readFileSync(file,'utf8'));
  if(out.version!=='V5.1-wide-shadow'||out.symbol!==symbol||out.formalSignalsEnabled!==false||out.eligibleForPromotion!==false||out.periods?.length!==PERIODS.length||!PERIODS.every(p=>out.periods.some(x=>x.period===p))||!out.contextComparisons)throw Error('SHADOW_REPORT_MISMATCH');
 }finally{fs.rmSync(script,{force:true});fs.rmSync(dir,{recursive:true,force:true});}
}catch(e){out={version:'V5.1-wide-shadow',symbol,status:'FAILED',reason:/^[A-Z_]+$/.test(e.message)?e.message:'SHADOW_ERROR',periods:[],formalSignalsEnabled:false,eligibleForPromotion:false};process.exitCode=1;}
out.elapsedMs=Math.round(performance.now()-start);
fs.mkdirSync('v51-wide-results',{recursive:true});fs.writeFileSync(path.join('v51-wide-results',symbol+'.json'),JSON.stringify(out,null,2));
console.log('V51_WIDE_BEGIN');console.log(JSON.stringify(out));console.log('V51_WIDE_END');
