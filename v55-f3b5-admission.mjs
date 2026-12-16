import {sourceDecision,aggregationDecision} from './price-action-v4.mjs';
import {shadowGate} from './price-action-v51-shadow.mjs';
import {M,CODE,LIMITS,F,check,exact,integer,ms,digest} from './v55-f3b5-contract.mjs';
import {calendar} from './v55-f3b5-calendar.mjs';
import {fixture} from './v55-f3b5-fixture.mjs';
// This issuer is exclusively synthetic; no caller-provided authority or real rows.
const issued=new WeakMap();
export function issueOffline(profile){const data=fixture(profile),token=Object.freeze({});issued.set(token,{data,hash:digest(data)});return token;}
export function consumeOffline(token){check(issued.has(token),'TOKEN');const x=issued.get(token);issued.delete(token);check(digest(x.data)===x.hash,'BINDING');return validateSynthetic(x.data);}
function convert(raw,slots,p,asOf,tick){
 check(Array.isArray(raw)&&raw.length>1&&raw.length<=LIMITS[p],'WINDOW');
 const byStart=new Map(slots.map((s,id)=>[s.startTs,{...s,id}]));
 const rows=raw.map((b,i)=>{
  check(exact(b,['id','ns',...F,'firstSeen']),'ROW_SCHEMA');
  const startTs=ms(b.ns),s=byStart.get(startTs);
  check(s&&b.id===s.id&&(!i||b.id===raw[i-1].id+1)&&integer(b.firstSeen)&&b.firstSeen>=startTs&&b.firstSeen<=asOf&&(!i||b.firstSeen>=raw[i-1].firstSeen),'ROW_TIME');
  check(F.every(k=>Number.isFinite(b[k])&&b[k]>0&&Math.abs(b[k]/tick-Math.round(b[k]/tick))<1e-6)&&b.high>=Math.max(b.open,b.close,b.low)&&b.low<=Math.min(b.open,b.close),'OHLC');
  return {...s,ts:s.endTs,...Object.fromEntries(F.map(k=>[k,b[k]])),firstSeen:b.firstSeen};
 });
 const closed=rows.filter((b,i)=>i+1<rows.length&&b.ts+LIMITS.grace<=asOf&&rows[i+1].firstSeen<=asOf);
 const due=slots.filter(b=>b.startTs>=rows[0].startTs&&b.endTs+LIMITS.grace<=asOf);
 check(closed.length===due.length&&closed.every((b,i)=>b.startTs===due[i].startTs),'CLOSURE_COVERAGE');
 check(closed.length>=(p===1?600:400),'WARMUP');
 return closed.map((b,i)=>({...b,visibleAt:Math.max(b.ts+LIMITS.grace,rows[i+1].firstSeen)}));
}
function aggregation(rows,minutes){
 const map=new Map(minutes.map(b=>[b.startTs,b]));
 let comparable=0,matched=0,mismatch=0,incomplete=0,latest='OUTSIDE_COVERAGE';
 for(const b of rows){
  if(b.startTs<minutes[0].startTs||b.ts>minutes.at(-1).ts)continue;
  const a=[];for(let t=b.startTs;t<b.ts;t+=M)a.push(map.get(t));
  if(a.some(x=>!x)){incomplete++;if(b===rows.at(-1))latest='INCOMPLETE';continue;}
  const z={open:a[0].open,close:a.at(-1).close,high:Math.max(...a.map(x=>x.high)),low:Math.min(...a.map(x=>x.low))};
  const ok=F.every(k=>Math.abs(z[k]-b[k])<=LIMITS.tolerance);
  comparable++;matched+=+ok;mismatch+=+!ok;if(b===rows.at(-1))latest=ok?'MATCH':'MISMATCH';
 }
 return {comparable,matched,mismatch,incomplete,latest,matchRate:matched/Math.max(1,comparable)};
}
// Low-level test interface, NOT an authenticated real-data entry.
export function validateSynthetic(x){
 check(exact(x,['scope','contract','session','batch','quoteTs','asOf','tick','multiplier','sessions','frames','witness','secondary'])&&x.scope==='SYNTHETIC_ONLY'&&x.contract===CODE&&x.session==='SIM_SESSION_1'&&x.batch===1&&x.tick===.01&&x.multiplier===10,'SCOPE');
 check(integer(x.asOf)&&x.asOf>=Date.UTC(2000,0,1)&&x.asOf<Date.UTC(2001,0,1)&&integer(x.quoteTs)&&x.asOf-x.quoteTs>=0&&x.asOf-x.quoteTs<=LIMITS.quoteAge,'QUOTE_AGE');
 const slots=calendar(x.sessions),rows={},evidence={};
 for(const p of [1,15,60]){
  rows[p]=convert(x.frames[p],slots[p],p,x.asOf,x.tick);
  const b=rows[p].at(-1),w=x.witness[p];
  check(exact(w,['count','id','ts',...F])&&w.count===rows[p].length&&w.id===b.id&&w.ts===b.ts&&F.every(k=>w[k]===b[k]),'WITNESS');
  const s=x.secondary[p];check(exact(s,['ts','close','source','observedAt'])&&s.source==='SIM_SECONDARY'&&s.ts===b.ts&&integer(s.observedAt)&&s.observedAt>=b.visibleAt&&s.observedAt<=x.asOf&&Number.isFinite(s.close),'SECONDARY');
  const source=sourceDecision({status:'CANDIDATE',cross:{latestSameTime:true,latestCloseMatch:s.close===b.close,overlap:1,matchRate:s.close===b.close?1:0},diagnostic:{latest:{primary:b,secondary:s}}},x.tick);
  check(source.status==='PROVISIONAL','SOURCE');
  if(p===1)continue;
  const a=aggregation(rows[p],rows[1]);
  check(!aggregationDecision(a).block&&!shadowGate({period:p,status:source.status,contractIdentityVerified:true,researchEndLabel:true,candleCount:w.count,lastOHLC:w},{primary:'TQSDK',providerPeriod:{count:rows[p].length,missingCount:0,aggregation:a}},rows[p],{tick:x.tick,multiplier:x.multiplier}),'ORIGINAL_GATE');
  evidence[p]=a.comparable;
 }
 return {rows,evidence};
}
