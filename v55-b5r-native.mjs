import {M,P,F,LIMIT,need,exact,integer,ns,age,visible,source,hash} from './v55-b5r-contract.mjs';
import {compile} from './v55-b5r-calendar.mjs';
import {sourceDecision,aggregationDecision} from './price-action-v4.mjs';
import {shadowGate,causalSeries} from './price-action-v51-shadow.mjs';
import {inspectCausality} from './price-action-v51-wide.mjs';
import {alignClosed} from './price-action-v45.mjs';
import {isDeepStrictEqual} from 'node:util';
export function prepareSynthetic(x,pin,calendar){
 exact(x,['source','batch','before','after','observed','quote','tick','multiplier','frames','witness','secondary']);
 const binding=source(x.source,pin),slots=compile(calendar,pin.calendarDigest);
 need(integer(x.batch)&&x.batch>=1&&integer(x.before)&&x.before>=0&&x.before===x.after&&x.tick===.01&&x.multiplier===10,'SNAPSHOT');age(x.observed,x.quote);
 exact(x.frames,['1','15','60']);const rows={};
 for(const p of P){const raw=x.frames[p];need(Array.isArray(raw)&&raw.length>1&&raw.length<=LIMIT[p],'WINDOW');const byStart=new Map(slots[p].map((s,i)=>[s.startTs,i]));
 rows[p]=raw.map((r,i)=>{exact(r,['id','ns','period','contract','generation','batch',...F]);const t=ns(r.ns),j=byStart.get(t);
 need(j!==undefined&&integer(r.id)&&r.id>=0&&r.period===p&&r.contract===pin.contract&&r.generation===pin.generation&&r.batch===x.batch&&t<=x.observed,'NATIVE');
 if(i)need(r.id===raw[i-1].id+1&&j===byStart.get(ns(raw[i-1].ns))+1,'SEQUENCE');
 need(F.every(k=>Number.isFinite(r[k])&&r[k]>0&&Math.abs(r[k]/x.tick-Math.round(r[k]/x.tick))<1e-6)&&r.high>=Math.max(r.open,r.close,r.low)&&r.low<=Math.min(r.open,r.close),'GRID');
 return {...slots[p][j],id:r.id,ts:slots[p][j].endTs,...Object.fromEntries(F.map(k=>[k,r[k]]))}});
 // Current rolling window must include the calendar's latest started slot.
 need(rows[p].at(-1).startTs===slots[p].findLast(s=>s.startTs<=x.observed)?.startTs,'STALE_WINDOW');
 }
 return {binding,batch:x.batch,version:x.after,observed:x.observed,quote:x.quote,rows,witness:x.witness,secondary:x.secondary,contract:pin.contract,generation:pin.generation,tick:x.tick,multiplier:x.multiplier}
}
export function metadata(s,prior){
 const rows={};if(prior){need(s.binding===prior.binding&&s.batch===prior.batch+1&&s.version>=prior.version&&s.observed>prior.observed&&s.quote>=prior.quote,'EPOCH')}
 else need(s.batch===1,'BASELINE');
 for(const p of P){const a=s.rows[p],old=prior?.rows[p]??[],map=new Map(old.map(v=>[v.id,v]));let overlap=0;
 rows[p]=a.map((b,i)=>{const prev=map.get(b.id),digest=hash(b);if(prev){overlap++;need(prev.startTs===b.startTs&&prev.ts===b.ts,'REVISION');if(prev.immutable)need(prev.digest===digest,'REVISION')}
 else if(prior)need(b.id>old.at(-1).id,'ROLLBACK');
 return {id:b.id,startTs:b.startTs,ts:b.ts,digest,knownAt:prev?.knownAt??s.observed,baseline:prev?.baseline??!prior,immutable:i<a.length-1}});
 if(prior)need(overlap>0&&a.at(-1).id>=old.at(-1).id,'ROLLBACK');
 }
 return {binding:s.binding,batch:s.batch,version:s.version,observed:s.observed,quote:s.quote,rows,lastAdmitted:prior?.lastAdmitted??null}
}
function aggregate(rows,minute){const map=new Map(minute.map(b=>[b.startTs,b]));let matched=0;
 for(const b of rows){if(b.startTs<minute[0].startTs)continue;const a=[];for(let t=b.startTs;t<b.ts;t+=M){const m=map.get(t);need(m&&m.ts===t+M,'AGGREGATE_INCOMPLETE');a.push(m)}
 need(a.length>0,'AGGREGATE_INCOMPLETE');const z={open:a[0].open,close:a.at(-1).close,high:Math.max(...a.map(m=>m.high)),low:Math.min(...a.map(m=>m.low))};need(F.every(k=>Math.abs(z[k]-b[k])<=LIMIT.tolerance),'AGGREGATE_MISMATCH');matched++}
 need(matched>=LIMIT.aggregate&&rows.at(-1).startTs>=minute[0].startTs,'AGGREGATE_MIN');const a={comparable:matched,matched,mismatch:0,incomplete:0,latest:'MATCH',matchRate:1};need(!aggregationDecision(a).block,'AGGREGATE');return a}
function witness(s,p,a){
 const b=a.at(-1),w=s.witness[p],z=s.secondary[p];
 exact(w,['contract','generation','batch','period','count','id','ts',...F]);exact(z,['contract','generation','batch','period','source','ts','close','observedAt']);
 for(const x of [w,z])need(x.contract===s.contract&&x.generation===s.generation&&x.batch===s.batch&&x.period===p&&x.ts===b.ts,'WITNESS');
 need(w.count===a.length&&w.id===b.id&&F.every(k=>w[k]===b[k])&&z.source==='SIM_SECONDARY'&&z.close===b.close&&integer(z.observedAt)&&z.observedAt>=b.visibleAt&&z.observedAt<=s.observed,'WITNESS');
 const d=sourceDecision({status:'CANDIDATE',cross:{latestSameTime:true,latestCloseMatch:true,overlap:1,matchRate:1},diagnostic:{latest:{primary:b,secondary:z}}},s.tick);need(d.status==='PROVISIONAL','SOURCE');return {d,w}
}
// Only prospective cutoffs. Baseline bars are warmup known at capture, not historical first arrival.
export function cutoff(s,state){
 need(s.binding===state.binding&&s.batch===state.batch&&s.observed===state.observed&&s.quote===state.quote&&s.version===state.version&&s.batch>1,'CUTOFF_BINDING');age(s.observed,s.quote);
 const closed={};for(const p of P){const a=s.rows[p],m=state.rows[p];need(a.length===m.length,'BINDING');for(let i=0;i<a.length;i++)need(hash(a[i])===m[i].digest,'BINDING');
 const due=a.filter(b=>b.ts+LIMIT.grace<=s.observed);need(due.length<a.length,'SUCCESSOR');
 closed[p]=due.map((b,i)=>{need(m[i+1].id===b.id+1,'SUCCESSOR');return {...b,visibleAt:visible(b.ts,a[i+1].startTs,m[i+1].knownAt,s.observed)}});
 need(closed[p].length>=(p===1?LIMIT.minute:LIMIT.dual),'WARMUP');
 }
 const base=closed[15].at(-1),ix=closed[15].length;need(!state.rows[15][ix].baseline,'BASELINE_ONLY');need(state.lastAdmitted===null||base.ts>state.lastAdmitted,'DUPLICATE_CUTOFF');
 // Do not retrospectively align a high period whose actual capture is later.
 need(closed[60].at(-1).ts<=base.ts&&alignClosed(base,closed[60],LIMIT.alignment),'ALIGNMENT');
 exact(s.witness,['1','15','60']);exact(s.secondary,['1','15','60']);const stats={};
 for(const p of P){const a=closed[p],{d,w}=witness(s,p,a);if(p===1)continue;const ag=aggregate(a,closed[1]);
 need(!shadowGate({period:p,status:d.status,contractIdentityVerified:true,researchEndLabel:true,candleCount:w.count,lastOHLC:w},{primary:'TQSDK',providerPeriod:{count:a.length,missingCount:0,aggregation:ag}},a,{tick:s.tick,multiplier:s.multiplier}),'ORIGINAL_GATE');
 const trace=causalSeries(a,p,s.contract,s.tick),prefix=causalSeries(a.slice(0,-20),p,s.contract,s.tick),audit=inspectCausality(a,p,s.contract,s.tick);need(audit.passed&&isDeepStrictEqual(trace.slice(0,prefix.length),prefix),'CAUSAL');
 stats[p]={count:a.length,comparable:ag.comparable,trace:trace.at(-1)};
 }
 return stats // internal only; never returned by public preparation interface
}
