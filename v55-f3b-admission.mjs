// Separate candidate issuer, no import of F3-A fixture/admission/IPC.
import {sourceDecision,aggregationDecision} from './price-action-v4.mjs';
import {shadowGate} from './price-action-v51-shadow.mjs';
import {alignClosed} from './price-action-v45.mjs';
import {check,LIMITS,profiles} from './v55-f3b-policy.mjs';
const M=60000,T=Date.UTC(2000,0,3),D=270,CODE='SIM.B0001',F=['open','high','low','close'];
const issued=new WeakMap();
function expected(p){const a=[];for(let d=0;d<D;d++)for(let i=0;i<240;i+=p)a.push(T+d*86400000+(540+i)*M);return a;}
function issue(profile){
 check(profiles.includes(profile));
 const sign=profile==='BULL'?1:profile==='BEAR'?-1:0,asOf=T+(D-1)*86400000+722*M;
 const minutes=expected(1).map((startTs,id)=>{const close=(10000+sign*Math.floor(id/10)+Math.round(20*Math.sin(id/31)))/100;return {id,startTs,endTs:startTs+M,ts:startTs+M,open:close-.01,high:close+.02,low:close-.03,close};});
 const map=new Map(minutes.map(b=>[b.startTs,b])),frames={};
 for(const p of [1,15,60]){
  frames[p]=expected(p).map((startTs,id)=>({startTs,id})).filter(b=>b.startTs<=asOf).slice(-(p===1?8000:1024)).map(({startTs,id})=>{
   const parts=Array.from({length:p},(_,i)=>map.get(startTs+i*M)).filter(b=>b.ts<=asOf);
   const a=parts.length?parts:[map.get(startTs)];
   return {id,startTs,endTs:startTs+p*M,ts:startTs+p*M,open:a[0].open,high:Math.max(...a.map(b=>b.high)),low:Math.min(...a.map(b=>b.low)),close:a.at(-1).close};
  });
 }
 const token=Object.freeze({});issued.set(token,{profile,asOf,frames});return token;
}
function closed(raw,p,asOf){
 const times=expected(p),index=new Map(times.map((t,i)=>[t,i]));
 check(raw.length>0&&raw.length<=(p===1?8000:1024));
 for(let i=0;i<raw.length;i++){const b=raw[i];check(index.get(b.startTs)===b.id&&b.endTs===b.startTs+p*M&&b.ts===b.endTs&&b.startTs<=asOf&&(!i||b.id===raw[i-1].id+1)&&F.every(k=>Number.isFinite(b[k])&&b[k]>0&&Math.abs(b[k]*100-Math.round(b[k]*100))<1e-6)&&b.high>=Math.max(b.open,b.close,b.low)&&b.low<=Math.min(b.open,b.close));}
 const rows=raw.slice(0,-1).filter(b=>b.ts+LIMITS.graceMs<=asOf);
 const want=times.filter(t=>t>=raw[0].startTs&&t+p*M+LIMITS.graceMs<=asOf);
 check(rows.length===want.length&&rows.every((b,i)=>b.startTs===want[i])&&rows.length>=(p===1?600:400));return rows;
}
function agg(rows,minute,p){
 const map=new Map(minute.map(b=>[b.startTs,b]));let comparable=0,matched=0,mismatch=0,incomplete=0,latest='OUTSIDE_COVERAGE';
 for(const b of rows){
  if(b.startTs<minute[0].startTs||b.ts>minute.at(-1).ts)continue;
  const a=Array.from({length:p},(_,i)=>map.get(b.startTs+i*M));
  if(a.some(x=>!x)){incomplete++;if(b===rows.at(-1))latest='INCOMPLETE';continue;}
  const z={open:a[0].open,close:a.at(-1).close,high:Math.max(...a.map(x=>x.high)),low:Math.min(...a.map(x=>x.low))};
  const ok=F.every(k=>Math.abs(z[k]-b[k])<=1e-8);comparable++;matched+=+ok;mismatch+=+!ok;if(b===rows.at(-1))latest=ok?'MATCH':'MISMATCH';
 }
 return {comparable,matched,mismatch,incomplete,latest,matchRate:matched/Math.max(1,comparable)};
}
export function consume(token){
 check(issued.has(token));const {asOf,frames}=issued.get(token);issued.delete(token);
 const rows=Object.fromEntries([1,15,60].map(p=>[p,closed(frames[p],p,asOf)])),evidence={};
 for(const p of [15,60]){
  const a=agg(rows[p],rows[1],p),last=rows[p].at(-1);
  // Synthetic controls only, not actual source evidence.
  const source=sourceDecision({status:'CANDIDATE',cross:{latestSameTime:true,latestCloseMatch:true,overlap:1,matchRate:1},diagnostic:{latest:{primary:last,secondary:{...last}}}},.01);
  check(!aggregationDecision(a).block&&!shadowGate({period:p,status:source.status,contractIdentityVerified:true,researchEndLabel:true,candleCount:rows[p].length,lastOHLC:last},{primary:'TQSDK',providerPeriod:{count:rows[p].length,missingCount:0,aggregation:a}},rows[p],{tick:.01,multiplier:10}));
  evidence[p]=a.comparable;
 }
 check(alignClosed(rows[15].at(-1),rows[60],LIMITS.alignmentMs)!==null);
 return {rows,evidence,code:CODE};
}
export function syntheticToken(profile){return issue(profile);}
