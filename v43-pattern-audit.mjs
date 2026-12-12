// V4.3 locked descriptive pattern study. No production scoring changes or trade execution.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {analyze} from './analyze.mjs';
import {marketState} from './price-action-v4.mjs';
import {PatternMachine} from './price-action-v43.mjs';
const symbol=process.env.AUDIT_SYMBOL;
if(!/^[A-Z]{1,3}\d{4}$/.test(symbol??''))throw Error('Invalid symbol');
const periods=[5,15,60],horizons=[4,8,16],dir=fs.mkdtempSync(path.join(os.tmpdir(),'v43-pattern-')),file=path.join(dir,'data.json');
const report={schema:'v43-pattern-audit',symbol,periods:[],method:'Frozen heuristic rules; prior-bar context, causal 300-bar window, candidate/confirmation/invalidation at close, final 70% descriptive evaluation (not fresh temporal OOS); within each pattern and horizon nonoverlapping confirmed-event sample; 0.5 ATR neutral; ±1 ATR first-touch, same-bar both ambiguous; no execution, cost or profitability claims. Labels not manually certified.'};
const metric=()=>({n:0,hit:0,neutral:0,directionalN:0,directionalHits:0,priorHits:0,v4Hits:0,firstWin:0,firstLoss:0,both:0,timeout:0});
function assess(m,rows,i,h,d,ctx){
 const entry=rows[i].close,atr=ctx.atr14,delta=rows[i+h].close-entry,y=delta>.5*atr?1:delta<-.5*atr?-1:0;
 m.n++;m.hit+=+(y===d);m.neutral+=+(y===0);m.directionalN+=+(y!==0);m.directionalHits+=+(y!==0&&y===d);m.priorHits+=+(Math.sign(rows[i].close-rows[i].open)===y);m.v4Hits+=+(ctx.direction===y);
 for(let j=i+1;j<=i+h;j++){
  const b=rows[j],good=d===1?b.high>=entry+atr:b.low<=entry-atr,bad=d===1?b.low<=entry-atr:b.high>=entry+atr;
  if(good&&bad){m.both++;return;}if(good){m.firstWin++;return;}if(bad){m.firstLoss++;return;}
 }
 m.timeout++;
}
try{
 const p=spawnSync('python',['research-collect.py'],{env:{...process.env,TQ_QUERY_JSON:JSON.stringify({symbol,periods,backtest:true}),TQ_RESULT_PATH:file},timeout:240000,stdio:'ignore'});
 if(p.error||p.status!==0||!fs.existsSync(file))throw Error('COLLECTOR_UNAVAILABLE');
 const data=JSON.parse(fs.readFileSync(file,'utf8'));report.stage=data.stage;report.error=data.error??null;
 for(const period of periods){
  const d=data.periods?.find(x=>x.period===period),a=d?.aggregation;
  if(d?.status!=='OK'||d.missingCount!==0||a?.latest!=='MATCH'||!(a.comparable>=10)||a.mismatch!==0||a.incomplete!==0){report.periods.push({period,status:'BLOCKED',error:d?.error??data.error??'AGGREGATION_UNVERIFIED',count:d?.count??0});continue;}
  const rows=d.rows;if(rows.length<400){report.periods.push({period,status:'INSUFFICIENT',count:rows.length});continue;}
  const start=Math.max(100,Math.floor(rows.length*.3)),machine=new PatternMachine({tick:data.contract?.tick}),patterns={},lastSample={};
  let prior={};
  for(let i=0;i<rows.length;i++){
   const events=machine.step(rows[i],prior);
   if(i>=99){const window=rows.slice(Math.max(0,i-299),i+1),r=analyze(window);prior={...r,state:marketState(window,r).state};}
   if(i<start)continue;
   for(const e of events){
    const s=patterns[e.type]??={candidate:0,confirmed:0,invalidated:0,metrics:Object.fromEntries(horizons.map(h=>[h,metric()]))};
    const key=e.status.toLowerCase();if(key in s)s[key]++;
    if(e.status!=='CONFIRMED')continue;
    for(const h of horizons){const k=e.type+':'+h;if(i+h>=rows.length||i<(lastSample[k]??-Infinity)+h)continue;assess(s.metrics[h],rows,i,h,e.direction,prior);lastSample[k]=i;}
   }
  }
  report.periods.push({period,status:'OK',count:rows.length,evalStart:rows[start].time,end:rows.at(-1).time,patterns});
 }
}catch(e){report.error=/^[A-Z_]+$/.test(e.message)?e.message:e.name;}
finally{fs.rmSync(dir,{recursive:true,force:true});}
for(const period of periods)if(!report.periods.some(p=>p.period===period))report.periods.push({period,status:'BLOCKED',error:report.error??'UNAVAILABLE'});
fs.mkdirSync('v43-results',{recursive:true});fs.writeFileSync('v43-results/'+symbol+'.json',JSON.stringify(report,null,2));
console.log('V43_AUDIT_BEGIN');console.log(JSON.stringify(report));console.log('V43_AUDIT_END');
if(!report.periods.some(p=>p.status==='OK'))process.exitCode=1;
