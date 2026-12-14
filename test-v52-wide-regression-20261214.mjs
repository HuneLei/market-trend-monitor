import fs from 'node:fs';import assert from 'node:assert/strict';import {COHORT,periods,oldEnd,fresh,candidateEvidence,buildEntry,project,summarize} from './v52-wide-regression-20261214.mjs';
assert.equal(COHORT.length,12);assert.equal(COHORT.flatMap(periods).length,40);assert.throws(()=>periods('BAD'));
assert.equal(oldEnd('AU2702'),'2026-12-12 02:30:00');assert.equal(oldEnd('NI2702'),'2026-12-12 01:00:00');
const end='2026-12-14 15:00:00',data={status:'OK',lastEnd:end,latestExpectedEnd:end},snapshot='2026-12-14 15:02:00';
assert.equal(fresh('RU2705',data,snapshot),true);
for(const d of [{...data,status:'FAILED'},{...data,lastEnd:'2026-12-11 23:00:00'},{...data,latestExpectedEnd:'2026-12-14 15:05:00'},{}])assert.equal(fresh('RU2705',d,snapshot),false);
assert.equal(fresh('RU2705',data,'2026-12-14 15:01:29'),false);
assert.equal(fresh('RU2705',data,'2026-12-14 14:59:59'),false);
const e=[1,5,15,30,60].map(period=>({period,baselineStatus:'OK',baselineError:null,decision:'BASELINE_UNCHANGED',attempted:false,isolated:0}));
assert.equal(candidateEvidence('CF2705',{v52CandidateEvidence:e}).decision,'BASELINE_UNCHANGED');
assert.throws(()=>candidateEvidence('RU2705',{v52CandidateEvidence:e}));assert.throws(()=>candidateEvidence('CF2705',{}));
const bad=e.map(x=>({...x}));bad[1].attempted=true;assert.throws(()=>candidateEvidence('CF2705',{v52CandidateEvidence:bad}));
const repaired=e.map(x=>({...x}));Object.assign(repaired[4],{baselineStatus:'FAILED',baselineError:'SESSION_BUCKET_MISMATCH',decision:'PREFIX_ISOLATED_ORIGINAL_COLLECTOR_PASSED',attempted:true,isolated:41,observed:1024,retained:983,excludedMonth:'2017-05',candidateStatus:'OK'});
assert.equal(candidateEvidence('CF2705',{v52CandidateEvidence:repaired}).isolated,41);
for(const patch of [{excludedMonth:'2017-04'},{retained:399},{observed:1000},{baselineError:'OHLC_INVALID'}]){const a=repaired.map(x=>({...x}));Object.assign(a[4],patch);assert.throws(()=>candidateEvidence('CF2705',{v52CandidateEvidence:a}));}
const src=fs.readFileSync('analyze.mjs','utf8');
for(const s of COHORT){const entry=buildEntry(src,s);assert.equal(entry.includes("['v52_cf_history_candidate.py']"),s==='CF2705');assert.equal(entry.includes("['tq_collect.py']"),s!=='CF2705');assert.ok(!entry.includes("fs.mkdirSync('reports'"));assert.ok(entry.includes('project({symbol,query,results,reliability,tq,history'));}
assert.throws(()=>buildEntry('changed','CF2705'));
const blocked={status:'BLOCKED',formalSignalsEnabled:false};
const input=(symbol,stamp)=>{const ps=periods(symbol);return {symbol,query:{symbol,periods:ps,backtest:false,crossCheck:true},provider:'TQSDK',asOf:'2026-12-14T07:02:00.000Z',tq:{snapshotAt:stamp,periods:ps.map(period=>({period,...data,count:1024,missingCount:0,recentMissingCount:0,aggregation:{latest:'MATCH',comparable:20,matched:20,mismatch:0,incomplete:0}}))},results:ps.map(period=>({period,status:'PROVISIONAL'})),reliability:ps.map(period=>({period,primary:'TQSDK',grade:'C_TQ_PRIMARY'})),history:Object.fromEntries(ps.map(p=>[p,[{privateMarker:'NEVER_EXPORT'}]]))};};
for(const [symbol,stamp] of [['I2705',snapshot],['RU2705','2026-12-14 14:59:59']]){
 const out=project(input(symbol,stamp),g=>{assert.ok(g.results.every(r=>r.status==='FAILED'));assert.equal(Object.keys(g.history).length,0);return {version:'V5.1-wide-shadow',symbol,periods:g.results.map(r=>({period:r.period,shadowStatus:'BLOCKED',reason:'V41_DATA_GATE',formalSignalsEnabled:false})),contextComparisons:{allPeriods:blocked,standard15M60M:blocked},formalSignalsEnabled:false,eligibleForPromotion:false};});
 assert.ok(out.periods.every(p=>p.pass===false&&p.reason===(symbol==='I2705'?'I2705_EXISTING_HOLD':'NEW_CLOSED_BAR_UNVERIFIED')));assert.ok(!JSON.stringify(out).includes('NEVER_EXPORT'));
 const summary=summarize([out]);assert.equal(summary.complete,false);assert.equal(summary.researchRegressionConditionsMet,false);
}
assert.equal(summarize([]).researchRegressionConditionsMet,false);console.log('V52_FRESH_OFFLINE_GATES passed');
