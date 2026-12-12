// V1.3 shadow diagnostics. No source promotion, no mutation of input bars.
const keys=['open','high','low','close'],EPS=0.00001,M=60000;
const local=ts=>new Date(ts+8*3600000);
const minute=ts=>local(ts).getUTCHours()*60+local(ts).getUTCMinutes();
const day=ts=>local(ts).toISOString().slice(0,10);
const sessions=[[570,690],[780,900]];
const equal=(a,b,k)=>Math.abs(a[k]-b[k])<=EPS;
function validateSeries(rows){
 if(!Array.isArray(rows)||!rows.length||rows.some((r,i)=>!Number.isFinite(r.ts)||r.ts%M!==0||(i&&r.ts<=rows[i-1].ts)||!keys.every(k=>Number.isFinite(r[k])&&r[k]>0)||r.high<Math.max(r.open,r.close)||r.low>Math.min(r.open,r.close)))throw Error('INVALID_SERIES');
}
export function bucketEnds(period){
 if(![5,15,30,60].includes(period))throw Error('INVALID_PERIOD');
 return sessions.flatMap(([s,e])=>Array.from({length:(e-s)/period},(_,i)=>s+(i+1)*period));
}
export function aggregateFive(rows,period,asOf){
 validateSeries(rows);
 if(![15,30,60,'D'].includes(period)||!Number.isFinite(asOf))throw Error('INVALID_AGGREGATION_INPUT');
 if(rows.some(r=>!bucketEnds(5).includes(minute(r.ts))||[0,6].includes(local(r.ts).getUTCDay())||r.ts+120000>asOf))throw Error('INVALID_5M_CLOSED_SESSION');
 const days=new Map();
 for(const r of rows){const midnight=r.ts-minute(r.ts)*M;if(!days.has(midnight))days.set(midnight,new Map());days.get(midnight).set(minute(r.ts),r);}
 const output=[];let incomplete=0,notClosed=0,expected=0;
 for(const [midnight,map] of days){
  const buckets=period==='D'?[{end:900,parts:bucketEnds(5)}]:bucketEnds(period).map(end=>({end,parts:Array.from({length:period/5},(_,i)=>end-period+(i+1)*5)}));
  for(const b of buckets){
   if(midnight+b.end*M+120000>asOf){notClosed++;continue;}
   expected++;
   const parts=b.parts.map(m=>map.get(m));
   if(parts.some(x=>!x)){incomplete++;continue;}
   output.push({ts:midnight+b.end*M,open:parts[0].open,high:Math.max(...parts.map(x=>x.high)),low:Math.min(...parts.map(x=>x.low)),close:parts.at(-1).close});
  }
 }
 return {rows:output,expected,incomplete,notClosed,complete:output.length,sourcePeriod:5,targetPeriod:period};
}
export function fieldDiff(a,b,p){
 validateSeries(a);validateSeries(b);
 const map=new Map(b.map(r=>[r.ts,r])),fields=Object.fromEntries(keys.map(k=>[k,{matched:0,mismatched:0,maxAbs:0,sumAbs:0,withinOneCent:0}]));
 const groups={sessionFirst:{n:0,matched:0},sessionLast:{n:0,matched:0},interior:{n:0,matched:0}};
 let overlap=0,matched=0;const maskCounts={};
 for(const r of a){const s=map.get(r.ts);if(!s)continue;overlap++;
  const mask=keys.filter(k=>!equal(r,s,k)).join('+')||'NONE';maskCounts[mask]=(maskCounts[mask]??0)+1;
  const m=minute(r.ts),g=p==='D'?'interior':sessions.some(([start])=>m===start+p)?'sessionFirst':sessions.some(([,end])=>m===end)?'sessionLast':'interior';groups[g].n++;groups[g].matched+=+(mask==='NONE');matched+=+(mask==='NONE');
  for(const k of keys){const d=Math.abs(r[k]-s[k]),f=fields[k];f.matched+=+(d<=EPS);f.mismatched+=+(d>EPS);f.sumAbs+=d;f.maxAbs=Math.max(f.maxAbs,d);f.withinOneCent+=+(d<=.01+EPS);}
 }
 const last=a.at(-1),other=b.at(-1);
 return {overlap,matched,matchRate:overlap?matched/overlap:null,latestSameTime:last.ts===other.ts,latestMatch:last.ts===other.ts&&keys.every(k=>equal(last,other,k)),fields:Object.fromEntries(keys.map(k=>{const {sumAbs,...f}=fields[k];return [k,{...f,meanAbs:overlap?sumAbs/overlap:null}];})),groups,maskCounts};
}
export function compareAggregate(agg,native,p){
 if(!agg.rows.length||!native.length)return {status:'NO_COMPARABLE',complete:agg.complete,expected:agg.expected,incomplete:agg.incomplete,notClosed:agg.notClosed};
 const d=fieldDiff(agg.rows,native,p);
 return {status:d.overlap>=20&&d.matchRate>=.95&&d.latestMatch?'DIAGNOSTIC_MATCH':'DIAGNOSTIC_UNCONFIRMED',complete:agg.complete,expected:agg.expected,incomplete:agg.incomplete,notClosed:agg.notClosed,...d};
}
export function calendarDiagnostic(rows,daily,p,asOf){
 validateSeries(rows);validateSeries(daily);
 const days=new Set(rows.map(r=>day(r.ts))),dailyDays=new Set(daily.map(r=>day(r.ts))),first=day(rows[0].ts),last=day(rows.at(-1).ts);
 const missingDailyDates=[...dailyDays].filter(d=>d>=first&&d<=last&&!days.has(d));
 const extraIntradayDates=[...days].filter(d=>d>=day(daily[0].ts)&&d<=day(daily.at(-1).ts)&&!dailyDays.has(d));
 const sameDayLatest=last===day(asOf),slots=bucketEnds(p).filter(m=>m*M+120000<=minute(asOf)*M);
 const latestSlotOK=sameDayLatest&&slots.length?minute(rows.at(-1).ts)===slots.at(-1):null;
 return {missingDailyDates:missingDailyDates.length,extraIntradayDates:extraIntradayDates.length,latestSlotOK,calendarBasis:'SAME_PROVIDER_DAILY_NOT_OFFICIAL'};
}
