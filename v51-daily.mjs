// Pinned V4.1 entry, one collection, no raw export; fallback happens inside the report layer.
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import {randomBytes} from 'node:crypto';import {spawnSync} from 'node:child_process';
import {buildShadowEntry} from './v51-shadow-audit.mjs';
const root=path.dirname(fileURLToPath(import.meta.url));
export function buildDailyEntry(source){
 const shadow=buildShadowEntry(source),anchor="const shadow=compareHybrid(";
 const i=shadow.indexOf(anchor);
 if(i<0||shadow.indexOf(anchor,i+1)>=0||!shadow.startsWith("import {compareHybrid} from './price-action-v51-shadow.mjs';"))throw Error('DAILY_ANCHOR_MISMATCH');
 return shadow.slice(0,i).replace("import {compareHybrid} from './price-action-v51-shadow.mjs';","import {buildDaily,dailyMode} from './v51-daily-report.mjs';").replace("const symbol=query.symbol;","dailyMode(query);\nconst symbol=query.symbol;")+
 "const daily=await buildDaily({symbol,query,results,reliability,history,spec:providerSpec,contextV4,opportunity,provider,asOf:new Date(NOW).toISOString()},{release:releaseChecklist(results,reliability),replay,experimentalReplay,strategies});\n"+
 "fs.mkdirSync('reports',{recursive:true});\nfs.writeFileSync('reports/report.json',JSON.stringify(daily.out,null,2),{flag:'wx'});\nfs.writeFileSync('reports/report-zh.md',daily.md,{flag:'wx'});\nconsole.log('MARKET_REPORT_BEGIN');console.log(JSON.stringify(daily.out));console.log('MARKET_REPORT_END');process.exitCode=daily.exitCode;\n}\n";
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const entry=buildDailyEntry(fs.readFileSync(path.join(root,'analyze.mjs'),'utf8'));
 const script=path.join(root,'.v51-daily-'+randomBytes(12).toString('hex')+'.mjs');
 if(fs.existsSync(path.join(root,'reports')))throw Error('REPORT_DIRECTORY_ALREADY_EXISTS');
 try{
  fs.writeFileSync(script,entry,{flag:'wx',mode:0o600});
  const p=spawnSync(process.execPath,[script,...process.argv.slice(2)],{cwd:root,env:process.env,stdio:['ignore','pipe','pipe'],encoding:'utf8',maxBuffer:8*1024*1024,timeout:600000});
  if(p.error||!fs.existsSync(path.join(root,'reports','report.json')))throw Error('DAILY_EXECUTION_FAILED');
  const r=JSON.parse(fs.readFileSync(path.join(root,'reports','report.json'),'utf8'));
  if(!['5.1-hybrid-research','4.1-research-safe'].includes(r.version)||r.formalSignalsEnabled!==false||r.eligibleForPromotion!==false||r.integration?.publicHistoryExport!==false||r.integration?.publicChartExport!==false)throw Error('DAILY_OUTPUT_INVALID');
  const files=fs.readdirSync(path.join(root,'reports'));
  if(files.length!==2||!files.every(x=>['report.json','report-zh.md'].includes(x)))throw Error('DAILY_EXPORT_POLICY');
  console.log('MARKET_REPORT_BEGIN');console.log(JSON.stringify(r));console.log('MARKET_REPORT_END');
  process.exitCode=p.status===0?0:1;
 }catch(e){fs.rmSync(path.join(root,'reports'),{recursive:true,force:true});throw e;}
 finally{fs.rmSync(script,{force:true});}
}
