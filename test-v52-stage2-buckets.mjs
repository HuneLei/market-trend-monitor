import assert from 'node:assert/strict';import fs from 'node:fs';import {windowHypotheses} from './v52-time-semantics-candidate.mjs';import {compareModels,buildEntry,needsMinute,project} from './v52-stage2-buckets.mjs';
const M=60000,t=s=>Date.parse('2026-12-14T'+s+':00+08:00'),sessions=[{start:t('13:30'),end:t('15:00'),tradingDate:'2026-12-14'}];
const minute=Array.from({length:90},(_,i)=>({startTs:t('13:30')+i*M,ts:t('13:30')+(i+1)*M,open:100+i,high:102+i,low:99+i,close:101+i}));
const aggregate=w=>{const a=w.minutes.map(m=>minute.find(r=>r.startTs===m));return {startTs:w.bucketStart,ts:w.end,open:a[0].open,high:Math.max(...a.map(r=>r.high)),low:Math.min(...a.map(r=>r.low)),close:a.at(-1).close}};
const models=windowHypotheses(sessions,60),primary=models.CLOCK_FLOOR.map(aggregate),secondary=models.SEGMENT_ANCHOR.map(aggregate).map(({startTs,...r})=>r);
const input={sessions,period:60,primary,primaryMinutes:minute,secondary,secondaryMinutes:minute,asOf:t('15:02')};
const r=compareModels(input);assert.equal(r.native.aggregation.exact,2);assert.equal(r.models.SEGMENT_ANCHOR.sinaMinuteEnd.exact,2);assert.equal(r.models.CLOCK_FLOOR.tqMinute.exact,0);assert.equal(r.models.SEGMENT_ANCHOR.latest.nativeCoverage.sameInterval,false);assert.equal(r.models.SEGMENT_ANCHOR.latest.tradingMinutes,30);assert.equal(r.sourceIntervalVerified,false);assert.equal(r.rawHistoryExport,false);assert.equal(r.realDataAcceptance,false);
assert.equal(compareModels({...input,secondaryMinutes:null}).models.SEGMENT_ANCHOR.sinaMinuteEnd.comparable,0);
assert.equal(compareModels({...input,secondaryMinutes:minute.slice(1)}).models.SEGMENT_ANCHOR.incompleteSinaEnd,1);
assert.throws(()=>compareModels({...input,asOf:t('15:01')}));assert.throws(()=>compareModels({...input,primaryMinutes:[...minute,minute.at(-1)]}));assert.throws(()=>compareModels({...input,primaryMinutes:minute.map(x=>({...x,ts:x.ts+M}))}));
const s=fs.readFileSync('analyze.mjs','utf8');for(const symbol of ['SH2701','AU2702']){const e=buildEntry(s,symbol);assert.ok(e.includes("['v52_stage2_bucket_capture.py']"));assert.ok(e.includes("const secondary=n.rows.filter(r=>r.ts+period*60000<=NOW);"));assert.ok(!e.includes("fs.mkdirSync('reports'"));assert.ok(e.includes("&type=1"));}
assert.throws(()=>buildEntry(s,'I2705'));assert.throws(()=>buildEntry(s,'CF2705'));assert.throws(()=>buildEntry('changed','SH2701'));
assert.equal(needsMinute({symbol:'I2705'}),false);
const blocked=await project({symbol:'SH2701',query:{symbol:'SH2701',periods:[30,60],backtest:false,crossCheck:true},results:[{period:30,status:'FAILED'},{period:60,status:'FAILED'}],reliability:[{period:30},{period:60}],tq:{periods:[]},provider:'TQSDK',asOf:t('15:02'),stage2Bucket:new Map(),fetchMinute:()=>{throw Error('MUST_NOT_FETCH')}});
assert.equal(blocked.sinaAdditionalMinuteRequests,0);assert.ok(blocked.periods.every(p=>p.status==='BLOCKED'));console.log('V52_BUCKET_TESTS passed');
