import assert from 'node:assert/strict';
import {runStopCase,riskAudit} from './v55-stop.mjs';
const models=['H2_L2_CONFIRMED','BREAKOUT_RETEST_CONFIRMED','TREND_PULLBACK_CANDIDATE'],stops=['STRUCTURE_REFERENCE','SIGNAL_BAR','ATR_2','STRUCTURE_ATR_1'],modes=['NEXT_OPEN','STOP','LIMIT'],scenarios=['BASE_ASSUMPTION','STRESS_ASSUMPTION'];
let combinations=0,checks=0;const outcomes={};const risk=riskAudit();
for(const x of risk)for(const [k,v] of Object.entries(x))if(!['direction','scenario'].includes(k))assert.equal(v,true,k+JSON.stringify(x));
function check(x,status,reason,tag){assert.equal(x.status,status,tag+' '+JSON.stringify(x));assert.equal(x.reason,reason,tag+' '+JSON.stringify(x));assert.equal(x.realPlanEnabled,false);assert.equal(x.formalSignalsEnabled,false);checks++;outcomes[x.reason]=(outcomes[x.reason]??0)+1;}
for(const m of models)for(const d of [1,-1])for(const s of scenarios)for(const stop of stops)for(const mode of modes){
 combinations++;const fn=(name,opts)=>runStopCase(m,d,s,stop,mode,name,opts),tag=[m,d,s,stop,mode].join(':');
 const loss=fn('sameStop');check(loss,'CLOSED','STOP',tag);assert.equal(loss.sameEntryBar,true);assert.equal(loss.entryAtOpen,true);assert.ok(Math.abs(loss.netR+1)<1e-9);assert.ok(loss.initialRiskPerLot>0);
 const both=fn('both');check(both,'CLOSED','BOTH_STOP_FIRST',tag);assert.equal(both.netR,-1);
 const gap=fn('gap');check(gap,'CLOSED','STOP_GAP',tag);assert.ok(gap.netR< -1);assert.ok(gap.lossExceedsBudget);
 const target=fn('target');check(target,'CLOSED','TARGET',tag);assert.ok(target.netR>=2);assert.equal(target.initialRiskPerLot,loss.initialRiskPerLot);
 const time=fn('time');check(time,'CLOSED','TIME_EXIT',tag);assert.equal(time.held,16);
 check(fn('budgetLost'),'BLOCKED','ENTRY_BUDGET_LOST',tag);
 check(fn('marginLost'),'BLOCKED','ENTRY_BUDGET_LOST',tag);
 check(fn('roomLost'),'BLOCKED','NET_ROOM_LOST',tag);
 check(fn('lockedExit'),'INDETERMINATE','EXIT_LIQUIDITY_UNKNOWN',tag);
 check(fn('entryGap'),'CANCELLED','OPEN_GAP_LIMIT',tag);
 check(fn('badTime'),'BLOCKED','FUTURE_SERIES_GATE',tag);
 check(fn('pending'),'PENDING','PREFIX_END',tag);
 check(fn('outsideExit'),'INDETERMINATE','MODELED_EXIT_OUTSIDE_BAR',tag);
 if(mode!=='NEXT_OPEN')check(fn('intrabarAmbiguous'),'INDETERMINATE','TRIGGER_INVALIDATION_ORDER_UNKNOWN',tag);
 const tight=fn('tighten');check(tight,'CLOSED','STOP',tag);assert.equal(tight.ratchetAccepted,true);assert.equal(tight.initialRiskPerLot,loss.initialRiskPerLot);assert.ok(tight.netR>loss.netR);
 const wide=fn('widen');check(wide,'CLOSED','STOP',tag);assert.equal(wide.ratchetRejected,true);assert.equal(wide.netR,loss.netR);assert.equal(wide.initialRiskPerLot,loss.initialRiskPerLot);
 assert.deepEqual(fn('sameStop',{alterSuffix:true}),loss);checks++;
 const pre=fn('gap',{prefix:2});check(pre,'OPEN_UNRESOLVED','PREFIX_END',tag);assert.equal(pre.initialRiskPerLot,loss.initialRiskPerLot);
}
for(const args of [['BAD',1,scenarios[0],stops[0],modes[0]],['I2705',1,scenarios[0],stops[0],modes[0]],['CF2705',1,scenarios[0],stops[0],modes[0]],[models[0],0,scenarios[0],stops[0],modes[0]],[models[0],1,'LIVE',stops[0],modes[0]],[models[0],1,scenarios[0],'BAD',modes[0]],[models[0],1,scenarios[0],stops[0],'BAD']])assert.equal(runStopCase(...args,'sameStop').reason,'FIXTURE_SCOPE');
console.log('V55_STAGE3_BEGIN');console.log(JSON.stringify({version:'V5.5-stage3-candidate',combinations,checks,outcomes,risk,scopeNegative:7,syntheticOnly:true,realPlanEnabled:false,formalSignalsEnabled:false,realChartEnabled:false,eligibleForPromotion:false,actualExecutionVerified:false,marketRequests:0}));console.log('V55_STAGE3_END');
