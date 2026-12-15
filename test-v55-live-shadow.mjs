import assert from 'node:assert/strict';import fs from 'node:fs';import * as m from './v55-live-shadow.mjs';import {projectPublic} from './v52-report.mjs';
assert.deepEqual(Object.keys(m).sort(),['offlineLab','realPreflight']);
assert.throws(()=>m.offlineLab({source:'TQSDK',authorized:true}),/EXTERNAL_INPUT_FORBIDDEN/);
for(const input of [undefined,true,{authorization:true,licenseConfirmed:true,accountTier:'PRO',cloudAllowed:true},{symbol:'RU2705',realShadowEnabled:true},{symbol:'I2705'},{symbol:'CF2705',period:60}])assert.equal(m.realPreflight(input).status,'BLOCKED');
const r=m.offlineLab();assert.equal(r.runs.length,8);assert.equal(r.prefixChecks,8);assert.equal(r.gateChecks,16);assert.equal(r.negativeChecks.length,13);
const pos=r.runs.filter(x=>x.name==='RETEST_WITH_HISTORICAL_HEADROOM');assert.equal(pos.length,2);assert.ok(pos.every(x=>x.score===88&&x.syntheticGatePass&&x.syntheticDualCostGate));
const adv=r.runs.filter(x=>x.name==='RETEST_POST_CONFIRMATION_ADVERSE_CONTROL');assert.ok(adv.every(x=>x.score===88&&x.syntheticGatePass));
const near=r.runs.filter(x=>x.name==='RETEST_NEAR_OBSTACLE_CONTROL');assert.ok(near.every(x=>x.score===68&&!x.syntheticGatePass&&!x.grossRoomGate));
const second=r.runs.filter(x=>x.name==='SECOND_ATTEMPT_WITH_HISTORICAL_HEADROOM');assert.ok(second.every(x=>!x.syntheticGatePass));
const keys=new Set(['open','high','low','close','referenceStop','obstacle','entry','target','lots','qty','plannedRisk','plannedMargin','history','rows','prices','invalidations','spec','fee','netR','ledger','riskScenarios']);
function scan(x){if(!x||typeof x!=='object')return;for(const [k,v] of Object.entries(x)){assert.ok(!keys.has(k),'LEAK '+k);if(k==='tradePlan')assert.equal(v,null);scan(v);}}
scan(r);assert.ok(r.runs.every(x=>!x.realShadowEnabled&&!x.realPlanEnabled&&!x.formalSignalsEnabled&&!x.realChartEnabled&&x.tradePlan===null));
const archived=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));const report=projectPublic(archived);assert.equal(report.symbol,'EG2701');assert.deepEqual(report.periods.map(x=>x.period),[15,60]);assert.equal(report.contexts.standard.score,55);assert.equal(report.contexts.standard.risk,'封锁');
const historical={source:'FROZEN_V51_PUBLIC_SUMMARY',symbol:report.symbol,periods:report.periods.map(p=>({period:p.period,status:p.status,advancedAvailable:p.advancedAvailable})),priorV51Score:report.contexts.standard.score,v55Score:null,reason:'PUBLIC_REPORT_HAS_NO_AUTHORIZED_EXECUTION_ANCHORS',historicalOnly:true};
console.log('V55_LIVE_SHADOW_BEGIN');console.log(JSON.stringify({offline:r,historical}));console.log('V55_LIVE_SHADOW_END');
