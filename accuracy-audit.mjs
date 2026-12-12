// Historical forward-move audit, no orders or parameter fitting.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {analyze} from './analyze.mjs';
import {marketState} from './price-action-v4.mjs';
const symbol=process.env.AUDIT_SYMBOL;
if(!/^[A-Z]{1,3}\d{4}$/.test(symbol??''))throw Error('Invalid audit symbol');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'trend-audit-'));
const file=path.join(dir,'data.json');
let data;
try{
 const proc=spawnSync('python',['tq_collect.py'],{env:{...process.env,TQ_QUERY_JSON:JSON.stringify({symbol,periods:[15,60],backtest:true}),TQ_RESULT_PATH:file},timeout:180000,stdio:'ignore'});
 if(proc.error||proc.status!==0||!fs.existsSync(file))throw Error('Collector unavailable');
 data=JSON.parse(fs.readFileSync(file,'utf8'));
}finally{fs.rmSync(dir,{recursive:true,force:true});}
const blank=()=>({n:0,hits:0,up:0,down:0,flat:0,predictedUp:0,predictedDown:0});
function count(s,p,y){s.n++;s.hits+=Number(p===y);s.up+=Number(y===1);s.down+=Number(y===-1);s.flat+=Number(y===0);s.predictedUp+=Number(p===1);s.predictedDown+=Number(p===-1);}
const rate=s=>({...s,accuracy:s.n?+(s.hits/s.n).toFixed(4):null});
const result={symbol,stage:data.stage,periods:[],method:'No future rows enter analyze; final 30% chronological decision points, stride=horizon; horizon 1,4,8 trading bars; actual sign uses ±0.5 current ATR neutral band; compare same covered sample to always-up, always-down and prior candle sign. Direction=0 abstains. Trend labels not forecasts.'};
for(const d of data.periods??[]){
 if(d.status!=='OK'||d.aggregation?.latest==='MISMATCH'||d.aggregation?.latest==='INCOMPLETE'){result.periods.push({period:d.period,status:'BLOCKED',error:d.error??'AGGREGATION'});continue;}
 const rows=d.rows;
 if(rows.length<250){result.periods.push({period:d.period,status:'INSUFFICIENT'});continue;}
 const start=Math.max(100,Math.floor(rows.length*.7));
 const snapshots=new Map();
 for(let i=start;i<rows.length-1;i++){const r=analyze(rows.slice(0,i+1));snapshots.set(i,{r,state:marketState(rows.slice(0,i+1),r)});}
 const horizons=[1,4,8].map(h=>{
  const all=blank(),gated=blank(),prior=blank(),bull=blank(),bear=blank(),gatedPrior=blank(),gatedBull=blank(),gatedBear=blank(),range=blank();let total=0;
  for(let i=start;i+h<rows.length;i+=h){
   const {r,state}=snapshots.get(i);total++;
   const change=rows[i+h].close-rows[i].close,threshold=.5*r.atr14;
   const actual=change>threshold?1:change< -threshold?-1:0;
   if(state.state==='RANGE')count(range,0,actual);
   if(!r.direction)continue;
   const p=r.direction,prev=Math.sign(rows[i].close-rows[i].open);
   count(all,p,actual);count(prior,prev,actual);count(bull,1,actual);count(bear,-1,actual);
   if(['STRONG_BULL','STRONG_BEAR','BULL_CHANNEL','BEAR_CHANNEL'].includes(state.state)&&r.structureBias===p){
    count(gated,p,actual);count(gatedPrior,prev,actual);count(gatedBull,1,actual);count(gatedBear,-1,actual);
   }
  }
  return {horizon:h,total,raw:rate(all),priorCandle:rate(prior),alwaysUp:rate(bull),alwaysDown:rate(bear),trendOnly:rate(gated),trendOnlyPrior:rate(gatedPrior),trendOnlyUp:rate(gatedBull),trendOnlyDown:rate(gatedBear),rangeNeutral:rate(range)};
 });
 result.periods.push({period:d.period,status:'OK',count:rows.length,start:rows[0].time,end:rows.at(-1).time,holdoutStart:rows[start].time,aggregation:{matched:d.aggregation?.matched,comparable:d.aggregation?.comparable,latest:d.aggregation?.latest},horizons});
}
console.log('ACCURACY_AUDIT_BEGIN');console.log(JSON.stringify(result));console.log('ACCURACY_AUDIT_END');
if(!result.periods.some(x=>x.status==='OK'))process.exitCode=1;
