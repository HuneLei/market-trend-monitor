// V4.6 fixed scoring rubric: descriptive score-band audit, not calibration or execution.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {analyze} from './analyze.mjs';import {marketState} from './price-action-v4.mjs';
import {PatternMachine} from './price-action-v43.mjs';import {TrendLifecycle} from './price-action-v44.mjs';
import {alignClosed} from './price-action-v45.mjs';import {scoreOpportunity} from './price-action-v46.mjs';
const symbol=process.env.AUDIT_SYMBOL,periods=[5,15,30,60,120,240],pairs=[[5,15,60],[15,60],[30,120],[60,240],[120,240]];
if(!/^[A-Z]{1,3}\d{4}$/.test(symbol??''))throw Error('INVALID_SYMBOL');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v46-')),file=path.join(dir,'data.json');
const report={version:'V4.6',symbol,periods:[],method:'Fixed rubric and bands; prior-bar pattern context; only closed, same-contract higher bars with conservative wall-clock expiration; split 30–65% / 65–100% descriptive history, stride horizon; ±0.5 ATR neutral, 1ATR barriers; no execution, calibration or independent temporal holdout.'};
const metric=()=>({n:0,hits:0,priorHits:0,v4Hits:0,neutral:0,firstWin:0,firstLoss:0,both:0,timeout:0});
function assess(m,rows,i,h,b,d){
 const entry=rows[i].close,atr=b.atr14,delta=rows[i+h].close-entry,y=delta>.5*atr?1:delta<-.5*atr?-1:0;
 m.n++;m.hits+=+(d===y);m.priorHits+=+(Math.sign(rows[i].close-rows[i].open)===y);m.v4Hits+=+(b.direction===y);m.neutral+=+(y===0);
 for(let j=i+1;j<=i+h;j++){const z=rows[j],g=d===1?z.high>=entry+atr:z.low<=entry-atr,l=d===1?z.low<=entry-atr:z.high>=entry+atr;if(g||l){m[g&&l?'both':g?'firstWin':'firstLoss']++;return;}}
 m.timeout++;
}
try{
 const p=spawnSync('python',['research-collect.py'],{env:{...process.env,TQ_QUERY_JSON:JSON.stringify({symbol,periods,backtest:true}),TQ_RESULT_PATH:file},timeout:240000,stdio:'ignore'});
 if(p.error||p.status!==0||!fs.existsSync(file))throw Error('COLLECTOR_UNAVAILABLE');
 const data=JSON.parse(fs.readFileSync(file,'utf8')),series=new Map();report.stage=data.stage;
 for(const period of periods){
  const d=data.periods?.find(x=>x.period===period),a=d?.aggregation;
  if(d?.status!=='OK'||d.missingCount!==0||a?.latest!=='MATCH'||!(a.comparable>=10)||a.mismatch!==0||a.incomplete!==0||d.rows.length<400)continue;
  const rows=d.rows,life=new TrendLifecycle({tick:data.contract?.tick}),pat=new PatternMachine({tick:data.contract?.tick}),snap=[];let prior={};
  for(let i=0;i<rows.length;i++){
   const b=rows[i],events=pat.step(b,prior);
   if(i<99)continue;
   const w=rows.slice(Math.max(0,i-299),i+1),r=analyze(w),m=marketState(w,r);
   const l=life.step(b,r,m);prior={...r,state:m.state};
   snap.push({...r,ts:b.ts,contract:symbol,period,state:m.state,life:l,events});
  }
  series.set(period,{rows,snap});
 }
 for(const pair of pairs){
  if(pair.some(n=>!series.has(n))){report.periods.push({pair,status:'BLOCKED',error:'REQUIRED_PERIOD_UNAVAILABLE'});continue;}
  const {rows,snap}=series.get(pair[0]),start=Math.max(100,Math.floor(rows.length*.3)),split=Math.floor(rows.length*.65),metrics=[];
  const scored=new Map();
  for(const [fold,from,to] of [['earlier',start,split],['later',split,rows.length]])for(const h of [4,8,16]){
   const m={fold,h,total:0,base:metric(),eligible:metric(),highScore:metric(),eligibleHighScore:metric(),bands:{},eligibleBands:{},blockers:{}};
   for(let i=from;i+h<to;i+=h){
    const b=snap[i-99];m.total++;
    if(![1,-1].includes(b.direction)||!(b.atr14>0))continue;
    if(!scored.has(i)){
     const higher=pair.slice(1).map(n=>alignClosed(b,series.get(n).snap,n*180000));
     scored.set(i,scoreOpportunity({base:b,higher,life:b.life,patterns:b.events,bar:rows[i],verified:true,tick:data.contract?.tick}));
    }
    const s=scored.get(i),d=b.direction,band=s.score<40?'0-39':s.score<60?'40-59':s.score<80?'60-79':'80-100';
    assess(m.base,rows,i,h,b,d);
    assess(m.bands[band]??=metric(),rows,i,h,b,d);
    for(const k of s.blockers)m.blockers[k]=(m.blockers[k]??0)+1;
    if(s.score>=80)assess(m.highScore,rows,i,h,b,d);
    if(s.researchEligible){assess(m.eligible,rows,i,h,b,d);assess(m.eligibleBands[band]??=metric(),rows,i,h,b,d);if(s.score>=80)assess(m.eligibleHighScore,rows,i,h,b,d);}
   }
   metrics.push(m);
  }
  report.periods.push({pair,status:'OK',count:rows.length,start:rows[start].time,end:rows.at(-1).time,metrics});
 }
}catch(e){report.error=/^[A-Z_]+$/.test(e.message)?e.message:e.name;}finally{fs.rmSync(dir,{recursive:true,force:true});}
for(const pair of pairs)if(!report.periods.some(p=>String(p.pair)===String(pair)))report.periods.push({pair,status:'BLOCKED',error:report.error??'UNAVAILABLE'});
fs.mkdirSync('v46-results',{recursive:true});fs.writeFileSync('v46-results/'+symbol+'.json',JSON.stringify(report));console.log('V46_AUDIT_BEGIN');console.log(JSON.stringify(report));console.log('V46_AUDIT_END');if(!report.periods.some(p=>p.status==='OK'))process.exitCode=1;
