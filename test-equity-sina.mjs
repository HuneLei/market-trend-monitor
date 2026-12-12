import assert from 'node:assert/strict';
import {decodeSina,sinaUrl,chooseEquitySources} from './equity-sina.mjs';
import {compareOHLC,validateRows,sessionEnds} from './equity-analyze.mjs';
let n=0;const check=x=>{assert.ok(x);n++;};const throws=f=>{assert.throws(f);n++;};
const u=new URL(sinaUrl('SH000001',60));check(u.protocol==='https:'&&u.hostname==='quotes.sina.cn'&&u.searchParams.get('symbol')==='sh000001'&&u.searchParams.get('scale')==='60');
check(new URL(sinaUrl('SZ000001','D')).searchParams.get('scale')==='240');
for(const p of [5,15,30,60])check(new URL(sinaUrl('SH601179',p)).searchParams.get('scale')===String(p));
throws(()=>sinaUrl('SH000001&bad',15));throws(()=>sinaUrl('SH000001',7));
const row={day:'2026-12-11 15:00:00',open:'10.20',high:'10.55',low:'10.10',close:'10.50',volume:'12345'};
check(JSON.stringify(decodeSina([row],15))===JSON.stringify([[row.day,'10.20','10.55','10.10','10.50']]));
check(decodeSina([{...row,day:'2026-12-11'}],'D')[0][0]==='2026-12-11');
for(const x of [null,{},[],[null],[{...row,open:null}],[{...row,open:''}],[{...row,open:0}],[{...row,close:'NaN'}],[{...row,close:true}],Array(321).fill(row)])throws(()=>decodeSina(x,15));
const now=Date.parse('2026-12-12T15:00:00+08:00'),raw=[];
for(let ts=Date.parse('2026-11-01T00:00:00+08:00');ts<now;ts+=86400000){
 const d=new Date(ts+8*3600000);if([0,6].includes(d.getUTCDay()))continue;
 for(const m of sessionEnds(15)){const stamp=d.toISOString().slice(0,10)+' '+String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');raw.push({...row,day:stamp});}
}
const sample=raw.slice(-320),valid=validateRows(decodeSina(sample,15),15,now).rows;
check(valid.length===320);
throws(()=>validateRows(decodeSina(sample.map((r,i)=>i===20?{...r,high:'9'}:r),15),15,now));
throws(()=>validateRows(decodeSina(sample.filter((r,i)=>i!==100),15),15,now));
const a={provider:'TENCENT',status:'OK',rows:valid},b={provider:'EASTMONEY',status:'OK',rows:valid},c={provider:'SINA',status:'OK',rows:valid};
const choose=s=>chooseEquitySources(s,compareOHLC);
check(choose([a,b,c]).grade==='TRIPLE_SOURCE_CORROBORATED'&&choose([a,b,c]).pairComparisons.length===3);
check(choose([a,c]).grade==='DUAL_SOURCE_CORROBORATED');
check(choose([b,c]).grade==='DUAL_SOURCE_CORROBORATED');
check(choose([a]).grade==='SINGLE_SOURCE');
check(choose([c]).reason==='SINA_IDENTITY_UNCORROBORATED');
check(choose([]).reason==='NO_VALID_SOURCE');
check(choose([a,a,c]).reason==='INVALID_PROVIDER_SET');
const clash={...c,rows:valid.map((x,i)=>i<40?{...x,close:10.4}:x)};
check(choose([a,b,clash]).status==='BLOCKED');
check(choose([a,clash]).status==='BLOCKED');
check(choose([a,b,{...c,rows:valid.map((x,i)=>i===valid.length-1?{...x,close:10.4}:x)}]).status==='BLOCKED');
check(choose([a,{...b,rows:valid.slice(-19)},c]).status==='BLOCKED');
check(choose([a,b,{...c,status:'FAILED'}]).grade==='DUAL_SOURCE_CORROBORATED');
console.log('EQUITY_V12_TESTS '+n+'/'+n+' passed');
