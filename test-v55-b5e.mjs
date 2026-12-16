import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {channel,realEntry,LOCK} from './v55-b5e-contract.mjs';
import {fixture,packet} from './v55-b5e-fixture.mjs';
import {examine} from './v55-b5e-admission.mjs';
import {output,derived} from './v55-b5e-output.mjs';
import {runOffline} from './v55-b5e-parent.mjs';
const path=p=>fileURLToPath(new URL(p,import.meta.url));
const x=fixture(),a=runOffline();assert.equal(a.status,'B5_E2E_SYNTHETIC_PASS',JSON.stringify(a));
assert.deepEqual(a,examine(x));assert.equal(a.accepted,11);assert.equal(a.excluded,1012);
const key=randomBytes(32),ch=channel(key),p=packet(key,x);ch.receive(p);assert.throws(()=>ch.receive(p));assert.equal(ch.status(),'SEALED');
assert.throws(()=>channel(key).receive({...p,tag:'0'.repeat(64)}));key.fill(0);
let negative=2;
for(const mutate of [
 v=>v.contract='DCE.eg2701',v=>v.frames[60][0].batch++,v=>v.frames[1][0].ns='123',v=>v.cutoffs.pop(),
 v=>v.cutoffs.at(-1).quote=v.cutoffs.at(-1).cut-10001,
 v=>v.cutoffs.at(-1).quote=v.cutoffs.at(-1).cut+1,
 v=>v.cutoffs.at(-1).witness[15].count--,
 v=>v.cutoffs.at(-1).secondary[60].observedAt=v.cutoffs.at(-1).cut+1,
 v=>v.cutoffs.at(-1).secondary[15].close+=1,
 v=>v.frames[15].at(-1).first=v.now+1
]){const z=structuredClone(x);mutate(z);assert.throws(()=>examine(z));negative++}
for(const mutate of [v=>v.price=1,v=>v.researchScore=80,v=>v.bindings--,v=>v.tradePlan={}]){const z=structuredClone(a);mutate(z);assert.throws(()=>output(z));negative++}
assert.deepEqual(derived({environment:'RANGE',direction:'NEUTRAL',pattern:'NONE',researchScore:null,riskPassed:null}),{environment:'RANGE',direction:'NEUTRAL',pattern:'NONE',researchScore:null,riskPassed:null});
assert.throws(()=>derived({environment:'RANGE',direction:'NEUTRAL',pattern:'arbitrary text',researchScore:null,riskPassed:null}));negative++;
const probe=spawnSync(process.execPath,['--import',new URL('./v55-b5e-loader.mjs',import.meta.url).href,path('v55-f3b-probe.mjs')],{encoding:'utf8',timeout:10000});assert.equal(probe.status,0,probe.stderr);assert.deepEqual(JSON.parse(probe.stdout),{denied:5,net:true});
for(const [k,v] of Object.entries(LOCK))assert.deepEqual(a[k],v);assert.equal(realEntry().status,'BLOCKED');
console.log(JSON.stringify({status:'B5_E2E_OFFLINE_PASS',negative,deniedCalls:5,deniedNetworkModule:1,...Object.fromEntries(['accepted','excluded','rawRechecks','replays','gates','bindings'].map(k=>[k,a[k]])),realShadowEnabled:false}));
