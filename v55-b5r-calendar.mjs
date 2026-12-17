import {M,D,P,need,exact,integer,hash} from './v55-b5r-contract.mjs';
function parse(s){need(typeof s==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:00\+08:00$/.test(s),'ZONE');const n=Date.parse(s);need(integer(n)&&new Date(n+480*M).toISOString().slice(0,19)===s.slice(0,19),'DATE');return n}
// Explicit exchange-shaped document. Actual exchange verification is external and not implemented.
export function compile(doc,pinnedDigest){
 exact(doc,['scope','version','contract','days']);need(doc.scope==='SYNTHETIC_ONLY'&&doc.contract==='SIM.B5R01'&&doc.version==='SIM-CALENDAR-1'&&hash(doc)===pinnedDigest,'CALENDAR_BINDING');
 need(Array.isArray(doc.days)&&doc.days.length>0&&doc.days.length<=366,'CALENDAR');
 const slots={1:[],15:[],60:[]};let previous=null,last=-Infinity;
 for(const day of doc.days){exact(day,['date','state','segments']);const d=parse(day.date+'T00:00:00+08:00');need((previous===null||d-previous===D)&&['OPEN','NO_NIGHT','REST','HALT'].includes(day.state),'DAY');previous=d;
 need(Array.isArray(day.segments)&&day.segments.length<=8&&(['REST','HALT'].includes(day.state)?day.segments.length===0:day.segments.length>0),'DAY_STATE');
 for(const s of day.segments){exact(s,['kind','from','to']);const a=parse(s.from),z=parse(s.to);need(a>=last&&z>a&&z-a<=12*60*M&&z<=d+D,'SEGMENT');
 if(s.kind==='NIGHT')need(day.state==='OPEN'&&a>=d-3*D&&a<d,'NIGHT');else need(s.kind==='DAY'&&a>=d&&z<=d+18*60*M,'DAY');last=z;
 for(const p of P)for(let t=a;t<z;t+=p*M)slots[p].push({startTs:t,endTs:Math.min(t+p*M,z),tradingDay:day.date});}}
 return slots
}
