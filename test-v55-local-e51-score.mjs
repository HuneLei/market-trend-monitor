import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {shadowGate} from './price-action-v51-shadow.mjs';
import {inspectCausality} from './price-action-v51-wide.mjs';
import {planRisk,SCENARIOS} from './price-action-v47.mjs';
const file=new URL('./v55-local-shadow.mjs',import.meta.url);
const source=fs.readFileSync(file,'utf8').replace(/from '\.\/([^']+)'/g,(_,p)=>"from '"+new URL(p,file).href+"'");
const o=await import('data:text/javascript;base64,'+Buffer.from(source+'\nexport {derive,project,engineeredPath,PATHS,sdkFixture};').toString('base64'));
let positives=0,negatives=0,low=0,net=0,comparisons=0,events=0;
for(const profile of o.PATHS)for(const d of [1,-1]){
 const x=o.engineeredPath(profile,d,true);
 const packets=[2011,2012,2013].map(i=>o.sdkFixture(x,i));
 const p=spawnSync('python',['-B','v55-local-e51.py','--synthetic-test-ipc'],{input:JSON.stringify(packets),encoding:'utf8',timeout:60000,maxBuffer:8*1024*1024});
 if(p.status!==0){let reason='UNKNOWN';try{reason=JSON.parse(p.stdout).reason}catch{}throw Error('DIRECTION_IPC:'+reason);}
 const outputs=JSON.parse(p.stdout);assert.equal(outputs.length,2);
 for(let j=0;j<2;j++){
  const n=outputs[j],raw=packets[j+1],expected={};
  for(const period of [15,60]){
   const native=x.periods[period].filter(b=>b.startTs<=raw.asOf).slice(-1024);
   expected[period]=native.slice(0,-1).filter(b=>b.ts+90000<=raw.asOf).map(b=>Object.fromEntries(['id','startTs','endTs','ts','open','high','low','close'].map(k=>[k,b[k]])));
   expected[period]=expected[period].filter(b=>period===15||b.ts<=x.periods[15][2012+j].ts);
   assert.deepEqual(n.periods[period],expected[period]);
   const rows=n.periods[period];
   assert.equal(shadowGate({status:'PROVISIONAL',contractIdentityVerified:true,researchEndLabel:true,period,candleCount:rows.length,lastOHLC:rows.at(-1)},{primary:'TQSDK',providerPeriod:{count:rows.length,missingCount:0,aggregation:n.aggregation[period]}},rows,x.spec),null);
   assert.ok(inspectCausality(rows,period,'SYNTHETIC_A',.01).passed);
  }
  const f=o.derive({...x,periods:n.periods}).out.at(-1),direct=o.derive({...x,periods:expected}).out.at(-1);
  assert.deepEqual(f,direct);comparisons++;events++;
  const q=o.project(f,x);
  assert.equal(q.tradePlan,null);assert.equal(q.realShadowEnabled,false);
  if(q.syntheticGatePass){assert.ok(q.score>=80&&q.grossRoomGate&&q.syntheticDualCostGate);}
  if(j===1){if(q.syntheticGatePass)positives++;else negatives++;if(q.score<80)low++;}
  if(f.diagnostic.includes('NET_TARGET_ROOM_INSUFFICIENT'))net++;
 }
}
assert.equal(positives,4);assert.equal(negatives,4);assert.ok(low>0);
for(const scenario of SCENARIOS){
 assert.equal(scenario.targetR,2);
 const q=planRisk({direction:1,signal:{open:100,high:100.01,low:99.99,close:100},stop:99,obstacle:101,spec:{tick:.01,multiplier:10},scenario,verified:true});
 assert.equal(q.reason,'NET_TARGET_ROOM_INSUFFICIENT');
}
console.log(JSON.stringify({status:'E51_DIRECTION_PASS',paths:8,events,comparisons,positives,negatives,lowScoreControls:low,netRoomDiagnostics:net,isolatedNetControls:2,marketRequests:0,realShadowEnabled:false}));
