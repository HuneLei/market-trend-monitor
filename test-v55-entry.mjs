import assert from 'node:assert/strict';
import {runCase,validateEntry,diagnosticFixture,patternAudit} from './v55-entry.mjs';
const models=['H2_L2_CONFIRMED','BREAKOUT_RETEST_CONFIRMED','TREND_PULLBACK_CANDIDATE'],modes=['NEXT_OPEN','STOP','LIMIT'],scenarios=['BASE_ASSUMPTION','STRESS_ASSUMPTION'];
const patterns=patternAudit();for(const x of patterns)for(const k of ['confirmed','prefixInvariant','noPrematureConfirmation','originBefore'])assert.equal(x[k],true,JSON.stringify(x));
const negative=[
 ['candidate',x=>x.f.event.status='CANDIDATE'],['invalidated',x=>x.f.event.status='INVALIDATED'],['future',x=>x.f.event.observedTs+=1],['origin',x=>x.f.event.originIndex=480],['no-level',x=>delete x.f.event.level],['no-invalidation',x=>delete x.f.event.invalidation],['no-id',x=>delete x.f.event.id],['reason',x=>x.f.event.reason='UNKNOWN'],['score',x=>x.f.score.value=79],['blocker',x=>x.f.score.blockers=['NO_CLOSED_TRIGGER']],['life',x=>x.f.base.lifecycle.phase='EXHAUSTION_RISK'],['wrong-symbol',x=>x.f.symbol='I2705'],['CF',x=>x.f.symbol='CF2705'],['real',x=>x.f.realPlanEnabled=true],['chart',x=>x.f.realChartEnabled=true],['open',x=>x.f.asOf-=1],['wrong-direction',x=>x.f.higher.direction=-1],['prior-future',x=>x.channel.observedTs+=900000],['prior-phase',x=>x.channel.phase='DEVELOPING'],['prior-direction',x=>x.channel.priorClose=x.channel.previousClose],['prior-missing',x=>x.channel=null]
];for(const [n,mutate] of negative){const x=diagnosticFixture('TREND_PULLBACK_CANDIDATE');mutate(x);assert.equal(validateEntry(x.f,'TREND_PULLBACK_CANDIDATE',x.channel).status,'BLOCKED',n);}
const wrong=diagnosticFixture('H2_L2_CONFIRMED');assert.equal(validateEntry(wrong.f,'BREAKOUT_RETEST_CONFIRMED',wrong.channel).reason,'MODEL_EVENT_GATE');
let combinations=0,checks=0;const outcomes={};
function check(got,status,reason,tag){assert.equal(got.status,status,tag+' '+JSON.stringify(got));assert.equal(got.reason,reason,tag);assert.equal(got.realPlanEnabled,false);assert.equal(got.formalSignalsEnabled,false);checks++;outcomes[status]=(outcomes[status]??0)+1;}
for(const model of models)for(const d of [1,-1])for(const s of scenarios)for(const mode of modes){
 combinations++;const fn=(name,opts)=>runCase(model,d,s,mode,name,opts),tag=[model,d,s,mode].join(':');
 const f=fn('fill');check(f,'HYPOTHETICAL_FILL',mode==='NEXT_OPEN'?'OPEN_MODEL':'INTRABAR_MODEL',tag);assert.equal(f.fillIndex,481);assert.equal(f.activeBars,1);assert.equal(f.postFillRiskUnresolved,true);
 check(fn('fill',{prefix:1}),'PENDING','PREFIX_END',tag);assert.equal(fn('fill',{prefix:1}).activeBars,0);
 assert.deepEqual(fn('fill',{alterSuffix:true}),f,tag+' terminal prefix');checks++;
 check(fn('preInvalid'),'CANCELLED','PRE_ACTIVATION_INVALIDATION',tag);
 check(fn('invalidOpen'),'CANCELLED','STRUCTURE_INVALID_AT_OPEN',tag);
 check(fn('gap'),'CANCELLED','OPEN_GAP_LIMIT',tag);
 check(fn('locked'),'BLOCKED','LIQUIDITY_UNKNOWN_OR_LOCKED',tag);
 check(fn('badTime'),'BLOCKED','FUTURE_SERIES_GATE',tag);
 if(mode!=='NEXT_OPEN'){
  check(fn('pending'),'PENDING','PREFIX_END',tag);
  check(fn('expire'),'EXPIRED','NO_TRIGGER',tag);assert.equal(fn('expire').activeBars,3);
  check(fn('ambiguous'),'INDETERMINATE','TRIGGER_INVALIDATION_ORDER_UNKNOWN',tag);
 }
 if(mode==='LIMIT')check(fn('touch'),'EXPIRED','LIMIT_TOUCH_ONLY',tag);
 if(mode!=='LIMIT')check(fn('outside'),'INDETERMINATE','MODELED_FILL_OUTSIDE_BAR',tag);
}
assert.equal(runCase('BAD',1,scenarios[0],'STOP','fill').reason,'FIXTURE_SCOPE');
console.log('V55_STAGE2_BEGIN');console.log(JSON.stringify({version:'V5.5-stage2-candidate',patterns,negative:negative.length+1,combinations,checks,outcomes,syntheticOnly:true,marketRequests:0,formalSignalsEnabled:false,realPlanEnabled:false,realChartEnabled:false,eligibleForPromotion:false,actualExecutionVerified:false}));console.log('V55_STAGE2_END');
