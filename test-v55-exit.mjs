import assert from 'node:assert/strict';
import {runExitCase,EXITS,exitGateAudit} from './v55-exit.mjs';
import {runStopCase} from './v55-stop.mjs';
const models=['H2_L2_CONFIRMED','BREAKOUT_RETEST_CONFIRMED','TREND_PULLBACK_CANDIDATE'],stops=['STRUCTURE_REFERENCE','SIGNAL_BAR','ATR_2','STRUCTURE_ATR_1'],modes=['NEXT_OPEN','STOP','LIMIT'],scenarios=['BASE_ASSUMPTION','STRESS_ASSUMPTION'];
let combinations=0,checks=0;const outcomes={},byModel={},scope=exitGateAudit();
for(const x of scope)for(const [k,v] of Object.entries(x))if(!['direction','scenario'].includes(k))assert.equal(v,true,k+JSON.stringify(x));
function check(x,status,reason,tag){
 assert.equal(x.status,status,tag+' '+JSON.stringify(x));assert.equal(x.reason,reason,tag+' '+JSON.stringify(x));assert.equal(x.formalSignalsEnabled,false);assert.equal(x.realPlanEnabled,false);checks++;outcomes[reason]=(outcomes[reason]??0)+1;
 if(x.entryQuantity!==undefined){assert.equal(x.closedQuantity+x.remainingQuantity,x.entryQuantity);assert.equal(x.initialRisk,x.initialRiskPerLot*x.entryQuantity);assert.ok(x.plannedNetR>=2-1e-9);if(status==='CLOSED'){assert.equal(x.remainingQuantity,0);assert.equal(x.openingFee,x.closingFees);assert.equal(x.realizedNet,x.grossRealized-x.totalFeesPaid);assert.ok(Math.abs(x.netR-x.realizedNet/x.initialRisk)<1e-9);}else assert.equal(x.netR,null);}
}
for(const m of models)for(const d of [1,-1])for(const s of scenarios)for(const stop of stops)for(const mode of modes)for(const exit of EXITS){
 combinations++;const fn=(name,opts)=>runExitCase(m,d,s,stop,mode,exit,name,opts),tag=[m,d,s,stop,mode,exit].join(':');byModel[exit]=(byModel[exit]??0)+1;
 const loss=fn('stop');check(loss,'CLOSED','STOP',tag);assert.ok(Math.abs(loss.netR+1)<1e-9);
 const target=fn('target');check(target,'CLOSED','TARGET',tag);assert.ok(target.netR>=(exit==='FIXED_3R'?3:2)-1e-9);assert.equal(target.initialRisk,loss.initialRisk);
 if(exit==='SCALE_1_3'){assert.equal(target.exitExecutions,2);assert.ok(target.entryQuantity>=2);}
 const both=fn('both');check(both,'CLOSED','BOTH_STOP_FIRST',tag);assert.equal(both.netR,-1);
 const lock=fn('lockedPrefix');check(lock,'OPEN_UNRESOLVED','PREFIX_END',tag);assert.equal(lock.closedQuantity,0);assert.equal(lock.unknownBars,1);
 const recover=fn('lockedRecovery');check(recover,'CLOSED','RECOVERY_LIQUIDATION',tag);assert.ok(recover.netR< -1);assert.equal(recover.unknownBars,1);
 check(fn('pending'),'PENDING','PREFIX_END',tag);
 const widen=fn('widen');check(widen,'CLOSED','STOP',tag);assert.equal(widen.widenRejected,1);assert.equal(widen.initialRisk,loss.initialRisk);assert.equal(widen.netR,loss.netR);
 assert.deepEqual(fn('stop',{alterSuffix:true}),loss,tag);checks++;
 if(mode!=='NEXT_OPEN')check(fn('intrabarTarget'),'INDETERMINATE','ENTRY_TARGET_ORDER_UNKNOWN',tag);
 if(exit==='FIXED_2R'){
  const base=runStopCase(m,d,s,stop,mode,'sameStop');assert.equal(base.netR,loss.netR);assert.equal(base.initialRiskPerLot,loss.initialRiskPerLot);checks++;
  const partial=fn('partialEntry');check(partial,'CLOSED','TARGET',tag);assert.equal(partial.entryQuantity,1);assert.ok(partial.plannedQuantity>=1);
  const timeout=fn('time');check(timeout,'CLOSED','TIME_EXIT',tag);assert.equal(timeout.held,16);
  const outside=fn('timeOutside');check(outside,'INDETERMINATE','EXIT_OUTSIDE_BAR',tag);assert.equal(outside.held,16);assert.ok(outside.remainingQuantity>0);
 }
 if(exit==='SCALE_1_3'){
  const partial=fn('partialTarget',{prefix:3});check(partial,'OPEN_UNRESOLVED','PREFIX_END',tag);assert.equal(partial.closedQuantity,1);assert.ok(partial.remainingQuantity>0);
  const closed=fn('partialTarget');check(closed,'CLOSED','TARGET',tag);assert.equal(closed.netR,target.netR);assert.ok(closed.exitExecutions>=2);
  const fallback=fn('partialEntry');check(fallback,'CLOSED','TARGET',tag);assert.equal(fallback.scaleFallback,true);assert.equal(fallback.entryQuantity,1);
  const stopped=fn('partialStop');check(stopped,'CLOSED','RECOVERY_LIQUIDATION',tag);assert.equal(stopped.exitExecutions,2);assert.ok(stopped.netR< -1);
 }
 if(exit==='BREAK_EVEN'){
  const early=fn('be',{prefix:4});check(early,'OPEN_UNRESOLVED','PREFIX_END',tag);assert.equal(early.stopUpdates,0);assert.ok(early.delayedUpdates>=1);
  const be=fn('be');check(be,'CLOSED','STOP',tag);assert.equal(be.stopUpdates,1);assert.equal(be.initialRisk,loss.initialRisk);assert.ok(Math.abs(be.netR)<1e-9);
 }
 if(exit==='TRAILING_STRUCTURE'){
  const early=fn('trail',{prefix:8});check(early,'OPEN_UNRESOLVED','PREFIX_END',tag);assert.equal(early.stopUpdates,0);assert.ok(early.delayedUpdates>=1);
  const trail=fn('trail');check(trail,'CLOSED','STOP',tag);assert.equal(trail.stopUpdates,1);assert.equal(trail.initialRisk,loss.initialRisk);assert.ok(trail.netR> -1);
 }
 if(exit==='EXHAUSTION_EXIT'){
  const early=fn('exhaust',{prefix:5});check(early,'OPEN_UNRESOLVED','PREFIX_END',tag);assert.equal(early.lifePhase,'EXHAUSTION_RISK');
  const x=fn('exhaust');check(x,'CLOSED','EXHAUSTION_EXIT',tag);assert.equal(x.held,5);assert.equal(x.initialRisk,loss.initialRisk);
 }
}
for(const name of ['I2705','CF2705','EG2701','BAD'])assert.equal(runExitCase(name,1,scenarios[0],stops[0],modes[0],EXITS[0],'target').reason,'FIXTURE_SCOPE');
console.log('V55_STAGE4_BEGIN');console.log(JSON.stringify({version:'V5.5-stage4-candidate',combinations,checks,outcomes,byModel,independentGateChecks:scope,scopeNegative:4,syntheticOnly:true,realPlanEnabled:false,formalSignalsEnabled:false,eligibleForPromotion:false,realChartEnabled:false,actualExecutionVerified:false,marketRequests:0}));console.log('V55_STAGE4_END');
