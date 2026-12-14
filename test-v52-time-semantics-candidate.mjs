import assert from 'node:assert/strict';
import {windowHypotheses,compareIntervals,diagnoseWindows,diagnoseLabels,evaluateCandidate,SAFETY} from './v52-time-semantics-candidate.mjs';
const t=s=>Date.parse('2026-12-14T'+s+':00+08:00'),M=60000,d='2026-12-14';
const sessions=[['09:00','10:15'],['10:30','11:30'],['13:30','15:00']].map(([a,b])=>({start:t(a),end:t(b),tradingDate:d}));
const models=windowHypotheses(sessions,60),w=models.CLOCK_FLOOR.find(w=>w.end===t('15:00'));
assert.equal(w.bucketStart,t('14:00'));assert.equal(w.minutes.length,60);
assert.equal(models.CLOCK_FLOOR.find(w=>w.bucketStart===t('10:00')).minutes.length,45);
assert.equal(models.CLOCK_FLOOR.find(w=>w.bucketStart===t('13:00')).minutes.length,30);
const alternative=models.SEGMENT_ANCHOR.find(w=>w.end===t('15:00'));assert.equal(alternative.minutes.length,30);
assert.equal(compareIntervals(w.minutes,alternative.minutes).sameInterval,false);
assert.equal(compareIntervals(w.minutes,w.minutes).sameInterval,true);
assert.equal(compareIntervals(w.minutes,w.minutes.map(m=>m-M)).sameInterval,false);
assert.equal(compareIntervals(w.minutes,[w.minutes[0],w.minutes[0]]).sameInterval,false);
assert.equal(compareIntervals(w.minutes,null).sameInterval,false);
const hypotheses=diagnoseWindows({sessions,period:60,primaryStart:t('14:00'),primaryEnd:t('15:00'),secondaryLabel:t('15:00')});
assert.equal(hypotheses.hypotheses[0].coverage.sameInterval,true);assert.equal(hypotheses.hypotheses[1].coverage.sameInterval,false);assert.equal(hypotheses.sourceIntervalVerified,false);
assert.throws(()=>windowHypotheses([...sessions,sessions[0]],60));assert.throws(()=>windowHypotheses(sessions,5));
const night=[{start:Date.parse('2026-12-11T21:00:00+08:00'),end:Date.parse('2026-12-12T02:30:00+08:00'),tradingDate:d},...sessions];
const gold=windowHypotheses(night,60);assert.equal(gold.CLOCK_FLOOR.find(w=>w.end===Date.parse('2026-12-12T02:30:00+08:00')).minutes.length,30);
const primary={startTs:t('14:00'),ts:t('15:00'),open:100,high:104,low:98,close:102},secondary={ts:primary.ts,open:100,high:104,low:98,close:102};
const g={collectorStatus:'OK',sourceStatus:'PROVISIONAL',grade:'C_TQ_PRIMARY',identityVerified:true,closed:true,count:1024,missing:0,recentMissing:0,aggregation:{latest:'MATCH',comparable:162,matched:162,mismatch:0,incomplete:0},observedAt:t('15:02'),latestExpectedEnd:primary.ts};
const s={status:'CANDIDATE',quarantined:0,scaleAnomaly:false,observedAt:t('15:02')};
const proof={kind:'SYNTHETIC_FIXTURE',symbol:'SH2701',period:60,end:primary.ts,labelSemantics:'END',identityVerified:true,complete:true,sessionVersion:'fixture-v1',tradingDate:d,minutes:w.minutes};
const input={symbol:'SH2701',period:60,mode:'SYNTHETIC_FIXTURE',primary,secondary,sessions,sessionVersion:'fixture-v1',primaryGate:g,source:s,proof,asOf:t('15:20')};
const ok=evaluateCandidate(input);assert.equal(ok.status,'SYNTHETIC_SAME_INTERVAL_MATCH');
for(const [key,val] of Object.entries(SAFETY))assert.equal(ok[key],val);
assert.equal(ok.realDataAcceptance,false);assert.equal(ok.sourceIntervalVerified,false);
const cases=[
 ['I2705_EXISTING_HOLD',{symbol:'I2705'}],['OUTSIDE_CANDIDATE_SCOPE',{symbol:'CF2705'}],['OUTSIDE_CANDIDATE_SCOPE',{period:15}],
 ['ORIGINAL_GATE_BLOCKED',{primaryGate:{...g,sourceStatus:'SOURCE_CONFLICT'}}],['ORIGINAL_GATE_BLOCKED',{primaryGate:{...g,grade:'D_SOURCE_CONFLICT'}}],['ORIGINAL_GATE_BLOCKED',{primaryGate:{...g,count:399}}],['ORIGINAL_GATE_BLOCKED',{primaryGate:{...g,missing:1}}],['ORIGINAL_GATE_BLOCKED',{primaryGate:{...g,recentMissing:1}}],['ORIGINAL_GATE_BLOCKED',{primaryGate:{...g,identityVerified:false}}],['ORIGINAL_GATE_BLOCKED',{primaryGate:{...g,closed:false}}],['ORIGINAL_GATE_BLOCKED',{primaryGate:{...g,aggregation:{...g.aggregation,mismatch:1}}}],['ORIGINAL_GATE_BLOCKED',{primaryGate:{...g,aggregation:{...g.aggregation,incomplete:1}}}],['ORIGINAL_GATE_BLOCKED',{primaryGate:{...g,aggregation:{...g.aggregation,comparable:9,matched:9}}}],
 ['INVALID_CANDLE',{secondary:{...secondary,low:105}}],['INVALID_CANDLE',{secondary:{...secondary,ts:primary.ts+1}}],
 ['CLOSURE_OR_FRESHNESS_UNVERIFIED',{asOf:t('15:01')}],['CLOSURE_OR_FRESHNESS_UNVERIFIED',{source:{...s,observedAt:primary.ts+89999}}],['CLOSURE_OR_FRESHNESS_UNVERIFIED',{source:{...s,observedAt:t('15:21')}}],['CLOSURE_OR_FRESHNESS_UNVERIFIED',{primaryGate:{...g,observedAt:t('15:00')}}],['CLOSURE_OR_FRESHNESS_UNVERIFIED',{primaryGate:{...g,latestExpectedEnd:t('14:00')}}],
 ['SECONDARY_ORIGINAL_STATUS_UNVERIFIED',{source:{...s,status:'UNAVAILABLE'}}],['SECONDARY_ORIGINAL_STATUS_UNVERIFIED',{source:{...s,quarantined:1}}],['SECONDARY_ORIGINAL_STATUS_UNVERIFIED',{source:{...s,scaleAnomaly:true}}],
 ['END_LABEL_NOT_EQUAL',{secondary:{...secondary,ts:t('14:45')}}],['REAL_SOURCE_INTERVAL_UNVERIFIED',{mode:'REAL'}],['REAL_SOURCE_INTERVAL_UNVERIFIED',{proof:undefined}],['FIXTURE_PROOF_INVALID',{proof:{...proof,labelSemantics:'START'}}],['FIXTURE_PROOF_INVALID',{proof:{...proof,symbol:'AU2702'}}],['FIXTURE_PROOF_INVALID',{proof:{...proof,period:30}}],['FIXTURE_PROOF_INVALID',{proof:{...proof,identityVerified:false}}],['FIXTURE_PROOF_INVALID',{proof:{...proof,complete:false}}],['FIXTURE_PROOF_INVALID',{proof:{...proof,sessionVersion:'other'}}],
 ['REFERENCE_WINDOW_UNVERIFIED',{proof:{...proof,tradingDate:'2026-12-15'}}],['INVALID_SESSION_REFERENCE',{sessions:[]}],['DIFFERENT_TRADING_INTERVAL',{proof:{...proof,minutes:alternative.minutes}}],['DIFFERENT_TRADING_INTERVAL',{proof:{...proof,minutes:w.minutes.map(m=>m-M)}}],['DIFFERENT_TRADING_INTERVAL',{proof:{...proof,minutes:[...w.minutes.slice(0,-1)]}}],
 ['SAME_INTERVAL_CLOSE_CONFLICT',{secondary:{...secondary,close:101}}],['SAME_INTERVAL_OHLC_CONFLICT',{secondary:{...secondary,open:101}}]
];
for(const [reason,patch] of cases){const r=evaluateCandidate({...input,...patch});assert.equal(r.status,'BLOCKED');assert.equal(r.reason,reason);for(const [k,v] of Object.entries(SAFETY))assert.equal(r[k],v);assert.equal(r.realDataAcceptance,false);}
const a=diagnoseLabels([primary],[secondary],60,t('15:20'));assert.equal(a.endLabelEvidence.exact,1);assert.equal(a.startLabelEvidence.exact,0);assert.equal(a.legacyExcludedSameLabel,true);assert.equal(a.sourceIntervalVerified,false);assert.equal(a.legacyLast,null);
assert.equal(diagnoseLabels([primary],[secondary],60,t('16:00')).legacyExcludedSameLabel,false);
assert.equal(diagnoseLabels([primary],[secondary,{...secondary,ts:t('21:00')}],60,t('15:20')).futureLabels,1);
assert.throws(()=>diagnoseLabels([primary],[secondary,secondary],60,t('15:20')));
assert.throws(()=>diagnoseLabels([{...primary,ts:t('21:00')}],[secondary],60,t('15:20')));
assert.equal(primary.ts,t('15:00'));assert.equal(secondary.ts,t('15:00'));
console.log('V52_TIME_CANDIDATE_TESTS passed; positive synthetic fixture=1; negative candidate fixtures='+cases.length+'; label, night, interval and safety assertions passed; no real eligibility');
