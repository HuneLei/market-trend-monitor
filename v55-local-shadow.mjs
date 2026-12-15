// V5.5 Live Shadow offline laboratory. No collector, credentials, real-input adapter,
// external order/plan entry, authorization switch, or network.
import {causalSeries,shadowGate} from './price-action-v51-shadow.mjs';
import {inspectCausality,trendAlignment} from './price-action-v51-wide.mjs';
import {alignClosed,resonance} from './price-action-v45.mjs';
import {scoreOpportunity} from './price-action-v46.mjs';
import {planRisk,SCENARIOS} from './price-action-v47.mjs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const F=Object.freeze({realHistoryEnabled:false,realShadowEnabled:false,realPlanEnabled:false,realChartEnabled:false,formalSignalsEnabled:false,eligibleForPromotion:false,publicHistoryExport:false,publicChartExport:false,marketRequests:0});
const MIN=60000,DAY=86400000,T=Date.UTC(2000,0,3),SYMBOL='SYNTHETIC_A',CODE='SIM.A0001',fields=['open','high','low','close'];
const dig=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const deny=reason=>({status:'BLOCKED',reason,...F});
const positive=n=>Number.isFinite(n)&&n>0,integer=n=>Number.isSafeInteger(n),tickOK=(v,t)=>positive(v)&&Math.abs(v/t-Math.round(v/t))<1e-6;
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
const COMMON=[
 [1900,147.5],[1910,149.4],[1920,148.4],[1934,151.8],[1940,156],
 [1948,144.8],[1956,146.8],[1964,145.8],[1972,149.0],[1980,148.6],
 [1988,149.7],[1994,149.3],[2000,150.05]
];
const RETEST=[
 [2003,149.70],[2006,149.98],[2009,149.76],[2010,150.13],[2011,150.48],
 [2012,150.28],[2013,150.67],[2014,150.67],[2015,150.79],[2016,150.94],
 [2020,152],[2025,154.5],[2030,155.0],[2040,152.5]
];
const SECOND=[
 [2003,149.70],[2006,150.05],[2007,150.32],[2008,150.12],[2009,150.36],
 [2010,149.91],[2011,149.99],[2012,150.34],[2013,150.34],[2014,150.46],
 [2018,151.7],[2024,154.5],[2030,155],[2040,152.5]
];
const PATHS=Object.freeze([
 {name:'RETEST_WITH_HISTORICAL_HEADROOM',kind:'RETEST',common:COMMON,tail:RETEST},
 {name:'SECOND_ATTEMPT_WITH_HISTORICAL_HEADROOM',kind:'SECOND',common:COMMON,tail:SECOND},
 {name:'RETEST_NEAR_OBSTACLE_CONTROL',kind:'RETEST',common:COMMON.map(([i,v])=>[i,i===1934?151.25:i===1940?151.55:v]),tail:RETEST},
 {name:'RETEST_POST_CONFIRMATION_ADVERSE_CONTROL',kind:'RETEST',common:COMMON,tail:RETEST.map(([i,v])=>[i,i===2014?150.30:i===2015?150.25:i===2016?149.55:i===2020?149.1:i===2025?148.8:i===2030?149.0:v])}
]);
function interpolate(nodes,i){
 let k=0;while(k+1<nodes.length-1&&i>nodes[k+1][0])k++;
 const [a,v]=nodes[k],[b,w]=nodes[k+1];return v+(w-v)*(i-a)/(b-a);
}
function engineeredPath(profile,d,asymmetric=false){
 const days=calendar(180),slots=days.flatMap(q=>q.sessions.flatMap(([a,b])=>Array.from({length:(b-a)/MIN},(_,i)=>({startTs:a+i*MIN,endTs:a+(i+1)*MIN,day:q.day}))));
 const cents=v=>Math.round(v*100)/100,mirror=v=>100+d*(v-100),minutes=[],nodes=[...profile.common,...profile.tail];
 let close=100;
 for(let i=0;i<slots.length/15;i++){
  const base=i<1900?100+.025*i+.42*Math.sin(i*Math.PI/16)+.08*Math.sin(i*Math.PI/4):i<=2040?interpolate(nodes,i):nodes.at(-1)[1]+.016*(i-2040)+.35*Math.sin((i-2040)*Math.PI/16);
  const target=cents(mirror(base)),open=close;
  let wick=i<1900?.13:i<1990?.24:i<2000?.14:.08;
  // Deliberate second-round geometry control: avoid identical adjacent OHLC extremes
  // created by shared close/open and identical wick length. No signal rules change.
  if(asymmetric&&i<2010)wick+=.01*(i%5);
  let favorable=wick,adverse=wick;
  // The targeted closing bar has its favorable extreme at its close. These
  // are predetermined price geometry choices, not predeclared algorithm results.
  if(profile.kind==='RETEST'&&i===2013){favorable=0;adverse=.02;}
  if(profile.kind==='SECOND'&&i===2012){favorable=0;adverse=.02;}
  if(profile.kind==='SECOND'&&i===2007)favorable=3.5;
  const fav=d===1?Math.max(open,target)+favorable:Math.min(open,target)-favorable;
  const adv=d===1?Math.min(open,target)-adverse:Math.max(open,target)+adverse;
  const knots=[open,adv,fav,target];
  for(let j=0;j<15;j++){
   const id=i*15+j,sl=slots[id],a=close,k=Math.floor(j/5),f=(j%5+1)/5;
   close=cents(knots[k]+(knots[k+1]-knots[k])*f);
   minutes.push({id,contract:CODE,...sl,ts:sl.endTs,open:a,close,high:Math.max(a,close),low:Math.min(a,close)});
  }
 }
 const periods={};for(const p of [15,60])periods[p]=Array.from({length:minutes.length/p},(_,id)=>{
  const parts=minutes.slice(id*p,(id+1)*p),first=parts[0],last=parts.at(-1);
  if(first.day!==last.day||last.endTs-first.startTs!==p*MIN)throw Error('SESSION_GATE');
  return {id,contract:CODE,day:first.day,startTs:first.startTs,endTs:last.endTs,ts:last.ts,open:first.open,close:last.close,high:Math.max(...parts.map(r=>r.high)),low:Math.min(...parts.map(r=>r.low))};
 });
 const last=minutes.at(-1).ts;
 return {...FIXTURE,calendar:days,minutes,periods,asOf:last+90000,spec:{...FIXTURE.spec,validFrom:minutes[0].startTs,validUntil:last+DAY},mapping:{...FIXTURE.mapping,listedFrom:minutes[0].startTs,lastTradeEnd:last+DAY}};
}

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
  out.push({index:i,ts:bar.ts,availableTs:bar.ts+90000,higherTs:aligned?higher.ts:null,state:s.state,life:s.life.phase,score:score.score,models,eligible:gates.length===0&&risk.every(r=>r==='PLANNED'),risk,riskReasons,diagnostic,gates,d,stop,obstacle,atr:s.atr14,invalidations:invalid,confirmedEvents:events.map(e=>({id:e.id,type:e.type,originIndex:e.originIndex,observedIndex:e.observedIndex,observedTs:e.observedTs,invalidation:e.invalidation})),higherState:aligned?higher.state:null,scoreFacts,sources,referenceRisk:score.referenceRisk??null,referenceStop:score.referenceStop??null,extension:s.distanceFromEMA_ATR,baseSlope:s.emaSlopeATR,ownOnly,alternative,roomR:score.roomR??null,alternativeRoomR:candidateScore.roomR??null});
 }
 return {out,base:low.length,higher:high.length};
}


export function realPreflight(..._ignored){
 return {version:'V5.5-LIVE-SHADOW-OFFLINE',status:'BLOCKED',reason:'ACCOUNT_SCOPE_AND_PROCESSING_AUTHORIZATION_UNVERIFIED',required:['ACCOUNT_ENTITLEMENT','PERMITTED_CONTRACTS_AND_DATA_USE','PROCESSING_ENVIRONMENT_PERMISSION','DERIVED_OUTPUT_PERMISSION','TRUSTED_SOURCE_AND_CONTRACT_SPEC','ORIGINAL_DATA_AND_CAUSALITY_GATES'],...F};
}
// Private synthetic projector: exact frozen 6C.4 decision calculation, stricter
// V5.1 trend requirement, no price, quantities, executable parameters, or
// arbitrary provider strings in output. Historical source reports are not inputs.
const STATES=new Set(['RANGE','STRONG_BULL','STRONG_BEAR','BULL_CHANNEL','BEAR_CHANNEL','BULL_PULLBACK','BEAR_PULLBACK','TRANSITION']);
const PHASES=new Set(['RANGE','FORMING','EARLY','DEVELOPING','MATURE','EXTENDED','EXHAUSTION_RISK','STRUCTURE_FAILED','FAILURE_PENDING','REVERSAL_RISK','PULLBACK','TRANSITION','UNCONFIRMED']);
const MODELS=new Set(['H2_L2_CONFIRMED','BREAKOUT_RETEST_CONFIRMED','TREND_PULLBACK_CANDIDATE']);
const POINTS={context:20,structure:15,lifecycle:10,location:15,signalBar:15,pattern:10,room:15};
const BLOCKS=new Set(['HIGHER_WARMUP_OR_TIME','RESONANCE','SCORE:HIGHER_CONTEXT_UNCONFIRMED','SCORE:STRUCTURE_UNCONFIRMED','SCORE:LIFECYCLE_UNCONFIRMED','SCORE:LIFECYCLE_RISK','SCORE:EXTENDED_OR_INVALID_LOCATION','SCORE:NO_CLOSED_TRIGGER','SCORE:ROOM_LT_2R_OR_UNKNOWN','SCORE:INVALID_STRUCTURE_STOP','SCORE:NO_VALID_DIRECTION_OR_BAR','SCORE:DATA_GATE','SCORE_LT_80','NO_P0_MODEL','TREND_ENVIRONMENT_UNCONFIRMED','DUAL_COST_RISK_BLOCKED']);
function project(f,x){
 if(!f||!STATES.has(f.state)||!PHASES.has(f.life)||![-1,0,1].includes(f.d)||!f.models.every(k=>MODELS.has(k))||!Number.isInteger(f.score)||f.score<0||f.score>100)throw Error('PROJECTION_GATE');
 const pts=f.scoreFacts.points;
 if(Object.entries(pts).some(([k,v])=>!Object.hasOwn(POINTS,k)||!Number.isInteger(v)||v<0||v>POINTS[k])||Object.values(pts).reduce((a,b)=>a+b,0)!==f.score)throw Error('SCORE_INVARIANT');
 const trend=trendAlignment({direction:f.d,state:f.state},f.higherTs===null?[]:[{direction:f.scoreFacts.higherDirection,state:f.higherState}],{direction:f.scoreFacts.resonanceReason==='ALIGNED'?f.d:0});
 const gates=[...f.gates];if(trend.direction===0)gates.push('TREND_ENVIRONMENT_UNCONFIRMED');if(f.risk.some(s=>s!=='PLANNED'))gates.push('DUAL_COST_RISK_BLOCKED');
 if(gates.some(k=>!BLOCKS.has(k)))throw Error('UNKNOWN_BLOCKER');
 const eligible=f.eligible&&trend.direction===f.d&&f.d!==0&&gates.length===0;
 return {source:'SYNTHETIC_ONLY',status:'OFFLINE_SHADOW_DIAGNOSTIC',observationIndex:f.index,periods:[15,60],environment:{15:f.state,60:STATES.has(f.higherState)?f.higherState:null},direction:f.d,lifecycle:f.life,models:f.models,score:f.score,points:{...pts},blockers:[...new Set(gates)],alignment:{higherClosed:f.higherTs!==null&&f.higherTs<=f.ts,trend:trend.direction===f.d&&f.d!==0},grossRoomGate:Number.isFinite(f.roomR)&&f.roomR>=2,syntheticDualCostGate:f.risk.every(s=>s==='PLANNED'),syntheticGatePass:eligible,scoreIsProbability:false,tradePlan:null,...F};
}

function sdkFixture(x,index){
 const asOf=x.periods[15][index].ts+90000;
 const raw={source:'SYNTHETIC_FIXED',code:CODE,asOf,tick:.01,originalGate:{15:'PROVISIONAL',60:'PROVISIONAL'},sessions:x.calendar.flatMap(d=>d.sessions),frames:{}};
 for(const p of [1,15,60]){
  const rows=(p===1?x.minutes:x.periods[p]).filter(b=>b.startTs<=asOf).slice(-(p===1?8000:1024));
  raw.frames[p]=rows.map(b=>({id:b.id,datetime:(BigInt(b.startTs)*1000000n).toString(),symbol:CODE,duration:p*60,...Object.fromEntries(fields.map(k=>[k,b[k]]))}));
 }
 return raw;
}
export function localAdapterLab(...args){
 if(args.length)throw Error('EXTERNAL_INPUT_FORBIDDEN');
 const runs=[];let negatives=0,sessionChecks=0,originalGates=0,causality=0,comparison=0,mockRequests=0;
 for(const profile of PATHS)for(const d of [1,-1]){
  const x=engineeredPath(profile,d,true),raw=sdkFixture(x,2013);
  const p=spawnSync('python',['-B','v55-local-serial.py'],{input:JSON.stringify(raw),encoding:'utf8',maxBuffer:8*1024*1024,timeout:60000});
  if(p.status!==0||p.error){let reason='UNKNOWN';try{const v=JSON.parse(p.stdout);if(typeof v.reason==='string'&&/^(?:[A-Z_]+|NEGATIVE_[A-Za-z]+)$/.test(v.reason))reason=v.reason;}catch{}throw Error('SYNTHETIC_IPC_FAILED:'+reason);}
  const n=JSON.parse(p.stdout),expected={};
  for(const period of [15,60]){
   const native=x.periods[period].filter(b=>b.startTs<=raw.asOf).slice(-1024);
   expected[period]=native.slice(0,-1).filter(b=>b.ts+90000<=raw.asOf).map(b=>Object.fromEntries(['id','startTs','endTs','ts',...fields].map(k=>[k,b[k]])));
   assert.deepEqual(n.periods[period],expected[period]);
   const rows=n.periods[period],ag=n.aggregation[period];
   const failure=shadowGate({status:'PROVISIONAL',contractIdentityVerified:true,researchEndLabel:true,period,candleCount:rows.length,lastOHLC:rows.at(-1)},{primary:'TQSDK',providerPeriod:{count:rows.length,missingCount:0,aggregation:ag}},rows,x.spec);
   assert.equal(failure,null);originalGates++;
   assert.ok(inspectCausality(rows,period,SYMBOL,x.spec.tick).passed);causality++;
  }
  const f=derive({...x,periods:n.periods}).out.at(-1);
  const direct=derive({...x,periods:expected}).out.at(-1);
  assert.equal(dig(f),dig(direct));comparison++;
  const output=project(f,x);
  // Sanitized only; no IPC payload, candle values, contract params or plans.
  runs.push({profile:profile.name,d,counts:{15:n.periods[15].length,60:n.periods[60].length,minute:n.minuteCount},aggregation:n.aggregation,diagnostic:output});
  negatives+=Object.keys(n.negative).length;assert.equal(Object.keys(n.negative).length,22);sessionChecks+=n.sessionTests;mockRequests+=n.mockRequests;
 }
 return {status:'LOCAL_SERIAL_OFFLINE_ONLY',runs,negatives,sessionChecks,originalGates,causality,comparison,mockRequests,realPreflight:realPreflight(),...F};
}
