// Stage6B: offline preflight and causal interface laboratory. No provider client, credentials,
// external files, real history executor, orders or authorization switch.
import {causalSeries,shadowGate} from './price-action-v51-shadow.mjs';
import {alignClosed,resonance} from './price-action-v45.mjs';
import {scoreOpportunity} from './price-action-v46.mjs';
import {planRisk,SCENARIOS} from './price-action-v47.mjs';
import {createHash} from 'node:crypto';

const F=Object.freeze({realHistoryEnabled:false,realPlanEnabled:false,realChartEnabled:false,formalSignalsEnabled:false,eligibleForPromotion:false,publicHistoryExport:false,marketRequests:0});
const MIN=60000,DAY=86400000,T=Date.UTC(2000,0,3),SYMBOL='SYNTHETIC_A',CODE='SIM.A0001',fields=['open','high','low','close'];
const dig=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const deny=reason=>({status:'BLOCKED',reason,...F});
const positive=n=>Number.isFinite(n)&&n>0,integer=n=>Number.isSafeInteger(n);
const tickOK=(v,t)=>positive(v)&&Math.abs(v/t-Math.round(v/t))<1e-6;
const expectedCodes=Object.freeze({RU2705:'SHFE.ru2705',SH2701:'CZCE.SH701',EG2701:'DCE.eg2701',AU2702:'SHFE.au2702',BR2702:'SHFE.br2702',M2705:'DCE.m2705',NI2702:'SHFE.ni2702',SP2705:'SHFE.sp2705',SA2705:'CZCE.SA705',Y2705:'DCE.y2705'});
// This is a public preflight status, not an authorizer. Even a forged "true" assertion
// or a valid-looking report cannot reach private validation or run historical execution.
export function realPreflight(_untrusted){
 return {...deny('REAL_RESEARCH_AUTHORIZATION_AND_EXECUTOR_UNAVAILABLE'),accountTier:'UNKNOWN',rightsEvidence:'NOT_VERIFIED',historicalRows:null,verifiedContractCount:0,verifiedCalendar:false,verifiedRollMapping:false,actualCostsVerified:false,actualExecutionVerified:false,sourceIntervalVerified:false,independentExchangeVerified:false,expectedCodeCandidates:expectedCodes,freshHoldout:'NOT_STARTED'};
}
const iso=t=>new Date(t).toISOString().slice(0,10);
function calendar(n=125){
 const out=[];let prev=null;
 for(let t=T;out.length<n;t+=DAY){
  const w=new Date(t).getUTCDay();if(w===0||w===6||t===T+7*DAY)continue;
  // Explicit artificial calendar, not a claim about Chinese exchange schedules.
  // Night session belongs to the following listed trading day, not civil midnight.
  const sessions=[...(prev===null?[]:[[prev+21*60*MIN,prev+23*60*MIN]]),[t+9*60*MIN,t+11*60*MIN]];
  out.push({day:iso(t),date:t,sessions});prev=t;
 }
 return out;
}
function makeFixture(){
 const days=calendar(),slots=days.flatMap(d=>d.sessions.flatMap(([a,b])=>Array.from({length:(b-a)/MIN},(_,i)=>({startTs:a+i*MIN,endTs:a+(i+1)*MIN,day:d.day}))));
 let close=100;
 const minute=slots.map((s,id)=>{
  const open=close,drift=[.03,-.025,.015,-.01][Math.floor(id/500)%4];
  close=Math.round((open+drift+Math.sin(id*.13)*.07)*100)/100;
  return {id,contract:CODE,...s,ts:s.endTs,open,close,high:Math.round((Math.max(open,close)+.03)*100)/100,low:Math.round((Math.min(open,close)-.03)*100)/100};
 });
 const native=p=>days.flatMap(d=>d.sessions.flatMap(([a,b])=>Array.from({length:(b-a)/(p*MIN)},(_,i)=>{const start=a+i*p*MIN,end=start+p*MIN,parts=minute.filter(r=>r.startTs>=start&&r.endTs<=end);
 return {contract:CODE,day:d.day,startTs:start,endTs:end,ts:end,open:parts[0].open,close:parts.at(-1).close,high:Math.max(...parts.map(r=>r.high)),low:Math.min(...parts.map(r=>r.low))};}))).map((b,id)=>({...b,id}));
 const last=minute.at(-1).endTs;
 return {source:'SYNTHETIC_FIXED',symbol:SYMBOL,code:CODE,snapshotId:'SYNTHETIC_SNAPSHOT_1',asOf:last+90000,calendar:days,minutes:minute,periods:{15:native(15),60:native(60)},spec:{source:'SYNTHETIC_FIXED',code:CODE,tick:.01,multiplier:10,marginRate:.15,maxLots:8,fee:{open:1,closeToday:3,closePrior:1},validFrom:minute[0].startTs,validUntil:last+DAY},mapping:{source:'SYNTHETIC_FIXED',code:CODE,listedFrom:minute[0].startTs,lastTradeEnd:last+DAY,roll:false},originalGate:{15:'PROVISIONAL',60:'PROVISIONAL'}};
}
const FIXTURE=makeFixture();
function validate(x){
 if(x?.source!=='SYNTHETIC_FIXED'||x.symbol!==SYMBOL||x.code!==CODE||x.snapshotId!=='SYNTHETIC_SNAPSHOT_1')return deny('SOURCE_OR_IDENTITY');
 const s=x.spec,m=x.mapping;
 if(!s||s.source!=='SYNTHETIC_FIXED'||s.code!==CODE||!positive(s.tick)||!integer(s.multiplier)||s.multiplier<=0||!positive(s.marginRate)||s.marginRate>1||!integer(s.maxLots)||s.maxLots<1||!['open','closeToday','closePrior'].every(k=>Number.isFinite(s.fee?.[k])&&s.fee[k]>=0)||!integer(s.validFrom)||!integer(s.validUntil)||s.validFrom>=s.validUntil)return deny('SPEC_UNKNOWN');
 if(!m||m.source!=='SYNTHETIC_FIXED'||m.code!==CODE||m.roll!==false||!integer(m.listedFrom)||!integer(m.lastTradeEnd)||m.listedFrom>=m.lastTradeEnd)return deny('CONTRACT_MAPPING');
 // Compare to separately generated fixed calendar; a missing day or self-declared
 // "verified" flag is not accepted as independent calendar evidence.
 if(!Array.isArray(x.calendar)||dig(x.calendar)!==dig(calendar(x.calendar.length)))return deny('CALENDAR_UNKNOWN_OR_CHANGED');
 if(!integer(x.asOf)||x.asOf>=Date.UTC(2001,0,1))return deny('ASOF_GATE');
 const expected=x.calendar.flatMap(d=>d.sessions.flatMap(([a,b])=>Array.from({length:(b-a)/MIN},(_,i)=>({day:d.day,startTs:a+i*MIN,endTs:a+(i+1)*MIN}))));
 if(expected[0].startTs<Math.max(s.validFrom,m.listedFrom)||expected.at(-1).endTs>=Math.min(s.validUntil,m.lastTradeEnd))return deny('SPEC_OR_CONTRACT_WINDOW');
 const rowOK=(b,e,i)=>b&&b.contract===CODE&&b.id===i&&b.day===e.day&&b.startTs===e.startTs&&b.endTs===e.endTs&&b.ts===e.endTs&&b.ts+90000<=x.asOf&&fields.every(k=>tickOK(b[k],s.tick))&&b.high>=Math.max(b.open,b.close,b.low)&&b.low<=Math.min(b.open,b.close);
 if(!Array.isArray(x.minutes)||x.minutes.length!==expected.length||x.minutes.some((b,i)=>!rowOK(b,expected[i],i)))return deny('MINUTE_COVERAGE_OR_CLOSURE');
 const minute=new Map(x.minutes.map(b=>[b.startTs,b])),summary={};
 for(const p of [15,60]){
  if(x.originalGate?.[p]!=='PROVISIONAL')return deny('ORIGINAL_PERIOD_BLOCK');
  const rows=x.periods?.[p],slots=x.calendar.flatMap(d=>d.sessions.flatMap(([a,b])=>Array.from({length:(b-a)/(p*MIN)},(_,i)=>({day:d.day,startTs:a+i*p*MIN,endTs:a+(i+1)*p*MIN}))));
  if(!Array.isArray(rows)||rows.length<400||rows.length!==slots.length||rows.some((b,i)=>!rowOK(b,slots[i],i)))return deny('PERIOD_COVERAGE_OR_CLOSURE');
  for(const b of rows){const parts=Array.from({length:p},(_,j)=>minute.get(b.startTs+j*MIN));if(parts.some(r=>!r||r.day!==b.day))return deny('AGGREGATION_INCOMPLETE');
   const a={open:parts[0].open,close:parts.at(-1).close,high:Math.max(...parts.map(r=>r.high)),low:Math.min(...parts.map(r=>r.low))};
   if(fields.some(k=>Math.abs(a[k]-b[k])>1e-8))return deny('AGGREGATION_MISMATCH');
  }
  // Original gate is reused ONLY on synthetic fixtures; these temporary test flags
  // do not authenticate a provider or authorize a real data set.
  const ag={latest:'MATCH',comparable:rows.length,matched:rows.length,mismatch:0,incomplete:0};
  const g=shadowGate({status:'PROVISIONAL',contractIdentityVerified:true,researchEndLabel:true,period:p,candleCount:rows.length,lastOHLC:rows.at(-1)},{primary:'TQSDK',providerPeriod:{missingCount:0,count:rows.length,aggregation:ag}},rows,s);
  if(g)return deny(g);
  summary[p]={bars:rows.length,aggregation:ag};
 }
 return {status:'SYNTHETIC_SCHEMA_ACCEPTED',summary,days:x.calendar.length,minutes:x.minutes.length,...F};
}
// Exact reconstruction of analyze.mjs levels. Confirmed swings use two right
// bars, exclude the signal bar, retain the last five of each side.
function provenance(rows,i,d){
 const history=rows.slice(Math.max(0,i-100),i),recent=rows.slice(Math.max(0,i-19),i+1),prior=rows.slice(Math.max(0,i-20),i),bar=rows[i];
 const map=new Map(),add=(v,k)=>{if(!map.has(v))map.set(v,new Set());map.get(v).add(k);};
 const swings={high:[],low:[]};
 for(let j=2;j<history.length-2;j++){
  const r=history[j],n=history.slice(j-2,j+3).filter((_,k)=>k!==2);
  if(n.every(q=>r.high>q.high))swings.high.push(r.high);
  if(n.every(q=>r.low<q.low))swings.low.push(r.low);
 }
 for(const k of ['high','low'])for(const v of swings[k].slice(-5))add(v,'CONFIRMED_SWING');
 const extreme=(a,k)=>k==='high'?Math.max(...a.map(r=>r.high)):Math.min(...a.map(r=>r.low));
 for(const k of ['high','low']){
  const v=extreme(recent,k);
  if(recent.slice(0,-1).some(r=>r[k]===v))add(v,'HISTORICAL_RANGE20');
  if(bar[k]===v)add(v,'CURRENT_BAR_EXTREME');
 }
 const ordered=(m,side)=>[...m.keys()].filter(v=>side*(v-bar.close)>0).sort((a,b)=>side*(a-b)).slice(0,3);
 const original={resistanceCandidates:ordered(map,1),supportCandidates:ordered(map,-1)};
 const revised=new Map();
 for(const [v,k] of map)if(k.has('CONFIRMED_SWING')||k.has('HISTORICAL_RANGE20'))revised.set(v,new Set(k));
 // Restore previous completed 20-bar range even if the current bar set a new high/low.
 if(prior.length===20)for(const k of ['high','low']){const v=extreme(prior,k);if(!revised.has(v))revised.set(v,new Set());revised.get(v).add('PREVIOUS_RANGE20');}
 return {map,original,revised:{resistanceCandidates:ordered(revised,1),supportCandidates:ordered(revised,-1)}};
}
const levelKey=d=>d===1?'resistanceCandidates':'supportCandidates';
function closest(s,h,d,close){const a=[...(s[levelKey(d)]??[]),...(h?.[levelKey(d)]??[])].filter(v=>Number.isFinite(v)&&d*(v-close)>0);return a.length?a.reduce((u,v)=>d*(u-v)<0?u:v):null;}
function derive(x,limit=null){
 const b=x.periods[15].slice(0,limit??x.periods[15].length),h=x.periods[60].filter(r=>r.ts<=b.at(-1).ts);
 const low=causalSeries(b,15,SYMBOL,x.spec.tick),high=causalSeries(h,60,SYMBOL,x.spec.tick);
 const out=[];
 for(let i=399;i<b.length;i++){
  const s=low[i-99],bar=b[i],d=s.direction,higher=alignClosed(s,high,60*180000);
  const aligned=higher&&h.findIndex(r=>r.ts===higher.ts)>=399;
  const prior=low[i-100],before=b[i-2];
  const score=scoreOpportunity({base:s,higher:aligned?[higher]:[],life:s.life,patterns:s.events,bar,verified:true,tick:x.spec.tick});
  const p=provenance(b,i,d),hi=aligned?h.findIndex(r=>r.ts===higher.ts):-1,hp=hi>=0?provenance(h,hi,d):null;
  for(const k of ['resistanceCandidates','supportCandidates']){
   if(dig(p.original[k])!==dig(s[k])||(hp&&dig(hp.original[k])!==dig(higher[k])))throw Error('PROVENANCE_RECONSTRUCTION');
  }
  // Alternative changes ONLY base-period obstacle list. Higher-period levels
  // remain frozen; ties to historical levels survive. Unknown is never infinite room.
  const revised={...s,...p.revised},candidateScore=scoreOpportunity({base:revised,higher:aligned?[higher]:[],life:s.life,patterns:s.events,bar,verified:true,tick:x.spec.tick});
  for(const k of ['context','structure','lifecycle','location','signalBar','pattern'])if(score.points[k]!==candidateScore.points[k])throw Error('NON_ROOM_SCORE_CHANGED');
  if(score.referenceStop!==candidateScore.referenceStop)throw Error('STOP_CHANGED');
  const levels=[...(d===1?s.resistanceCandidates??[]:s.supportCandidates??[]),...(aligned?(d===1?higher.resistanceCandidates??[]:higher.supportCandidates??[]):[])].filter(v=>Number.isFinite(v)&&d*(v-bar.close)>0);
  const obstacle=levels.length?levels.reduce((a,v)=>d*(a-v)<0?a:v):null;
  const events=s.events.filter(e=>e.status==='CONFIRMED'&&e.observedTs===bar.ts&&e.direction===d&&e.originIndex<e.observedIndex&&positive(e.level)&&positive(e.invalidation));
  const models=[];if(events.some(e=>e.type===(d===1?'H2':'L2')&&e.reason==='CLOSED_BAR_ATTEMPT'))models.push('H2_L2_CONFIRMED');
  if(events.some(e=>e.type===(d===1?'BULL_RETEST':'BEAR_RETEST')&&e.reason==='RETEST_FOLLOW_THROUGH'))models.push('BREAKOUT_RETEST_CONFIRMED');
  if(models.length&&s.state===(d===1?'BULL_CHANNEL':'BEAR_CHANNEL')&&prior?.life?.phase==='PULLBACK'&&prior.life.observedTs===b[i-1].ts&&prior.direction===d&&d*(b[i-1].close-before.close)<0)models.push('TREND_PULLBACK_CANDIDATE');
  const direction=aligned?resonance(s,[higher]).direction:0;
  const invalid=events.filter(e=>models.includes('H2_L2_CONFIRMED')&&e.type===(d===1?'H2':'L2')||models.includes('BREAKOUT_RETEST_CONFIRMED')&&e.type===(d===1?'BULL_RETEST':'BEAR_RETEST')).map(e=>e.invalidation);
  const stop=positive(score.referenceStop)&&invalid.length?invalid.reduce((a,v)=>d===1?Math.min(a,v):Math.max(a,v),score.referenceStop):null;
  const gates=[];
  if(!aligned)gates.push('HIGHER_WARMUP_OR_TIME');
  if(!aligned||direction!==d||d===0)gates.push('RESONANCE');
  gates.push(...score.blockers.map(v=>'SCORE:'+v));
  if(score.score<80)gates.push('SCORE_LT_80');
  if(!models.length)gates.push('NO_P0_MODEL');
  const plans=SCENARIOS.map(scenario=>planRisk({direction:d,signal:bar,stop,obstacle,spec:x.spec,scenario,verified:gates.length===0}));
  const risk=plans.map(p=>p.status),riskReasons=plans.map(p=>p.reason??null);
  const alternativeObstacle=closest(revised,aligned?higher:null,d,bar.close),alternativeGates=gates.filter(g=>!g.startsWith('SCORE:')&&g!=='SCORE_LT_80');
  alternativeGates.push(...candidateScore.blockers.map(v=>'SCORE:'+v));if(candidateScore.score<80)alternativeGates.push('SCORE_LT_80');
  const alternativePlans=SCENARIOS.map(scenario=>planRisk({direction:d,signal:bar,stop,obstacle:alternativeObstacle,spec:x.spec,scenario,verified:alternativeGates.length===0}));
  const sources=[];
  if(obstacle!==null&&s[levelKey(d)].includes(obstacle))for(const tag of p.map.get(obstacle)??[])sources.push('15M:'+tag);
  if(obstacle!==null&&aligned&&higher[levelKey(d)].includes(obstacle))for(const tag of hp.map.get(obstacle)??[])sources.push('60M:'+tag);
  if(obstacle!==null&&!sources.length)throw Error('MISSING_PROVENANCE');
  const ownOnly=sources.length===1&&sources[0]==='15M:CURRENT_BAR_EXTREME';
  if(obstacle!==null&&!ownOnly&&alternativeObstacle!==null&&d*(alternativeObstacle-obstacle)>1e-8)throw Error('HISTORICAL_OBSTACLE_REMOVED');
  const alternative={score:candidateScore.score,gates:alternativeGates,obstacle:alternativeObstacle,eligible:alternativeGates.length===0&&alternativePlans.every(r=>r.status==='PLANNED'),risk:alternativePlans.map(r=>r.status),riskReasons:alternativePlans.map(r=>r.reason??null)};

  const rawHi=h.findLastIndex(r=>r.ts<=bar.ts),rawHigher=rawHi>=99?high[rawHi-99]:null;
  const warm=rawHi>=399,age=rawHigher?bar.ts-rawHigher.ts:null,ageOK=age!==null&&age>=0&&age<=60*180000;
  if(!!aligned!==Boolean(warm&&ageOK))throw Error('ALIGNMENT_EQUIVALENCE');
  const diagAlternative=SCENARIOS.map(scenario=>{const p=planRisk({direction:d,signal:bar,stop,obstacle:alternativeObstacle,spec:x.spec,scenario,verified:true});return p.status==='PLANNED'?'PLANNED_DIAGNOSTIC':p.reason;});
  const scoreFacts={points:score.points,alternativePoints:candidateScore.points,warm,ageOK,rawHigherIndex:rawHi,higherAgeMinutes:age===null?null:age/MIN,baseDirection:d,baseBias:s.structureBias,baseConfidence:s.structureConfidence,higherDirection:rawHigher?.direction??null,higherBias:rawHigher?.structureBias??null,higherState:rawHigher?.state??null,lifeDirection:s.life.direction,lifeReason:s.life.reason,lifeAge:s.life.phaseAge,lifeCurrent:s.life.observedTs===bar.ts,priorLife:prior?.life?.phase??null,priorLifeDirection:prior?.life?.direction??null,priorDirection:prior?.direction??null,priorState:prior?.state??null,priorEpisodeSame:!!s.life.episodeId&&s.life.episodeId===prior?.life?.episodeId,resonanceReason:aligned?resonance(s,[higher]).reason:'WARMUP_OR_AGE',alternativeRiskDiagnostic:diagAlternative};
  const diagnostic=SCENARIOS.map(scenario=>planRisk({direction:d,signal:bar,stop,obstacle,spec:x.spec,scenario,verified:true}).reason??null);
  out.push({index:i,ts:bar.ts,availableTs:bar.ts+90000,higherTs:aligned?higher.ts:null,state:s.state,life:s.life.phase,score:score.score,models,eligible:gates.length===0&&risk.every(r=>r==='PLANNED'),risk,riskReasons,diagnostic,gates,d,stop,obstacle,atr:s.atr14,invalidations:invalid,confirmedEvents:events.map(e=>({id:e.id,type:e.type,originIndex:e.originIndex,observedIndex:e.observedIndex,observedTs:e.observedTs,invalidation:e.invalidation})),higherState:aligned?higher.state:null,scoreFacts,sources,ownOnly,alternative,roomR:score.roomR??null,alternativeRoomR:candidateScore.roomR??null});
 }
 return {out,base:low.length,higher:high.length};
}

const PROFILES=[
 [12,2.5,.55,210,27,3.2,.06],[16,4,.8,170,19,2.7,.08],[8,3.5,.45,260,34,2.3,.04],[18,2,1.1,310,16,4.1,.10]
];
// All eight price-only profiles fixed before execution. No score/event injection.
function alternate(p,d){
 const days=calendar(180),slots=days.flatMap(q=>q.sessions.flatMap(([a,b])=>Array.from({length:(b-a)/MIN},(_,i)=>({startTs:a+i*MIN,endTs:a+(i+1)*MIN,day:q.day}))));
 const cents=x=>Math.round(x*100)/100;let close=100,prior=100;const minutes=[];
 for(let i=0;i<slots.length/15;i++){
  const target=cents(100+d*(p[0]*Math.sin(i/p[3])+p[1]*Math.sin(i/p[4])+p[2]*Math.sin(i/p[5])+p[6]*Math.sin(i*12.9898))),start=prior;
  for(let j=0;j<15;j++){const id=i*15+j,s=slots[id],open=close;close=cents(start+(target-start)*(j+1)/15);minutes.push({id,contract:CODE,...s,ts:s.endTs,open,close,high:Math.max(open,close),low:Math.min(open,close)});}
  prior=target;
 }
 const periods={};for(const p of [15,60])periods[p]=Array.from({length:minutes.length/p},(_,id)=>{
  const a=minutes.slice(id*p,(id+1)*p),start=a[0],end=a.at(-1);
  if(start.day!==end.day||end.endTs-start.startTs!==p*MIN)throw Error('SYNTHETIC_SESSION_SPLIT');
  return {id,contract:CODE,day:start.day,startTs:start.startTs,endTs:end.endTs,ts:end.ts,open:start.open,close:end.close,high:Math.max(...a.map(r=>r.high)),low:Math.min(...a.map(r=>r.low))};
 });
 const last=minutes.at(-1).ts;
 return {...FIXTURE,calendar:days,minutes,periods,asOf:last+90000,spec:{...FIXTURE.spec,validFrom:minutes[0].startTs,validUntil:last+DAY},mapping:{...FIXTURE.mapping,listedFrom:minutes[0].startTs,lastTradeEnd:last+DAY}};
}
function counts(frames){
 const candidates=frames.filter(r=>r.models.length),all={},first={},risk={},diagnostic={},modelCounts={};
 for(const f of candidates){
  for(const m of f.models)modelCounts[m]=(modelCounts[m]??0)+1;
  for(const g of new Set(f.gates))all[g]=(all[g]??0)+1;
  const k=f.gates[0]??(f.risk.every(x=>x==='PLANNED')?'PASS':'DUAL_COST_RISK');first[k]=(first[k]??0)+1;
  for(const [i,r] of f.riskReasons.entries())if(r)risk[SCENARIOS[i].id+':'+r]=(risk[SCENARIOS[i].id+':'+r]??0)+1;
  for(const [i,r] of f.diagnostic.entries())if(r)diagnostic[SCENARIOS[i].id+':'+r]=(diagnostic[SCENARIOS[i].id+':'+r]??0)+1;
 }
 return {frames:frames.length,candidates:candidates.length,alignedCandidates:candidates.filter(f=>f.higherTs!==null).length,scoreGatePassed:candidates.filter(f=>!f.gates.length).length,eligible:candidates.filter(f=>f.eligible).length,models:modelCounts,allBlockers:all,firstBlockers:first,actualRiskReasons:risk,diagnosticRiskIgnoringScore:diagnostic};
}

// Private execution closure: no exported frame or order input.
const runNaturalTape=(()=>{
const F=Object.freeze({syntheticOnly:true,formalSignalsEnabled:false,realPlanEnabled:false,realChartEnabled:false,eligibleForPromotion:false,actualExecutionVerified:false,publicHistoryExport:false,publicChartExport:false,marketRequests:0});
const MS=900000,DAY=86400000,T=Date.UTC(2000,0,3),INITIAL=5000000;
const POLICY=Object.freeze({trade:.01,day:.02,portfolio:.02,cluster:.01,margin:.30,drawdown:.10,streak:3});
const MODELS=['H2_L2_CONFIRMED','BREAKOUT_RETEST_CONFIRMED','TREND_PULLBACK_CANDIDATE'];
const ids=['BASE_ASSUMPTION','STRESS_ASSUMPTION'];
// Fees in integer cents; rate in basis points of turnover. These are NOT exchange specifications.
const flat=(perLot,min)=>Object.freeze({perLot,bps:0,min});
const rate=(bps,min)=>Object.freeze({perLot:0,bps,min});
const spec=(group,multiplier,marginRate,fee,maxLots=8)=>Object.freeze({source:'SYNTHETIC_FIXED',group,tick:1,multiplier,marginRate,fee:Object.freeze(fee),maxLots,lastDay:Math.floor(Date.UTC(2001,0,1)/DAY)});
const SPECS=Object.freeze({
 A:spec('ENERGY',.1,.15,{OPEN:flat(110,150),CLOSE_TODAY:flat(320,350),CLOSE_PRIOR:flat(120,150)}),
 B:spec('ENERGY',.2,.25,{OPEN:rate(1,200),CLOSE_TODAY:rate(3,400),CLOSE_PRIOR:rate(1,200)},4),
 C:spec('METAL',.05,.12,{OPEN:flat(80,100),CLOSE_TODAY:rate(2,200),CLOSE_PRIOR:flat(100,150)})
});
let clockDays=new Map();const MAX=20000;
const ok=n=>Number.isSafeInteger(n)&&n>0,px=n=>ok(n)&&n<=MAX,day=t=>clockDays.get(t)??Math.floor(t/DAY);
const ceil=n=>Math.ceil(n-1e-8);
const blocked=(reason)=>({status:'BLOCKED',reason,...F});
const feeOK=f=>f&&['perLot','bps','min'].every(k=>Number.isSafeInteger(f[k])&&f[k]>=0)&&f.bps<=100;
const specOK=s=>s?.source==='SYNTHETIC_FIXED'&&['ENERGY','METAL'].includes(s.group)&&s.tick===1&&Number.isFinite(s.multiplier)&&s.multiplier>0&&Number.isFinite(s.marginRate)&&s.marginRate>0&&s.marginRate<=1&&ok(s.maxLots)&&ok(s.lastDay)&&['OPEN','CLOSE_TODAY','CLOSE_PRIOR'].every(k=>feeOK(s.fee?.[k]));
function fee(s,kind,price,q){
 if(!specOK(s)||!feeOK(s.fee[kind])||!px(price)||!ok(q))throw Error('FEE_PARAMETER_GATE');
 const f=s.fee[kind];return Math.max(f.min,f.perLot*q+ceil(price*s.multiplier*q*100*f.bps/10000));
}
const closeFee=(s,price,q)=>Math.max(fee(s,'CLOSE_TODAY',price,q),fee(s,'CLOSE_PRIOR',price,q));
const margin=(s,price,q,scenario)=>ceil(price*s.multiplier*q*100*Math.max(s.marginRate,scenario.marginRate));
const total=(list,key)=>list.reduce((a,x)=>a+x[key],0);

const tick=v=>Math.round(v*100),roundStop=(v,d)=>d===1?Math.floor(v*100+1e-7):Math.ceil(v*100-1e-7);
function setup(event,id,stopModel,exitModel,mode,signal){
 const s=SPECS.A,scenario=SCENARIOS.find(x=>x.id===id),d=event.d;
 if(!event.eligible||event.gates.length||event.risk.some(r=>r!=='PLANNED')||!scenario||!specOK(s)||![1,-1].includes(d)||!event.models.length||event.availableTs!==event.ts+90000||event.higherTs===null||event.higherTs>event.ts||event.ts!==signal.ts)return blocked('NATURAL_SIGNAL_GATE');
 if(!Number.isFinite(event.stop)||!Number.isFinite(event.obstacle)||!Number.isFinite(event.atr)||event.atr<=0||!event.invalidations.length)return blocked('ANCHOR_GATE');
 const ref=roundStop(event.stop,d),invalid=roundStop(d===1?Math.min(...event.invalidations):Math.max(...event.invalidations),d),obstacle=roundStop(event.obstacle,d),atr=event.atr*100;
 const stop=roundStop(({STRUCTURE_REFERENCE:ref,SIGNAL_BAR:(d===1?signal.low:signal.high)-d,ATR_2:signal.close-d*2*atr,STRUCTURE_ATR_1:invalid-d*Math.max(1,atr)}[stopModel])/100,d);
 if(![ref,invalid,obstacle,stop].every(px)||d*(signal.close-stop)<=0)return blocked('STOP_GATE');
 const m=s.multiplier,upperFee=fee(s,'OPEN',MAX,1)+closeFee(s,MAX,1);
 const cost={...scenario,marginRate:Math.max(s.marginRate,scenario.marginRate),feeTicks:Math.max(scenario.feeTicks,upperFee/(m*100))};
 const arg={direction:d,signal,stop,obstacle,spec:{tick:1,multiplier:m},scenario:cost,verified:true};
 const original=planRisk({...arg,stop:ref,scenario:{...scenario,marginRate:cost.marginRate}}),conservative=planRisk(arg);
 if(original.status!=='PLANNED'||conservative.status!=='PLANNED')return blocked('ACCOUNT_COST_OR_RISK:'+(original.reason??conservative.reason));
 if(['FIXED_3R','SCALE_1_3'].includes(exitModel)&&planRisk({...arg,scenario:{...cost,targetR:3}}).status!=='PLANNED')return blocked('THREE_R_PLAN_GATE');
 const trigger=mode==='STOP'?(d===1?signal.high+1:signal.low-1):mode==='LIMIT'?signal.close-d:null;
 if(trigger!==null&&(!px(trigger)||d*(trigger-stop)<=0||d*(trigger-invalid)<=0||Math.abs(trigger-signal.close)>scenario.entryGapTicks))return blocked('TRIGGER_GATE');
 const c=signal.close,worst=c+d*(scenario.entryGapTicks+scenario.slipTicks),worstStop=stop-d*scenario.slipTicks;
 const risk=Math.max(ceil(conservative.plannedRiskPerLot*100),d*(worst-worstStop)*m*100+upperFee+scenario.gapReserveTicks*m*100);
 return Object.freeze({symbol:'A',model:event.models[0],d,s,scenario,stop,obstacle,c,availableTs:event.availableTs,signalTs:event.ts,mode,exitModel,trigger,invalid,originalLots:original.lots,cap:Math.min(original.lots,conservative.lots,s.maxLots),risk,margin:margin(s,c+scenario.entryGapTicks+scenario.slipTicks,1,scenario),feeReserve:fee(s,'OPEN',MAX,1),upperFee});
}
class Account{
 constructor(){this.cash=INITIAL;this.peak=INITIAL;this.maxDD=0;this.dayStart=INITIAL;this.dayLoss=0;this.streak=0;this.dayHalt=false;this.ddHalt=false;this.ts=T-MS;this.currentDay=day(this.ts);this.fresh=false;this.marks={};this.positions=new Map();this.pending=new Map();this.fees=0;this.gross=0;this.closed=[];this.unknown=new Set();}
 snapshot(){
  let unreal=0,exitFees=0,used=0,risk=0,unrealLoss=0,pendingFees=0;const cluster={ENERGY:0,METAL:0};
  for(const p of this.positions.values()){
   const mark=this.marks[p.symbol]??p.entry;
   const gross=p.d*(mark-p.entry)*p.s.multiplier*p.left*100;
   unreal+=gross;unrealLoss+=Math.max(0,-gross);exitFees+=closeFee(p.s,MAX,1)*p.left;
   used+=margin(p.s,Math.max(mark,p.entry),p.left,p.scenario);
   // No offset between positions. At least initial stressed risk; further adverse marks increase exposure.
   const stress=Math.max(p.risk,(Math.max(0,p.d*(p.entry-mark))+p.scenario.slipTicks+p.scenario.gapReserveTicks)*p.s.multiplier*100+p.upperFee);
   risk+=stress*p.left;cluster[p.s.group]+=stress*p.left;
  }
  for(const p of this.pending.values()){used+=p.margin*p.qty;risk+=p.risk*p.qty;cluster[p.s.group]+=p.risk*p.qty;pendingFees+=p.feeReserve*p.qty;}
  const equity=this.cash+unreal-exitFees;
  const dayConsumed=Math.max(this.dayLoss+unrealLoss+exitFees,Math.max(0,this.dayStart-equity));
  return {cash:this.cash,equity,unreal,exitFees,used,risk,cluster,pendingFees,free:equity-used-pendingFees,dayConsumed,dayLoss:this.dayLoss,peak:this.peak,maxDD:this.maxDD,streak:this.streak,dayHalt:this.dayHalt,ddHalt:this.ddHalt,unknown:this.unknown.size,positions:this.positions.size,pending:this.pending.size,fees:this.fees,gross:this.gross,closed:this.closed.length};
 }
 refresh(){
  const x=this.snapshot();if(this.fresh){this.peak=Math.max(this.peak,x.equity);this.maxDD=Math.max(this.maxDD,(this.peak-x.equity)/this.peak);if(this.maxDD>=POLICY.drawdown)this.ddHalt=true;}
  if(x.dayConsumed>=this.dayStart*POLICY.day||this.streak>=POLICY.streak)this.dayHalt=true;
 }
 mark(ts,marks){
  if(!ok(ts)||ts<=this.ts||ts<T||ts>=Date.UTC(2001,0,1)||!Object.keys(SPECS).every(k=>px(marks?.[k]))){this.fresh=false;return blocked('MARK_GATE');}
  if(day(ts)!==this.currentDay){
   // Explicit synthetic day boundary; prior marked equity anchors overnight loss, no real settlement.
   this.dayStart=this.snapshot().equity;this.dayLoss=0;this.streak=0;this.dayHalt=false;this.currentDay=day(ts);
   // Pending entry reservations expire, positions and unresolved exits survive.
   for(const symbol of this.pending.keys())if(!this.unknown.has(symbol))this.pending.delete(symbol);
  }
  this.ts=ts;this.marks={A:marks.A,B:marks.B,C:marks.C};this.fresh=true;this.refresh();return {status:'MARKED'};
 }
 capacity(p){
  if(!this.fresh)return blocked('STALE_MARK');
  if(this.unknown.size)return blocked('UNRESOLVED_EXECUTION');
  if(this.dayHalt||this.ddHalt)return blocked(this.ddHalt?'DRAWDOWN_HALT':'DAY_HALT');
  if(this.ts<p.availableTs)return blocked('SIGNAL_NOT_AVAILABLE');
  if(this.currentDay>=p.s.lastDay)return blocked('EXPIRY_GATE');
  if(this.positions.has(p.symbol)||this.pending.has(p.symbol))return blocked('DUPLICATE_EXPOSURE');
  const x=this.snapshot(),capital=Math.min(INITIAL,x.equity,this.dayStart);
  if(capital<=0)return blocked('EQUITY_GATE');
  // Loss-only daily ledger: profits never replenish a used risk allowance.
  const caps={trade:Math.floor(capital*POLICY.trade/p.risk),portfolio:Math.floor((capital*POLICY.portfolio-x.risk)/p.risk),cluster:Math.floor((capital*POLICY.cluster-x.cluster[p.s.group])/p.risk),day:Math.floor((this.dayStart*POLICY.day-x.dayConsumed-x.risk)/p.risk),margin:Math.floor((capital*POLICY.margin-x.used)/p.margin),cash:Math.floor(x.free/(p.margin+p.feeReserve))};
  const qty=Math.max(0,Math.min(p.cap,...Object.values(caps)));
  return qty>0?{status:'CAPACITY',qty,caps}:blocked('ACCOUNT_CAPACITY_LT_ONE');
 }
 reserve(p){
  if(!p?.s)return blocked('FIXTURE_OR_SPEC_GATE');
  const c=this.capacity(p);if(c.status!=='CAPACITY')return c;
  this.pending.set(p.symbol,{...p,qty:c.qty,reservedTs:this.ts});return {status:'RESERVED',qty:c.qty,...F};
 }
 cancel(symbol){if(this.unknown.has(symbol))return blocked('UNRESOLVED_EXECUTION');if(!this.pending.has(symbol))return blocked('NO_RESERVATION');this.pending.delete(symbol);return {status:'CANCELLED'};}
 fill(symbol,qty,raw,available=true){
  const p=this.pending.get(symbol);if(!p)return blocked('NO_RESERVATION');
  if(!available){this.unknown.add(symbol);return {status:'UNRESOLVED',reason:'ENTRY_LIQUIDITY_UNKNOWN',...F};}
  if(!this.fresh||this.unknown.size||!ok(qty)||qty>p.qty||!px(raw)||Math.abs(raw-p.c)>p.scenario.entryGapTicks||day(this.ts)!==day(p.reservedTs)||this.ts<p.reservedTs)return blocked('FILL_GATE');
  // Remove reservation before rechecking; if rejected, this hypothetical fill is NOT recorded.
  this.pending.delete(symbol);const cap=this.capacity(p);
  if(cap.status!=='CAPACITY'||qty>cap.qty)return blocked('FILL_ACCOUNT_RECHECK');
  const entry=raw+(p.mode==='LIMIT'?0:p.d*p.scenario.slipTicks),stopQuote=p.stop-p.d*p.scenario.slipTicks;
  if(!px(entry)||!px(stopQuote)||p.d*(entry-p.stop)<=0)return blocked('ENTRY_STOP_GATE');
  const openingFee=fee(p.s,'OPEN',entry,qty);
  const denom=p.d*(entry-stopQuote)*p.s.multiplier*qty*100+openingFee+closeFee(p.s,stopQuote,1)*qty;
  // Worst target fee is bounded at 200 in the fixed synthetic price domain, with per-fill minimum.
  const netRoom=p.d*(p.obstacle-entry)*p.s.multiplier*qty*100-openingFee-closeFee(p.s,MAX,1)*qty;
  if(denom<=0||netRoom<2*denom)return blocked('NET_ROOM_LOST');
  const r=denom/qty,feeBound=openingFee/qty+closeFee(p.s,MAX,1),m=p.s.multiplier*100;
  const target=k=>p.d===1?Math.ceil(entry+(k*r+feeBound)/m):Math.floor(entry-(k*r+feeBound)/m);
  const fallback=p.exitModel==='SCALE_1_3'&&qty===1;
  const legs=p.exitModel==='SCALE_1_3'&&!fallback?[{price:target(1),left:Math.floor(qty/2)},{price:target(3),left:qty-Math.floor(qty/2)}]:[{price:p.exitModel==='STRUCTURE_TARGET'?p.obstacle:target(p.exitModel==='FIXED_3R'?3:2),left:qty}];
  if(legs.some(l=>!px(l.price)||p.d*(p.obstacle-l.price)<0)||legs.reduce((a,l)=>a+(p.d*(l.price-entry)*m-feeBound)*l.left,0)<2*denom)return blocked('EXIT_ROOM_GATE');
  const x=this.snapshot();
  if((denom+p.scenario.gapReserveTicks*p.s.multiplier*qty*100)>p.risk*qty||margin(p.s,entry,qty,p.scenario)>p.margin*qty||openingFee>x.free)return blocked('ENTRY_STRESS_RECHECK');
  this.cash-=openingFee;this.fees+=openingFee;this.dayLoss+=openingFee;
  this.positions.set(symbol,{...p,entry,qty,left:qty,denom,openingFee,closingFees:0,gross:0,openDay:this.currentDay,closeCount:0,initialStop:p.stop,legs,held:0,fallback});
  this.refresh();return {status:'FILLED',qty,cancelled:p.qty-qty,initialR:denom,plannedNetRoomR:netRoom/denom,openingFee,...F};
 }
 close(symbol,qty,raw,available=true,limit=false){
  const p=this.positions.get(symbol);
  if(!p||!this.fresh||!ok(qty)||qty>p.left||!px(raw))return blocked('CLOSE_GATE');
  if(!available){this.unknown.add(symbol);return {status:'UNRESOLVED',reason:'EXIT_LIQUIDITY_UNKNOWN',...F};}
  if(this.unknown.has(symbol)&&qty!==p.left)return blocked('RECOVERY_FULL_REMAINDER_ONLY');
  const exit=raw-(limit?0:p.d*p.scenario.slipTicks);if(!px(exit))return blocked('EXIT_PRICE_GATE');
  const kind=p.openDay===this.currentDay?'CLOSE_TODAY':'CLOSE_PRIOR',f=fee(p.s,kind,exit,qty),gross=p.d*(exit-p.entry)*p.s.multiplier*qty*100;
  this.cash+=gross-f;this.gross+=gross;this.fees+=f;this.dayLoss+=Math.max(0,-gross)+f;
  p.left-=qty;p.closingFees+=f;p.gross+=gross;p.closeCount++;
  const record={status:p.left?'PARTIAL_CLOSED':'CLOSED',kind,fee:f,gross,remaining:p.left,initialR:p.denom,netR:p.left?null:(p.gross-p.openingFee-p.closingFees)/p.denom,...F};
  if(!p.left){this.positions.delete(symbol);this.unknown.delete(symbol);const net=p.gross-p.openingFee-p.closingFees;this.streak=net<0?this.streak+1:0;this.closed.push({net,initialR:p.denom,netR:net/p.denom});}
  this.refresh();return record;
 }
}


const dig=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const MODE='NEXT_OPEN',STOP='STRUCTURE_REFERENCE',EXIT='FIXED_2R';
function tapeRows(rows){return rows.map(b=>({...b,open:tick(b.open),high:tick(b.high),low:tick(b.low),close:tick(b.close)}));}
function run(rows,frames,id,checkpoint){
 const a=new Account(),ev=new Map(frames.map(e=>[e.index,e]));let watch=null,held=null,unknown=false,executed=0,filled=0,closed=0,captured=null,net=0,checks=0,blockedReasons={},filtered=0,ledgerChecks=0;
 const add=k=>blockedReasons[k]=(blockedReasons[k]??0)+1;
 const marks=v=>({A:v,B:v,C:v});
 for(let i=0;i<rows.length;i++){
  const b=rows[i];
  if(a.mark(b.startTs+1,marks(b.open)).status!=='MARKED')throw Error('OPEN_MARK');
  if(watch&&!unknown){
   const {p,event}=watch,d=p.d,adv=d===1?b.low:b.high,boundary=d===1?Math.max(p.stop,p.invalid):Math.min(p.stop,p.invalid);
   if(b.startTs<p.availableTs){if(d*(adv-boundary)<=0){watch=null;add('PRE_ACTIVATION_INVALIDATION');}}
   else{
    const r=a.reserve(p);
    if(r.status!=='RESERVED')add(r.reason);
    else if(d*(b.open-boundary)<=0||Math.abs(b.open-p.c)>p.scenario.entryGapTicks){a.cancel('A');add('OPEN_GAP_OR_INVALID');}
    else{
     const quote=b.open+d*p.scenario.slipTicks;
     if(quote<b.low||quote>b.high){a.fill('A',1,b.open,false);unknown=true;add('ENTRY_OUTSIDE_BAR');}
     else{const f=a.fill('A',r.qty,b.open);if(f.status==='FILLED'){if(b.startTs<event.availableTs||f.plannedNetRoomR<2||f.initialR<=0||!Number.isInteger(f.qty))throw Error('FILL_INVARIANT');filled++;ledgerChecks++;held={event,denom:f.initialR,index:i};}else {a.cancel('A');add(f.reason);}}
    }
    watch=null;
   }
  }
  const p=a.positions.get('A');
  if(p&&!unknown){
   p.held++;const d=p.d,adv=d===1?b.low:b.high,fav=d===1?b.high:b.low,newEntry=held.index===i;
   let raw=null,limit=false;
   if(!newEntry&&d*(b.open-p.stop)<=0)raw=b.open;
   else if(d*(adv-p.stop)<=0)raw=p.stop;
   else if(d*(fav-p.legs[0].price)>=1){raw=p.legs[0].price;limit=true;}
   else if(p.held>=16)raw=b.close;
   if(raw!==null){
    const quote=raw-(limit?0:d*p.scenario.slipTicks);
    if(quote<b.low||quote>b.high){a.close('A',p.left,raw,false);unknown=true;add('EXIT_OUTSIDE_BAR');}
    else{const x=a.close('A',p.left,raw,true,limit);if(x.status!=='CLOSED')throw Error('CLOSE_GATE');const r=a.closed.at(-1);if(r.initialR!==held.denom||Math.abs(r.netR-r.net/r.initialR)>1e-10)throw Error('FIXED_R_GATE');net+=r.net;closed++;ledgerChecks++;held=null;}
   }
  }
  if(a.mark(b.ts,marks(b.close)).status!=='MARKED')throw Error('CLOSE_MARK');
  const e=ev.get(i);
  if(e?.eligible){
   if(i+20>=rows.length||unknown||watch||held){filtered++;}
   else {executed++;const p=setup(e,id,STOP,EXIT,MODE,b);if(p.s)watch={p,event:e};else add(p.reason);}
  }
  const x=a.snapshot();if(Math.abs(x.cash-(INITIAL+x.gross-x.fees))>1e-7||x.used<0||x.risk<0)throw Error('ACCOUNT_IDENTITY');
  for(const p of a.positions.values())if(p.d*(p.stop-p.initialStop)<0||p.denom<=0||p.left>p.qty)throw Error('POSITION_GATE');
  checks++;
  if(i+1===checkpoint)captured=dig({watch,held,unknown,executed,filled,closed,net,blockedReasons,filtered,account:x,positions:[...a.positions],pending:[...a.pending]});
 }
 return {executed,filled,closed,ledgerChecks,unresolved:+(unknown||!!held||!!watch),blockedReasons,filtered,checks,captured,accountReconciled:true};
}
// Research input is generated in the companion module and restricted to the fixed
// artificial contract, source, price domain and year. No real or external files.
// Recompute the exact causal frames internally in the adapter before this call.
function runNaturalTape(x,frames,perturbed,changed,cut){
 if(x?.source!=='SYNTHETIC_FIXED'||x.symbol!=='SYNTHETIC_A'||x.code!=='SIM.A0001'||x.spec.tick!==.01||x.spec.multiplier!==10||x.periods[15].some(b=>b.ts>=Date.UTC(2001,0,1)||b.ts<T||b.contract!==x.code))throw Error('SYNTHETIC_SCOPE');
 // This helper is an offline baseline connector, not the real historical executor.
 const rows=tapeRows(x.periods[15]),suffix=tapeRows(changed);
 clockDays=new Map(rows.flatMap(b=>[[b.startTs+1,Date.parse(b.day+'T00:00:00Z')/DAY],[b.ts,Date.parse(b.day+'T00:00:00Z')/DAY]]));
 const results=SCENARIOS.map(s=>{const a=run(rows,frames,s.id,cut),b=run(suffix,perturbed,s.id,cut);
  if(!a.captured||a.captured!==b.captured)throw Error('EXECUTION_PREFIX_GATE');
  return {cost:s.id,...a,causalCheckpoint:true};
 });
 return {executed:results.reduce((n,r)=>n+r.executed,0),filled:results.reduce((n,r)=>n+r.filled,0),closed:results.reduce((n,r)=>n+r.closed,0),results,scope:'SINGLE_SYNTHETIC_CONTRACT_NEXT_OPEN_STRUCTURE_FIXED_2R'};
}

return runNaturalTape;
})();

// New deterministic engineering price bank. Seeded broad cycles, trend drift,
// local alternating impulses and wicks. Every predeclared path runs in both
// directions; no selection based on trades or returns.
const SHAPES=[
 [[0,0],[12,3],[22,6],[30,2.2],[43,3.1],[55,4.1],[61,3.8],[64,4.0],[67,3.65],[70,4.25],[80,5.1],[95,0]],
 [[0,0],[10,4],[20,7],[32,2.4],[44,3],[57,4.1],[63,3.9],[66,4.2],[68,3.8],[71,4.3],[84,6],[95,0]],
 [[0,0],[16,3],[24,7],[34,2],[48,3.5],[56,4.5],[63,4.1],[65,4.3],[69,3.9],[72,4.6],[86,6.4],[95,0]]
];
function engineering(seed,d,shape=null){
 const days=calendar(180),slots=days.flatMap(q=>q.sessions.flatMap(([a,b])=>Array.from({length:(b-a)/MIN},(_,i)=>({startTs:a+i*MIN,endTs:a+(i+1)*MIN,day:q.day}))));
 let state=seed>>>0,close=100,prev=100;const rnd=()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return (state>>>0)/4294967296;},cents=x=>Math.round(x*100)/100,minutes=[];
 const len=slots.length/15;
 for(let i=0;i<len;i++){
  const wave=9*Math.sin(i/170)+2.5*Math.sin(i/27)+.9*Math.sin(i/5.3);
  const noise=(rnd()-.5)*1.1;
  // Explicit price-only shape bank: broad historical high, retracement,
  // recovery, two shallow attempts, continuation. Knots fixed before run.
  const t=i%96,shapeKnots=shape===null?null:SHAPES[shape];
  let extra=0;
  if(shapeKnots){let k=0;while(k+1<shapeKnots.length-1&&t>shapeKnots[k+1][0])k++;const [a,v]=shapeKnots[k],[b,w]=shapeKnots[k+1];extra=v+(w-v)*(t-a)/(b-a);}
  const target=cents(100+d*(shape===null?wave+noise:9*Math.sin(i/230)+2*Math.sin(i/51)+extra+.16*noise)),open=prev;
  // OHLC is derived solely from minute prices. Wicks are bounded, deterministic.
  const hi=Math.max(open,target)+.03+.18*rnd(),lo=Math.min(open,target)-.03-.18*rnd();
  const knots=[open,lo,hi,target];
  for(let j=0;j<15;j++){
   const id=i*15+j,sl=slots[id],a=close,seg=Math.floor(j/5),f=(j%5+1)/5;
   close=cents(knots[seg]+(knots[seg+1]-knots[seg])*f);
   minutes.push({id,contract:CODE,...sl,ts:sl.endTs,open:a,close,high:Math.max(a,close),low:Math.min(a,close)});
  }prev=target;
 }
 const periods={};for(const p of [15,60])periods[p]=Array.from({length:minutes.length/p},(_,id)=>{
 const a=minutes.slice(id*p,(id+1)*p),start=a[0],end=a.at(-1);
 if(start.day!==end.day||end.endTs-start.startTs!==p*MIN)throw Error('SESSION');
 return {id,contract:CODE,day:start.day,startTs:start.startTs,endTs:end.endTs,ts:end.ts,open:start.open,close:end.close,high:Math.max(...a.map(r=>r.high)),low:Math.min(...a.map(r=>r.low))};
 });
 const last=minutes.at(-1).ts;return {...FIXTURE,calendar:days,minutes,periods,asOf:last+90000,spec:{...FIXTURE.spec,validFrom:minutes[0].startTs,validUntil:last+DAY},mapping:{...FIXTURE.mapping,listedFrom:minutes[0].startTs,lastTradeEnd:last+DAY}};
}
function perturb(x,cut){
 const changed=structuredClone(x);
 // Rebuild both periods from the same mutated minute tape, preserving tick and OHLC.
 const start=x.periods[15][cut].startTs;
 for(const b of changed.minutes)if(b.startTs>=start)for(const k of fields)b[k]=Math.round((b[k]+.5)*100)/100;
 const m=new Map(changed.minutes.map(b=>[b.startTs,b]));
 for(const p of [15,60])for(const b of changed.periods[p]){
  const rows=Array.from({length:p},(_,j)=>m.get(b.startTs+j*MIN));
  Object.assign(b,{open:rows[0].open,close:rows.at(-1).close,high:Math.max(...rows.map(q=>q.high)),low:Math.min(...rows.map(q=>q.low))});
 }
 return changed;
}
function select(frames,mode){
 return frames.map(f=>mode==='ORIGINAL'?f:{...f,...f.alternative});
}

const TARGET_SHAPES=[[[0,1],[6,2],[12,3.8],[18,5.8],[23,3.0],[26,3.9],[29,2.85],[32,4.1],[33,4.1],[34,4.1],[40,5.6],[47,1.38]],[[0,1],[8,3.1],[14,5.8],[19,6.6],[24,3.1],[27,4.15],[30,3.0],[32,4.35],[33,4.35],[34,4.35],[41,6.2],[47,1.38]]];
function targeted(seed,d,shape,shift=0){
 const days=calendar(180),slots=days.flatMap(q=>q.sessions.flatMap(([a,b])=>Array.from({length:(b-a)/MIN},(_,i)=>({startTs:a+i*MIN,endTs:a+(i+1)*MIN,day:q.day}))));
 let state=seed>>>0,close=100,prev=100;const rnd=()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return (state>>>0)/4294967296;},cents=x=>Math.round(x*100)/100,minutes=[];
 const len=slots.length/15;
 for(let i=0;i<len;i++){
  const phase=(i+shift)%48,cycle=Math.floor((i+shift)/48);
  const shapeKnots=TARGET_SHAPES[shape];let j=0;while(j+1<shapeKnots.length-1&&phase>shapeKnots[j+1][0])j++;
  const [u,v]=shapeKnots[j],[k,z]=shapeKnots[j+1],offset=v+(z-v)*(phase-u)/(k-u);
  const target=cents(100+d*(cycle*.38+offset)),open=prev;
  // OHLC is derived solely from minute prices. Wicks are bounded, deterministic.
  const hi=Math.max(open,target)+.02+.05*rnd(),lo=Math.min(open,target)-.02-.05*rnd();
  const knots=[open,lo,hi,target];
  for(let j=0;j<15;j++){
   const id=i*15+j,sl=slots[id],a=close,seg=Math.floor(j/5),f=(j%5+1)/5;
   close=cents(knots[seg]+(knots[seg+1]-knots[seg])*f);
   minutes.push({id,contract:CODE,...sl,ts:sl.endTs,open:a,close,high:Math.max(a,close),low:Math.min(a,close)});
  }prev=target;
 }
 const periods={};for(const p of [15,60])periods[p]=Array.from({length:minutes.length/p},(_,id)=>{
 const a=minutes.slice(id*p,(id+1)*p),start=a[0],end=a.at(-1);
 if(start.day!==end.day||end.endTs-start.startTs!==p*MIN)throw Error('SESSION');
 return {id,contract:CODE,day:start.day,startTs:start.startTs,endTs:end.endTs,ts:end.ts,open:start.open,close:end.close,high:Math.max(...a.map(r=>r.high)),low:Math.min(...a.map(r=>r.low))};
 });
 const last=minutes.at(-1).ts;return {...FIXTURE,calendar:days,minutes,periods,asOf:last+90000,spec:{...FIXTURE.spec,validFrom:minutes[0].startTs,validUntil:last+DAY},mapping:{...FIXTURE.mapping,listedFrom:minutes[0].startTs,lastTradeEnd:last+DAY}};
}


const POINTS={context:20,structure:15,lifecycle:10,location:15,signalBar:15,pattern:10,room:15};
function aggregate(arr,mode){
 const out={count:arr.length,scoreMin:null,scoreMax:null,scoreGE80:0,roomGE2:0,eligible:0,aligned:0,warm:0,ageOK:0,warmButStale:0,allScoreGatesPass:0,points:{},scoreHistogram:{},blockers:{},resonance:{},statePairs:{},lifePhases:{},lifeTransitions:{},lifeReasons:{},lifeDirectionMismatch:0,lifeTimestampMismatch:0,conditionalCapBelow80:0,capMax:null,roomDiagnosticBothCosts:0};
 const add=(o,k)=>o[k]=(o[k]??0)+1;
 for(const f of arr){
  const q=mode==='ORIGINAL'?f:f.alternative,meta=f.scoreFacts,pts=mode==='ORIGINAL'?meta.points:meta.alternativePoints,room=mode==='ORIGINAL'?f.roomR:f.alternativeRoomR;
  const sum=Object.values(pts).reduce((a,b)=>a+b,0);if(sum!==q.score||Object.keys(POINTS).some(k=>!Number.isFinite(pts[k])||pts[k]<0||pts[k]>POINTS[k]))throw Error('POINTS_INVARIANT');
  out.scoreMin=out.scoreMin===null?q.score:Math.min(out.scoreMin,q.score);out.scoreMax=out.scoreMax===null?q.score:Math.max(out.scoreMax,q.score);
  out.scoreGE80+=+(q.score>=80);out.roomGE2+=+(Number.isFinite(room)&&room>=2);out.eligible+=+q.eligible;out.aligned+=+(f.higherTs!==null);out.warm+=+meta.warm;out.ageOK+=+meta.ageOK;out.warmButStale+=+(meta.warm&&!meta.ageOK);out.allScoreGatesPass+=+(q.gates.length===0);
  const cap=pts.context+pts.structure+pts.lifecycle+POINTS.location+POINTS.signalBar+POINTS.pattern+POINTS.room;
  out.conditionalCapBelow80+=+(cap<80);out.capMax=out.capMax===null?cap:Math.max(cap,out.capMax);
  for(const k of Object.keys(POINTS)){const t=out.points[k]??={min:pts[k],max:pts[k],sum:0,atMax:0,zero:0};t.min=Math.min(t.min,pts[k]);t.max=Math.max(t.max,pts[k]);t.sum+=pts[k];t.atMax+=+(pts[k]===POINTS[k]);t.zero+=+(pts[k]===0);}
  add(out.scoreHistogram,String(q.score));for(const k of new Set(q.gates))add(out.blockers,k);add(out.resonance,meta.resonanceReason);
  add(out.statePairs,f.state+'|'+(meta.higherState??'MISSING'));add(out.lifePhases,f.life);add(out.lifeTransitions,(meta.priorLife??'MISSING')+'>'+f.life);add(out.lifeReasons,meta.lifeReason??'UNKNOWN');
  out.lifeDirectionMismatch+=+(meta.lifeDirection!==f.d);out.lifeTimestampMismatch+=+!meta.lifeCurrent;
  if(mode==='CANDIDATE'&&Number.isFinite(room)&&room>=2&&meta.alternativeRiskDiagnostic.every(x=>x==='PLANNED_DIAGNOSTIC'))out.roomDiagnosticBothCosts++;
 }
 for(const t of Object.values(out.points))t.mean=arr.length?t.sum/arr.length:null;
 return out;
}
function windowAudit(f,all){
 const q=all.slice(Math.max(0,f.index-399-4),f.index-399+5);
 // Future observations used ONLY after the run for timing diagnostics, never in
 // score, eligibility, order, or stop. No "delayed confirmation" is created.
 return q.map(r=>({offset:r.index-f.index,baseState:r.state,higherState:r.scoreFacts.higherState,life:r.life,lifeDirection:r.scoreFacts.lifeDirection,direction:r.d,aligned:r.higherTs!==null,score:r.alternative.score,models:r.models}));
}
export function resonanceLab(...args){
 if(args.length)throw Error('EXTERNAL_INPUT_FORBIDDEN');
 const original=[['ORIGINAL_6B',FIXTURE],...PROFILES.flatMap((p,i)=>[1,-1].map(d=>['PROFILE_'+i+':'+d,alternate(p,d)])),...[55,1055,2055,3055].flatMap(seed=>[1,-1].map(d=>['ENGINEERING_'+seed+':'+d,engineering(seed,d)])),...SHAPES.flatMap((_,i)=>[1,-1].map(d=>['ENGINEERING_SHAPE_'+i+':'+d,engineering(6055+i,d,i)]))];
 const extra=TARGET_SHAPES.flatMap((_,i)=>[1,-1].map(d=>['WARM_TREND_'+i+':'+d,targeted(8055+i,d,i)]));
 const shifted=TARGET_SHAPES.flatMap((_,i)=>[1,-1].flatMap(d=>[2,4,6].map(shift=>['PHASE_SHIFT_'+i+':'+d+':'+shift,targeted(8055+i,d,i,shift)])));
 const all=[],newRows=[],shiftRows=[],roomRows=[],runs=[];let causal=0,checks=0,filled=0,closed=0,ledgerChecks=0;
 for(const [name,x] of [...original,...extra,...shifted]){
  if(validate(x).status!=='SYNTHETIC_SCHEMA_ACCEPTED')throw Error('DATA_GATE_'+name);
  const n=x.periods[15].length,cut=n-80,full=derive(x),prefix=derive(x,cut),altered=perturb(x,cut);
  if(validate(altered).status!=='SYNTHETIC_SCHEMA_ACCEPTED')throw Error('PERTURBED_GATE');
  const future=derive(altered),pre=full.out.filter(f=>f.index<cut);
  if(dig(pre)!==dig(prefix.out)||dig(pre)!==dig(future.out.filter(f=>f.index<cut)))throw Error('PREFIX_GATE');causal++;
  const candidates=full.out.filter(f=>f.models.length),isShift=name.startsWith('PHASE_SHIFT'),old=!name.startsWith('WARM_TREND')&&!isShift;
  (old?all:isShift?shiftRows:newRows).push(...candidates);
  if(old)for(const f of candidates.filter(f=>Number.isFinite(f.alternativeRoomR)&&f.alternativeRoomR>=2)){
   roomRows.push({fixture:name,index:f.index,models:f.models,score:f.alternative.score,points:f.scoreFacts.alternativePoints,gates:f.alternative.gates,roomR:f.alternativeRoomR,originalRoomR:f.roomR,meta:f.scoreFacts,diagnosticRiskNotAuthorized:f.scoreFacts.alternativeRiskDiagnostic,window:windowAudit(f,full.out)});
  }
  const result={name,candidates:candidates.length,aligned:candidates.filter(f=>f.higherTs!==null).length,originalMax:aggregate(candidates,'ORIGINAL').scoreMax,candidateMax:aggregate(candidates,'CANDIDATE').scoreMax,eligible:candidates.filter(f=>f.alternative.eligible).length,execution:{}};
  for(const mode of ['ORIGINAL','CANDIDATE']){
   const r=runNaturalTape(x,select(full.out,mode),select(future.out,mode),altered.periods[15],cut);
   result.execution[mode]=r;filled+=r.filled;closed+=r.closed;for(const q of r.results){checks+=q.checks;ledgerChecks+=q.ledgerChecks;}
  }
  runs.push(result);
 }
 if(all.length!==1066||roomRows.length!==35||all.filter(f=>f.higherTs!==null).length!==327||all.filter(f=>f.alternative.eligible).length!==0)throw Error('FROZEN_REPRODUCTION');
 const group=arr=>({original:aggregate(arr,'ORIGINAL'),candidate:aggregate(arr,'CANDIDATE')});
 const warm=all.filter(f=>f.scoreFacts.warm),aligned=all.filter(f=>f.higherTs!==null),room=all.filter(f=>Number.isFinite(f.alternativeRoomR)&&f.alternativeRoomR>=2),roomAligned=room.filter(f=>f.higherTs!==null);
 const currentLifeAllowed=f=>f.scoreFacts.lifeCurrent&&f.scoreFacts.lifeDirection===f.d&&['EARLY','DEVELOPING','MATURE','PULLBACK'].includes(f.life);
 const intersections={all:all.length,warm:warm.length,aligned:aligned.length,alignedResonance:aligned.filter(f=>f.scoreFacts.resonanceReason==='ALIGNED').length,alignedContext:aligned.filter(f=>f.scoreFacts.points.context===20).length,alignedContextStructure:aligned.filter(f=>f.scoreFacts.points.context===20&&f.scoreFacts.points.structure>=9).length,alignedContextStructureLife:aligned.filter(f=>f.scoreFacts.points.context===20&&f.scoreFacts.points.structure>=9&&currentLifeAllowed(f)).length,alignedRoom:roomAligned.length,alignedRoomContext:roomAligned.filter(f=>f.scoreFacts.points.context===20).length,alignedRoomContextStructureLife:roomAligned.filter(f=>f.scoreFacts.points.context===20&&f.scoreFacts.points.structure>=9&&currentLifeAllowed(f)).length};
 return {version:'V5.5-stage6C3',fixtures:runs.length,causal,checks,filled,closed,ledgerChecks,positiveEndToEnd:closed>0,intersections,groups:{all:group(all),warm:group(warm),aligned:group(aligned),room:group(room),roomAligned:group(roomAligned),additional:group(newRows),phaseShift:group(shiftRows)},roomRows,runs,realPreflight:realPreflight({authorization:true}),researchStatus:'NOT_VALIDATED',...F};
}
