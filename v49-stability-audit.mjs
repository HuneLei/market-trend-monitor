// V4.9 frozen V4.8 replay on additional products. No tuning, no actual orders, no raw OHLC artifacts.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {analyze} from './analyze.mjs';import {marketState} from './price-action-v4.mjs';
import {PatternMachine} from './price-action-v43.mjs';import {TrendLifecycle} from './price-action-v44.mjs';
import {alignClosed} from './price-action-v45.mjs';import {scoreOpportunity} from './price-action-v46.mjs';
import {SCENARIOS} from './price-action-v47.mjs';import {chronologicalFolds,replaySequential} from './price-action-v48.mjs';
const cfg=JSON.parse(fs.readFileSync(new URL('./v49-stability-config.json',import.meta.url),'utf8'));
const symbol=process.env.AUDIT_SYMBOL,periods=[5,15,30,60,120,240],pairs=[[5,15,60],[15,60],[30,120],[60,240],[120,240]];
if(!cfg.cohort.some(x=>x.symbol===symbol)||!/^[A-Z]{1,3}\d{4}$/.test(symbol??''))throw Error('INVALID_SYMBOL');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v49-')),file=path.join(dir,'data.json');
const report={version:'V4.9',referenceRun:cfg.referenceRun,symbol,periods:[],scenarios:SCENARIOS,method:'Fixed rules, first 30% history warmup, four consecutive evaluation folds, no fitting, no trades crossing boundaries; independent single-contract and period-combination accounts with carry-forward realized equity, 16-bar maximum holding, next-open execution hypothesis, V4.7 risk limits. STRUCTURE_BASE versus nested SCORE80_GATE; different trade subsets, not paired trades. Reused history is not fresh out-of-sample evidence; drawdown on realized equity only, no margin calls, limit lock, intrabar mark-to-market, or actual brokerage fee simulation.'};
try{
 const p=spawnSync('python',['research-collect.py'],{env:{...process.env,TQ_QUERY_JSON:JSON.stringify({symbol,periods,backtest:true}),TQ_RESULT_PATH:file},timeout:240000,stdio:'ignore'});
 if(p.error||p.status!==0||!fs.existsSync(file))throw Error('COLLECTOR_UNAVAILABLE');
 const data=JSON.parse(fs.readFileSync(file,'utf8')),series=new Map();report.stage=data.stage;report.error=data.error??null;report.dataChecks=data.periods?.map(x=>({period:x.period,status:x.status,error:x.error??null,count:x.count??0,aggregation:x.aggregation,historyIdentity:x.historyIdentity}));
 for(const period of periods){
  const d=data.periods?.find(x=>x.period===period),a=d?.aggregation;
  if(d?.status!=='OK'||d.missingCount!==0||a?.latest!=='MATCH'||!(a.comparable>=10)||a.mismatch!==0||a.incomplete!==0||d.rows.length<400)continue;
  const rows=d.rows;if(rows.some((b,i)=>!Number.isFinite(b.ts)||(i&&b.ts<=rows[i-1].ts)))continue;
  const life=new TrendLifecycle({tick:data.contract?.tick}),pat=new PatternMachine({tick:data.contract?.tick}),snap=[];let prior={};
  for(let i=0;i<rows.length;i++){
   const b=rows[i],events=pat.step(b,prior);if(i<99)continue;
   const w=rows.slice(Math.max(0,i-299),i+1),r=analyze(w),m=marketState(w,r),l=life.step(b,r,m);
   prior={...r,state:m.state};snap.push({...r,ts:b.ts,contract:symbol,period,state:m.state,life:l,events});
  }
  series.set(period,{rows,snap});
 }
 const spec={tick:data.contract?.tick,multiplier:data.contract?.multiplier};
 for(const pair of pairs){
  if(pair.some(n=>!series.has(n))){report.periods.push({pair,status:'BLOCKED',error:'REQUIRED_PERIOD_UNAVAILABLE'});continue;}
  const {rows,snap}=series.get(pair[0]),folds=chronologicalFolds(rows.length),baseSignals=Array(rows.length).fill(null),scoreSignals=Array(rows.length).fill(null);
  for(let i=folds[0].from;i<rows.length;i++){
   const b=snap[i-99],d=b.direction,bar=rows[i],higher=pair.slice(1).map(n=>alignClosed(b,series.get(n).snap,n*180000));
   const aligned=[1,-1].includes(d)&&b.structureBias===d&&b.structureConfidence>=60&&higher.every(x=>x&&x.contract===symbol&&x.direction===d&&x.structureBias===d&&x.structureConfidence>=60);
   const pivot=d===1?b.structure?.confirmedLow:b.structure?.confirmedHigh,key=d===1?'resistanceCandidates':'supportCandidates';
   const stop=Number.isFinite(pivot)&&Number.isFinite(b.atr14)?pivot-d*Math.max(spec.tick,.1*b.atr14):null;
   const levels=[...(b[key]??[]),...higher.filter(Boolean).flatMap(x=>x[key]??[])].filter(x=>Number.isFinite(x)&&d*(x-bar.close)>0);
   const obstacle=levels.length?levels.reduce((a,b)=>d*(a-b)<0?a:b):null;
   const base={ts:bar.ts,direction:d,stop,obstacle,eligible:aligned,verified:true,regime:b.state,reason:'STRUCTURE_OR_CONTEXT'};
   baseSignals[i]=base;
   if(!aligned){scoreSignals[i]=base;continue;}
   const s=scoreOpportunity({base:b,higher,life:b.life,patterns:b.events,bar,verified:true,tick:spec.tick});
   scoreSignals[i]={...base,eligible:s.researchEligible&&s.score>=80,reason:s.researchEligible?'SCORE_LT_80':'SCORE_HARD_GATE'};
  }
  const outcomes={};
  for(const [model,signals] of Object.entries({STRUCTURE_BASE:baseSignals,SCORE80_GATE:scoreSignals}))for(const scenario of SCENARIOS){
   outcomes[model+':'+scenario.id]=replaySequential({rows,signals,folds,spec,scenario,maxHold:16});
  }
  report.periods.push({pair,status:'OK',count:rows.length,start:rows[folds[0].from].time,end:rows.at(-1).time,folds:folds.map(f=>({id:f.id,start:rows[f.from].time,end:rows[f.to-1].time})),outcomes});
 }
}catch(e){report.error=/^[A-Z_]+$/.test(e.message)?e.message:e.name;}finally{fs.rmSync(dir,{recursive:true,force:true});}
for(const pair of pairs)if(!report.periods.some(p=>String(p.pair)===String(pair)))report.periods.push({pair,status:'BLOCKED',error:report.error??'UNAVAILABLE'});
fs.mkdirSync('v49-results',{recursive:true});fs.writeFileSync('v49-results/'+symbol+'.json',JSON.stringify(report));
console.log('V49_AUDIT_BEGIN');console.log(JSON.stringify({...report,periods:report.periods.map(({outcomes,...p})=>({...p,outcomes:outcomes?Object.fromEntries(Object.entries(outcomes).map(([k,{folds,equityCurve,regimes,...v}])=>[k,v])):undefined}))}));console.log('V49_AUDIT_END');
if(!report.periods.some(p=>p.status==='OK'))process.exitCode=1;
