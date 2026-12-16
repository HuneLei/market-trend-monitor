import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {runSynthetic,realEntry} from './v55-f3b-parent.mjs';
import {output,LOCK} from './v55-f3b-policy.mjs';
import {syntheticToken,consume} from './v55-f3b-admission.mjs';
import {causalSeries} from './price-action-v51-shadow.mjs';
import {inspectCausality} from './price-action-v51-wide.mjs';
const path=p=>fileURLToPath(new URL(p,import.meta.url));
let comparisons=0,negative=0;
for(const profile of ['BULL','BEAR','RANGE']){
 const out=runSynthetic(JSON.stringify({profile}));assert.equal(out.status,'F3B_SYNTHETIC_PASS');
 const token=syntheticToken(profile),{rows,evidence,code}=consume(token);
 assert.throws(()=>consume(token));assert.throws(()=>consume({}));negative+=2;
 for(const p of [15,60]){
  const a=inspectCausality(rows[p],p,code,.01),t=causalSeries(rows[p],p,code,.01);
  assert.deepEqual(out.periods[p],{count:rows[p].length,comparable:evidence[p],snapshots:t.length,compared:a.comparedSnapshots,prefixPass:a.prefixPass,chronological:a.chronological,duplicateConfirmations:a.duplicateConfirmations});comparisons++;
 }
 for(const mutate of [x=>x.price=123,x=>x.periods[15].open=1,x=>x.periods[60].count=399,x=>x.researchScore=80,x=>x.tradePlan={},x=>x.periods[15].prefixPass=false,x=>x.periods[15].comparable=9]){
  const x=structuredClone(out);mutate(x);assert.throws(()=>output(x));negative++;
 }
}
for(const raw of ['{}','{"profile":"EG2701"}','{"profile":"BULL","rows":[]}','null','x',' '.repeat(129)]){assert.equal(runSynthetic(raw).status,'BLOCKED');negative++;}
assert.equal(realEntry().reason,'REAL_ENTRY_NOT_IMPLEMENTED');
// Use the same production loader; explicit probe entry is permitted only as a
// test main module, never as a worker dependency. No source rewriting.
const r=spawnSync(process.execPath,['--import',new URL('./v55-f3b-loader.mjs',import.meta.url).href,path('v55-f3b-probe.mjs')],{encoding:'utf8',timeout:10000});
assert.equal(r.status,0,r.stderr);assert.deepEqual(JSON.parse(r.stdout),{denied:5,net:true});assert.equal(existsSync('F3B_FORBIDDEN_MARKER'),false);
console.log(JSON.stringify({status:'F3B_CANDIDATE_PASS',profiles:3,comparisons,negative,deniedCalls:5,deniedNetworkModule:1,realShadowEnabled:false}));
