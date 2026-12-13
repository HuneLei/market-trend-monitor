import fs from 'node:fs';
import {runEquity} from './equity-analyze.mjs';
import {sanitizeReport,config} from './equity-v21-tencent-wide-report.mjs';
const member=config.cohort.find(x=>x.symbol===process.env.AUDIT_SYMBOL);
if(!member||process.env.CI!=='true'||process.env.GITHUB_ACTIONS!=='true')throw Error('INVALID_AUDIT_CONTEXT');
const allowed=new Set(['ifzq.gtimg.cn','web.ifzq.gtimg.cn']);
let calls=0,denied=0;
const fetcher=async (url,options)=>{
 const u=new URL(url);
 if(u.protocol!=='https:'||!allowed.has(u.hostname)||u.username||u.password){denied++;throw Error('AUDIT_PROVIDER_DENIED');}
 calls++;return globalThis.fetch(url,options);
};
const started=performance.now();
let out;
try{
 const r=await runEquity({symbol:member.symbol,periods:config.periods},{fetcher});
 out=sanitizeReport(r,member,Math.round(performance.now()-started),calls,denied);
}catch(e){
 out={version:config.version,symbol:member.symbol,group:member.group,status:'FAILED',error:/^[A-Z0-9_]{1,80}$/.test(e.message)?e.message:'UNCLASSIFIED_ERROR',elapsedMs:Math.round(performance.now()-started),calls,denied};
}
fs.mkdirSync('equity-v21-wide-results',{recursive:true});
fs.writeFileSync('equity-v21-wide-results/'+member.symbol+'.json',JSON.stringify(out));
console.log('EQUITY_TENCENT_WIDE_BEGIN');console.log(JSON.stringify(out));console.log('EQUITY_TENCENT_WIDE_END');
if(out.status!=='COMPLETED')process.exitCode=1;
