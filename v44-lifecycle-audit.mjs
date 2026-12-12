// V4.4 descriptive lifecycle audit. No fitting, no trading, no raw history in artifacts.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {analyze} from './analyze.mjs';
import {marketState} from './price-action-v4.mjs';
import {TrendLifecycle} from './price-action-v44.mjs';
const symbol=process.env.AUDIT_SYMBOL;
if(!/^[A-Z]{1,3}\d{4}$/.test(symbol??''))throw Error('Invalid symbol');
const periods=[5,15,30,60,120,240],horizons=[4,8,16];
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v44-lifecycle-')),file=path.join(dir,'data.json');
const report={schema:'v44-lifecycle-audit',symbol,periods:[],method:'Fixed causal rules; 300-bar context; first 30% warmup; 30–65% and 65–100% chronological descriptive folds, no outcomes crossing boundary; stride=horizon; phase labels are heuristics, not verified labels or independent temporal holdout. ±0.5 ATR neutral and ±1 ATR first-touch from close; no execution or profitability claim.'};
const metric=()=>({total:0,active:0,hits:0,activeHits:0,priorMatchedHits:0,v4MatchedHits:0,conditionalN:0,conditionalHits:0,v4ConditionalHits:0,firstWin:0,firstLoss:0,both:0,timeout:0,neutral:0});
function assess(m,rows,i,h,p,r){
 const atr=r.atr14,entry=rows[i].close,delta=rows[i+h].close-entry,y=delta>.5*atr?1:delta<-.5*atr?-1:0;
 m.total++;m.hits+=+(p===y);m.neutral+=+(y===0);
 if(!p)return;
 m.active++;m.activeHits+=+(p===y);m.priorMatchedHits+=+(Math.sign(rows[i].close-rows[i].open)===y);m.v4MatchedHits+=+(r.direction===y);
 if(y!==0){m.conditionalN++;m.conditionalHits+=+(p===y);m.v4ConditionalHits+=+(r.direction===y);}
 for(let j=i+1;j<=i+h;j++){
  const b=rows[j],good=p===1?b.high>=entry+atr:b.low<=entry-atr,bad=p===1?b.low<=entry-atr:b.high>=entry+atr;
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
  const start=Math.max(100,Math.floor(rows.length*.3)),split=Math.floor(rows.length*.65),machine=new TrendLifecycle({tick:data.contract?.tick});
  const snapshots=new Map(),phaseCounts={},transitions={};let episodes=0;
  for(let i=99;i<rows.length;i++){
   const window=rows.slice(Math.max(0,i-299),i+1),r=analyze(window),m=marketState(window,r),s=machine.step(rows[i],r,m);
   if(i<start)continue;
   snapshots.set(i,{r,s});phaseCounts[s.phase]=(phaseCounts[s.phase]??0)+1;
   if(s.transition){const k=s.transition.from+'>'+s.phase;transitions[k]=(transitions[k]??0)+1;}
   if(s.phase==='EARLY'&&s.episodeAge===1)episodes++;
  }
  const folds={};
  for(const [name,from,to] of [['earlier',start,split],['later',split,rows.length]]){
   folds[name]={start:rows[from].time,end:rows[to-1].time,horizons:{}};
   for(const h of horizons){
    const all={LIFECYCLE:metric(),V4:metric(),EPISODE_DIRECTION:metric()},byPhase={};
    for(let i=from;i+h<to;i+=h){
     const {r,s}=snapshots.get(i),p=s.continuationDirection;
     assess(all.LIFECYCLE,rows,i,h,p,r);assess(all.V4,rows,i,h,r.direction,r);assess(all.EPISODE_DIRECTION,rows,i,h,s.direction,r);
     const t=byPhase[s.phase]??={lifecycle:metric(),episode:metric(),v4:metric()};
     assess(t.lifecycle,rows,i,h,p,r);assess(t.episode,rows,i,h,s.direction,r);assess(t.v4,rows,i,h,r.direction,r);
    }
    folds[name].horizons[h]={all,byPhase};
   }
  }
  report.periods.push({period,status:'OK',count:rows.length,evalStart:rows[start].time,end:rows.at(-1).time,phaseCounts,transitions,episodes,folds});
 }
}catch(e){report.error=/^[A-Z_]+$/.test(e.message)?e.message:e.name;}
finally{fs.rmSync(dir,{recursive:true,force:true});}
for(const period of periods)if(!report.periods.some(p=>p.period===period))report.periods.push({period,status:'BLOCKED',error:report.error??'UNAVAILABLE'});
fs.mkdirSync('v44-results',{recursive:true});fs.writeFileSync('v44-results/'+symbol+'.json',JSON.stringify(report));
console.log('V44_AUDIT_BEGIN');console.log(JSON.stringify({...report,periods:report.periods.map(({folds,transitions,...p})=>p)}));console.log('V44_AUDIT_END');
if(!report.periods.some(p=>p.status==='OK'))process.exitCode=1;
