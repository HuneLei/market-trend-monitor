// V5.5 stage4 isolated fixed synthetic exit laboratory. No real data or orders.
import {diagnosticFixture,validateEntry} from './v55-entry.mjs';
import {planRisk,SCENARIOS} from './price-action-v47.mjs';
import {PatternMachine} from './price-action-v43.mjs';
import {TrendLifecycle} from './price-action-v44.mjs';
const MS=900000,F=Object.freeze({syntheticOnly:true,formalSignalsEnabled:false,realPlanEnabled:false,realChartEnabled:false,eligibleForPromotion:false,actualExecutionVerified:false,publicHistoryExport:false,publicChartExport:false,marketRequests:0});
const MODELS=['H2_L2_CONFIRMED','BREAKOUT_RETEST_CONFIRMED','TREND_PULLBACK_CANDIDATE'],STOPS=['STRUCTURE_REFERENCE','SIGNAL_BAR','ATR_2','STRUCTURE_ATR_1'],MODES=['NEXT_OPEN','STOP','LIMIT'];
export const EXITS=Object.freeze(['FIXED_2R','FIXED_3R','STRUCTURE_TARGET','SCALE_1_3','BREAK_EVEN','TRAILING_STRUCTURE','EXHAUSTION_EXIT']);
const pos=n=>Number.isSafeInteger(n)&&n>0,round=(x,d)=>d===1?Math.ceil(x):Math.floor(x);
const result=(status,reason,extra={})=>({status,reason,...extra,...F});
function prepare(model,d,scenarioId,stopModel,mode,exitModel){
 if(!MODELS.includes(model)||![1,-1].includes(d)||!STOPS.includes(stopModel)||!MODES.includes(mode)||!EXITS.includes(exitModel)||!SCENARIOS.some(s=>s.id===scenarioId))return result('BLOCKED','FIXTURE_SCOPE');
 const {f,s,channel}=diagnosticFixture(model,d,scenarioId);
 if(validateEntry(f,model,channel).status!=='RESEARCH_CANDIDATE')return result('BLOCKED','ORIGINAL_ENTRY_GATE');
 const b=f.base.bar,t=f.spec.tick,atr=2,scenario={...SCENARIOS.find(x=>x.id===scenarioId)};
 const ref=d===1?Math.min(s.referenceStop,f.structure.invalidation):Math.max(s.referenceStop,f.structure.invalidation);
 const stop=round({STRUCTURE_REFERENCE:ref,SIGNAL_BAR:(d===1?b.low:b.high)-d*t,ATR_2:b.close-d*2*atr,STRUCTURE_ATR_1:f.structure.invalidation-d*Math.max(t,atr)}[stopModel],-d);
 const args={direction:d,signal:b,obstacle:f.structure.obstacle,spec:f.spec,scenario,verified:true};
 const baseline=planRisk({...args,stop:ref});
 if(baseline.status!=='PLANNED')return result('BLOCKED','REFERENCE_'+baseline.reason);
 const p=planRisk({...args,stop});
 if(p.status!=='PLANNED')return result('BLOCKED',p.reason);
 if(exitModel==='FIXED_3R'||exitModel==='SCALE_1_3'){
  const check=planRisk({...args,stop,scenario:{...scenario,targetR:3}});
  if(check.status!=='PLANNED')return result('BLOCKED','THREE_R_'+check.reason);
 }
 if(exitModel==='SCALE_1_3'&&p.lots<2)return result('BLOCKED','SCALE_NEEDS_TWO_LOTS');
 const trigger=mode==='STOP'?(d===1?b.high+t:b.low-t):mode==='LIMIT'?b.close-d*t:null;
 if(trigger!==null&&(!pos(trigger)||d*(trigger-f.structure.invalidation)<=0||d*(trigger-stop)<=0||d*(trigger-b.close)>scenario.entryGapTicks*t))return result('BLOCKED','ENTRY_TRIGGER_GATE');
 return {f,p,mode,exitModel,trigger};
}
function position(o,raw,fill,capacity){
 const {p,f,exitModel}=o,{direction:d,spec:{tick:t,multiplier:m},scenario:s,stop}=p;
 if(!pos(raw)||!pos(fill)||!pos(capacity)||Math.abs(raw-p.signalClose)>s.entryGapTicks*t||d*(fill-stop)<=0||d*(fill-f.structure.invalidation)<=0)return result('BLOCKED','ENTRY_GATE');
 const fee=s.feeTicks*t*m,slip=s.slipTicks*t,oneR=(d*(fill-stop)+slip)*m+fee,qty=Math.min(capacity,p.lots);
 const target=r=>round(fill+d*(r*oneR+fee)/m,d),t2=target(2),t3=target(3);
 if(!pos(t2)||d*(p.obstacle-t2)<0)return result('BLOCKED','NET_ROOM_LOST');
 if((exitModel==='FIXED_3R'||exitModel==='SCALE_1_3')&&(!pos(t3)||d*(p.obstacle-t3)<0))return result('BLOCKED','THREE_R_ROOM_LOST');
 if((oneR+s.gapReserveTicks*t*m)*qty>p.budget+1e-7||fill*m*s.marginRate*qty>p.marginBudget+1e-7)return result('BLOCKED','ENTRY_BUDGET_LOST');
 const fallback=exitModel==='SCALE_1_3'&&qty===1,q=Math.floor(qty/2);
 const legs=exitModel==='SCALE_1_3'&&!fallback?[{price:target(1),left:q},{price:t3,left:qty-q}]:[{price:exitModel==='FIXED_3R'?t3:exitModel==='STRUCTURE_TARGET'?p.obstacle:t2,left:qty}];
 const plannedR=legs.reduce((sum,l)=>sum+(d*(l.price-fill)*m-fee)*l.left,0)/(oneR*qty);
 if(plannedR<2-1e-9)return result('BLOCKED','WEIGHTED_NET_ROOM_LOST');
 return {entry:fill,stop,initialStop:stop,oneR,denom:oneR*qty,d,m,fee,slip,qty,left:qty,plannedQty:p.lots,legs,plannedR,fallback,budget:p.budget,plannedRisk:p.plannedTotalRisk,openFee:fee*qty/2,exitFee:0,gross:0,closed:0,executions:0,held:0};
}
function ledger(p){
 const allocated=p.fee*p.closed;
 return {initialRisk:p.denom,initialRiskPerLot:p.oneR,plannedNetR:p.plannedR,entryQuantity:p.qty,plannedQuantity:p.plannedQty,remainingQuantity:p.left,closedQuantity:p.closed,exitExecutions:p.executions,openingFee:p.openFee,closingFees:p.exitFee,totalFeesPaid:p.openFee+p.exitFee,realizedNet:p.gross-allocated,grossRealized:p.gross,scaleFallback:p.fallback,netR:p.left===0?(p.gross-p.openFee-p.exitFee)/p.denom:null,lossExceedsBudget:p.left===0&&-(p.gross-p.openFee-p.exitFee)>p.budget+1e-7};
}
function execution(p,price,qty,b){
 if(!pos(price)||price<b.low||price>b.high||!pos(qty)||qty>p.left)return false;
 p.gross+=p.d*(price-p.entry)*p.m*qty;p.exitFee+=p.fee*qty/2;p.closed+=qty;p.left-=qty;p.executions++;return true;
}
function applyStop(p,request,b){
 if(!request||b.startTs<request.availableTs)return 'WAIT';
 if(!pos(request.price)||p.d*(request.price-p.stop)<0||p.d*(request.knownClose-request.price)<=0)return 'REJECTED';
 p.stop=request.price;return 'APPLIED';
}
const validBar=(b,prev)=>b&&b.symbol==='SYNTHETIC'&&b.source==='SYNTHETIC_FIXTURE'&&b.index===prev.index+1&&b.startTs===prev.ts&&b.ts===b.startTs+MS&&b.endTs===b.ts&&b.ts<Date.UTC(2000,1,1)&&['open','high','low','close'].every(k=>pos(b[k]))&&b.high>=Math.max(b.open,b.close,b.low)&&b.low<=Math.min(b.open,b.close)&&['AVAILABLE','LOCKED'].includes(b.liquidity)&&Number.isSafeInteger(b.capacity)&&b.capacity>=0;
function lifeInput(b,d,stop,extension=0){
 return [{direction:d,structureBias:d,structureConfidence:90,atr14:2,distanceFromEMA_ATR:d*extension,emaSlopeATR:d*.3,structure:d===1?{confirmedLow:stop}:{confirmedHigh:stop}},{state:d===1?'BULL_CHANNEL':'BEAR_CHANNEL',efficiency:.6}];
}
function replay(o,bars,caseName){
 const {f,p,mode,trigger,exitModel}=o,d=p.direction,s=p.scenario,c=p.signalClose;
 let prev=f.base.bar,active=0,z=null,stopRequest=null,exitRequest=null,pending=null,unknownBars=0,applied=0,rejected=0,delayed=0,lifePhase=null;
 const pattern=new PatternMachine({tick:1}),life=new TrendLifecycle({tick:1});
 // Synthetic context seed, original lifecycle state machine invoked on ordered closes.
 for(const offset of [2,1]){const b={ts:f.base.bar.ts-offset*MS,open:c,high:c+1,low:c-1,close:c};life.step(b,...lifeInput(b,d,p.stop));}
 const finish=(status,reason,extra={})=>result(status,reason,{active,held:z?.held??0,unknownBars,stopUpdates:applied,widenRejected:rejected,delayedUpdates:delayed,lifePhase,...(z?ledger(z):{}),...extra});
 for(const b of bars){
  if(!validBar(b,prev))return finish('INDETERMINATE','SERIES_GATE');
  prev=b;const fav=d===1?b.high:b.low,adv=d===1?b.low:b.high;
  let atOpen=false,newEntry=false,capacity=b.capacity;
  if(!z){
   const boundary=d===1?Math.max(p.stop,f.structure.invalidation):Math.min(p.stop,f.structure.invalidation),bad=d*(adv-boundary)<=0;
   if(b.startTs<f.asOf){if(bad)return finish('CANCELLED','PRE_ACTIVATION_INVALIDATION');continue;}
   active++;
   if(d*(b.open-boundary)<=0||Math.abs(b.open-c)>s.entryGapTicks)return finish('CANCELLED','ENTRY_INVALID_OR_GAP');
   if(b.liquidity!=='AVAILABLE'||!capacity)return finish('BLOCKED','ENTRY_LIQUIDITY_UNKNOWN');
   let raw=null,fill=null,touched=false;
   if(mode==='NEXT_OPEN'){raw=b.open;fill=raw+d*s.slipTicks;atOpen=true;}
   if(mode==='STOP'){touched=d*(fav-trigger)>=0;atOpen=d*(b.open-trigger)>=0;if(touched){raw=atOpen?b.open:trigger;fill=raw+d*s.slipTicks;}}
   if(mode==='LIMIT'){touched=d*(adv-trigger)<=0;atOpen=d*(b.open-trigger)<=-1;if(d*(adv-trigger)<=-1){raw=trigger;fill=trigger;}}
   if(bad&&!atOpen)return finish(touched?'INDETERMINATE':'CANCELLED',touched?'ENTRY_STOP_ORDER_UNKNOWN':'STRUCTURE_INVALIDATED');
   if(raw===null){if(active>=(mode==='NEXT_OPEN'?1:3))return finish('EXPIRED','NO_FILL');continue;}
   if(fill<b.low||fill>b.high)return finish('INDETERMINATE','ENTRY_OUTSIDE_BAR');
   z=position(o,raw,fill,capacity);if(z.status==='BLOCKED')return z;
   newEntry=true; // capacity denotes independent entry/exit side limits in this fixture.
  }
  z.held++;
  if(stopRequest&&!newEntry){
   const r=applyStop(z,stopRequest,b);if(r==='WAIT')delayed++;else {if(r==='APPLIED')applied++;else rejected++;stopRequest=null;}
  }
  const stopHit=d*(adv-z.stop)<=0,stopGap=!newEntry&&d*(b.open-z.stop)<=0;
  const targetHit=z.legs.some(l=>l.left>0&&d*(fav-l.price)>=1);
  if(b.liquidity!=='AVAILABLE'||capacity===0){
   unknownBars++;if(stopHit||z.held>=16||exitRequest&&b.startTs>=exitRequest)pending=pending??'RECOVERY_LIQUIDATION';
   // Unknown target touches are not credited. Never report unresolved exposure as zero loss.
   continue;
  }
  if(newEntry&&!atOpen&&(stopHit||targetHit))return finish('INDETERMINATE',stopHit?'ENTRY_STOP_ORDER_UNKNOWN':'ENTRY_TARGET_ORDER_UNKNOWN');
  let liquidation=null,price=null;
  if(pending){liquidation=pending;price=b.open-d*z.slip;}
  else if(stopGap){liquidation='STOP_GAP';price=b.open-d*z.slip;}
  else if(!newEntry&&exitRequest&&b.startTs>=exitRequest){liquidation='EXHAUSTION_EXIT';price=b.open-d*z.slip;}
  else if(stopHit){liquidation=targetHit?'BOTH_STOP_FIRST':'STOP';price=z.stop-d*z.slip;}
  if(liquidation){
   const qty=Math.min(z.left,capacity);
   if(!execution(z,price,qty,b))return finish('INDETERMINATE','EXIT_OUTSIDE_BAR');
   if(!z.left)return finish('CLOSED',liquidation);
   pending='RECOVERY_LIQUIDATION';continue; // partial liquidation must finish before any target.
  }
  for(const l of z.legs){
   if(!l.left||!capacity||d*(fav-l.price)<1)continue;
   const qty=Math.min(l.left,capacity);
   if(!execution(z,l.price,qty,b))return finish('INDETERMINATE','TARGET_OUTSIDE_BAR');
   l.left-=qty;capacity-=qty;
  }
  if(!z.left)return finish('CLOSED','TARGET');
  if(z.held>=16){
   if(capacity>0&&!execution(z,b.close-d*z.slip,Math.min(z.left,capacity),b))return finish('INDETERMINATE','EXIT_OUTSIDE_BAR');
   if(!z.left)return finish('CLOSED','TIME_EXIT');pending='RECOVERY_LIQUIDATION';continue;
  }
  pattern.step(b,{});
  const phase=life.step(b,...lifeInput(b,d,z.initialStop,b.extension??0));lifePhase=phase.phase;
  const profit=d*(b.close-z.entry)*z.m-z.fee-z.slip*z.m;
  if(exitModel==='BREAK_EVEN'&&!stopRequest&&profit>=z.oneR){
   const price=round(z.entry+d*(z.fee/z.m+z.slip),d);
   if(d*(price-z.stop)>0&&d*(b.close-price)>0)stopRequest={price,knownClose:b.close,availableTs:b.ts+90000};
  }
  if(exitModel==='TRAILING_STRUCTURE'&&!stopRequest&&profit>=z.oneR){
   const pivot=pattern.pivots.find(x=>x.confirmedIndex===pattern.index&&x.side===-d);
   if(pivot){const price=pivot.price-d;if(d*(price-z.stop)>0&&d*(b.close-price)>0)stopRequest={price,knownClose:b.close,availableTs:b.ts+90000};}
  }
  if(exitModel==='EXHAUSTION_EXIT'&&!exitRequest&&['EXHAUSTION_RISK','STRUCTURE_FAILED','REVERSAL_RISK'].includes(phase.phase))exitRequest=b.ts+90000;
  if(caseName==='widen'&&z.held===1)stopRequest={price:z.stop-d,knownClose:b.close,availableTs:b.ts+90000};
 }
 return finish(z?'OPEN_UNRESOLVED':'PENDING','PREFIX_END');
}
function fixtures(o,name){
 const {f,p,mode,trigger,exitModel}=o,d=p.direction,s=p.scenario,cv=d===1?p.signalClose:200-p.signalClose,sv=d===1?p.stop:200-p.stop,iv=d===1?f.structure.invalidation:200-f.structure.invalidation;
 const tr=trigger===null?cv:d===1?trigger:200-trigger,op=mode==='STOP'?tr:mode==='LIMIT'?tr-1:cv,e=mode==='LIMIT'?tr:op+s.slipTicks,sl=s.slipTicks;
 const fee=s.feeTicks,one=e-sv+sl+fee,t2=e+2*one+fee,t3=e+3*one+fee,ob=d===1?p.obstacle:200-p.obstacle;
 const target=exitModel==='FIXED_3R'||exitModel==='SCALE_1_3'?t3:exitModel==='STRUCTURE_TARGET'?ob:t2;
 const flat=[cv,cv,cv,cv],entry=[op,Math.max(cv,e),Math.min(op,cv),cv],low=Math.min(sv,iv)-sl-2;
 const stop=[cv,Math.max(cv,e),low,cv],take=[e,target+1,e,e],gap=sv-30,recover=[gap,gap+1,gap-sl-1,gap];
 const calm=[e,e+sl+1,Math.max(sv+1,e-sl-1),e],timeCalm=[e+sl,e+sl+1,Math.max(sv+1,e-1),e+sl],be=e+fee+sl,advance=e+one+fee+sl;
 const beSignal=[e,advance,e,advance],delay=[advance,advance,be-1,advance],beHit=[advance,advance,be-sl-1,advance];
 const pivotBars=[[e+2,e+4,e+1,e+3],[e+3,e+4,e+2,e+3],[e+3,e+4,e,e+2],[e+2,e+4,e+1,e+3],[e+3,advance,e+2,advance]];
 const trailDelay=[advance,advance,e-1,advance],trailHit=[advance,advance,Math.min(sv,e-1-sl-1),advance];
 const ext=[e,e+4,e,e+4],fade=[e+4,e+4,e+1,e+1],exDelay=[e+1,e+2,e,e+1],exOpen=[e+1,e+2,e+1-sl-1,e+1];
 const A=(a,extra={})=>({a,...extra});
 const cases={
  target:[A(flat),A(entry),A(take)],
  stop:[A(flat),A([op,Math.max(cv,e),low,cv])],
  both:[A(flat),A([op,target+1,low,cv])],
  intrabarTarget:[A(flat),A([cv,target+1,mode==='LIMIT'?tr-1:cv,cv])],
  partialTarget:[A(flat),A(entry),A(take,{capacity:1}),A(take)],
  partialEntry:[A(flat),A(entry,{capacity:1}),A([e,t2+1,e,e])],
  lockedRecovery:[A(flat),A(entry),A(stop,{liquidity:'LOCKED',capacity:0}),A(recover)],
  partialStop:[A(flat),A(entry),A(stop,{capacity:1}),A(recover)],
  lockedPrefix:[A(flat),A(entry),A(stop,{liquidity:'LOCKED',capacity:0})],
  be:[A(flat),A(entry),A(beSignal),A(delay),A(beHit)],
  trail:[A(flat),A(entry),...pivotBars.map(a=>A(a)),A(trailDelay),A(trailHit)],
  exhaust:[A(flat),A(entry),A(ext,{extension:3}),A(fade),A(exDelay),A(exOpen)],
  widen:[A(flat),A(entry),A(calm),A(stop)],
  time:[A(flat),A(entry),...Array.from({length:15},()=>A(timeCalm))],
  timeOutside:[A(flat),A(entry),...Array.from({length:14},()=>A(timeCalm)),A([e+sl,e+sl,e+sl,e+sl])],
  pending:[A(flat)]
 };
 if(!Object.hasOwn(cases,name))return null;
 return cases[name].map(({a,capacity=1000,liquidity='AVAILABLE',extension=0},i)=>{
  const x=d===1?a:[200-a[0],200-a[2],200-a[1],200-a[3]],ts=f.base.bar.ts+(i+1)*MS;
  return {symbol:'SYNTHETIC',source:'SYNTHETIC_FIXTURE',index:f.base.bar.index+i+1,startTs:ts-MS,endTs:ts,ts,open:x[0],high:x[1],low:x[2],close:x[3],capacity,liquidity,extension};
 });
}
export function runExitCase(model,d,scenario,stop,mode,exit,name,{prefix=null,alterSuffix=false}={}){
 const o=prepare(model,d,scenario,stop,mode,exit);if(!o.f)return o;
 const bars=fixtures(o,name);if(!bars)return result('BLOCKED','CASE_SCOPE');
 if(alterSuffix)bars.push({...bars.at(-1),index:-1});
 return replay(o,prefix===null?bars:bars.slice(0,prefix),name);
}
export function exitGateAudit(){
 const out=[];
 for(const d of [1,-1])for(const s of SCENARIOS){
  const o=prepare(MODELS[0],d,s.id,STOPS[0],MODES[0],EXITS[0]),raw=o.p.signalClose,fill=raw+d*s.slipTicks,p=position(o,raw,fill,o.p.lots);
  const bad={...o,p:{...o.p,obstacle:fill+d}},lowBudget={...o,p:{...o.p,budget:0}},lowMargin={...o,p:{...o.p,marginBudget:0}};
  const original=p.stop,den=p.denom,req={price:original-d,knownClose:raw,availableTs:10};
  out.push({direction:d,scenario:s.id,roomRejected:position(bad,raw,fill,o.p.lots).reason==='NET_ROOM_LOST',budgetRejected:position(lowBudget,raw,fill,o.p.lots).reason==='ENTRY_BUDGET_LOST',marginRejected:position(lowMargin,raw,fill,o.p.lots).reason==='ENTRY_BUDGET_LOST',delay:applyStop(p,req,{startTs:9})==='WAIT',widen:applyStop(p,req,{startTs:10})==='REJECTED'&&p.stop===original&&p.denom===den,tighten:applyStop(p,{...req,price:original+d},{startTs:10})==='APPLIED'&&p.denom===den&&p.initialStop===original});
 }
 return out;
}
