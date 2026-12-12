import assert from 'node:assert/strict';
import {parseEquityQuery,sessionEnds,decodeTencent,decodeEastmoney,validateRows,compareOHLC,chooseSources} from './equity-analyze.mjs';
const now=Date.parse('2026-12-12T12:00:00+08:00');
const raw=[];
for(let ts=Date.parse('2026-11-01T00:00:00+08:00');ts<now;ts+=86400000){
 const d=new Date(ts+8*3600000);if([0,6].includes(d.getUTCDay()))continue;
 for(const m of sessionEnds(15)){const s=d.toISOString().slice(0,10)+' '+String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');raw.push([s,100,103,98,101]);}
}
const valid=validateRows(raw,15,now).rows;
assert.equal(parseEquityQuery('sh000001').assetType,'INDEX');
assert.deepEqual(parseEquityQuery('sh000001').periods,[15,60,'D']);
assert.equal(parseEquityQuery('sz000001').assetType,'A_SHARE');
assert.equal(parseEquityQuery('分析 SH600519 日线 15M 15M').assetType,'A_SHARE');
assert.deepEqual(parseEquityQuery('分析 SH600519 日线 15M 15M').periods,[15,'D']);
for(const s of ['SH2701','000001','BJ920001','SH000001;ls','SH000001 7M','回测 SH600519'])assert.throws(()=>parseEquityQuery(s));
assert.deepEqual(sessionEnds(60),[630,690,840,900]);
assert.equal(valid.length,raw.length);
assert.throws(()=>validateRows([...raw,raw.at(-1)],15,now),/DUPLICATE/);
assert.throws(()=>validateRows(raw.filter((_,i)=>i!==50),15,now),/MISSING/);
assert.throws(()=>validateRows(raw.map((r,i)=>i===50?[r[0],100,99,98,101]:r),15,now),/INVALID_OHLC/);
assert.throws(()=>validateRows([...raw,['2026-12-14 09:45',100,103,98,101]],15,now),/FUTURE/);
assert.throws(()=>validateRows(raw,15,now+6*86400000),/STALE/);
const tx={code:0,data:{sh000001:{m15:[['202612111500','100','101','103','98','123']]}}};
assert.deepEqual(decodeTencent(tx,'SH000001',15),[['202612111500','100','103','98','101']]);
assert.throws(()=>decodeTencent(tx,'SZ000001',15));
assert.throws(()=>decodeTencent({code:0,data:{sh000001:{qfqday:[['2026-12-11','100','101','103','98']]}}},'SH000001','D'));
const em={rc:0,data:{code:'000001',market:1,klines:['2026-12-11 15:00,100,101,103,98']}};
assert.deepEqual(decodeEastmoney(em,'SH000001'),[['2026-12-11 15:00','100','103','98','101']]);
assert.throws(()=>decodeEastmoney(em,'SZ000001'));
const a={provider:'TENCENT',status:'OK',rows:valid},b={provider:'EASTMONEY',status:'OK',rows:valid};
assert.equal(compareOHLC(valid,valid).matchRate,1);
assert.equal(chooseSources([a,b]).grade,'DUAL_SOURCE_CORROBORATED');
assert.equal(chooseSources([a,{status:'FAILED'}]).grade,'SINGLE_SOURCE');
assert.equal(chooseSources([{status:'FAILED'}]).status,'BLOCKED');
assert.equal(chooseSources([a,{...b,rows:valid.map((x,i)=>i===valid.length-1?{...x,close:102}:x)}]).status,'BLOCKED');
console.log('EQUITY_TESTS 27 assertions passed');
