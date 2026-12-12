// Predeclared research comparison; no changes to production or formal trading signals.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {analyze} from './analyze.mjs';
import {marketState} from './price-action-v4.mjs';
const symbol=process.env.AUDIT_SYMBOL;
if(!/^[A-Z]{1,3}\d{4}$/.test(symbol??''))throw Error('Invalid research symbol');
const cfg=JSON.parse(fs.readFileSync('wide-v2-config.json','utf8'));
const diagnostic=cfg.diagnostics.includes(symbol);
if(!diagnostic&&!cfg.holdout.includes(symbol))throw Error('Unexpected research cohort');
const periods=[5,15,30,60,120,240];
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wide-research-')),file=path.join(dir,'data.json');
let data;
try{
 const p=spawnSync('python',['research-collect.py'],{env:{...process.env,TQ_QUERY_JSON:JSON.stringify({symbol,periods,backtest:true}),TQ_RESULT_PATH:file},timeout:240000,stdio:'ignore'});
 if(p.error||p.status!==0||!fs.existsSync(file))throw Error('Collector unavailable');
 data=JSON.parse(fs.readFileSync(file,'utf8'));
}finally{fs.rmSync(dir,{recursive:true,force:true});}
const models=['V4_DIRECTION','PRIOR_BAR','ALWAYS_FLAT','ALWAYS_UP','ALWAYS_DOWN','STRUCTURE','STATE_GATED','EFFICIENCY_GATED','STRUCTURE_EMA_AGREE','PULLBACK_CONTEXT'];
const folds=[['holdout',.3,1]];
const blank=()=>({total:0,active:0,hits:0,conditionalN:0,conditionalHits:0,neutralHits:0,up:0,down:0,flat:0,barrierN:0,barrierWin:0,barrierLoss:0,barrierBoth:0,barrierTimeout:0,benchmarkPriorHits:0,benchmarkPriorConditionalHits:0,benchmarkUpHits:0,benchmarkDownHits:0,benchmarkFlatHits:0,correctActive:0,v4MatchedHits:0,v4MatchedConditionalHits:0,positiveBarrier:0});
const safeRatio=(a,b)=>b?+(a/b).toFixed(5):null;
function decisions(r,state,bar){
 const direction=r.direction,bias=r.structureBias,prev=Math.sign(bar.close-bar.open),trending=['STRONG_BULL','STRONG_BEAR','BULL_CHANNEL','BEAR_CHANNEL'].includes(state.state);
 return {V4_DIRECTION:direction,PRIOR_BAR:prev,ALWAYS_FLAT:0,ALWAYS_UP:1,ALWAYS_DOWN:-1,STRUCTURE:bias,STATE_GATED:trending&&bias===direction?direction:0,EFFICIENCY_GATED:trending&&bias===direction&&state.efficiency>=.35?direction:0,STRUCTURE_EMA_AGREE:bias===direction&&r.structureConfidence>=60?direction:0,PULLBACK_CONTEXT:state.state==='BULL_PULLBACK'?1:state.state==='BEAR_PULLBACK'?-1:0};
}
function barrier(rows,i,h,p,atr){
 const entry=rows[i].close;
 for(let j=i+1;j<=i+h;j++){
  const b=rows[j],win=p===1?b.high>=entry+atr:b.low<=entry-atr,loss=p===1?b.low<=entry-atr:b.high>=entry+atr;
  if(win&&loss)return 'Both';
  if(win)return 'Win';
  if(loss)return 'Loss';
 }
 return 'Timeout';
}
function record(s,p,y,prior,legacy,rows,i,h,atr){
 s.total++;s.up+=+(y===1);s.down+=+(y===-1);s.flat+=+(y===0);
 s.hits+=+(p===y);
 if(p===0){s.neutralHits+=+(y===0);return;}
 s.active++;s.v4MatchedHits+=+(legacy===y);s.correctActive+=+(p===y);s.benchmarkPriorHits+=+(prior===y);s.benchmarkUpHits+=+(y===1);s.benchmarkDownHits+=+(y===-1);s.benchmarkFlatHits+=+(y===0);
 if(y!==0){s.conditionalN++;s.conditionalHits+=+(p===y);s.v4MatchedConditionalHits+=+(legacy===y);s.benchmarkPriorConditionalHits+=+(prior===y);}
 s.barrierN++;s['barrier'+barrier(rows,i,h,p,atr)]++;
}
const result={schema:'wide-v2',cohort:diagnostic?'diagnostic':'unseen_product',symbol,stage:data.stage,error:data.error??null,periods:[],modelIds:models,method:'Unseen product holdout, locked first-round rules; 30% warmup, remaining 70% evaluation; 300-bar causal window; stride=horizon; +/-0.5 ATR neutral; barriers descriptive; overlapping dates and timeframes not independent; no tuning or promotion.'};
for(const period of periods){
 const d=(data.periods??[]).find(x=>x.period===period);
 if(!d||d.status!=='OK'||d.aggregation?.latest!=='MATCH'||d.aggregation?.incomplete>0||d.aggregation?.mismatch>0||!(d.aggregation?.comparable>=10)){
  result.periods.push({period,status:'BLOCKED',error:d?.error??'AGGREGATION_UNVERIFIED',aggregation:d?.aggregation??null,unexpectedCount:d?.unexpectedCount??null,examples:d?.examples??[],missingCount:d?.missingCount??null,missingExamples:d?.missingExamples??[]});continue;
 }
 const rows=d.rows;
 if(rows.length<400){result.periods.push({period,status:'INSUFFICIENT',count:rows.length});continue;}
 if(diagnostic){result.periods.push({period,status:'DIAGNOSTIC_OK',count:rows.length,start:rows[0].time,end:rows.at(-1).time});continue;}
 const scores={};
 for(const [name,from,to] of folds){
  const start=Math.max(100,Math.floor(rows.length*from)),end=Math.floor(rows.length*to);
  scores[name]={start:rows[start]?.time,end:rows[end-1]?.time,horizons:{}};
  const cache=new Map();
  for(const h of [1,4,8,16]){
   const chosen=cfg.locked[period+'/'+h];
   const selected=[...new Set(['V4_DIRECTION','PRIOR_BAR','ALWAYS_FLAT',...(chosen?[chosen]:[])])];
   const metrics=Object.fromEntries(selected.map(m=>[m,blank()]));
   for(let i=start;i+h<end;i+=h){
    if(!cache.has(i)){
     const window=rows.slice(Math.max(0,i-299),i+1),r=analyze(window),state=marketState(window,r);
     cache.set(i,{r,p:decisions(r,state,rows[i])});
    }
    const {r,p}=cache.get(i),delta=rows[i+h].close-rows[i].close,y=delta>.5*r.atr14?1:delta<-.5*r.atr14?-1:0;
    for(const m of selected)record(metrics[m],p[m],y,p.PRIOR_BAR,p.V4_DIRECTION,rows,i,h,r.atr14);
   }
   scores[name].horizons[h]=Object.fromEntries(selected.map(m=>{const s=metrics[m];return [m,{...s,accuracy:safeRatio(s.hits,s.total),coverage:safeRatio(s.active,s.total),conditionalAccuracy:safeRatio(s.conditionalHits,s.conditionalN),barrierSuccess:safeRatio(s.barrierWin,s.barrierN)}];}));
  }
 }
 result.periods.push({period,status:'OK',count:rows.length,start:rows[0].time,end:rows.at(-1).time,aggregation:{matched:d.aggregation?.matched,comparable:d.aggregation?.comparable,latest:d.aggregation?.latest},scores});
}
fs.mkdirSync('wide-v2-results',{recursive:true});fs.writeFileSync('wide-v2-results/'+symbol+'.json',JSON.stringify(result));
console.log(JSON.stringify({symbol,stage:result.stage,periods:result.periods.map(({scores,...x})=>x)}));
if(!result.periods.some(x=>['OK','DIAGNOSTIC_OK'].includes(x.status)))process.exitCode=1;
