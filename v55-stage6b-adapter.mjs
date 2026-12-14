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
function calendar(){
 const out=[];let prev=null;
 for(let t=T;out.length<125;t+=DAY){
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
 if(!Array.isArray(x.calendar)||dig(x.calendar)!==dig(calendar()))return deny('CALENDAR_UNKNOWN_OR_CHANGED');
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
  const risk=SCENARIOS.map(scenario=>planRisk({direction:d,signal:bar,stop,obstacle,spec:x.spec,scenario,verified:!!aligned&&direction===d&&score.researchEligible&&score.score>=80&&models.length>0}).status);
  out.push({index:i,ts:bar.ts,availableTs:bar.ts+90000,higherTs:aligned?higher.ts:null,state:s.state,life:s.life.phase,score:score.score,models,eligible:!!aligned&&direction===d&&score.researchEligible&&score.score>=80&&models.length>0&&risk.every(r=>r==='PLANNED'),risk});
 }
 return {out,base:low.length,higher:high.length};
}
export function adapterLab(){
 const pass=validate(FIXTURE);if(pass.status!=='SYNTHETIC_SCHEMA_ACCEPTED')throw Error(pass.reason);
 const negatives=[
 ['source',x=>x.source='TQSDK'],['I',x=>x.symbol='I2705'],['CF',x=>x.symbol='CF2705'],['identity',x=>x.code='SIM.B0001'],['snapshot',x=>x.snapshotId='OTHER'],
 ['tick',x=>x.spec.tick=0],['multiplier',x=>x.spec.multiplier=0],['margin',x=>x.spec.marginRate=null],['fee',x=>delete x.spec.fee.closeToday],['limit',x=>x.spec.maxLots=1.5],['effective',x=>x.spec.validFrom+=MIN],
 ['mapping',x=>x.mapping.code='SIM.B0001'],['roll',x=>x.mapping.roll=true],['listing',x=>x.mapping.listedFrom+=MIN],['expiry',x=>x.mapping.lastTradeEnd=x.minutes.at(-1).ts],
 ['calendarDay',x=>x.calendar.splice(10,1)],['calendarNight',x=>x.calendar[3].sessions[0][0]+=MIN],
 ['minuteMissing',x=>x.minutes.splice(1,1)],['minuteDuplicate',x=>x.minutes[1]={...x.minutes[0]}],['minuteIdentity',x=>x.minutes[1].contract='SIM.B0001'],['minuteTradeDay',x=>x.minutes[1].day='2000-01-04'],['minuteOHLC',x=>x.minutes[1].high=1],['minuteTick',x=>x.minutes[1].close+=.001],
 ['unclosed',x=>x.asOf-=1],['periodMissing',x=>x.periods[60].splice(1,1)],['shortHistory',x=>x.periods[60]=x.periods[60].slice(0,399)],['periodMismatch',x=>x.periods[15][0].high+=.01],['periodClock',x=>x.periods[60][1].endTs+=MIN],['originalHold',x=>x.originalGate[60]='FAILED'],['missingPeriod',x=>delete x.periods[60]]
 ];
 const rejects={};for(const [name,mutate] of negatives){const f=structuredClone(FIXTURE);mutate(f);const r=validate(f);if(r.status!=='BLOCKED')throw Error('UNEXPECTED_ACCEPT_'+name);rejects[name]=r.reason;}
 const full=derive(FIXTURE),cut=FIXTURE.periods[15].length-80,prefix=derive(FIXTURE,cut);
 const changed=structuredClone(FIXTURE);
 for(const p of [15,60])for(const b of changed.periods[p])if(b.startTs>=FIXTURE.periods[15][cut].startTs){for(const k of fields)b[k]+=10;}
 // Independent algorithm-level suffix perturbation, intentionally NOT a valid aggregated
 // acquisition fixture. No real data gate is bypassed or execution started.
 const perturbed=derive(changed);
 const reference=full.out.filter(r=>r.index<cut),causal=dig(reference)===dig(prefix.out)&&dig(reference)===dig(perturbed.out.filter(r=>r.index<cut));
 const counts={};for(const s of full.out)counts[s.state]=(counts[s.state]??0)+1;
 const aligned=full.out.filter(s=>s.higherTs!==null);
 if(!causal||aligned.some(s=>s.higherTs>s.ts||s.availableTs!==s.ts+90000))throw Error('CAUSAL_GATE');
 const fake=realPreflight({licenseConfirmed:true,accountTier:'PRO',realHistoryEnabled:true,source:'TQSDK',contractIdentityVerified:true});
 if(fake.status!=='BLOCKED'||fake.realHistoryEnabled)throw Error('AUTH_BYPASS');
 return {version:'V5.5-stage6B-adapter',positive:pass,negativeCount:negatives.length,rejects,preflight:fake,causal:{baseSnapshots:full.base,higherSnapshots:full.higher,decisions:full.out.length,higherWarmupAligned:aligned.length,confirmedModelFrames:full.out.filter(s=>s.models.length).length,eligibleBothCosts:full.out.filter(s=>s.eligible).length,prefixDecisions:prefix.out.length,perturbedSuffixBaseBars:80,perturbedSuffixHigherBars:changed.periods[60].filter(b=>b.startTs>=FIXTURE.periods[15][cut].startTs).length,prefixEqual:causal,states:counts},...F};
}
