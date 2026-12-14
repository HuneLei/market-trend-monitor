import assert from 'node:assert/strict';
import fs from 'node:fs';
import {researchLab} from './v55-stage6.mjs';
const x=researchLab({includeMatrix:true});
assert.equal(x.variants,252);assert.equal(x.combinations,504);assert.equal(x.independentRuns,1512);assert.equal(x.pairChecks,504);assert.equal(x.conservation,2016);assert.equal(x.opportunitiesPerPortfolio,96);assert.equal(x.folds,4);assert.equal(x.purgeBars,20);assert.equal(x.prefixInvariant,true);assert.equal(x.causalCheckpoint,true);assert.equal(x.changedSuffixBars,288);assert.equal(x.openingBatchReservation,true);assert.equal(x.matrix.length,504);assert.ok(x.matrix.every(r=>r.independent.length===3&&r.independent.every(q=>q.folds.length===4)));assert.equal(x.causality.prefixEqual,true);assert.equal(x.causality.baseBars,1920);assert.equal(x.causality.higherBars,480);assert.ok(x.causality.aligned>0&&x.causality.eventsChecked>0);assert.ok(x.diagnosticCounts.closed>0);assert.ok(x.diagnosticCounts.unresolved>0);assert.equal(x.realHistoryStatus,'BLOCKED_LICENSE_AND_EXECUTION_EVIDENCE');assert.equal(x.freshHoldoutStatus,'INSUFFICIENT_NOT_STARTED');for(const k of ['realPlanEnabled','formalSignalsEnabled','realChartEnabled','eligibleForPromotion','actualExecutionVerified'])assert.equal(x[k],false);
const {matrix,...summary}=x;
if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify({summary,matrix},null,2),{flag:'wx',mode:0o600});
console.log('V55_STAGE6_BEGIN');console.log(JSON.stringify(summary));console.log('V55_STAGE6_END');
