import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {causalSeries,shadowGate} from './price-action-v51-shadow.mjs';
import {inspectCausality} from './price-action-v51-wide.mjs';
import {analyze} from './analyze.mjs';
import {marketState,sourceDecision,aggregationDecision} from './price-action-v4.mjs';
import {PatternMachine} from './price-action-v43.mjs';
import {TrendLifecycle} from './price-action-v44.mjs';
import {alignClosed} from './price-action-v45.mjs';
import {fixture,CODE,LOCK,LIMITS} from './v55-f3a-safety.mjs';
import {admitSynthetic,testChecks} from './v55-f3a-admission.mjs';
import {runOffline,realEntry} from './v55-f3a-causal.mjs';
globalThis.fetch=()=>{throw Error('NETWORK_FORBIDDEN')};
let comparisons=0,negatives=0;
for(const profile of ['BULL','BEAR','RANGE']){
 const f=fixture(profile),{rows}=admitSynthetic(f),out=runOffline({profile});
 assert.equal(out.status,'F3A_SYNTHETIC_PASS');
 for(const p of [15,60]){
  // Independent orchestration of unchanged exported primitives.
  const pat=new PatternMachine({tick:.01}),life=new TrendLifecycle({tick:.01}),expected=[];let prior={};
  for(let i=0;i<rows[p].length;i++){
   const b=rows[p][i],events=pat.step(b,prior);
   if(i<99)continue;
   const w=rows[p].slice(Math.max(0,i-299),i+1),r=analyze(w),m=marketState(w,r),l=life.step(b,r,m);
   prior={...r,state:m.state};expected.push({...r,ts:b.ts,contract:CODE,period:p,state:m.state,life:l,events});
  }
  assert.deepEqual(causalSeries(rows[p],p,CODE,.01),expected);
  assert.ok(inspectCausality(rows[p],p,CODE,.01).passed);
  assert.equal(out.periods[p].snapshots,expected.length);comparisons++;
 }
 for(const mutate of [x=>x.asOf++,x=>x.frames[15].pop(),x=>x.frames[60][0].id++,x=>x.frames[1][0].close++,x=>x.verified=true]){
  const x=structuredClone(f);mutate(x);assert.throws(()=>admitSynthetic(x));negatives++;
 }
 for(const [delta,pass] of [[-1,false],[0,true],[1,true]]){
  const last=f.frames[15].at(-2),asOf=last.ts+90000+delta;
  const raw=f.frames[15];
  const z=testChecks.closed(raw,15,asOf);
  assert.equal(z.at(-1).ts===last.ts,pass);
 }
 assert.throws(()=>testChecks.closed(f.frames[15].slice(0,-1),15,f.asOf));
 const broken=structuredClone(rows[15]);broken.at(-1).high+=.01;
 const a=testChecks.aggregation(broken,rows[1],15);
 assert.equal(a.latest,'MISMATCH');assert.equal(aggregationDecision(a).block,true);
 const r={period:15,status:'PROVISIONAL',contractIdentityVerified:true,researchEndLabel:true,candleCount:rows[15].length,lastOHLC:{...rows[15].at(-1),close:-1}};
 const q={primary:'TQSDK',providerPeriod:{count:rows[15].length,missingCount:0,aggregation:testChecks.aggregation(rows[15],rows[1],15)}};
 assert.equal(shadowGate(r,q,rows[15],{tick:.01,multiplier:10}),'SNAPSHOT_MISMATCH');
 assert.equal(sourceDecision({status:'CANDIDATE',cross:{latestSameTime:true,latestCloseMatch:false},diagnostic:{latest:{primary:{close:100},secondary:{close:101}}}},.01).status,'SOURCE_CONFLICT');
 for(const [age,ok] of [[10800000,true],[10800001,false],[-1,false]])assert.equal(!!alignClosed({ts:20000000},[{ts:20000000-age}],LIMITS.alignmentMs),ok);
 for(const [k,v] of Object.entries(LOCK))assert.deepEqual(out[k],v);
 assert.ok(!JSON.stringify(out).includes('"open"')&&!JSON.stringify(out).includes('trendStrength'));
}
for(const request of [null,{}, {profile:'EG2701'},{profile:'BULL',real:true},{profile:'BULL',rows:[]}]){
 assert.equal(runOffline(request).status,'BLOCKED');negatives++;
}
assert.equal(realEntry({authorized:true}).status,'BLOCKED');
for(const p of ['v55-f3a-safety.mjs','v55-f3a-admission.mjs','v55-f3a-causal.mjs']){
 const s=readFileSync(new URL(p,import.meta.url),'utf8');
 assert.ok(!/\b(?:scoreOpportunity|planRisk|compareHybrid|eval|Function|fetch)\s*\(/.test(s));
}
console.log(JSON.stringify({status:'F3A_OFFLINE_PASS',profiles:3,fullTraceComparisons:comparisons,negativeInputs:negatives,graceCases:9,alignmentCases:9,marketRequests:0,realShadowEnabled:false}));
