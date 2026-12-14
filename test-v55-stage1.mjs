import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fixture,validateFrame,scope,referenceLab,auditPublicReport} from './v55-stage1.mjs';
const positiveCases=[];for(const d of [1,-1])for(const s of ['BASE_ASSUMPTION','STRESS_ASSUMPTION']){const f=fixture(d,s);assert.equal(validateFrame(f).status,'SYNTHETIC_SCHEMA_ACCEPTED');positiveCases.push(d+':'+s);}
const negative=[
 ['real-source',f=>f.source='TQSDK'],['real-contract',f=>f.symbol='EG2701'],['market',f=>f.market='FUTURES'],['snapshot',f=>f.higher.snapshotId='OTHER'],['period',f=>f.higher.period=30],
 ['formal',f=>f.formalSignalsEnabled=true],['promotion',f=>f.eligibleForPromotion=true],['raw',f=>f.publicHistoryExport=true],['chart',f=>f.realChartEnabled=true],['real-plan',f=>f.realPlanEnabled=true],['missing-flag',f=>delete f.publicChartExport],
 ['open-bar',f=>f.asOf=f.base.bar.ts+89999],['future-higher',f=>{f.higher.bar.ts+=3600000;f.higher.bar.endTs+=3600000;f.higher.bar.startTs+=3600000;}],
 ['wrong-ohlc',f=>f.base.bar.high=90],['wrong-start',f=>f.base.bar.startTs-=60000],['direction',f=>f.higher.direction=-1],['range',f=>f.base.state='RANGE'],['wrong-state',f=>f.base.state='BEAR_CHANNEL'],
 ['insufficient',f=>f.base.count=399],['missing',f=>f.higher.missingCount=1],['aggregation',f=>f.base.aggregation.matched=99],['incomplete',f=>f.base.aggregation.incomplete=1],['causal',f=>f.base.causality.passed=false],['duplicate',f=>f.higher.causality.duplicateConfirmations=1],['prefix',f=>f.higher.causality.prefixPass=false],['snapshot-count',f=>f.base.causality.fullSnapshots=1],
 ['exhaustion',f=>f.base.lifecycle.phase='EXHAUSTION_RISK'],['higher-lifecycle',f=>f.higher.lifecycle.observedTs-=1],['candidate',f=>f.event.status='CANDIDATE'],['future-event',f=>f.event.observedTs+=1],['origin',f=>f.event.originIndex=480],['origin-time',f=>f.event.originTs-=1],['event-direction',f=>f.event.type='L2'],['other-event',f=>f.event.symbol='EG2701'],
 ['score',f=>f.score.value=79],['probability',f=>f.score.scoreIsProbability=true],['blocker',f=>f.score.blockers=['NO_CLOSED_TRIGGER']],['score-unverified',f=>f.score.researchEligible=false],
 ['tick',f=>f.base.bar.close=100.2],['spec',f=>f.spec.multiplier=0],['scenario',f=>f.scenarioId='LIVE'],['stop',f=>f.structure.stop=101],['obstacle',f=>f.structure.obstacle=99],['anchor-time',f=>f.structure.observedTs+=1],['anchor-origin',f=>f.structure.originIndex=480],['anchor-evidence',f=>f.event.invalidation=94]
];
for(const [name,mutate] of negative){const f=fixture();mutate(f);assert.equal(validateFrame(f).status,'BLOCKED',name);}
const scopes=[['I2705',[15,60],'I2705_EXISTING_HOLD'],['CF2705',[15,60],'CF2705_60_EXISTING_LIMITED_CANDIDATE'],['EG2701',[15,60],'REAL_PLAN_DISABLED_STAGE1'],['FU2701',[15,60],'OUTSIDE_V52_SCOPE'],['EG2701',[15],'STAGE1_STANDARD_PAIR_ONLY'],['EG2701',[15,15],'IDENTITY_GATE'],['SH600519',[15,60],'OUTSIDE_V52_SCOPE']];
for(const [s,p,reason] of scopes)assert.equal(scope(s,p).reason,reason);
const lab=referenceLab(),expected={target:'TARGET',stop:'STOP',both:'BOTH_STOP_FIRST',gap:'STOP_GAP',entryGap:'ENTRY_GAP_LIMIT',timeout:'TIMEOUT'};
assert.equal(lab.scenarios.length,24);
for(const x of lab.scenarios){assert.equal(x.reason,expected[x.case],JSON.stringify(x));assert.equal(x.budgetRespected,true);if(x.case==='target')assert.ok(x.positiveTarget);if(x.case==='both')assert.ok(x.ambiguous);if(x.case==='gap')assert.ok(x.stressBreach);}
assert.ok(Object.values(lab.replayChecks).every(Boolean));
assert.ok(!JSON.stringify(lab).includes('"entry":')&&!JSON.stringify(lab).includes('"lots":'));
const file=process.argv[2];if(!file)throw Error('PINNED_REPORT_REQUIRED');const actual=JSON.parse(fs.readFileSync(file,'utf8'));
const before=JSON.stringify(actual),audit=auditPublicReport(actual);
assert.equal(audit.symbol,'EG2701');assert.equal(audit.sourceScore,55);assert.equal(audit.sourceRiskGate,'BLOCKED');assert.equal(audit.reason,'PUBLIC_REPORT_HAS_NO_AUTHORIZED_EXECUTION_ANCHORS');assert.equal(audit.realPlanEnabled,false);assert.equal(audit.periods.length,2);assert.ok(audit.periods.every(x=>x.advancedAvailable));assert.equal(JSON.stringify(actual),before);
const bad=structuredClone(actual);bad.formalSignalsEnabled=true;assert.equal(auditPublicReport(bad).reason,'PUBLIC_REPORT_REJECTED');
const report={version:'V5.5-stage1-acceptance-candidate',schemaPositive:positiveCases.length,schemaNegative:negative.length,scopeCases:scopes.length,referenceCases:lab.scenarios.length,replayChecks:lab.replayChecks,publicReportAudit:audit,syntheticOnly:true,realPlanEnabled:false,formalSignalsEnabled:false,eligibleForPromotion:false,realChartEnabled:false,marketRequests:0};
console.log('V55_STAGE1_BEGIN');console.log(JSON.stringify(report));console.log('V55_STAGE1_END');
