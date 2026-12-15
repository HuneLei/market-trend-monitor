// Frozen synthetic price source copied verbatim from 6C.4; no real input path.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {reachabilityLab} from './v55-stage6c4.mjs';
import {causalSeries,shadowGate} from './price-action-v51-shadow.mjs';
const F=Object.freeze({realHistoryEnabled:false,realPlanEnabled:false,realChartEnabled:false,formalSignalsEnabled:false,eligibleForPromotion:false,publicHistoryExport:false,marketRequests:0});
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

const sha='788b038827a9c7e732d70986f5bb6ef15ea58d5d';
const [archived,regenerated,out]=process.argv.slice(2);
assert.ok(archived&&regenerated&&out);
const read=p=>{assert.ok(fs.statSync(p).isFile()&&fs.statSync(p).size<=4*1024*1024);return JSON.parse(fs.readFileSync(p,'utf8'));};
const a=read(archived),r=read(regenerated);
// Exact archived artifact vs rerun, not just hand-entered headline counts.
assert.deepEqual(r,a);assert.equal(r.version,'V5.5-stage6C4');assert.equal(r.filled,8);assert.equal(r.closed,8);
for(const [k,v] of Object.entries(F))assert.equal(r[k],v);
const scenarios=[];let barCount=0,eventCount=0;
for(const profile of PATHS)for(const d of [1,-1]){
 const x=engineeredPath(profile,d,true);
 assert.equal(validate(x).status,'SYNTHETIC_SCHEMA_ACCEPTED');
 const name='ASYMMETRIC:'+profile.name+':'+d,run=r.runs.find(q=>q.name===name);assert.ok(run);
 const cut=x.periods[15][2040].ts,periods={};
 for(const p of [15,60]){
  const rows=x.periods[p].filter(b=>b.ts<=cut),snap=causalSeries(rows,p,SYMBOL,x.spec.tick);
  const start=p===15?1900:475;
  periods[p]=rows.slice(start).map(b=>{
   const s=snap[b.id-99];assert.equal(s.ts,b.ts);
   const events=s.events.map(e=>({type:e.type,status:e.status,observedIndex:e.observedIndex,originIndex:e.originIndex,observedTs:e.observedTs,level:e.level??null}));
   assert.ok(events.every(e=>e.observedIndex===b.id&&e.observedTs===b.ts&&e.originIndex<=b.id));
   eventCount+=events.length;barCount++;
   return {index:b.id,ts:b.ts,open:b.open,high:b.high,low:b.low,close:b.close,ema:s.ema20,atr:s.atr14,state:s.state,direction:s.direction,life:s.life.phase,supports:s.supportCandidates??[],resistances:s.resistanceCandidates??[],events};
  });
 }
 const focus=run.focus.find(f=>f.index===2013);assert.ok(focus);
 const b=periods[15].find(b=>b.index===2013);
 assert.equal(b.ts,focus.ts);assert.equal(b.state,focus.state);assert.equal(b.life,focus.life);
 assert.ok(focus.confirmedEvents.every(e=>b.events.some(v=>v.type===e.type&&v.observedIndex===e.observedIndex&&v.status==='CONFIRMED')));
 const ledger={};
 for(const mode of ['ORIGINAL','CANDIDATE']){
  ledger[mode]={};
  for(const q of run.execution[mode].results){
   const l=q.ledger.map(v=>({...v}));
   assert.equal(l.length,q.ledgerChecks);
   for(const t of l){const b=periods[15].find(b=>b.index===t.index);assert.ok(b);const px=(t.entryTicks??t.exitTicks)/100;assert.ok(px>=b.low-1e-8&&px<=b.high+1e-8);if(t.kind==='ENTRY'){assert.ok(t.availableTs<=t.barStart&&t.plannedNetRoomR>=2&&t.initialRCents>0&&t.qty>0);}}
   ledger[mode][q.cost]={entries:l,attempts:q.attempts,blockedReasons:q.blockedReasons};
  }
 }
 scenarios.push({id:name,profile:profile.name,d,periods,focus,ledger});
}
const payload={version:'V5.5-stage7-fixed-synthetic-v1',source:'SYNTHETIC_ONLY',contract:'SIM.A0001',sourceSha:sha,sourceRun:49430996389,sourceArtifact:16828059887,auditDigest:dig(a),decisionIndex:2013,scenarios,...F};
fs.writeFileSync(out,'export default '+JSON.stringify(payload)+';\n',{flag:'wx',mode:0o600});
console.log('V55_STAGE7_GENERATE '+JSON.stringify({archiveExact:true,scenarios:scenarios.length,bars:barCount,events:eventCount,ledgerRows:r.ledgerChecks,sourceRun:payload.sourceRun,auditDigest:payload.auditDigest,...F}));
