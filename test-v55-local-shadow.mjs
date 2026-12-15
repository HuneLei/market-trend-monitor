import assert from 'node:assert/strict';import * as m from './v55-local-shadow.mjs';
assert.deepEqual(Object.keys(m).sort(),['localAdapterLab','realPreflight']);assert.throws(()=>m.localAdapterLab({source:'TQSDK'}),/EXTERNAL_INPUT_FORBIDDEN/);
for(const q of [{tier:'FREE',local:true,authorization:true},{symbol:'RU2705'},{symbol:'I2705'},{symbol:'CF2705',period:60}])assert.equal(m.realPreflight(q).status,'BLOCKED');
const r=m.localAdapterLab();assert.equal(r.runs.length,8);assert.equal(r.negatives,176);assert.equal(r.sessionChecks,16);assert.equal(r.originalGates,16);assert.equal(r.causality,16);assert.equal(r.comparison,8);assert.equal(r.mockRequests,24);assert.equal(r.marketRequests,0);
const prohibited=new Set(['open','high','low','close','prices','rows','entry','stop','target','lots','qty','ledger','spec','fee','referenceStop','obstacle','plannedRisk']);
function scan(v){if(!v||typeof v!=='object')return;for(const [k,x] of Object.entries(v)){assert.ok(!prohibited.has(k));if(k==='tradePlan')assert.equal(x,null);scan(x);}}
scan(r);assert.ok(r.runs.every(x=>x.diagnostic.realShadowEnabled===false&&x.diagnostic.realPlanEnabled===false&&x.diagnostic.formalSignalsEnabled===false));
console.log('V55_LOCAL_SHADOW_BEGIN');console.log(JSON.stringify(r));console.log('V55_LOCAL_SHADOW_END');
