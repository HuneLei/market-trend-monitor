// Local licensed run only. No Actions collection and no public export.
import fs from 'node:fs';import path from 'node:path';import os from 'node:os';
import {fileURLToPath} from 'node:url';import {randomBytes} from 'node:crypto';import {spawnSync} from 'node:child_process';
import {buildShadowEntry} from './v51-shadow-audit.mjs';
import {chartConfig} from './v51-report.mjs';
const root=path.dirname(fileURLToPath(import.meta.url));
const symbol=(process.argv[2]??'').toUpperCase(),periods=process.argv.length>3?process.argv.slice(3).map(Number):[15,60];
if(!/^[A-Z]{1,3}\d{4}$/.test(symbol)||Number(symbol.slice(-2))<1||Number(symbol.slice(-2))>12||!periods.length||new Set(periods).size!==periods.length||!periods.every(p=>[5,15,30,60].includes(p)))throw Error('INVALID_QUERY');
const cfg=chartConfig(root);
if(cfg.status!=='ENABLED')throw Error(cfg.status);
if(process.env.V51_COLLECTION_LICENSE_CONFIRMED!=='1')throw Error('COLLECTION_LICENSE_UNCONFIRMED');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v51-report-')),file=path.join(dir,'report.json'),script=path.join(root,'.v51-report-'+randomBytes(12).toString('hex')+'.mjs');
try{
 const entry=buildShadowEntry(fs.readFileSync(path.join(root,'analyze.mjs'),'utf8')),anchor='./price-action-v51-shadow.mjs';
 if(entry.split(anchor).length!==2)throw Error('SHADOW_IMPORT_ANCHOR_MISMATCH');
 fs.writeFileSync(script,entry.replace(anchor,'./v51-report.mjs'),{flag:'wx',mode:0o600});
 const p=spawnSync(process.execPath,[script],{cwd:root,env:{...process.env,MARKET_PROVIDER:'TQSDK',MARKET_QUERY_TEXT:'',MARKET_QUERY_JSON:JSON.stringify({symbol,periods,profile:'QUICK',backtest:false,crossCheck:true,fundamentals:false}),V51_RESULT_PATH:file},stdio:'ignore',timeout:240000});
 if(p.error||p.status!==0||!fs.existsSync(file))throw Error('LOCAL_REPORT_FAILED');
 const r=JSON.parse(fs.readFileSync(file,'utf8'));
 if(r.symbol!==symbol||r.version!=='V5.1-wide-shadow'||r.formalSignalsEnabled!==false||r.eligibleForPromotion!==false||r.chartPolicy?.publicExport!==false||r.periods?.length!==periods.length||!periods.every(p=>r.periods.some(x=>x.period===p)))throw Error('LOCAL_REPORT_MISMATCH');
 console.log(r.reportZh);console.log('私人图表状态：'+r.chartPolicy.status);
}finally{fs.rmSync(dir,{recursive:true,force:true});fs.rmSync(script,{force:true});}
