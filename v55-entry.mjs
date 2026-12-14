// V5.5 stage 2: synthetic-only entry research. No live orders, no external series.
import {fixture,validateFrame} from './v55-stage1.mjs';
import {PatternMachine} from './price-action-v43.mjs';
import {scoreOpportunity} from './price-action-v46.mjs';
import {planRisk,SCENARIOS} from './price-action-v47.mjs';
const MS=15*60000, FLAGS=Object.freeze({syntheticOnly:true,formalSignalsEnabled:false,eligibleForPromotion:false,realPlanEnabled:false,realChartEnabled:false,publicHistoryExport:false,publicChartExport:false,actualExecutionVerified:false,marketRequests:0});
const MODELS=['H2_L2_CONFIRMED','BREAKOUT_RETEST_CONFIRMED','TREND_PULLBACK_CANDIDATE'],MODES=['NEXT_OPEN','STOP','LIMIT'];
const result=(status,reason,extra={})=>({status,reason,...extra,...FLAGS});
const ok=(n)=>Number.isSafeInteger(n)&&n>0;
const mirror=a=>[200-a[0],200-a[2],200-a[1],200-a[3]];
const tuples={H2_L2_CONFIRMED:[[100,110,99,106],[104,104,97,98],[98,106,98,105],[102,103,95,96],[96,105,96,104]],BREAKOUT_RETEST_CONFIRMED:[[101,106,101,104],[104,104,102,103],[103,106,103,105]]};
const side=d=>d===1?'BULL':'BEAR';
const eventType=(m,d)=>m==='BREAKOUT_RETEST_CONFIRMED'?side(d)+'_RETEST':d===1?'H2':'L2';
function trace(model,d,limit=480){
 const kind=model==='TREND_PULLBACK_CANDIDATE'?'H2_L2_CONFIRMED':model;
 const tail=tuples[kind];if(!tail||![1,-1].includes(d))throw Error('TRACE_SCOPE');
 const f=fixture(d),end=f.base.bar.ts,flat=kind==='BREAKOUT_RETEST_CONFIRMED'?[101,102,100,101]:[100,101,99,100];
 const all=[...Array.from({length:480-tail.length},()=>flat),...tail];
 const pat=new PatternMachine({tick:1}),events=[],rows=[];
 const ctx=kind==='BREAKOUT_RETEST_CONFIRMED'?{atr14:2,structureBias:0,structureConfidence:0,state:'RANGE'}:{atr14:2,structureBias:d,structureConfidence:90,state:side(d)+'_CHANNEL'};
 for(let i=0;i<Math.min(limit,480);i++){
  const a=d===1?all[i]:mirror(all[i]),ts=end-(479-i)*MS;
  const bar={open:a[0],high:a[1],low:a[2],close:a[3],index:i,ts,startTs:ts-MS,endTs:ts};rows.push(bar);events.push(...pat.step(bar,ctx));
 }
 return {rows,events};
}
function build(model,d,scenarioId){
 if(!MODELS.includes(model)||![1,-1].includes(d)||!SCENARIOS.some(s=>s.id===scenarioId))return null;
 const f=fixture(d,scenarioId),t=trace(model,d),b=t.rows.at(-1),e=t.events.find(e=>e.type===eventType(model,d)&&e.status==='CONFIRMED'&&e.observedIndex===479);
 if(!e||!ok(e.invalidation))throw Error('FROZEN_PATTERN_MISSING');
 const origin=t.rows[e.originIndex];
 f.base.bar={...b};
 f.event={...e,symbol:'SYNTHETIC',period:15,originTs:origin.ts};
 f.structure={stop:e.invalidation,invalidation:e.invalidation,obstacle:d===1?180:20,observedTs:b.ts,originIndex:e.originIndex};
 // Explicitly synthetic context inputs: no claim that the full algorithm classified these fixtures.
 const snap={direction:d,contract:'SYNTHETIC',period:15,ts:b.ts,state:side(d)+'_CHANNEL',structureBias:d,structureConfidence:90,atr14:2,distanceFromEMA_ATR:d*.5,structure:d===1?{confirmedLow:e.invalidation}:{confirmedHigh:e.invalidation},supportCandidates:d===-1?[20]:[],resistanceCandidates:d===1?[180]:[]};
 const h={...snap,period:60,ts:f.higher.bar.ts};
 const s=scoreOpportunity({base:snap,higher:[h],life:f.base.lifecycle,patterns:[e],bar:b,verified:true,tick:1});
 f.score={value:s.score,researchEligible:s.researchEligible,scoreIsProbability:s.scoreIsProbability,blockers:s.blockers};
 const prior=t.rows.at(-2),before=t.rows.at(-3);
 const channel={state:side(d)+'_CHANNEL',direction:d,observedTs:prior.ts,phase:'PULLBACK',priorClose:prior.close,previousClose:before.close};
 return {f,s,channel};
}
// Validation only; execution below constructs its own fixed fixture. No user supplied plans.
export function validateEntry(f,model,channel){
 const v=validateFrame(f);if(v.status!=='SYNTHETIC_SCHEMA_ACCEPTED')return result('BLOCKED',v.reason);
 if(!MODELS.includes(model))return result('BLOCKED','MODEL_GATE');
 const d=f.base.direction,e=f.event;
 if(model==='H2_L2_CONFIRMED'&&e.type!==(d===1?'H2':'L2'))return result('BLOCKED','MODEL_EVENT_GATE');
 if(model==='BREAKOUT_RETEST_CONFIRMED'&&e.type!==side(d)+'_RETEST')return result('BLOCKED','MODEL_EVENT_GATE');
 if(!ok(e.level)||!ok(e.invalidation)||typeof e.id!=='string'||!e.id||e.originIndex>=e.observedIndex||e.reason!==(e.type===side(d)+'_RETEST'?'RETEST_FOLLOW_THROUGH':'CLOSED_BAR_ATTEMPT'))return result('BLOCKED','ANCHOR_GATE');
 if(model==='TREND_PULLBACK_CANDIDATE'&&(!channel||channel.state!==side(d)+'_CHANNEL'||f.base.state!==channel.state||channel.direction!==d||channel.observedTs!==f.base.bar.ts-MS||channel.phase!=='PULLBACK'||!ok(channel.priorClose)||!ok(channel.previousClose)||d*(channel.priorClose-channel.previousClose)>=0))return result('BLOCKED','CHANNEL_PULLBACK_GATE');
 return result('RESEARCH_CANDIDATE','CONFIRMED_CLOSE_ONLY');
}
function prepare(model,d,scenarioId,mode){
 const b=build(model,d,scenarioId);if(!b||!MODES.includes(mode))return result('BLOCKED','FIXTURE_SCOPE');
 const {f,s,channel}=b,v=validateEntry(f,model,channel);
 if(v.status!=='RESEARCH_CANDIDATE')return v;
 const scenario={...SCENARIOS.find(x=>x.id===scenarioId)},signal=f.base.bar,t=f.spec.tick;
 const stop=d===1?Math.min(s.referenceStop,f.structure.invalidation):Math.max(s.referenceStop,f.structure.invalidation);
 const p=planRisk({direction:d,signal,stop,obstacle:f.structure.obstacle,spec:f.spec,scenario,verified:true});
 if(p.status!=='PLANNED')return result('BLOCKED',p.reason);
 const trigger=mode==='STOP'?(d===1?signal.high+t:signal.low-t):mode==='LIMIT'?signal.close-d*t:null;
 if(trigger!==null&&(!ok(trigger)||d*(trigger-f.structure.invalidation)<=0||d*(trigger-signal.close)>scenario.entryGapTicks*t))return result('BLOCKED','ENTRY_TRIGGER_OUTSIDE_BUDGET');
 return {f,p,mode,trigger,ttl:mode==='NEXT_OPEN'?1:3};
}
const barOK=(b,prev)=>b&&b.source==='SYNTHETIC_FIXTURE'&&b.symbol==='SYNTHETIC'&&b.index===prev.index+1&&b.startTs===prev.ts&&b.ts===b.startTs+MS&&b.endTs===b.ts&&b.ts<Date.UTC(2000,1,1)&&['open','high','low','close'].every(k=>ok(b[k]))&&b.high>=Math.max(b.open,b.close,b.low)&&b.low<=Math.min(b.open,b.close);
function replay(order,bars){
 if(!order.f)return order;
 const {f,p,mode,trigger,ttl}=order,{direction:d,spec:{tick:t,multiplier:m},scenario:s,signalClose:c,stop,obstacle,lots}=p;
 const invalid=f.structure.invalidation;
 let prev=f.base.bar,active=0;
 const done=(status,reason,extra={})=>result(status,reason,{observedBars:prev.index-f.base.bar.index,activeBars:active,...extra});
 for(const b of bars){
  if(!barOK(b,prev))return done('BLOCKED','FUTURE_SERIES_GATE');
  prev=b;
  const badOpen=d*(b.open-invalid)<=0,badRange=d*((d===1?b.low:b.high)-invalid)<=0;
  // An adjacent bar starts before the 90s safety delay. No fill, even if its range touches entry.
  if(b.startTs<f.asOf){if(badRange)return done('CANCELLED','PRE_ACTIVATION_INVALIDATION');continue;}
  active++;
  if(badOpen)return done('CANCELLED','STRUCTURE_INVALID_AT_OPEN');
  // No unrestricted market execution on a gap; model cancellation is an assumption.
  if(Math.abs(b.open-c)>s.entryGapTicks*t)return done('CANCELLED','OPEN_GAP_LIMIT');
  if(b.liquidity!=='ASSUMED_AVAILABLE')return done('BLOCKED','LIQUIDITY_UNKNOWN_OR_LOCKED');
  const extreme=d===1?b.high:b.low,other=d===1?b.low:b.high;
  let raw=null,fill=null,atOpen=false,touched=false;
  if(mode==='NEXT_OPEN'){raw=b.open;fill=raw+d*s.slipTicks*t;atOpen=true;}
  if(mode==='STOP'){
   touched=d*(extreme-trigger)>=0;atOpen=d*(b.open-trigger)>=0;
   if(touched){raw=atOpen?b.open:trigger;fill=raw+d*s.slipTicks*t;}
  }
  if(mode==='LIMIT'){
   touched=d*(other-trigger)<=0;
   // A touch alone does not model a fill. Require a full tick through, no price improvement.
   atOpen=d*(b.open-trigger)<=-t;
   if(d*(other-trigger)<=-t){raw=trigger;fill=trigger;}
  }
  // Intrabar ordering of trigger and structural invalidation is unknown. Keep a separate
  // indeterminate bucket, never count it as a winning fill or a harmless no-trade.
  if(badRange&&!atOpen)return done(touched?'INDETERMINATE':'CANCELLED',touched?'TRIGGER_INVALIDATION_ORDER_UNKNOWN':'STRUCTURE_INVALIDATED');
  if(raw!==null){
   if(Math.abs(raw-c)>s.entryGapTicks*t)return done('CANCELLED','TRIGGER_GAP_LIMIT');
   if(d*(extreme-fill)<0||d*(fill-other)<0)return done('INDETERMINATE','MODELED_FILL_OUTSIDE_BAR');
   const risk=d*(fill-stop),fee=s.feeTicks*t*m,normal=risk*m+fee+s.slipTicks*t*m,stress=normal+s.gapReserveTicks*t*m;
   const target=fill+d*Math.ceil((s.targetR*normal+fee)/(m*t))*t;
   if(!ok(fill)||risk<=0||!ok(target)||d*(obstacle-target)<0)return done('BLOCKED','NET_ROOM_LOST');
   if(stress*lots>p.budget+1e-7||fill*m*s.marginRate*lots>p.marginBudget+1e-7)return done('BLOCKED','ENTRY_BUDGET_LOST');
   return done('HYPOTHETICAL_FILL',atOpen?'OPEN_MODEL':'INTRABAR_MODEL',{fillIndex:b.index,fillObservedTs:b.ts,atOpen,sameBarInvalidation:badRange,postFillRiskUnresolved:true});
  }
  if(active>=ttl)return done('EXPIRED',touched?'LIMIT_TOUCH_ONLY':'NO_TRIGGER');
 }
 return done('PENDING','PREFIX_END');
}
function makeBars(order,name){
 const {f,mode,trigger}=order,d=f.base.direction,c=f.base.bar.close,t=f.spec.tick,inv=f.structure.invalidation;
 const flat=[c,c,c,c],norm=a=>d===1?a:mirror(a),v=x=>d===1?x:200-x;
 const cc=v(c),ii=v(inv),tr=trigger==null?cc:v(trigger),sl=order.p.scenario.slipTicks;
 const good=mode==='STOP'?[cc,tr+sl,cc,tr]:mode==='LIMIT'?[cc,cc,tr-1,tr]:[cc,cc+sl,cc,cc];
 const no=mode==='STOP'?[cc,cc,cc,cc]:mode==='LIMIT'?[cc,cc,cc,cc]:good;
 const touch=[cc,cc,tr,tr];
 const prebad=[cc,cc,ii,cc];
 const cases={fill:[flat,norm(good)],pending:[flat,norm(no)],expire:[flat,...Array.from({length:3},()=>norm(no))],touch:[flat,...Array.from({length:3},()=>norm(touch))],preInvalid:[norm(prebad),norm(good)],invalidOpen:[flat,norm([ii,ii,ii,ii])],gap:[flat,norm([cc+5,cc+7,cc+5,cc+6])],ambiguous:[flat,norm([cc,Math.max(cc,tr+sl),ii,cc])],locked:[flat,norm(good)],outside:[flat,norm([cc,mode==='STOP'?tr:cc,mode==='LIMIT'?tr-1:cc,cc])],badTime:[flat,norm(good)]};
 if(!Object.hasOwn(cases,name))throw Error('CASE_SCOPE');
 return cases[name].map((a,i)=>{const ts=f.base.bar.ts+(i+1)*MS;return {source:'SYNTHETIC_FIXTURE',symbol:'SYNTHETIC',index:f.base.bar.index+i+1,startTs:ts-MS,endTs:ts,ts,open:a[0],high:a[1],low:a[2],close:a[3],liquidity:name==='locked'&&i===1?'LOCKED_OR_UNKNOWN':'ASSUMED_AVAILABLE',...(name==='badTime'&&i===1?{startTs:ts-MS+1}:{})};});
}
export function runCase(model,d,scenario,mode,name,{prefix=null,alterSuffix=false}={}){
 const o=prepare(model,d,scenario,mode);if(!o.f)return o;
 const rows=makeBars(o,name);
 if(alterSuffix)rows.push({...rows.at(-1),index:-1});
 return replay(o,prefix===null?rows:rows.slice(0,prefix));
}
export function diagnosticFixture(model,d=1,scenario='BASE_ASSUMPTION'){return structuredClone(build(model,d,scenario));}
export function patternAudit(){
 const out=[];
 for(const m of MODELS.slice(0,2))for(const d of [1,-1]){
  const t=trace(m,d),p=trace(m,d,479),event=t.events.find(x=>x.type===eventType(m,d)&&x.status==='CONFIRMED'&&x.observedIndex===479);
  out.push({model:m,direction:d,confirmed:!!event,prefixInvariant:JSON.stringify(t.events.filter(e=>e.observedIndex<479))===JSON.stringify(p.events),noPrematureConfirmation:!p.events.some(e=>e.type===eventType(m,d)&&e.status==='CONFIRMED'),originBefore:!!event&&event.originIndex<event.observedIndex});
 }
 return out;
}
