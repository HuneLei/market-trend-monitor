// Existing sanitized report replay. No raw history and no market requests.
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
const root=process.argv[2],symbols=['SH2701','I2705','AU2702'];
if(!root)throw Error('REPORT_DIR_REQUIRED');
const total={reports:0,periods:0,referenceDays:0,referenceBars:0,aggregation:0,endOverlap:0,endExact:0,endClose:0,startOverlap:0,startExact:0,startClose:0,excludedAtCheckpoint:0,actualLegacyMismatch:0,sameTargetClose:0,sameTargetOHLC:0,sourceIntervalUnverified:0};
for(const symbol of symbols){
 const r=JSON.parse(fs.readFileSync(path.join(root,symbol+'.json'),'utf8'));
 assert.equal(r.version,'V5.2-stage2-timing-diagnostic');assert.equal(r.symbol,symbol);assert.equal(r.collectorInvocations,1);assert.equal(r.diagnosticOnly,true);assert.equal(r.i2705Hold,symbol==='I2705');assert.equal(r.cfCandidateUntouched,true);
 for(const k of ['formalSignalsEnabled','eligibleForPromotion','rawHistoryExport','independentExchangeVerified','calendarVerified','sessionVerified'])assert.equal(r[k],false);
 assert.equal(r.reference.scopeStart,'2026-01-01');assert.equal(r.reference.scopeEnd,'2026-12-14');assert.equal(r.reference.calendarDays,348);assert.equal(r.reference.referenceTradingDays,229);assert.deepEqual(r.reference.calendarMissing,[]);assert.deepEqual(r.reference.calendarMismatch,[]);assert.equal(r.reference.daySessionMatch,true);assert.equal(r.reference.nightSessionMatch,true);
 total.referenceDays+=r.reference.calendarDays;
 for(const b of r.reference.observedBuckets){assert.equal(b.outsideOrWrongEnd,0);assert.equal(b.missingReferenceBuckets,0);total.referenceBars+=b.observed;}
 assert.deepEqual(r.periods.map(p=>p.period),[15,30,60]);
 for(const p of r.periods){
  const t=p.timing;assert.equal(p.collectorStatus,'OK');assert.equal(p.lastEnd,'2026-12-14 15:00:00');assert.equal(p.missing,0);assert.equal(p.aggregation.latest,'MATCH');assert.equal(p.aggregation.comparable,p.aggregation.matched);assert.equal(p.aggregation.mismatch,0);assert.equal(p.aggregation.incomplete,0);total.aggregation+=p.aggregation.comparable;
  assert.equal(p.diagnosticStatus,'NO_RELEASE_CHANGE');assert.equal(p.formalSignalsEnabled,false);
  assert.equal(t.primaryLast,'2026-12-14 15:00:00');assert.equal(t.normalizedLastBeforeFilter,'2026-12-14 15:00:00');assert.equal(t.targetPrimaryPresent,true);assert.equal(t.targetSecondaryPresent,true);assert.equal(t.retrospectiveCheckpointOnly,true);assert.equal(t.targetExcludedAtCheckpoint,p.period>15);
  for(const [prefix,key] of [['end','endLabelEvidence'],['start','startLabelEvidence']])for(const [suffix,field] of [['Overlap','overlap'],['Exact','exact'],['Close','close']]){assert.ok(Number.isSafeInteger(t[key][field])&&t[key][field]>=0&&t[key][field]<=100);total[prefix+suffix]+=t[key][field];}
  total.excludedAtCheckpoint+=Number(t.targetExcludedAtCheckpoint);total.actualLegacyMismatch+=Number(!p.originalLatestSameTime);total.sameTargetClose+=Number(t.targetSameTimeFieldMatches.close);total.sameTargetOHLC+=Number(Object.values(t.targetSameTimeFieldMatches).every(Boolean));
  // Summaries contain no independently proven source trading-minute interval. Never synthesize it.
  total.sourceIntervalUnverified++;total.periods++;
 }total.reports++;
}
assert.deepEqual(total,{reports:3,periods:9,referenceDays:1044,referenceBars:9180,aggregation:2912,endOverlap:650,endExact:190,endClose:438,startOverlap:492,startExact:0,startClose:47,excludedAtCheckpoint:6,actualLegacyMismatch:3,sameTargetClose:9,sameTargetOHLC:2,sourceIntervalUnverified:9});
console.log('V52_TIME_CANDIDATE_EVIDENCE_BEGIN');console.log(JSON.stringify({version:'V5.2-time-candidate-offline',sourceRun:49238819080,...total,marketRequests:0,realDataAcceptance:false,sourceIntervalVerified:false,formalSignalsEnabled:false,eligibleForPromotion:false,rawHistoryExport:false,releaseChanged:false,i2705Hold:true,cfCandidateUntouched:true}));console.log('V52_TIME_CANDIDATE_EVIDENCE_END');
