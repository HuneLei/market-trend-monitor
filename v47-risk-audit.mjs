// V4.7 isolated stress audit. Independent fixed-budget scenarios; no portfolio or executable fill claim.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {analyze} from './analyze.mjs';import {marketState} from './price-action-v4.mjs';
import {alignClosed} from './price-action-v45.mjs';import {planRisk,simulateRisk,SCENARIOS} from './price-action-v47.mjs';
const symbol=process.env.AUDIT_SYMBOL,periods=[5,15,30,60,120,240],pairs=[[5,15,60],[15,60],[30,120],[60,240],[120,240]];
if(!/^[A-Z]{1,3}\d{4}$/.test(symbol??''))throw Error('INVALID_SYMBOL');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v47-')),file=path.join(dir,'data.json');
const report={version:'V4.7',symbol,scenarios:SCENARIOS,periods:[],method:'Fixed directional and structure candidates, aligned closed higher timeframes; not V4.6 score selection. Chronological 30–65% / 65–100% descriptive folds, decision stride 16 base bars, replay next 16 bars, no horizon overlaps within each pair. Separate hypothetical fixed-equity scenarios, not compounded portfolio; costs, margin and gaps assumed, limit locks/liquidity and broker schedules not modeled.'};
const metrics=()=>({decisions:0,structureCandidates:0,planned:0,closed:0,win:0,loss:0,flat:0,totalR:0,totalCNY:0,worstR:0,maxLossCNY:0,lossExceedsBudget:0,lossExceedsPlanned:0,marginLimited:0,ambiguous:0,rejections:{},exits:{}});
const inc=(obj,k)=>obj[k]=(obj[k]??0)+1;
try{
 const p=spawnSync('python',['research-collect.py'],{env:{...process.env,TQ_QUERY_JSON:JSON.stringify({symbol,periods,backtest:true}),TQ_RESULT_PATH:file},timeout:240000,stdio:'ignore'});
 if(p.error||p.status!==0||!fs.existsSync(file))throw Error('COLLECTOR_UNAVAILABLE');
 const data=JSON.parse(fs.readFileSync(file,'utf8')),series=new Map();report.stage=data.stage;report.error=data.error??null;
 for(const n of periods){
  const d=data.periods?.find(x=>x.period===n),a=d?.aggregation;
  if(d?.status!=='OK'||d.missingCount!==0||a?.latest!=='MATCH'||!(a.comparable>=10)||a.mismatch!==0||a.incomplete!==0||d.rows.length<400)continue;
  const rows=d.rows;
  if(rows.some((b,i)=>!Number.isFinite(b.ts)||(i&&b.ts<=rows[i-1].ts)))continue;
  const snap=rows.slice(99).map((b,j)=>{const i=j+99,w=rows.slice(Math.max(0,i-299),i+1),r=analyze(w);return {...r,ts:b.ts,contract:symbol,period:n,state:marketState(w,r).state};});
  series.set(n,{rows,snap});
 }
 for(const pair of pairs){
  if(pair.some(n=>!series.has(n))){report.periods.push({pair,status:'BLOCKED',error:'REQUIRED_PERIOD_UNAVAILABLE'});continue;}
  const {rows,snap}=series.get(pair[0]),start=Math.max(100,Math.floor(rows.length*.3)),split=Math.floor(rows.length*.65),folds=[];
  for(const [fold,from,to] of [['earlier',start,split],['later',split,rows.length]]){
   const outcomes=Object.fromEntries(SCENARIOS.map(s=>[s.id,metrics()]));
   for(let i=from;i+16<to;i+=16){
    const b=snap[i-99],d=b.direction,signal=rows[i];
    const higher=pair.slice(1).map(n=>alignClosed(b,series.get(n).snap,n*180000));
    const aligned=[1,-1].includes(d)&&b.structureBias===d&&b.structureConfidence>=60&&higher.every(x=>x&&x.contract===symbol&&x.direction===d&&x.structureBias===d&&x.structureConfidence>=60);
    const pivot=d===1?b.structure?.confirmedLow:b.structure?.confirmedHigh;
    const tick=data.contract?.tick,multiplier=data.contract?.multiplier;
    const stop=Number.isFinite(pivot)&&Number.isFinite(b.atr14)?pivot-d*Math.max(tick,.1*b.atr14):null;
    const key=d===1?'resistanceCandidates':'supportCandidates';
    const levels=[...(b[key]??[]),...higher.filter(Boolean).flatMap(x=>x[key]??[])].filter(x=>Number.isFinite(x)&&d*(x-signal.close)>0);
    const obstacle=levels.length?levels.reduce((a,b)=>d*(a-b)<0?a:b):null;
    for(const scenario of SCENARIOS){
     const m=outcomes[scenario.id];m.decisions++;
     if(!aligned){inc(m.rejections,'STRUCTURE_OR_CONTEXT');continue;}
     m.structureCandidates++;
     const plan=planRisk({direction:d,signal,stop,obstacle,spec:{tick,multiplier},scenario,verified:true});
     if(plan.status!=='PLANNED'){inc(m.rejections,plan.reason);continue;}
     m.planned++;m.marginLimited+=+(plan.marginLots<plan.riskLots);
     const result=simulateRisk(plan,rows.slice(i+1,i+17));
     if(result.status!=='CLOSED'){inc(m.rejections,result.reason);continue;}
     m.closed++;m.win+=+(result.netCNY>0);m.loss+=+(result.netCNY<0);m.flat+=+(result.netCNY===0);
     m.totalR+=result.netR;m.totalCNY+=result.netCNY;m.worstR=Math.min(m.worstR,result.netR);m.maxLossCNY=Math.max(m.maxLossCNY,-result.netCNY);
     m.lossExceedsBudget+=+result.lossExceedsBudget;m.lossExceedsPlanned+=+result.lossExceedsPlanned;m.ambiguous+=+result.ambiguous;inc(m.exits,result.reason);
    }
   }
   folds.push({fold,outcomes});
  }
  report.periods.push({pair,status:'OK',count:rows.length,start:rows[start].time,end:rows.at(-1).time,folds});
 }
}catch(e){report.error=/^[A-Z_]+$/.test(e.message)?e.message:e.name;}finally{fs.rmSync(dir,{recursive:true,force:true});}
for(const pair of pairs)if(!report.periods.some(p=>String(p.pair)===String(pair)))report.periods.push({pair,status:'BLOCKED',error:report.error??'UNAVAILABLE'});
fs.mkdirSync('v47-results',{recursive:true});fs.writeFileSync('v47-results/'+symbol+'.json',JSON.stringify(report));console.log('V47_AUDIT_BEGIN');console.log(JSON.stringify(report));console.log('V47_AUDIT_END');if(!report.periods.some(p=>p.status==='OK'))process.exitCode=1;
