// Static imports of frozen decisions; no dynamic code or network.
import {sourceDecision,aggregationDecision} from './price-action-v4.mjs';
import {shadowGate} from './price-action-v51-shadow.mjs';
import {alignClosed} from './price-action-v45.mjs';
import {LIMITS,CODE,MIN,PERIODS,CAP,FIELDS,slots,fixture,require,exact,equal} from './v55-f3a-safety.mjs';
function closed(raw,p,asOf){
 require(Array.isArray(raw)&&raw.length<=CAP[p]&&raw.length>0,'WINDOW');
 const expected=slots(p), index=new Map(expected.map((t,i)=>[t,i]));
 for(let i=0;i<raw.length;i++){
  const b=raw[i];
  require(exact(b,['id','startTs','endTs','ts',...FIELDS])&&Number.isSafeInteger(b.id)&&index.get(b.startTs)===b.id&&b.endTs===b.startTs+p*MIN&&b.ts===b.endTs&&b.startTs<=asOf,'ROW_ID_TIME');
  require(FIELDS.every(k=>Number.isFinite(b[k])&&b[k]>0&&Math.abs(b[k]*100-Math.round(b[k]*100))<1e-6)&&b.high>=Math.max(b.open,b.close,b.low)&&b.low<=Math.min(b.open,b.close),'OHLC');
  require(!i||b.id===raw[i-1].id+1,'SEQUENCE');
 }
 const rows=raw.slice(0,-1).filter(b=>b.ts+LIMITS.graceMs<=asOf);
 const want=expected.filter(t=>t>=raw[0].startTs&&t+p*MIN+LIMITS.graceMs<=asOf);
 require(equal(rows.map(b=>b.startTs),want),'CLOSURE_COVERAGE');
 require(rows.length>=(p===1?LIMITS.minuteMin:LIMITS.dualMin),'WARMUP');
 return rows;
}
function aggregation(rows,minute,p){
 const map=new Map(minute.map(b=>[b.startTs,b]));
 let comparable=0,matched=0,mismatch=0,incomplete=0,latest='OUTSIDE_COVERAGE';
 for(const b of rows){
  if(b.startTs<minute[0].startTs||b.endTs>minute.at(-1).ts)continue;
  const a=Array.from({length:p},(_,i)=>map.get(b.startTs+i*MIN));
  if(a.some(x=>!x)){incomplete++;if(b===rows.at(-1))latest='INCOMPLETE';continue;}
  comparable++;
  const ok=FIELDS.every(k=>Math.abs(b[k]-({open:a[0].open,close:a.at(-1).close,high:Math.max(...a.map(x=>x.high)),low:Math.min(...a.map(x=>x.low))})[k])<=1e-8);
  if(ok)matched++;else mismatch++;
  if(b===rows.at(-1))latest=ok?'MATCH':'MISMATCH';
 }
 return {comparable,matched,mismatch,incomplete,latest,matchRate:comparable?matched/comparable:0};
}
// Test-only: arbitrary externally supplied input cannot become trusted.
// Compare against deterministic fixture before invoking original decisions.
export function admitSynthetic(input){
 require(exact(input,['profile','asOf','frames'])&&['BULL','BEAR','RANGE'].includes(input.profile),'SYNTHETIC_SCOPE');
 require(equal(input,fixture(input.profile)),'FIXTURE_BINDING');
 const rows=Object.fromEntries(PERIODS.map(p=>[p,closed(input.frames[p],p,input.asOf)]));
 const evidence={};
 for(const p of [15,60]){
  const a=aggregation(rows[p],rows[1],p);
  const secondary={status:'CANDIDATE',cross:{latestSameTime:true,latestCloseMatch:true,overlap:1,matchRate:1},diagnostic:{latest:{primary:rows[p].at(-1),secondary:structuredClone(rows[p].at(-1))}}};
  // Explicit synthetic secondary fixture, not independent source proof.
  const source=sourceDecision(secondary,.01),ag=aggregationDecision(a);
  const label=rows[p].every(b=>b.ts===b.endTs);
  const r={period:p,status:source.status,contractIdentityVerified:input.profile!==null,researchEndLabel:label,candleCount:rows[p].length,lastOHLC:rows[p].at(-1)};
  const q={primary:'TQSDK',providerPeriod:{count:rows[p].length,missingCount:0,aggregation:a}};
  require(!ag.block&&!shadowGate(r,q,rows[p],{tick:.01,multiplier:10}),'ORIGINAL_GATE');
  evidence[p]={count:rows[p].length,aggregation:a,source:source.reason};
 }
 const h=alignClosed(rows[15].at(-1),rows[60],LIMITS.alignmentMs);
 require(h!==null,'ALIGNMENT');
 return {rows,evidence};
}
// Low-level checks for synthetic unit tests only; never authorization.
export const testChecks=Object.freeze({closed,aggregation});
