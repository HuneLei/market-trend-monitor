// Frozen private functions are exposed ONLY within a test-only in-memory module.
// No existing source changes, external input, or market data.
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {shadowGate} from './price-action-v51-shadow.mjs';
import {inspectCausality} from './price-action-v51-wide.mjs';
import {SCENARIOS} from './price-action-v47.mjs';
const file=new URL('./v55-local-shadow.mjs',import.meta.url);
const source=fs.readFileSync(file,'utf8').replace(/from '\.\/([^']+)'/g,(_,p)=>"from '"+new URL(p,file).href+"'");
const original=await import('data:text/javascript;base64,'+Buffer.from(source+'\nexport {derive,project,engineeredPath,PATHS,FIXTURE};').toString('base64'));
assert.ok(SCENARIOS.every(s=>s.targetR===2));
const p=spawnSync('python',['-B','v55-local-e5.py','--synthetic-test-ipc'],{encoding:'utf8',timeout:60000,maxBuffer:8*1024*1024});
assert.equal(p.status,0,'SYNTHETIC_BRIDGE_FAILED');
const x=JSON.parse(p.stdout);
for(const period of [15,60]){
 const rows=x.periods[period],ag=x.aggregation[period];
 assert.equal(shadowGate({status:'PROVISIONAL',contractIdentityVerified:true,researchEndLabel:true,period,candleCount:rows.length,lastOHLC:rows.at(-1)},{primary:'TQSDK',providerPeriod:{count:rows.length,missingCount:0,aggregation:ag}},rows,original.FIXTURE.spec),null);
 assert.ok(inspectCausality(rows,period,'SYNTHETIC_A',.01).passed);
}
const f=original.derive({...original.FIXTURE,periods:x.periods}).out.at(-1);
const diag=original.project(f,original.FIXTURE);
assert.equal(diag.tradePlan,null);
assert.equal(diag.realShadowEnabled,false);
assert.equal(diag.syntheticGatePass,false); // flat event fixture must not become a signal
assert.ok(diag.score<80||diag.blockers.length>0);
const frozen=original.localAdapterLab();
assert.equal(frozen.runs.length,8);
assert.ok(frozen.runs.some(r=>r.diagnostic.syntheticGatePass));
assert.ok(frozen.runs.some(r=>!r.diagnostic.syntheticGatePass));
for(const {diagnostic:d} of frozen.runs){
 assert.equal(d.tradePlan,null);
 assert.equal(d.realShadowEnabled,false);
 if(d.syntheticGatePass){assert.ok(d.score>=80);assert.ok(d.grossRoomGate&&d.syntheticDualCostGate);}
}
console.log(JSON.stringify({status:'E5_SCORE_BRIDGE_PASS',eventPrefix:true,flatBlocked:true,
 originalPaths:frozen.runs.length,positiveControls:frozen.runs.filter(r=>r.diagnostic.syntheticGatePass).length,
 negativeControls:frozen.runs.filter(r=>!r.diagnostic.syntheticGatePass).length,marketRequests:0,realShadowEnabled:false}));
