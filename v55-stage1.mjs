// V5.5 stage 1: schema and frozen-reference laboratory, never a live plan.
import {planRisk,simulateRisk,SCENARIOS} from './price-action-v47.mjs';
import {chronologicalFolds,replaySequential} from './price-action-v48.mjs';
import {integrate,COHORT} from './v52-integrated.mjs';
const F=Object.freeze({formalSignalsEnabled:false,eligibleForPromotion:false,realChartEnabled:false,publicHistoryExport:false,publicChartExport:false,realPlanEnabled:false,actualExecutionVerified:false,independentExchangeVerified:false,marketRequests:0});
const EPOCH=Date.UTC(2000,0,1),END=Date.UTC(2000,1,1);
const pos=x=>Number.isFinite(x)&&x>0;
const integer=x=>Number.isSafeInteger(x)&&x>=0;
const stamp=x=>integer(x)&&x>=EPOCH&&x<END;
const states=new Set(['BULL_CHANNEL','STRONG_BULL','BEAR_CHANNEL','STRONG_BEAR']);
const phases=new Set(['EARLY','DEVELOPING','MATURE','PULLBACK']);
const allowedEvent={H2:1,L2:-1,BULL_RETEST:1,BEAR_RETEST:-1};
const own=(o,k)=>Object.hasOwn(o??{},k);
const flagsOK=x=>Object.entries(F).every(([k,v])=>x?.[k]===v);
const block=reason=>({version:'V5.5-stage1',status:'BLOCKED',reason,...F});
const barOK=(b,p)=>b&&stamp(b.ts)&&stamp(b.startTs)&&b.ts===b.endTs&&b.startTs<b.ts&&b.ts-b.startTs===p*60000&&integer(b.index)&&['open','high','low','close'].every(k=>pos(b[k]))&&b.high>=Math.max(b.open,b.close,b.low)&&b.low<=Math.min(b.open,b.close);
const onTick=(x,t)=>pos(x)&&pos(t)&&Math.abs(x/t-Math.round(x/t))<=1e-7&&Number.isSafeInteger(Math.round(x/t));
export function scope(symbol,periods){
 if(typeof symbol!=='string'||!Array.isArray(periods)||!periods.length||new Set(periods).size!==periods.length||!periods.every(p=>[5,15,30,60].includes(p)))return block('IDENTITY_GATE');
 if(symbol==='I2705')return block('I2705_EXISTING_HOLD');
 if(symbol==='CF2705'&&periods.includes(60))return block('CF2705_60_EXISTING_LIMITED_CANDIDATE');
 if(!COHORT.includes(symbol))return block('OUTSIDE_V52_SCOPE');
 if(periods.length!==2||!periods.includes(15)||!periods.includes(60))return block('STAGE1_STANDARD_PAIR_ONLY');
 return block('REAL_PLAN_DISABLED_STAGE1');
}
// Schema validation is for synthetic data only. Passing it does not authenticate market data.
export function validateFrame(f){
 if(f?.version!=='V5.5-decision-frame-v1'||!flagsOK(f)||f.source!=='SYNTHETIC_FIXTURE'||f.symbol!=='SYNTHETIC'||f.market!=='SYNTHETIC'||f.snapshotId!=='STAGE1_FIXED_FIXTURE')return block('SYNTHETIC_SCOPE_GATE');
 const {asOf,base,higher,event,score,structure,spec,scenarioId}=f;
 if(!stamp(asOf)||!base||!higher||base.period!==15||higher.period!==60||base.symbol!==f.symbol||higher.symbol!==f.symbol||base.snapshotId!==f.snapshotId||higher.snapshotId!==f.snapshotId)return block('FRAME_IDENTITY_GATE');
 if(!barOK(base.bar,15)||!barOK(higher.bar,60)||base.bar.ts+90000>asOf||higher.bar.ts>base.bar.ts||base.bar.ts-higher.bar.ts>180*60000)return block('CLOSED_CLOCK_GATE');
 if(![1,-1].includes(base.direction)||higher.direction!==base.direction||!states.has(base.state)||!states.has(higher.state)||!base.state.includes(base.direction===1?'BULL':'BEAR')||!higher.state.includes(base.direction===1?'BULL':'BEAR'))return block('CONTEXT_GATE');
 for(const p of [base,higher]){
  if(!integer(p.count)||p.count<400||p.bar.index!==p.count-1||p.grade!=='SYNTHETIC_ONLY'||p.missingCount!==0||p.aggregation?.latest!=='MATCH'||!integer(p.aggregation?.comparable)||p.aggregation.comparable<10||p.aggregation.matched!==p.aggregation.comparable||p.aggregation.mismatch!==0||p.aggregation.incomplete!==0||p.causality?.passed!==true||p.causality.prefixPass!==true||p.causality.chronological!==true||p.causality.duplicateConfirmations!==0||p.causality.comparedSnapshots!==p.count-119||p.causality.fullSnapshots!==p.count-99)return block('FIXTURE_EVIDENCE_GATE');
 }
 const d=base.direction;
 if(!phases.has(base.lifecycle?.phase)||base.lifecycle.direction!==d||base.lifecycle.observedTs!==base.bar.ts||!phases.has(higher.lifecycle?.phase)||higher.lifecycle.direction!==d||higher.lifecycle.observedTs!==higher.bar.ts)return block('LIFECYCLE_GATE');
 if(!event||!own(allowedEvent,event.type)||allowedEvent[event.type]!==d||event.direction!==d||event.status!=='CONFIRMED'||event.symbol!==f.symbol||event.period!==15||event.observedTs!==base.bar.ts||event.observedIndex!==base.bar.index||!integer(event.originIndex)||event.originIndex>event.observedIndex||!stamp(event.originTs)||event.originTs>event.observedTs||event.observedTs-event.originTs!==(event.observedIndex-event.originIndex)*15*60000)return block('EVENT_TIME_GATE');
 if(!score||!integer(score.value)||score.value<80||score.value>100||score.researchEligible!==true||score.scoreIsProbability!==false||!Array.isArray(score.blockers)||score.blockers.length)return block('SCORE_GATE');
 if(!spec||!pos(spec.tick)||!pos(spec.multiplier)||spec.tick!==1||spec.multiplier!==10||!SCENARIOS.some(s=>s.id===scenarioId))return block('SPEC_SCENARIO_GATE');
 if(![base.bar,higher.bar].every(b=>['open','high','low','close'].every(k=>onTick(b[k],spec.tick))))return block('TICK_GATE');
 if(!structure||!onTick(structure.stop,spec.tick)||!onTick(structure.obstacle,spec.tick)||!onTick(structure.invalidation,spec.tick)||structure.observedTs!==base.bar.ts||!integer(structure.originIndex)||structure.originIndex>base.bar.index||structure.stop!==event.invalidation||d*(base.bar.close-structure.stop)<=0||d*(structure.obstacle-base.bar.close)<=0||d*(structure.invalidation-structure.stop)<0||structure.invalidation!==event.invalidation)return block('STRUCTURE_GATE');
 return {version:'V5.5-stage1',status:'SYNTHETIC_SCHEMA_ACCEPTED',...F};
}
function periodFixture(p,d){
 const ts=EPOCH+480*60*60000,n=480;
 return {period:p,symbol:'SYNTHETIC',snapshotId:'STAGE1_FIXED_FIXTURE',count:n,grade:'SYNTHETIC_ONLY',missingCount:0,aggregation:{latest:'MATCH',comparable:100,matched:100,mismatch:0,incomplete:0},causality:{passed:true,prefixPass:true,chronological:true,duplicateConfirmations:0,comparedSnapshots:n-119,fullSnapshots:n-99},direction:d,state:d===1?'BULL_CHANNEL':'BEAR_CHANNEL',lifecycle:{phase:'DEVELOPING',direction:d,observedTs:ts},bar:{index:n-1,startTs:ts-p*60000,endTs:ts,ts,open:100-d,high:102,low:98,close:100}};
}
// Test fixture metadata and anchors are invented and must never be treated as real evidence.
export function fixture(direction=1,scenarioId='BASE_ASSUMPTION'){
 const base=periodFixture(15,direction),higher=periodFixture(60,direction),ts=base.bar.ts,stop=100-direction*5;
 return {version:'V5.5-decision-frame-v1',source:'SYNTHETIC_FIXTURE',market:'SYNTHETIC',symbol:'SYNTHETIC',snapshotId:'STAGE1_FIXED_FIXTURE',asOf:ts+90000,base,higher,event:{symbol:'SYNTHETIC',period:15,type:direction===1?'H2':'L2',status:'CONFIRMED',direction,observedIndex:479,originIndex:475,observedTs:ts,originTs:ts-4*15*60000,invalidation:stop},score:{value:85,researchEligible:true,scoreIsProbability:false,blockers:[]},structure:{stop,obstacle:100+direction*45,invalidation:stop,observedTs:ts,originIndex:475},spec:{tick:1,multiplier:10},scenarioId,...F};
}
function reference(f,bars){
 const v=validateFrame(f);if(v.status!=='SYNTHETIC_SCHEMA_ACCEPTED')throw Error(v.reason);
 const p=planRisk({direction:f.base.direction,signal:f.base.bar,stop:f.structure.stop,obstacle:f.structure.obstacle,spec:f.spec,scenario:{...SCENARIOS.find(s=>s.id===f.scenarioId)},verified:true});
 if(p.status!=='PLANNED'||p.formalSignalsEnabled!==false)throw Error('REFERENCE_PLAN_GATE');
 const r=simulateRisk(p,bars);
 if(r.formalSignalsEnabled!==false)throw Error('REFERENCE_REPLAY_GATE');
 return {plan:p,replay:r};
}
// No caller-supplied series, account, scenario settings or plans are accepted on this execution path.
export function referenceLab(){
 const scenarios=[];
 for(const d of [1,-1])for(const s of SCENARIOS){
  const f=fixture(d,s.id),b=(open,high,low,close)=>({open,high,low,close});
  const cases={target:[b(100,d===1?145:101,d===1?99:55,d===1?135:65)],stop:[b(100,d===1?102:107,d===1?93:98,d===1?96:104)],both:[b(100,145,55,100)],gap:[b(100,102,98,100),d===1?b(70,72,69,71):b(130,132,129,131)],entryGap:[b(110,112,109,111)],timeout:[b(100,102,98,100)]};
  for(const [name,bars] of Object.entries(cases)){
   const {plan,replay}=reference(f,bars);
   // Export only fixture outcomes, never trade coordinates, lots, or a real account.
   scenarios.push({direction:d,scenario:s.id,case:name,status:replay.status,reason:replay.reason,positiveTarget:name==='target'&&replay.netR>=2,budgetRespected:plan.plannedTotalRisk<=plan.budget&&plan.plannedMargin<=plan.marginBudget,ambiguous:replay.ambiguous===true,stressBreach:replay.lossExceedsBudget===true});
  }
 }
 const rows=Array.from({length:480},(_,i)=>({ts:EPOCH+(i+1)*15*60000,open:100,high:i%12===1?145:102,low:i%12===7?93:98,close:100}));
 const signals=rows.map((r,i)=>i%6===0?{ts:r.ts,direction:1,stop:95,obstacle:145,eligible:true,verified:true,regime:'SYNTHETIC'}:null);
 const folds=chronologicalFolds(rows.length),cfg={rows,signals,folds,spec:{tick:1,multiplier:10},scenario:{...SCENARIOS[0]},maxHold:3};
 const r=replaySequential(cfg);
 const changed=rows.map((b,i)=>i>=folds[0].to?{...b,high:102,low:98}:b);
 const r2=replaySequential({...cfg,rows:changed});
 const empty=replaySequential({...cfg,signals:rows.map(()=>null)});
 return {version:'V5.5-stage1-reference-lab',syntheticOnly:true,scenarios,replayChecks:{fourFolds:folds.length===4,accounting:Math.abs(r.endEquity-r.startEquity-r.netCNY)<1e-7,nonempty:r.closed>0,counts:r.closed===r.wins+r.losses+r.flat,firstFoldInvariant:JSON.stringify(r.folds[0])===JSON.stringify(r2.folds[0]),emptyExpectancyNull:empty.closed===0&&empty.expectancyR===null,realizedOnly:r.drawdownBasis==='REALIZED_EQUITY_ONLY',formalDisabled:r.formalSignalsEnabled===false},...F};
}
// A public V5.2 report cannot supply real execution anchors. Always block real planning.
export function auditPublicReport(report){
 try{
  const p=integrate(report,{mode:'HYBRID'}),q=scope(p.model.symbol,p.model.periods.map(x=>x.period));
  const context=p.model.contexts.standard;
  return {...q,sourceVersion:p.originalVersion,symbol:p.model.symbol,periods:p.model.periods.map(x=>({period:x.period,baseAvailable:x.baseAvailable,advancedAvailable:x.advancedAvailable})),reason:q.reason==='REAL_PLAN_DISABLED_STAGE1'?'PUBLIC_REPORT_HAS_NO_AUTHORIZED_EXECUTION_ANCHORS':q.reason,sourceRiskGate:context.status==='BLOCKED'||context.risk==='封锁'?'BLOCKED':'RESEARCH_ONLY',sourceScore:context.status==='RESEARCH_ONLY'?context.score??null:null};
 }catch{return block('PUBLIC_REPORT_REJECTED');}
}
