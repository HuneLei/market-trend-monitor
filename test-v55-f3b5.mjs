import assert from 'node:assert/strict';
import {fixture} from './v55-f3b5-fixture.mjs';
import {validateSynthetic,issueOffline,consumeOffline} from './v55-f3b5-admission.mjs';
import {runOffline} from './v55-f3b5-causal.mjs';
import {ms,realEntry,LOCK} from './v55-f3b5-contract.mjs';
let negative=0,profiles=0;
for(const p of ['BULL','BEAR','RANGE']){
 const f=fixture(p),out=runOffline(p);assert.equal(out.status,'B5_OFFLINE_PASS',JSON.stringify(out));profiles++;
 const token=issueOffline(p);consumeOffline(token);assert.throws(()=>consumeOffline(token));negative++;
 for(const mutate of [
 x=>x.scope='REAL',x=>x.contract='DCE.eg2701',x=>x.batch=2,x=>x.quoteTs=x.asOf+1,x=>x.quoteTs=x.asOf-10001,
 x=>x.frames[1][0].ns='123',x=>x.frames[15][1].id++,x=>x.frames[60].pop(),
 x=>x.frames[15].at(-1).firstSeen=x.asOf+1,x=>x.frames[1][0].open=-1,
 x=>x.witness[15].id++,x=>x.witness[60].close+=1,x=>x.secondary[15].close+=1,
 x=>x.secondary[60].observedAt=x.asOf+1,x=>x.sessions[1].start=x.sessions[0].start,
 x=>{x.frames[15].at(-2).high+=1;x.witness[15].high+=1;}
 ]){
  const z=structuredClone(f);mutate(z);assert.throws(()=>validateSynthetic(z));negative++;
 }
 for(const [k,v] of Object.entries(LOCK))assert.deepEqual(out[k],v);
 assert.ok(!JSON.stringify(out).includes('trendStrength'));
 for(const age of [0,10000]){const z=structuredClone(f);z.quoteTs=z.asOf-age;validateSynthetic(z);}
}
assert.throws(()=>ms('946684800000000001'));assert.throws(()=>ms(946684800000000000));negative+=2;
assert.equal(realEntry().status,'BLOCKED');
assert.equal(runOffline('DCE.eg2701').status,'BLOCKED');
console.log(JSON.stringify({status:'F3B5_OFFLINE_PASS',profiles,negative,realShadowEnabled:false,marketRequests:0}));
