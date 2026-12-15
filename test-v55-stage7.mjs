import assert from 'node:assert/strict';import {pathToFileURL} from 'node:url';import {project,reportZh,renderChart,flags} from './v55-stage7-model.mjs';
const data=(await import(pathToFileURL(process.argv[2]).href)).default;
let passed=0;const ok=(v)=>{assert.ok(v);passed++;};
const id=data.scenarios[0].id,at=(opts={})=>project(data,{id,...opts});
const d=at();ok(d.decision.score===88&&d.decision.eligible);ok(d.ledger.length===0&&d.risk.length===0&&!reportZh(d).includes('¥268.00'));
ok(d.bars.every(b=>b.ts<=d.base.ts)&&d.higher.ts<=d.base.ts);
ok(at({end:2012}).decision===null);ok(at({end:2014}).ledger.length===0);ok(at({end:2015}).ledger.length===1&&at({end:2015}).exit===undefined);
const x=at({end:2025});ok(x.ledger.length===2&&Math.abs(x.exit.netR-2.147435897435898)<1e-9);
ok(at({end:2025,cost:'STRESS_ASSUMPTION'}).exit.netCents===27120.000000000004);
ok(at({period:60}).bars.every(b=>b.ts<=d.base.ts));ok(!renderChart(at({layers:{}})).includes('data-layer="ema"'));
ok(!renderChart(at({end:2025,layers:{}})).includes('data-layer="ledger"'));ok(renderChart(x).includes('data-layer="ledger"'));
const near=data.scenarios.find(s=>s.profile==='RETEST_NEAR_OBSTACLE_CONTROL'&&s.d===1).id,adv=data.scenarios.find(s=>s.profile==='RETEST_POST_CONFIRMATION_ADVERSE_CONTROL'&&s.d===1).id;
ok(!at({id:near,end:2025}).decision.eligible&&at({id:near,end:2025}).ledger.length===0);
ok(at({id:adv}).decision.score===88&&Object.keys(at({id:adv}).reasons).length===0);
ok(at({id:adv,end:2025}).ledger.length===0&&at({id:adv,end:2025}).reasons.OPEN_GAP_OR_INVALID===1);
ok(JSON.stringify(at({id:adv}).decision)===JSON.stringify(d.decision));
for(const [k,v] of Object.entries(flags)){const bad={...data,[k]:typeof v==='boolean'?!v:1};assert.throws(()=>project(bad,{id}),/SOURCE_GATE/);passed++;}
for(const opts of [{id:'RU2705'},{period:5},{end:2041},{cost:'REAL'},{mode:'LIVE'},{count:500}]){assert.throws(()=>at(opts));passed++;}
const future=structuredClone(data);future.scenarios[0].periods[15].find(b=>b.index===2030).close+=.01;
ok(reportZh(project(future,{id}))===reportZh(d));
console.log('V55_STAGE7_MODEL '+JSON.stringify({passed,...flags}));
