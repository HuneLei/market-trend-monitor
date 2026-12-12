import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawnSync} from 'node:child_process';
import {analyze} from './analyze.mjs';import {alignClosed,resonance} from './price-action-v45.mjs';
const symbol=process.env.AUDIT_SYMBOL,periods=[5,15,30,60,120,240];
if(!/^[A-Z]{1,3}\d{4}$/.test(symbol??''))throw Error('INVALID_SYMBOL');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v45-')),file=path.join(dir,'data.json');
const report={symbol,version:'V4.5',periods:[],method:'Closed end timestamps; same contract; higher context expires after 3 nominal periods (conservative wall clock); fixed pairs 5/15/60,15/60,30/120,60/240,120/240; chronological descriptive folds, stride horizon, no fresh holdout.'};
const pairs=[[5,15,60],[15,60],[30,120],[60,240],[120,240]];
try{
 const p=spawnSync('python',['research-collect.py'],{env:{...process.env,TQ_QUERY_JSON:JSON.stringify({symbol,periods,backtest:true}),TQ_RESULT_PATH:file},timeout:240000,stdio:'ignore'});
 if(p.error||p.status!==0||!fs.existsSync(file))throw Error('COLLECTOR_UNAVAILABLE');
 const data=JSON.parse(fs.readFileSync(file,'utf8')),series=new Map();
 for(const n of periods){
 const d=data.periods?.find(x=>x.period===n),a=d?.aggregation;
 if(d?.status!=='OK'||d.missingCount!==0||a?.latest!=='MATCH'||!(a.comparable>=10)||a.mismatch!==0||a.incomplete!==0||d.rows.length<400)continue;
 const rows=d.rows;if(rows.some((b,i)=>!Number.isFinite(b.ts)||(i&&b.ts<=rows[i-1].ts)))continue;
 series.set(n,{rows,snap:rows.slice(99).map((b,j)=>{const i=j+99,r=analyze(rows.slice(Math.max(0,i-299),i+1));return {ts:b.ts,contract:symbol,direction:r.direction,atr:r.atr14};})});
 }
 for(const pair of pairs){
 if(pair.some(n=>!series.has(n))){report.periods.push({pair,status:'BLOCKED'});continue;}
 const {rows,snap}=series.get(pair[0]),start=Math.max(100,Math.floor(rows.length*.3)),split=Math.floor(rows.length*.65),metrics=[];
 for(const [fold,from,to] of [['earlier',start,split],['later',split,rows.length]])for(const h of [4,8,16]){
 const m={fold,h,total:0,baseActive:0,baseHits:0,active:0,hits:0,matchedV4:0,matchedSimple:0,directional:0,firstWin:0,firstLoss:0,both:0,timeout:0,reasons:{}};
 for(let i=from;i+h<to;i+=h){
 const b=snap[i-99];if(!(b.atr>0))continue;
 const higher=pair.slice(1).map(n=>alignClosed(b,series.get(n).snap,n*180000));
 const s=resonance(b,higher),delta=rows[i+h].close-rows[i].close,y=delta>.5*b.atr?1:delta<-.5*b.atr?-1:0;
 m.total++;m.reasons[s.reason]=(m.reasons[s.reason]??0)+1;
 if(b.direction){m.baseActive++;m.baseHits+=+(b.direction===y);}
 if(!s.direction)continue;
 m.active++;m.hits+=+(s.direction===y);m.matchedV4+=+(b.direction===y);m.matchedSimple+=+(Math.sign(rows[i].close-rows[i].open)===y);m.directional+=+(y!==0);
 let done=false;for(let j=i+1;j<=i+h;j++){const r=rows[j],c=rows[i].close,a=b.atr,g=s.direction===1?r.high>=c+a:r.low<=c-a,l=s.direction===1?r.low<=c-a:r.high>=c+a;if(g||l){m[g&&l?'both':g?'firstWin':'firstLoss']++;done=true;break;}}if(!done)m.timeout++;
 }metrics.push(m);
 }report.periods.push({pair,status:'OK',count:rows.length,start:rows[start].time,end:rows.at(-1).time,metrics});
 }
}catch(e){report.error=e.name;}finally{fs.rmSync(dir,{recursive:true,force:true});}
fs.mkdirSync('v45-results',{recursive:true});fs.writeFileSync('v45-results/'+symbol+'.json',JSON.stringify(report));console.log('V45_AUDIT_BEGIN');console.log(JSON.stringify(report));console.log('V45_AUDIT_END');if(!report.periods.some(p=>p.status==='OK'))process.exitCode=1;
