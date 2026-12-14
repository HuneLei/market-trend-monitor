import {planRisk,SCENARIOS} from './price-action-v47.mjs';
import {EXITS} from './v55-exit.mjs';
import {PatternMachine} from './price-action-v43.mjs';
import {TrendLifecycle} from './price-action-v44.mjs';
import {causalSeries} from './price-action-v51-shadow.mjs';
import {alignClosed} from './price-action-v45.mjs';
import {scoreOpportunity} from './price-action-v46.mjs';
import {replaySequential} from './price-action-v48.mjs';
import {syntheticBars} from './v52-stage3-generate.mjs';
import {createHash} from 'node:crypto';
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
 const a=new Account(),ev=new Map(frames.map(e=>[e.index,e]));let watch=null,held=null,unknown=false,executed=0,filled=0,closed=0,captured=null,net=0,checks=0,blockedReasons={},filtered=0;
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
     else{const f=a.fill('A',r.qty,b.open);if(f.status==='FILLED'){filled++;held={event,denom:f.initialR,index:i};}else {a.cancel('A');add(f.reason);}}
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
    else{const x=a.close('A',p.left,raw,true,limit);if(x.status!=='CLOSED')throw Error('CLOSE_GATE');const r=a.closed.at(-1);if(r.initialR!==held.denom||Math.abs(r.netR-r.net/r.initialR)>1e-10)throw Error('FIXED_R_GATE');net+=r.net;closed++;held=null;}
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
 return {executed,filled,closed,unresolved:+(unknown||!!held||!!watch),blockedReasons,filtered,checks,captured,accountReconciled:true};
}
// Research input is generated in the companion module and restricted to the fixed
// artificial contract, source, price domain and year. No real or external files.
// Recompute the exact causal frames internally in the adapter before this call.
export function runNaturalTape(x,frames,perturbed,changed,cut){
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
