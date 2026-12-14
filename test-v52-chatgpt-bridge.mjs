import assert from 'node:assert/strict';import fs from 'node:fs';import {route,validateRequest,validateSource,project} from './v52-chatgpt-bridge.mjs';
const q=JSON.parse(fs.readFileSync('v52-display-query.json','utf8'));validateRequest(q);
assert.equal(route({symbol:'RU2705'}).display,'V52_RESTRICTED');assert.deepEqual(route({symbol:'RU2705'}).query.periods,[15,60]);
assert.equal(route({symbol:'RU2705',mode:'V51'}).query.engine,'HYBRID');assert.equal(route({symbol:'RU2705',mode:'V41'}).query.engine,'V41_ONLY');
assert.equal(route({symbol:'FU2701'}).reason,'OUTSIDE_V52_COHORT');assert.equal(route({symbol:'RU2705',analysis:'BACKTEST'}).reason,'LEGACY_BACKTEST_ONLY');
for(const mode of ['V52','V51','V41']){assert.equal(route({symbol:'I2705',mode}).query,null);assert.equal(route({symbol:'CF2705',periods:[60],mode}).query,null);assert.deepEqual(route({symbol:'CF2705',mode}).holdPeriods,[60]);}
for(const market of ['EQUITY','INDEX']){const r=route({market,symbol:'SH000001'});assert.equal(r.queryFile,'equity-query.json');assert.deepEqual(r.query.periods,[15,60,'D']);assert.equal(r.bridge,false);assert.throws(()=>route({market,symbol:'SH000001',analysis:'BACKTEST'}));}
for(const x of [{symbol:'BAD'},{symbol:'RU2713'},{symbol:'RU2705',periods:[15,15]},{symbol:'RU2705',periods:['D']},{symbol:'RU2705',mode:'UNKNOWN'}])assert.throws(()=>route(x));
const r={id:q.sourceRunId,run_attempt:q.sourceAttempt,head_sha:q.sourceSha,path:'.github/workflows/on-demand.yml',head_repository:{full_name:'HuneLei/market-trend-monitor'},status:'completed',conclusion:'success',created_at:'2026-12-14T07:02:05Z',updated_at:'2026-12-14T07:02:49Z'},a={id:q.artifactId,name:'market-report',expired:false,digest:q.artifactDigest,workflow_run:{id:q.sourceRunId,head_sha:q.sourceSha},size_in_bytes:1000};
validateSource(q,r,a);
const negative=[{...r,status:'in_progress'},{...r,head_sha:'0'.repeat(40)},{...r,path:'.github/workflows/equity-on-demand.yml'},{...r,run_attempt:q.sourceAttempt+1},{...r,head_repository:{full_name:'other/repo'}}];for(const n of negative)assert.throws(()=>validateSource(q,n,a));
for(const n of [{...a,expired:true},{...a,digest:'sha256:'+'0'.repeat(64)},{...a,workflow_run:{id:1,head_sha:q.sourceSha}},{...a,name:'equity-report'},{...a,size_in_bytes:9999999}])assert.throws(()=>validateSource(q,r,n));
assert.throws(()=>project(q,r,a,{query:{symbol:'RU2705',periods:q.periods,backtest:false,profile:'QUICK'},generatedAt:r.created_at}));
console.log('V52_CHATGPT_ROUTING_TESTS passed: 3 markets, 3 modes, legacy backtest, cohort scope, I/CF hold, invalid input, 10 source/archive negative fixtures, identity rejection');
