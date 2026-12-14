import assert from 'node:assert/strict';import fs from 'node:fs';import {integrate,createSession} from './v52-integrated.mjs';
const file=process.argv[2];if(!file)throw Error('PINNED_REPORT_REQUIRED');const actual=JSON.parse(fs.readFileSync(file,'utf8')),copy=()=>structuredClone(actual);
const before=JSON.stringify(actual),ok=integrate(actual);assert.equal(ok.model.symbol,'EG2701');assert.equal(ok.model.contexts.standard.score,42);assert.equal(ok.model.contexts.standard.risk,'封锁');assert.ok(ok.model.periods.every(p=>p.advancedAvailable));assert.equal(ok.historicalOnly,true);assert.equal(ok.sourceAuthenticated,false);assert.equal(ok.realChartEnabled,false);assert.equal(JSON.stringify(actual),before);
const base=integrate(actual,{mode:'V41_ONLY'});assert.equal(base.view,'V41_ONLY');assert.ok(base.model.periods.every(p=>p.baseAvailable&&!p.advancedAvailable));assert.equal(base.model.contexts.standard.status,'BLOCKED');
const fallback=copy();fallback.version='4.1-research-safe';fallback.hybrid=null;fallback.integration.status='FALLBACK_V41_SAME_SNAPSHOT';assert.equal(integrate(fallback).view,'V41_ONLY');
const identify=(f,s)=>{f.query.symbol=s;f.hybrid.symbol=s;for(const b of f.results)b.symbol=s;return f;};
const iron=integrate(identify(copy(),'I2705'));assert.ok(iron.model.periods.every(p=>!p.baseAvailable&&p.reason==='I2705_EXISTING_HOLD'));assert.equal(iron.model.contexts.all.status,'BLOCKED');
const cf=integrate(identify(copy(),'CF2705'));assert.equal(cf.model.periods.find(p=>p.period===60).reason,'CF2705_CANDIDATE_NOT_AUTHORIZED_IN_PREVIEW');assert.equal(cf.model.contexts.standard.status,'BLOCKED');
const blockedCases=[
 f=>{f.results[0].status='SOURCE_CONFLICT';f.results[0].grade='D_SOURCE_CONFLICT';f.hybrid.periods[0].baseline.status='SOURCE_CONFLICT';f.hybrid.periods[0].baseline.grade='D_SOURCE_CONFLICT';},
 f=>{f.results[0].grade='D_SOURCE_CONFLICT';f.hybrid.periods[0].baseline.grade='D_SOURCE_CONFLICT';},
 f=>{f.results[0].candleCount=399;},
 f=>{f.results[0].aggregation.matched=1;},
 f=>{f.results[0].lastTime='2026-12-12 23:59:00';},
 f=>{f.hybrid.periods[0].causality.passed=false;},
 f=>{f.hybrid.periods[0].causality.duplicateConfirmations=1;},
 f=>{f.hybrid.periods[0].evidence.aggregation.incomplete=1;},
 f=>{f.hybrid.periods[0].evidence.missingCount=1;},
 f=>{f.hybrid.periods[0].evidence.primary='SINA';},
 f=>{f.hybrid.periods[0].advanced.historyCount=401;},
 f=>{f.hybrid.periods[0].baseline.lastTime='2026-12-11 21:00:00';}
];
for(const mutate of blockedCases){const f=copy();mutate(f);for(const mode of ['HYBRID','V41_ONLY']){const r=integrate(f,{mode});assert.equal(r.model.periods[0].baseAvailable,false);assert.equal(r.model.periods[0].events,undefined);assert.equal(r.model.periods[0].lastTime,undefined);assert.equal(r.model.contexts.all.status,'BLOCKED');assert.equal(r.model.contexts.standard.status,'BLOCKED');}}
const rejectCases=[
 f=>f.formalSignalsEnabled=true,f=>f.eligibleForPromotion=true,f=>f.integration.publicChartExport=true,f=>f.integration.publicHistoryExport=true,f=>f.integration.sameSnapshot=false,f=>f.integration.collectorInvocations=2,f=>f.hybrid.chartPolicy.status='PRIVATE_LOCAL_WRITTEN',f=>f.hybrid.formalSignalsEnabled=true,f=>f.results[0].productionEligible=true,f=>f.results[0].symbol='RU2705',f=>f.hybrid.symbol='RU2705',f=>f.query.periods=[15,15],f=>f.provider='SINA',f=>f.query.backtest=true,f=>f.version='5.2',f=>f.hybrid.contextComparisons.allPeriods.score.scoreIsProbability=true,f=>f.hybrid.contextComparisons.allPeriods.riskScenarios[0].formalSignalsEnabled=true,f=>identify(f,'XX2705'),f=>f.generatedAt='bad'
];for(const mutate of rejectCases){const f=copy();mutate(f);assert.throws(()=>integrate(f));assert.throws(()=>integrate(f,{mode:'V41_ONLY'}));}
const privacy=copy();privacy.results[0].lastOHLC={close:987654321};privacy.hybrid.periods[0].advanced.secret='LEAKME';privacy.rawHistory=[987654321];const projected=JSON.stringify(integrate(privacy));assert.ok(!projected.includes('987654321')&&!projected.includes('LEAKME'));
const session=createSession();let a=session.begin();session.finish(a,actual,'HYBRID');assert.ok(session.current());let b=session.begin();assert.equal(session.current(),null);assert.equal(session.finish(a,actual,'HYBRID'),null);session.finish(b,actual,'V41_ONLY');assert.equal(session.current().view,'V41_ONLY');session.clear();assert.equal(session.finish(b,actual,'HYBRID'),null);let c=session.begin();assert.throws(()=>session.finish(c,{},'HYBRID'));assert.equal(session.current(),null);
console.log('V52_INTEGRATION_TESTS '+JSON.stringify({actualReport:'EG2701',actualPeriods:2,baselineFallback:true,manualViewRollback:true,blockedCases:blockedCases.length,rejectCases:rejectCases.length,modesChecked:2,iHold:true,cf60Hold:true,privacy:true,sessionRace:true,marketRequests:0,realChartEnabled:false,formalSignalsEnabled:false,eligibleForPromotion:false}));
