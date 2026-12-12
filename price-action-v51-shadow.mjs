// V5.1 shadow comparison: V4.1 live gate first; V5 research modules never replace it.
import {analyze} from './analyze.mjs';
import {marketState} from './price-action-v4.mjs';
import {PatternMachine} from './price-action-v43.mjs';
import {TrendLifecycle} from './price-action-v44.mjs';
import {alignClosed,resonance} from './price-action-v45.mjs';
import {scoreOpportunity} from './price-action-v46.mjs';
import {planRisk,SCENARIOS} from './price-action-v47.mjs';
const fin=Number.isFinite,fields=['open','high','low','close'];
const validSpec=s=>fin(s?.tick)&&s.tick>0&&fin(s?.multiplier)&&s.multiplier>0;
export function shadowGate(r,q,rows,spec){
 if(r?.status!=='PROVISIONAL'||q?.primary!=='TQSDK'||r.contractIdentityVerified!==true||r.researchEndLabel!==true||!validSpec(spec))return 'V41_DATA_GATE';
 const a=q.providerPeriod?.aggregation;
 // Retain the stricter V4.9 research requirements, not merely the V4.1 latest-bar gate.
 if(q.providerPeriod?.missingCount!==0||a?.latest!=='MATCH'||!(a.comparable>=10)||a.mismatch!==0||a.incomplete!==0||a.matched!==a.comparable)return 'V49_AGGREGATION_OR_HISTORY_GATE';
 if(!Array.isArray(rows)||rows.length<400||rows.length!==r.candleCount||rows.length!==q.providerPeriod.count||rows.some((b,i)=>!Number.isSafeInteger(b.ts)||b.endTs!==b.ts||!(b.startTs<b.ts)||b.ts-b.startTs>r.period*60000||!fields.every(k=>fin(b[k])&&b[k]>0)||b.high<Math.max(b.open,b.close)||b.low>Math.min(b.open,b.close)||(i&&(b.ts<=rows[i-1].ts||b.startTs<rows[i-1].ts||b.id!==rows[i-1].id+1))))return 'V49_SERIES_GATE';
 const last=rows.at(-1);
 if(last.ts!==r.lastOHLC?.ts||!fields.every(k=>last[k]===r.lastOHLC[k]))return 'SNAPSHOT_MISMATCH';
 return null;
}
export function causalSeries(rows,period,contract,tick){
 const pat=new PatternMachine({tick}),life=new TrendLifecycle({tick}),snap=[];let prior={};
 for(let i=0;i<rows.length;i++){
  const b=rows[i],events=pat.step(b,prior);
  if(i<99)continue;
  // Same causal 300-bar rolling window as frozen V4.9.
  const w=rows.slice(Math.max(0,i-299),i+1),r=analyze(w),m=marketState(w,r),l=life.step(b,r,m);
  prior={...r,state:m.state};
  snap.push({...r,ts:b.ts,contract,period,state:m.state,life:l,events});
 }
 return snap;
}
const eventSummary=e=>({type:e.type,status:e.status,direction:e.direction,observedTs:e.observedTs,reason:e.reason??null});
const safeScore=s=>({score:s.score,points:s.points,blockers:s.blockers,researchEligible:s.researchEligible,scoreIsProbability:false,formalSignalsEnabled:false});
export function compareHybrid({symbol,query,results,reliability,history,spec,contextV4,opportunity,provider,asOf}){
 const out={version:'V5.1-shadow',baselineVersion:'4.1',researchBase:'V5.0',symbol,periods:[],formalSignalsEnabled:false,eligibleForPromotion:false,independentExchangeVerified:false,mode:'SHADOW_ONLY',asOf,baselineContext:contextV4?.context??null,baselineScore:opportunity?.score??null,notes:['Same V4.1 live snapshot; strict V4.9 history gate additionally applied.','V4.1 uses full history; advanced modules use causal rolling 300-bar window.','Research eligibility is not independent data certification or trade approval.','Hypothetical cost/margin scenarios; no real account sizing or orders.']};
 const map=new Map();
 for(const p of query.periods){
  const r=results.find(x=>x.period===p),q=reliability.find(x=>x.period===p),rows=history[p];
  const baseline={status:r?.status??'FAILED',grade:q?.grade??null,count:r?.status==='PROVISIONAL'?r.candleCount:null,lastTime:r?.status==='PROVISIONAL'?r.lastTime:null,state:r?.status==='PROVISIONAL'?r.marketState?.state:null,direction:r?.status==='PROVISIONAL'?r.direction:null,patterns:r?.status==='PROVISIONAL'?(r.patternResearch??[]).map(x=>({type:x.type,status:x.status})):[]};
  const reason=provider!=='TQSDK'?'PRIMARY_NOT_TQSDK':shadowGate(r,q,rows,spec);
  const rec={period:p,baseline,shadowStatus:'BLOCKED',reason,formalSignalsEnabled:false};
  out.periods.push(rec);
  if(reason)continue;
  try{
   const snapshots=causalSeries(rows,p,symbol,spec.tick),last=snapshots.at(-1);
   if(!last||last.ts!==rows.at(-1).ts)throw Error('SNAPSHOT_MISMATCH');
   const counts={};for(const s of snapshots)for(const e of s.events){const k=e.type+':'+e.status;counts[k]=(counts[k]??0)+1;}
   map.set(p,{rows,snapshots,last});
   Object.assign(rec,{shadowStatus:'OK',reason:null,advanced:{state:last.state,direction:last.direction,lifecycle:{phase:last.life.phase,reason:last.life.reason,direction:last.life.direction,episodeAge:last.life.episodeAge,observedTs:last.life.observedTs},latestEvents:last.events.map(eventSummary),recentEvents:snapshots.slice(-10).flatMap(s=>s.events.map(eventSummary)),eventCounts:counts,historyCount:rows.length,snapshotCount:snapshots.length,stateAgreement:baseline.state===last.state,directionAgreement:baseline.direction===last.direction,window:'ROLLING_300'}});
  }catch{rec.reason='SHADOW_MODULE_ERROR';}
 }
 const ps=[...query.periods].sort((a,b)=>a-b),base=map.get(ps[0]);
 out.multiPeriod={status:'BLOCKED',reason:'REQUIRED_PERIOD_UNAVAILABLE',formalSignalsEnabled:false};
 if(ps.length<2){out.multiPeriod.reason='MULTI_PERIOD_REQUIRED';return out;}
 if(!base||ps.some(p=>!map.has(p)))return out;
 const last=base.last,bar=base.rows.at(-1);
 // Only align higher closes observed at or before the base close, same contract.
 const higher=ps.slice(1).map(p=>alignClosed(last,map.get(p).snapshots,p*180000));
 const aligned=resonance(last,higher);
 const score=scoreOpportunity({base:last,higher,life:last.life,patterns:last.events,bar,verified:true,tick:spec.tick});
 const levels=[...(last.direction===1?last.resistanceCandidates:last.supportCandidates),...higher.filter(Boolean).flatMap(x=>last.direction===1?x.resistanceCandidates:x.supportCandidates)].filter(v=>fin(v)&&last.direction*(v-bar.close)>0);
 const obstacle=levels.length?levels.reduce((a,b)=>last.direction*(a-b)<0?a:b):null;
 const plans=SCENARIOS.map(s=>{
  if(!score.researchEligible||score.score<80||aligned.direction===0)return {scenario:s.id,status:'BLOCKED',reason:'RESEARCH_SCORE_OR_CONTEXT_GATE',formalSignalsEnabled:false};
  const p=planRisk({direction:last.direction,signal:bar,stop:score.referenceStop,obstacle,spec,scenario:s,verified:true});
  return {scenario:s.id,status:p.status,reason:p.reason??null,assumptions:{equity:s.equity,riskFraction:s.riskFraction,marginRate:s.marginRate,marginFraction:s.marginFraction,slipTicks:s.slipTicks,feeTicks:s.feeTicks,gapReserveTicks:s.gapReserveTicks,targetR:s.targetR},hypotheticalLots:p.lots??null,plannedRisk:p.plannedTotalRisk??null,plannedMargin:p.plannedMargin??null,formalSignalsEnabled:false};
 });
 out.multiPeriod={status:'RESEARCH_ONLY',basePeriod:ps[0],baseTs:last.ts,higher:ps.slice(1).map((p,i)=>({period:p,ts:higher[i]?.ts??null,direction:higher[i]?.direction??null,state:higher[i]?.state??null})),resonance:aligned,score:safeScore(score),riskScenarios:plans,formalSignalsEnabled:false};
 return out;
}
