// V5.5 stage 3: fixed synthetic entry/stop integration laboratory.
// No caller-supplied market data, account, order, risk parameters or trade coordinates.
import {diagnosticFixture,validateEntry} from './v55-entry.mjs';
import {planRisk,SCENARIOS} from './price-action-v47.mjs';
const MS=900000;
const F=Object.freeze({syntheticOnly:true,formalSignalsEnabled:false,eligibleForPromotion:false,realPlanEnabled:false,realChartEnabled:false,publicHistoryExport:false,publicChartExport:false,actualExecutionVerified:false,marketRequests:0});
const MODELS=['H2_L2_CONFIRMED','BREAKOUT_RETEST_CONFIRMED','TREND_PULLBACK_CANDIDATE'];
const STOPS=['STRUCTURE_REFERENCE','SIGNAL_BAR','ATR_2','STRUCTURE_ATR_1'];
const MODES=['NEXT_OPEN','STOP','LIMIT'];
const pos=n=>Number.isSafeInteger(n)&&n>0;
const out=(status,reason,extra={})=>({status,reason,...extra,...F});
const snap=(n,d)=>d===1?Math.ceil(n):Math.floor(n);
function order(model,d,scenarioId,stopModel,mode){
 if(!MODELS.includes(model)||![1,-1].includes(d)||!STOPS.includes(stopModel)||!MODES.includes(mode)||!SCENARIOS.some(s=>s.id===scenarioId))return out('BLOCKED','FIXTURE_SCOPE');
 const {f,s,channel}=diagnosticFixture(model,d,scenarioId);
 if(validateEntry(f,model,channel).status!=='RESEARCH_CANDIDATE')return out('BLOCKED','ORIGINAL_ENTRY_GATE');
 const b=f.base.bar,t=f.spec.tick,atr=2; // stage2 fixed synthetic context, not a market ATR calculation
 const scenario={...SCENARIOS.find(x=>x.id===scenarioId)};
 const ref=d===1?Math.min(s.referenceStop,f.structure.invalidation):Math.max(s.referenceStop,f.structure.invalidation);
 const source={STRUCTURE_REFERENCE:ref,SIGNAL_BAR:(d===1?b.low:b.high)-d*t,ATR_2:b.close-d*2*atr,STRUCTURE_ATR_1:f.structure.invalidation-d*Math.max(t,atr)};
 const stop=snap(source[stopModel],-d);
 if(!pos(stop)||d*(b.close-stop)<=0)return out('BLOCKED','STOP_ANCHOR_GATE');
 // Original gate must pass independently, even if a tighter candidate might pass alone.
 const refPlan=planRisk({direction:d,signal:b,stop:ref,obstacle:f.structure.obstacle,spec:f.spec,scenario,verified:true});
 if(refPlan.status!=='PLANNED')return out('BLOCKED','REFERENCE_'+refPlan.reason);
 const p=planRisk({direction:d,signal:b,stop,obstacle:f.structure.obstacle,spec:f.spec,scenario,verified:true});
 if(p.status!=='PLANNED')return out('BLOCKED',p.reason);
 const trigger=mode==='STOP'?(d===1?b.high+t:b.low-t):mode==='LIMIT'?b.close-d*t:null;
 if(trigger!==null&&(!pos(trigger)||d*(trigger-f.structure.invalidation)<=0||d*(trigger-stop)<=0||d*(trigger-b.close)>scenario.entryGapTicks*t))return out('BLOCKED','ENTRY_TRIGGER_GATE');
 return {f,p,mode,trigger,stopModel};
}
function entryGate(o,raw,fill,available){
 const {p,f}=o,{direction:d,spec:{tick:t,multiplier:m},scenario:s,stop,lots}=p;
 if(!pos(raw)||!pos(fill)||Math.abs(raw-p.signalClose)>s.entryGapTicks*t)return out('BLOCKED','ENTRY_GAP_LIMIT');
 if(d*(fill-stop)<=0||d*(fill-f.structure.invalidation)<=0)return out('BLOCKED','ENTRY_BEYOND_STOP');
 const fee=s.feeTicks*t*m,oneR=(d*(fill-stop)+s.slipTicks*t)*m+fee,reserve=oneR+s.gapReserveTicks*t*m;
 const target=snap(fill+d*(s.targetR*oneR+fee)/m,d);
 if(!pos(target)||!pos(available.obstacle)||d*(available.obstacle-target)<0)return out('BLOCKED','NET_ROOM_LOST');
 if(!Number.isFinite(available.budget)||!Number.isFinite(available.margin)||reserve*lots>Math.min(p.budget,available.budget)+1e-7||fill*m*s.marginRate*lots>Math.min(p.marginBudget,available.margin)+1e-7)return out('BLOCKED','ENTRY_BUDGET_LOST');
 return Object.freeze({entry:fill,initialStop:stop,stop,oneR,fee,target,lots,d,m,slip:s.slipTicks*t,budget:p.budget,availableBudget:Math.min(p.budget,available.budget),planned:p.plannedTotalRisk,netTargetR:(d*(target-fill)*m-fee)/oneR});
}
const extremes=(b,d)=>({fav:d===1?b.high:b.low,adv:d===1?b.low:b.high});
const barOK=(b,prev)=>b&&b.source==='SYNTHETIC_FIXTURE'&&b.symbol==='SYNTHETIC'&&b.index===prev.index+1&&b.startTs===prev.ts&&b.ts===b.startTs+MS&&b.endTs===b.ts&&b.ts<Date.UTC(2000,1,1)&&['open','high','low','close'].every(k=>pos(b[k]))&&b.high>=Math.max(b.open,b.close,b.low)&&b.low<=Math.min(b.open,b.close);
function tighten(position,proposed,close){
 if(!pos(proposed)||!pos(close)||position.d*(proposed-position.stop)<0||position.d*(close-proposed)<=0)return {position,accepted:false};
 return {position:Object.freeze({...position,stop:proposed}),accepted:true};
}
function exit(p,price,reason,b,held,extra={}){
 if(!pos(price)||price<b.low||price>b.high)return out('INDETERMINATE','MODELED_EXIT_OUTSIDE_BAR',{held,positionUnresolved:true});
 const net=(p.d*(price-p.entry)*p.m-p.fee)*p.lots;
 return out('CLOSED',reason,{held,netR:net/(p.oneR*p.lots),initialRiskPerLot:p.oneR,netTargetR:p.netTargetR,lossExceedsBudget:-net>p.availableBudget+1e-7,lossExceedsPlanned:-net>p.planned+1e-7,...extra});
}
function replay(o,bars,caseName){
 if(!o.f)return o;
 const {f,p,mode,trigger}=o,d=p.direction,c=p.signalClose,t=p.spec.tick,s=p.scenario,invalid=f.structure.invalidation;
 let prev=f.base.bar,active=0,held=0,position=null,scheduled=null,ratchetAccepted=false,ratchetRejected=false;
 const done=(status,reason,extra={})=>out(status,reason,{active,held,...extra});
 for(const b of bars){
  if(!barOK(b,prev))return done('BLOCKED','FUTURE_SERIES_GATE',{positionUnresolved:!!position});
  prev=b;const {fav,adv}=extremes(b,d);let atOpen=false,newFill=false;
  if(position){
   if(b.liquidity!=='ASSUMED_AVAILABLE')return done('INDETERMINATE','EXIT_LIQUIDITY_UNKNOWN',{positionUnresolved:true});
   if(scheduled&&b.startTs>=scheduled.availableTs){
    const changed=tighten(position,scheduled.stop,scheduled.knownClose);
    position=changed.position;ratchetAccepted=changed.accepted;ratchetRejected=!changed.accepted;scheduled=null;
   }
  }else{
   const boundary=d===1?Math.max(invalid,p.stop):Math.min(invalid,p.stop);
   const bad=d*(adv-boundary)<=0;
   if(b.startTs<f.asOf){if(bad)return done('CANCELLED','PRE_ACTIVATION_INVALIDATION');continue;}
   active++;
   if(d*(b.open-boundary)<=0)return done('CANCELLED','STRUCTURE_INVALID_AT_OPEN');
   if(Math.abs(b.open-c)>s.entryGapTicks*t)return done('CANCELLED','OPEN_GAP_LIMIT');
   if(b.liquidity!=='ASSUMED_AVAILABLE')return done('BLOCKED','ENTRY_LIQUIDITY_UNKNOWN');
   let raw=null,fill=null,touched=false;
   if(mode==='NEXT_OPEN'){raw=b.open;fill=raw+d*s.slipTicks*t;atOpen=true;}
   if(mode==='STOP'){touched=d*(fav-trigger)>=0;atOpen=d*(b.open-trigger)>=0;if(touched){raw=atOpen?b.open:trigger;fill=raw+d*s.slipTicks*t;}}
   if(mode==='LIMIT'){touched=d*(adv-trigger)<=0;atOpen=d*(b.open-trigger)<=-t;if(d*(adv-trigger)<=-t){raw=trigger;fill=trigger;}}
   if(bad&&!atOpen)return done(touched?'INDETERMINATE':'CANCELLED',touched?'TRIGGER_INVALIDATION_ORDER_UNKNOWN':'STRUCTURE_INVALIDATED',{positionUnresolved:touched});
   if(raw===null){if(active>=(mode==='NEXT_OPEN'?1:3))return done('EXPIRED',touched?'LIMIT_TOUCH_ONLY':'NO_TRIGGER');continue;}
   if(fill<b.low||fill>b.high)return done('INDETERMINATE','MODELED_FILL_OUTSIDE_BAR',{positionUnresolved:true});
   // Fixed test-only changes to information known BEFORE the modeled entry, not future OHLC.
   // Rechecks must reject a depleted available budget or a newly observed obstacle.
   const available={budget:caseName==='budgetLost'?0:p.budget,margin:caseName==='marginLost'?0:p.marginBudget,obstacle:caseName==='roomLost'?c+d:p.obstacle};
   position=entryGate(o,raw,fill,available);
   if(position.status==='BLOCKED')return position;
   newFill=true;
  }
  held++;
  const meta={ratchetAccepted,ratchetRejected,entryAtOpen:newFill?atOpen:undefined};
  // No use of the entry bar open as an exit quote after an intrabar fill.
  if(!newFill){
   if(d*(b.open-position.stop)<=0)return exit(position,b.open-d*position.slip,'STOP_GAP',b,held,meta);
   if(d*(b.open-position.target)>=0)return exit(position,position.target,'TARGET_GAP_CONSERVATIVE',b,held,meta);
  }
  const sl=d*(adv-position.stop)<=0,tp=d*(fav-position.target)>=0;
  if(sl){
   if(newFill&&!atOpen)return done('INDETERMINATE','ENTRY_STOP_ORDER_UNKNOWN',{positionUnresolved:true});
   return exit(position,position.stop-d*position.slip,tp?'BOTH_STOP_FIRST':'STOP',b,held,{...meta,sameEntryBar:newFill});
  }
  if(tp&&(!newFill||atOpen))return exit(position,position.target,'TARGET',b,held,meta);
  // A target on the intrabar entry candle could precede the fill; do not count it as a win.
  if(held===16)return exit(position,b.close-d*position.slip,'TIME_EXIT',b,held,meta);
  // Test-only stop update observed at the close, effective only on a later usable open.
  if(held===1&&(caseName==='tighten'||caseName==='widen'))scheduled={stop:position.initialStop+d*(caseName==='tighten'?1:-1),knownClose:b.close,availableTs:b.ts+90000};
 }
 return done(position?'OPEN_UNRESOLVED':'PENDING','PREFIX_END',{positionUnresolved:!!position,ratchetAccepted,ratchetRejected,initialRiskPerLot:position?.oneR??null});
}
function cases(o,name){
 const {f,p,mode,trigger}=o,d=p.direction,c=p.signalClose,sl=p.scenario.slipTicks;
 const v=x=>d===1?x:200-x, cv=v(c), sv=v(p.stop), iv=v(f.structure.invalidation), tr=trigger===null?cv:v(trigger);
 const norm=a=>d===1?a:[200-a[0],200-a[2],200-a[1],200-a[3]];
 const flat=[cv,cv,cv,cv],open=mode==='STOP'?tr:mode==='LIMIT'?tr-1:cv;
 const fill=mode==='LIMIT'?tr:open+sl;
 const valid=[open,Math.max(cv,fill),Math.min(open,cv),cv];
 const lower=Math.min(sv,iv)-sl-2;
 const both=[open,180,lower,cv],stop=[open,Math.max(cv,fill),lower,cv];
 const gapOpen=Math.min(sv-30,iv-30),gap=[gapOpen,gapOpen+1,gapOpen-sl-1,gapOpen];
 const calm=[cv,cv+sl+1,cv-sl-1,cv];
 // For tight ATR / LIMIT, neutral holding bars must stay beyond stop.
 const holdLow=Math.max(sv+1,Math.min(cv-sl,open));
 const hold=[cv,cv+sl+1,holdLow,cv];
 const tstop=[cv,cv+sl+1,lower,cv];
 const wideTarget=[cv,180,Math.min(cv,holdLow),cv];
 const entries={sameStop:[flat,stop],both:[flat,both],gap:[flat,valid,gap],target:[flat,valid,wideTarget],time:[flat,valid,...Array.from({length:15},()=>hold)],budgetLost:[flat,valid],marginLost:[flat,valid],roomLost:[flat,valid],lockedExit:[flat,valid,hold],tighten:[flat,valid,hold,tstop],widen:[flat,valid,hold,tstop],pending:[flat],intrabarAmbiguous:[flat,[cv,Math.max(cv,tr+sl),lower,cv]],entryGap:[flat,[cv+5,cv+7,cv+5,cv+6]],badTime:[flat,valid],noFill:[flat,flat,flat,flat],outsideExit:[flat,valid,[sv-1,sv-1,sv-1,sv-1]]};
 if(!Object.hasOwn(entries,name))return null;
 return entries[name].map((a,i)=>{const x=norm(a),ts=f.base.bar.ts+(i+1)*MS;return {source:'SYNTHETIC_FIXTURE',symbol:'SYNTHETIC',index:f.base.bar.index+i+1,startTs:ts-MS+(name==='badTime'&&i===1?1:0),endTs:ts,ts,open:x[0],high:x[1],low:x[2],close:x[3],liquidity:name==='lockedExit'&&i===2?'LOCKED_OR_UNKNOWN':'ASSUMED_AVAILABLE'};});
}
export function runStopCase(model,d,scenario,stopModel,mode,name,{prefix=null,alterSuffix=false}={}){
 const o=order(model,d,scenario,stopModel,mode);if(!o.f)return o;
 const bars=cases(o,name);if(!bars)return out('BLOCKED','CASE_SCOPE');
 if(alterSuffix)bars.push({...bars.at(-1),index:-1});
 return replay(o,prefix===null?bars:bars.slice(0,prefix),name);
}
export function riskAudit(){
 const checks=[];
 for(const d of [1,-1])for(const scenario of SCENARIOS){
  const o=order('H2_L2_CONFIRMED',d,scenario.id,'STRUCTURE_REFERENCE','NEXT_OPEN');
  const raw=o.p.signalClose,fill=raw+d*scenario.slipTicks,available={budget:o.p.budget,margin:o.p.marginBudget,obstacle:o.p.obstacle};
  const p=entryGate(o,raw,fill,available),t=tighten(p,p.stop+d,raw),w=tighten(p,p.stop-d,raw);
  const base={direction:d,signal:o.f.base.bar,stop:o.p.stop,obstacle:o.p.obstacle,spec:o.f.spec,scenario,verified:true};
  checks.push({direction:d,scenario:scenario.id,reference:planRisk(base).status==='PLANNED',prePlanNoRoom:planRisk({...base,obstacle:raw+d}).reason==='NET_TARGET_ROOM_INSUFFICIENT',prePlanNoLot:planRisk({...base,scenario:{...scenario,riskFraction:.000001}}).reason==='RISK_BUDGET_LT_ONE_LOT',entryRoom:entryGate(o,raw,fill,{...available,obstacle:raw+d}).reason==='NET_ROOM_LOST',entryRisk:entryGate(o,raw,fill,{...available,budget:0}).reason==='ENTRY_BUDGET_LOST',entryMargin:entryGate(o,raw,fill,{...available,margin:0}).reason==='ENTRY_BUDGET_LOST',fixedR:t.accepted&&t.position.oneR===p.oneR&&t.position.initialStop===p.initialStop,widenRejected:!w.accepted&&w.position===p,net2R:p.netTargetR>=2});
 }
 return checks;
}
