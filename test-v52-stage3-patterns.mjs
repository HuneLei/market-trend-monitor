import assert from 'node:assert/strict';
import {generate,syntheticBars,projectSynthetic} from './v52-stage3-generate.mjs';
import {viewModel,renderSynthetic,eventText} from './v52-stage3-chart.mjs';
const data=generate(),counts={};let n=0;
for(const p of data.periods){
 assert.equal(p.bars.length,480);assert.equal(p.snapshots.length,381);assert.deepEqual(p.snapshots.slice(0,261),projectSynthetic(syntheticBars(p.period).slice(0,360),p.period));n++;
 for(const s of p.snapshots)for(const e of s.events){assert.equal(e.observedIndex,s.index);assert.equal(e.observedTs,p.bars[s.index].ts);assert.ok(e.originIndex<=e.observedIndex);counts[e.type+':'+e.status]=(counts[e.type+':'+e.status]??0)+1;}
 for(const end of [99,160,359,479]){
  const v=viewModel(data,{period:p.period,end,count:80});
  assert.equal(v.bars.at(-1).index,end);assert.deepEqual(v.events,p.snapshots.filter(s=>s.index>=v.start&&s.index<=end).flatMap(s=>s.events));assert.ok(v.events.every(e=>e.observedIndex<=end));
  assert.equal(v.context.ema20,p.snapshots[end-99].ema20);assert.equal(v.context.atr14,p.snapshots[end-99].atr14);n++;
 }
}
assert.ok(Object.values(counts).reduce((a,b)=>a+b,0)>0);
const view=renderSynthetic(data,{end:359});assert.ok(view.svg.includes('非真实行情'));assert.equal(view.model.end,359);assert.equal(view.model.realChartEnabled,false);
const off=renderSynthetic(data,{events:false,ema:false,levels:false});assert.ok(!off.svg.includes('data-observed=')&&!off.svg.includes('data-layer="ema"')&&!off.svg.includes('data-layer="level"'));
assert.deepEqual(eventText(view.model).length,view.model.events.length);
for(const patch of [{source:'REAL'},{realChartEnabled:true},{formalSignalsEnabled:true},{publicHistoryExport:true},{eligibleForPromotion:true}])assert.throws(()=>viewModel({...data,...patch}));
const bad=structuredClone(data);bad.periods[3].snapshots[0].events=[{type:'H2',status:'CONFIRMED',direction:1,observedIndex:100,originIndex:98,observedTs:bad.periods[3].bars[100].ts}];assert.throws(()=>viewModel(bad));
assert.throws(()=>viewModel(data,{end:480}));assert.throws(()=>viewModel(data,{period:1}));assert.throws(()=>viewModel(data,{count:999}));
console.log('V52_STAGE3_PATTERN_TESTS '+JSON.stringify({prefixPeriods:4,viewportChecks:n-4,eventCounts:counts,syntheticOnly:true,realChartEnabled:false,formalSignalsEnabled:false,marketRequests:0}));
