// V4.8 sequential, single-contract research replay. Fixed rules, no parameter fitting.
import {planRisk,simulateRisk} from './price-action-v47.mjs';
const finite=Number.isFinite;
const inc=(o,k)=>o[k]=(o[k]??0)+1;
function stats(){return {decisions:0,candidates:0,planned:0,closed:0,wins:0,losses:0,flat:0,netCNY:0,netR:0,grossProfit:0,grossLoss:0,maxLossStreak:0,maxDrawdownCNY:0,maxDrawdownPct:0,budgetBreaches:0,ambiguous:0,rejections:{},exits:{},regimes:{}};}
function finish(s){return {...s,winRate:s.closed?s.wins/s.closed:null,expectancyR:s.closed?s.netR/s.closed:null,profitFactor:s.grossLoss>0?s.grossProfit/s.grossLoss:null};}
export function chronologicalFolds(n,warmup=100){
 if(!Number.isInteger(n)||n<400||!Number.isInteger(warmup)||warmup<1)throw Error('INSUFFICIENT_HISTORY');
 const bounds=[Math.max(warmup,Math.floor(n*.3)),Math.floor(n*.475),Math.floor(n*.65),Math.floor(n*.825),n];
 if(bounds.some((b,i)=>i&&b<=bounds[i-1]))throw Error('INVALID_FOLDS');
 return bounds.slice(0,-1).map((from,i)=>({id:'F'+(i+1),from,to:bounds[i+1]}));
}
export function replaySequential({rows,signals,folds,spec,scenario,maxHold=16}){
 if(!Array.isArray(rows)||!Array.isArray(signals)||signals.length!==rows.length||!Array.isArray(folds)||!folds.length||!finite(scenario?.equity)||scenario.equity<=0||!Number.isInteger(maxHold)||maxHold<1)throw Error('INVALID_REPLAY_INPUT');
 if(rows.some((r,i)=>!finite(r.ts)||(i&&r.ts<=rows[i-1].ts)))throw Error('UNORDERED_BARS');
 if(folds.some((f,i)=>!Number.isInteger(f.from)||!Number.isInteger(f.to)||f.from<0||f.to>rows.length||f.from>=f.to||(i&&f.from<folds[i-1].to)))throw Error('INVALID_FOLDS');
 const overall=stats(),results=[],curve=[{index:folds[0].from-1,equity:scenario.equity}];
 let equity=scenario.equity,peak=equity,streak=0,lastExit=-1;
 const tally=(s,x,regime)=>{
  s.closed++;s.wins+=+(x.netCNY>0);s.losses+=+(x.netCNY<0);s.flat+=+(x.netCNY===0);s.netCNY+=x.netCNY;s.netR+=x.netR;s.grossProfit+=Math.max(0,x.netCNY);s.grossLoss+=Math.max(0,-x.netCNY);s.budgetBreaches+=+x.lossExceedsBudget;s.ambiguous+=+x.ambiguous;inc(s.exits,x.reason);
  const z=s.regimes[regime]??={closed:0,netR:0,netCNY:0,wins:0};z.closed++;z.netR+=x.netR;z.netCNY+=x.netCNY;z.wins+=+(x.netCNY>0);
 };
 for(const f of folds){
  const s=stats(),startEquity=equity;let foldPeak=equity,foldStreak=0;
  const reject=k=>{inc(s.rejections,k);inc(overall.rejections,k);};
  for(let i=f.from;i<f.to;i++){
   // A signal can be considered only at or after the previous position has closed.
   if(i<lastExit)continue;
   s.decisions++;overall.decisions++;
   if(i+maxHold>=f.to){reject('FOLD_BOUNDARY');continue;}
   if(equity<=0){reject('EQUITY_DEPLETED');continue;}
   const sig=signals[i];
   if(!sig||sig.eligible!==true){reject(sig?.reason??'NO_CANDIDATE');continue;}
   if(sig.ts!==rows[i].ts){reject('SIGNAL_TIMESTAMP_MISMATCH');continue;}
   s.candidates++;overall.candidates++;
   const p=planRisk({direction:sig.direction,signal:rows[i],stop:sig.stop,obstacle:sig.obstacle,spec,scenario:{...scenario,equity},verified:sig.verified===true});
   if(p.status!=='PLANNED'){reject(p.reason);continue;}
   s.planned++;overall.planned++;
   const x=simulateRisk(p,rows.slice(i+1,i+1+maxHold));
   if(x.status!=='CLOSED'){reject(x.reason);continue;}
   if(!Number.isInteger(x.held)||x.held<1||x.held>maxHold||!finite(x.netCNY)||!finite(x.netR))throw Error('INVALID_SIMULATION_RESULT');
   lastExit=i+x.held;
   const regime=sig.regime??'UNKNOWN';
   tally(s,x,regime);tally(overall,x,regime);
   equity+=x.netCNY;peak=Math.max(peak,equity);foldPeak=Math.max(foldPeak,equity);
   streak=x.netCNY<0?streak+1:0;foldStreak=x.netCNY<0?foldStreak+1:0;
   overall.maxLossStreak=Math.max(overall.maxLossStreak,streak);s.maxLossStreak=Math.max(s.maxLossStreak,foldStreak);
   overall.maxDrawdownCNY=Math.max(overall.maxDrawdownCNY,peak-equity);
   overall.maxDrawdownPct=Math.max(overall.maxDrawdownPct,(peak-equity)/peak);
   s.maxDrawdownCNY=Math.max(s.maxDrawdownCNY,foldPeak-equity);
   s.maxDrawdownPct=Math.max(s.maxDrawdownPct,foldPeak>0?(foldPeak-equity)/foldPeak:0);
   curve.push({index:lastExit,equity});
  }
  results.push({id:f.id,from:f.from,to:f.to,startEquity,endEquity:equity,...finish(s)});
 }
 // Keep a bounded derived curve; full-resolution metrics are computed before sampling.
 const step=Math.max(1,Math.ceil(curve.length/100));
 const equityCurve=curve.filter((x,i)=>i%step===0||i===curve.length-1);
 return {startEquity:scenario.equity,endEquity:equity,returnPct:equity/scenario.equity-1,...finish(overall),folds:results,equityCurve,researchOnly:true,formalSignalsEnabled:false,drawdownBasis:'REALIZED_EQUITY_ONLY'};
}
