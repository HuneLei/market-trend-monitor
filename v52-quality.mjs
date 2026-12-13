// Stage 2. Offline diagnostic only. Explicit fixture calendar; never an exchange certification.
export const PERIODS=[5,15,30,60];
const minute=60000;
const ts=x=>Number.isSafeInteger(x)&&x%minute===0;
const fail=reason=>({status:'BLOCKED',reason,calendarVerified:false,sessionVerified:false,formalSignalsEnabled:false});
export function compileSlots(sessions,period){
 if(!PERIODS.includes(period)||!Array.isArray(sessions)||!sessions.length)throw Error('INVALID_SESSION_INPUT');
 const slots=new Map();let prev=-Infinity;
 for(const s of sessions){
  if(!ts(s.start)||!ts(s.end)||s.start>=s.end||s.start<prev||s.end-s.start>24*60*minute||typeof s.tradingDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s.tradingDate))throw Error('INVALID_SESSION');
  prev=s.end;
  // Match V4.1 clock-floor rule, including multiple segments in one bucket.
  for(let t=Math.floor(s.start/(period*minute))*period*minute;t<s.end;t+=period*minute){
   const end=Math.min(s.end,t+period*minute),prior=slots.get(t);
   if(prior&&prior.tradingDate!==s.tradingDate)throw Error('AMBIGUOUS_TRADING_DATE');
   const minutes=prior?.minutes??[];
   for(let m=Math.max(t,s.start);m<end;m+=minute)minutes.push(m);
   slots.set(t,{start:t,end:Math.max(end,prior?.end??end),tradingDate:s.tradingDate,minutes});
  }
 }
 return slots;
}
const validOHLC=r=>['open','high','low','close'].every(k=>Number.isFinite(r[k])&&r[k]>0)&&r.high>=Math.max(r.open,r.close,r.low)&&r.low<=Math.min(r.open,r.close);
export function auditSeries({bars,sessions,period,asOf,minimum=400,quote}){
 if(!Number.isSafeInteger(asOf)||!Number.isSafeInteger(minimum)||minimum<400||!Array.isArray(bars)||!bars.length)return fail('INVALID_INPUT');
 let slots;try{slots=compileSlots(sessions,period);}catch{return fail('INVALID_SESSION');}
 let previous=null;const closed=[];let excluded=0;
 for(const b of bars){
  if(!ts(b.start)||!ts(b.end)||!Number.isSafeInteger(b.id)||!validOHLC(b)||b.start>asOf||previous&&(b.start<=previous.start||b.id!==previous.id+1||b.start<previous.end))return fail('INVALID_SEQUENCE');
  const slot=slots.get(b.start);
  if(!slot||slot.end!==b.end)return fail('SESSION_BUCKET_MISMATCH');
  if(b.end+90000<=asOf){
   // Mirror conservative last-bar quote check, never infer a new close.
   if(b===bars.at(-1)&&!(Number.isSafeInteger(quote?.ts)&&quote.ts>=b.start&&quote.ts<=b.end&&Number.isFinite(quote.price)&&Math.abs(quote.price-b.close)<1e-7))return fail('LAST_QUOTE_UNVERIFIED');
   closed.push(b);
  }else excluded++;
  previous=b;
 }
 if(closed.length<minimum)return fail('INSUFFICIENT_CLOSED_HISTORY');
 const expected=[...slots.values()].filter(s=>s.start>=closed[0].start&&s.end+90000<=asOf);
 const observed=new Set(closed.map(b=>b.start));
 const missing=expected.filter(s=>!observed.has(s.start)).length;
 if(missing||closed.at(-1).end!==expected.at(-1)?.end)return fail('HISTORY_OR_LATEST_MISSING');
 return {status:'DIAGNOSTIC_MATCH',count:closed.length,excluded,missing,latestEnd:closed.at(-1).end,calendarVerified:false,sessionVerified:false,formalSignalsEnabled:false};
}
export function auditAggregation({bars,minutes,sessions,period,tick,asOf}){
 if(!Array.isArray(bars)||!Array.isArray(minutes)||!Number.isFinite(tick)||tick<=0||!Number.isSafeInteger(asOf))return fail('INVALID_AGGREGATION_INPUT');
 let slots;try{slots=compileSlots(sessions,period);}catch{return fail('INVALID_SESSION');}
 const map=new Map();let previous=-Infinity;
 for(const m of minutes){if(!ts(m.start)||m.start<=previous||m.end!==m.start+minute||m.end+90000>asOf||!validOHLC(m))return fail('INVALID_MINUTE');previous=m.start;map.set(m.start,m);}
 let comparable=0,matched=0,incomplete=0,latest='OUTSIDE_COVERAGE';previous=-Infinity;
 for(const b of bars){
  const s=slots.get(b.start);
  if(!s||s.end!==b.end||b.start<=previous||b.end+90000>asOf||!validOHLC(b))return fail('INVALID_NATIVE_BAR');previous=b.start;
  if(!minutes.length||b.start<minutes[0].start||b.end>minutes.at(-1).end)continue;
  const parts=s.minutes.map(t=>map.get(t));
  if(parts.some(x=>!x)){incomplete++;if(b===bars.at(-1))latest='INCOMPLETE';continue;}
  const o={open:parts[0].open,high:Math.max(...parts.map(x=>x.high)),low:Math.min(...parts.map(x=>x.low)),close:parts.at(-1).close};
  const ok=Object.keys(o).every(k=>Math.abs(o[k]-b[k])<=Math.max(1e-8,tick*1e-6));comparable++;matched+=Number(ok);if(b===bars.at(-1))latest=ok?'MATCH':'MISMATCH';
 }
 return {status:comparable>=10&&matched===comparable&&!incomplete&&latest==='MATCH'?'DIAGNOSTIC_MATCH':'BLOCKED',comparable,matched,incomplete,latest,independentExchangeVerified:false,formalSignalsEnabled:false};
}
