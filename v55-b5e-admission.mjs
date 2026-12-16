import {sourceDecision,aggregationDecision} from './price-action-v4.mjs';
import {shadowGate,causalSeries} from './price-action-v51-shadow.mjs';
import {inspectCausality} from './price-action-v51-wide.mjs';
import {alignClosed} from './price-action-v45.mjs';
import {isDeepStrictEqual} from 'node:util';
import {M,S,P,F,LIMIT,LOCK,need,exact,age,ms,visible,calendar} from './v55-b5e-contract.mjs';
function convert(x,raw,slots,p,cut){
 need(Array.isArray(raw)&&raw.length>1&&raw.length<=LIMIT[p],'WINDOW');
 const byStart=new Map(slots.map((s,i)=>[s.startTs,i]));
 const all=raw.map((b,i)=>{exact(b,['id','ns','period','contract','generation','batch','first',...F]);const t=ms(b.ns),j=byStart.get(t);
 need(j!==undefined&&Number.isSafeInteger(b.id)&&b.id>=0&&b.period===p&&b.contract===x.contract&&b.generation===x.generation&&b.batch===x.batch&&Number.isSafeInteger(b.first)&&b.first>=t&&b.first<=cut,'ROW');
 if(i)need(raw[i-1].id+1===b.id&&byStart.get(ms(raw[i-1].ns))+1===j&&raw[i-1].first<=b.first,'SEQUENCE');
 need(F.every(k=>Number.isFinite(b[k])&&b[k]>0&&Math.abs(b[k]*100-Math.round(b[k]*100))<1e-6)&&b.high>=Math.max(b.open,b.close,b.low)&&b.low<=Math.min(b.open,b.close),'GRID');
 return {...slots[j],id:b.id,ts:slots[j].endTs,...Object.fromEntries(F.map(k=>[k,b[k]]))}});
 const due=slots.filter(s=>s.startTs>=all[0].startTs&&s.endTs+LIMIT.grace<=cut);need(due.length<raw.length,'SUCCESSOR');
 const closed=all.slice(0,due.length).map((b,i)=>{need(b.startTs===due[i].startTs,'COVERAGE');return {...b,visibleAt:visible(b.ts,all[i+1].startTs,raw[i+1].first,cut)}});
 need(closed.length>=(p===1?LIMIT.minute:LIMIT.dual),'WARMUP');return closed
}
function aggregate(rows,minutes){const map=new Map(minutes.map(b=>[b.startTs,b]));let matched=0;
 for(const b of rows){if(b.startTs<minutes[0].startTs)continue;const a=[];for(let t=b.startTs;t<b.ts;t+=M){const m=map.get(t);need(m&&m.ts===t+M,'INCOMPLETE');a.push(m)}
 const z={open:a[0].open,close:a.at(-1).close,high:Math.max(...a.map(m=>m.high)),low:Math.min(...a.map(m=>m.low))};need(F.every(k=>Math.abs(z[k]-b[k])<=LIMIT.tolerance),'AGGREGATE');matched++}
 need(matched>=LIMIT.aggregate,'TEN');const a={comparable:matched,matched,mismatch:0,incomplete:0,latest:'MATCH',matchRate:1};need(!aggregationDecision(a).block,'ORIGINAL_AGG');return a
}
function bind(x,p,rows,w,s,cut){
 const b=rows.at(-1);exact(w,['contract','generation','batch','period','count','id','ts',...F]);exact(s,['contract','generation','batch','period','source','ts','close','observedAt']);
 for(const v of [w,s])need(v.contract===x.contract&&v.generation===x.generation&&v.batch===x.batch&&v.period===p&&v.ts===b.ts,'BINDING');
 need(w.count===rows.length&&w.id===b.id&&F.every(k=>w[k]===b[k]),'LAST');
 need(s.source==='SIM_SECONDARY'&&Number.isSafeInteger(s.observedAt)&&s.observedAt>=b.visibleAt&&s.observedAt<=cut&&s.close===b.close,'SOURCE');
 const d=sourceDecision({status:'CANDIDATE',cross:{latestSameTime:true,latestCloseMatch:true,overlap:1,matchRate:1},diagnostic:{latest:{primary:b,secondary:s}}},.01);need(d.status==='PROVISIONAL'&&d.reason==='LATEST_CLOSE_MATCH','SOURCE');return d
}
function gate(p,rows,w,d,a){need(!shadowGate({period:p,status:d.status,contractIdentityVerified:true,researchEndLabel:true,candleCount:w.count,lastOHLC:w},{primary:'TQSDK',providerPeriod:{count:rows.length,missingCount:0,aggregation:a}},rows,{tick:.01,multiplier:10}),'ORIGINAL_GATE')}
const trace=(rows,p)=>causalSeries(rows,p,S,.01);
export function examine(x){
 need(x.scope==='SIM_B5_E2E'&&x.contract===S&&x.generation===1&&x.batch===1&&x.before===8&&x.after===8,'SCOPE');age(x.now,x.quote);
 exact(x.frames,['1','15','60']);exact(x.oracle,['1','15','60']);
 const slots=calendar(x.days),rows={},traces={};
 for(const p of P){const a=rows[p]=convert(x,x.frames[p],slots[p],p,x.now);need(a.length===x.oracle[p].length&&a.every((b,i)=>['id','ts','startTs','endTs',...F].every(k=>b[k]===x.oracle[p][i][k])),'ORACLE');
 if(p===1)continue;const full=traces[p]=trace(a,p),prefix=trace(a.slice(0,-20),p),audit=inspectCausality(a,p,S,.01);need(audit.passed&&full.length===a.length-99&&isDeepStrictEqual(full.slice(0,prefix.length),prefix),'TRACE')}
 need(Array.isArray(x.cutoffs)&&x.cutoffs.length===rows[15].length,'CUTOFFS');
 let accepted=0,excluded=0,rawRechecks=0,replays=0,gates=0,bindings=0;
 for(const [i,b] of rows[15].entries()){
 const e=x.cutoffs[i];exact(e,['id','cut','quote','witness','secondary']);need(e.id===b.id&&e.cut===b.visibleAt&&e.cut<=x.now,'CUTOFF');age(e.cut,e.quote);
 const cut=e.cut,m=rows[1].filter(v=>v.visibleAt<=cut&&v.ts<=b.ts),a=rows[15].slice(0,i+1),h=rows[60].filter(v=>v.visibleAt<=cut&&v.ts<=b.ts);
 if(m.length<LIMIT.minute||a.length<LIMIT.dual||h.length<LIMIT.dual||!alignClosed(b,h,LIMIT.align)){excluded++;continue}
 for(const [p,z] of [[1,m],[15,a],[60,h]]){
 const raw=x.frames[p].filter(v=>v.first<=cut),again=convert(x,raw,slots[p],p,cut).filter(v=>v.ts<=b.ts);need(isDeepStrictEqual(again,z)&&z.every(v=>v.visibleAt<=cut&&v.ts<=b.ts),'RECONVERT');rawRechecks++;
 const d=bind(x,p,z,e.witness[p],e.secondary[p],cut);bindings++;
 if(p===1)continue;const ag=aggregate(z,m);gate(p,z,e.witness[p],d,ag);gates++;
 need(isDeepStrictEqual(trace(z,p),traces[p].slice(0,z.length-99)),'PREFIX');replays++;
 }
 accepted++;
 }
 need(accepted>0&&accepted+excluded===rows[15].length,'EMPTY');
 // Require last cutoff itself to be admitted, not merely some historical sample.
 const last=rows[15].at(-1),h=rows[60].filter(v=>v.visibleAt<=last.visibleAt&&v.ts<=last.ts),m=rows[1].filter(v=>v.visibleAt<=last.visibleAt&&v.ts<=last.ts);
 need(m.length>=LIMIT.minute&&h.length>=LIMIT.dual&&rows[15].length>=LIMIT.dual&&alignClosed(last,h,LIMIT.align),'LATEST');
 return {status:'B5_E2E_SYNTHETIC_PASS',accepted,excluded,rawRechecks,replays,gates,bindings,...LOCK}
}
