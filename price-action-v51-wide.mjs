// V5.1 expanded shadow audit, no changes to frozen research algorithms or production.
import {compareHybrid as original,causalSeries} from './price-action-v51-shadow.mjs';
export const COHORT=['BR2702','M2705','NI2702','I2705','CF2705','SP2705','SA2705','Y2705'];
export const PERIODS=[5,15,30,60];
const fin=Number.isFinite;
export function trendAlignment(base,higher,raw){
 const direction=raw?.direction??0;
 if(![1,-1].includes(direction))return {direction:0,reason:'DIRECTION_NOT_ALIGNED'};
 const valid=direction===1?['BULL_CHANNEL','STRONG_BULL']:['BEAR_CHANNEL','STRONG_BEAR'];
 if(!base||base.direction!==direction||!valid.includes(base.state)||!higher?.length||higher.some(x=>!x||x.direction!==direction||!valid.includes(x.state)))return {direction:0,reason:'TREND_ENVIRONMENT_UNCONFIRMED'};
 return {direction,reason:'DIRECTION_AND_TREND_ENVIRONMENT_ALIGNED'};
}
export function inspectCausality(rows,period,symbol,tick){
 const full=causalSeries(rows,period,symbol,tick),prefix=causalSeries(rows.slice(0,-20),period,symbol,tick);
 const prefixPass=JSON.stringify(full.slice(0,prefix.length))===JSON.stringify(prefix);
 const chronological=full.every((x,i)=>x.ts===rows[i+99].ts&&x.life.observedTs===x.ts&&x.events.every(e=>e.observedTs===x.ts&&e.observedIndex===i+99&&(!e.pivotIndices||e.pivotIndices.at(-1)+2<=e.observedIndex)));
 const unique=new Set();let duplicateConfirmations=0;
 for(const s of full)for(const e of s.events.filter(e=>e.status==='CONFIRMED')){const k=e.id+':'+e.type;if(unique.has(k))duplicateConfirmations++;unique.add(k);}
 return {prefixPass,chronological,duplicateConfirmations,comparedSnapshots:prefix.length,fullSnapshots:full.length,passed:prefixPass&&chronological&&duplicateConfirmations===0};
}
function describe(r){
 const m=r.multiPeriod;
 if(m?.status!=='RESEARCH_ONLY')return {status:'BLOCKED',reason:m?.reason??'MISSING',formalSignalsEnabled:false};
 const base=r.periods.find(p=>p.period===m.basePeriod)?.advanced;
 const trend=trendAlignment(base,m.higher,m.resonance);
 const temporal=m.higher.every(h=>fin(h.ts)&&h.ts<=m.baseTs&&m.baseTs-h.ts<=h.period*180000);
 const eligible=temporal&&trend.direction!==0&&m.score.researchEligible===true&&m.score.score>=80;
 return {status:'RESEARCH_ONLY',directionAlignment:m.resonance,trendEnvironmentAlignment:trend,temporalAlignment:temporal,score:m.score,advancedRiskGate:eligible?'RESEARCH_SCENARIO_ONLY':'BLOCKED',riskScenarios:m.riskScenarios.map(s=>eligible?s:{scenario:s.scenario,status:'BLOCKED',reason:'EXPANDED_CONTEXT_OR_SCORE_GATE',formalSignalsEnabled:false}),formalSignalsEnabled:false};
}
export function compareHybrid(input){
 const r=original(input);
 for(const p of r.periods){
  const q=input.reliability.find(x=>x.period===p.period),a=q?.providerPeriod?.aggregation;
  p.evidence={primary:q?.primary??null,grade:q?.grade??null,sourceReason:q?.sourceCheck?.reason??null,missingCount:q?.providerPeriod?.missingCount??null,aggregation:a?{latest:a.latest??null,comparable:a.comparable??null,matched:a.matched??null,mismatch:a.mismatch??null,incomplete:a.incomplete??null}:null};
  if(p.shadowStatus!=='OK')continue;
  try{p.causality=inspectCausality(input.history[p.period],p.period,input.symbol,input.spec.tick);}
  catch{p.causality={passed:false,error:'CAUSAL_AUDIT_ERROR'};}
  if(!p.causality.passed){p.shadowStatus='BLOCKED';p.reason='CAUSAL_AUDIT_FAILED';delete p.advanced;}
 }
 const complete=r.periods.every(p=>p.shadowStatus==='OK');
 const full=complete?describe(r):{status:'BLOCKED',reason:'REQUIRED_PERIOD_UNAVAILABLE',formalSignalsEnabled:false};
 const selected=r.periods.filter(p=>[15,60].includes(p.period));
 let standard={status:'BLOCKED',reason:'REQUIRED_PERIOD_UNAVAILABLE',formalSignalsEnabled:false};
 if(selected.length===2&&selected.every(p=>p.shadowStatus==='OK')){
  const q={...input.query,periods:[15,60]};
  standard=describe(original({...input,query:q}));
 }
 // Original multiPeriod contains hypothetical sizing; export reviewed contexts only.
 delete r.multiPeriod;
 return {...r,version:'V5.1-wide-shadow',contextComparisons:{allPeriods:full,standard15M60M:standard},formalSignalsEnabled:false,eligibleForPromotion:false};
}
