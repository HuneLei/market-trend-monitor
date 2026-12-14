// Stage6B: offline preflight and causal interface laboratory. No provider client, credentials,
// external files, real history executor, orders or authorization switch.
import {causalSeries,shadowGate} from './price-action-v51-shadow.mjs';
import {alignClosed,resonance} from './price-action-v45.mjs';
import {scoreOpportunity} from './price-action-v46.mjs';
import {planRisk,SCENARIOS} from './price-action-v47.mjs';
import {createHash} from 'node:crypto';
import {runNaturalTape} from './v55-stage6c-execution.mjs';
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
function derive(x,limit=null){
 const b=x.periods[15].slice(0,limit??x.periods[15].length),h=x.periods[60].filter(r=>r.ts<=b.at(-1).ts);
 const low=causalSeries(b,15,SYMBOL,x.spec.tick),high=causalSeries(h,60,SYMBOL,x.spec.tick);
 const out=[];
 for(let i=399;i<b.length;i++){
  const s=low[i-99],bar=b[i],d=s.direction,higher=alignClosed(s,high,60*180000);
  const aligned=higher&&h.findIndex(r=>r.ts===higher.ts)>=399;
  const prior=low[i-100],before=b[i-2];
  const score=scoreOpportunity({base:s,higher:aligned?[higher]:[],life:s.life,patterns:s.events,bar,verified:true,tick:x.spec.tick});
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
  const diagnostic=SCENARIOS.map(scenario=>planRisk({direction:d,signal:bar,stop,obstacle,spec:x.spec,scenario,verified:true}).reason??null);
  out.push({index:i,ts:bar.ts,availableTs:bar.ts+90000,higherTs:aligned?higher.ts:null,state:s.state,life:s.life.phase,score:score.score,models,eligible:gates.length===0&&risk.every(r=>r==='PLANNED'),risk,riskReasons,diagnostic,gates,d,stop,obstacle,atr:s.atr14,invalidations:invalid,confirmedEvents:events.map(e=>({id:e.id,type:e.type,originIndex:e.originIndex,observedIndex:e.observedIndex,observedTs:e.observedTs,invalidation:e.invalidation})),higherState:aligned?higher.state:null});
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
export function naturalLab(){
 const sets=[['ORIGINAL_6B',FIXTURE],...PROFILES.flatMap((p,i)=>[1,-1].map(d=>['PROFILE_'+i+':'+d,alternate(p,d)]))];
 const result=[];let executed=0,filled=0,closed=0,eligible=0,positiveFixtures=0;
 for(const [name,x] of sets){
  const v=validate(x);if(v.status!=='SYNTHETIC_SCHEMA_ACCEPTED')throw Error(name+':'+v.reason);
  const full=derive(x),n=x.periods[15].length,cut=n-80,prefix=derive(x,cut);
  const changed=structuredClone(x);
  for(const q of changed.periods[15].slice(cut))for(const k of fields)q[k]=Math.round((q[k]+.5)*100)/100;
  const lookup=new Map(changed.periods[15].map(q=>[q.startTs,q]));
  for(const q of changed.periods[60]){const r=Array.from({length:4},(_,j)=>lookup.get(q.startTs+j*15*MIN));if(r.some(b=>!b))throw Error('PERTURB_ALIGNMENT');Object.assign(q,{open:r[0].open,close:r[3].close,high:Math.max(...r.map(b=>b.high)),low:Math.min(...r.map(b=>b.low))});}
  const perturbed=derive(changed),pre=full.out.filter(q=>q.index<cut);
  const prefixEqual=dig(pre)===dig(prefix.out)&&dig(pre)===dig(perturbed.out.filter(q=>q.index<cut));
  if(!prefixEqual||full.out.some(q=>q.higherTs!==null&&q.higherTs>q.ts))throw Error('CAUSAL_FRAME_GATE');
  const audit=counts(full.out);
  if(name==='ORIGINAL_6B'&&(audit.candidates!==65||audit.eligible!==0||audit.frames!==1593))throw Error('ORIGINAL_6B_REPRODUCTION');
  eligible+=audit.eligible;if(audit.eligible)positiveFixtures++;
  const r=runNaturalTape(x,full.out,perturbed.out,changed.periods[15],cut);
  executed+=r.executed;filled+=r.filled;closed+=r.closed;
  result.push({name,days:x.calendar.length,baseBars:n,higherBars:x.periods[60].length,audit,prefixEqual,perturbedBaseBars:80,execution:r});
 }
 return {version:'V5.5-stage6C-natural-lab',fixtures:result,fixtureCount:sets.length,eligible,positiveFixtures,executed,filled,closed,positiveEndToEnd:closed>0,realHistoryStatus:'BLOCKED',researchStatus:'NOT_VALIDATED',...F};
}
