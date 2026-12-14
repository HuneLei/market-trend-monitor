// V5.5 stage 6 private synthetic tape account adapter. Copied from frozen v55-account.mjs, deliberately isolated; no external account or order interface.
import {diagnosticFixture,validateEntry} from './v55-entry.mjs';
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
const MS=900000,DAY=86400000,T=Date.UTC(2000,0,21,0,15),INITIAL=5000000;
const POLICY=Object.freeze({trade:.01,day:.02,portfolio:.02,cluster:.01,margin:.30,drawdown:.10,streak:3});
const MODELS=['H2_L2_CONFIRMED','BREAKOUT_RETEST_CONFIRMED','TREND_PULLBACK_CANDIDATE'];
const ids=['BASE_ASSUMPTION','STRESS_ASSUMPTION'];
// Fees in integer cents; rate in basis points of turnover. These are NOT exchange specifications.
const flat=(perLot,min)=>Object.freeze({perLot,bps:0,min});
const rate=(bps,min)=>Object.freeze({perLot:0,bps,min});
const spec=(group,multiplier,marginRate,fee,maxLots=8)=>Object.freeze({source:'SYNTHETIC_FIXED',group,tick:1,multiplier,marginRate,fee:Object.freeze(fee),maxLots,lastDay:Math.floor(T/DAY)+9});
const SPECS=Object.freeze({
 A:spec('ENERGY',10,.15,{OPEN:flat(110,150),CLOSE_TODAY:flat(320,350),CLOSE_PRIOR:flat(120,150)}),
 B:spec('ENERGY',20,.25,{OPEN:rate(1,200),CLOSE_TODAY:rate(3,400),CLOSE_PRIOR:rate(1,200)},4),
 C:spec('METAL',5,.12,{OPEN:flat(80,100),CLOSE_TODAY:rate(2,200),CLOSE_PRIOR:flat(100,150)})
});
const ok=n=>Number.isSafeInteger(n)&&n>0,px=n=>ok(n)&&n<=200,day=t=>Math.floor(t/DAY);
const ceil=n=>Math.ceil(n-1e-8);
const blocked=(reason)=>({status:'BLOCKED',reason,...F});
const feeOK=f=>f&&['perLot','bps','min'].every(k=>Number.isSafeInteger(f[k])&&f[k]>=0)&&f.bps<=100;
const specOK=s=>s?.source==='SYNTHETIC_FIXED'&&['ENERGY','METAL'].includes(s.group)&&s.tick===1&&ok(s.multiplier)&&Number.isFinite(s.marginRate)&&s.marginRate>0&&s.marginRate<=1&&ok(s.maxLots)&&ok(s.lastDay)&&['OPEN','CLOSE_TODAY','CLOSE_PRIOR'].every(k=>feeOK(s.fee?.[k]));
function fee(s,kind,price,q){
 if(!specOK(s)||!feeOK(s.fee[kind])||!px(price)||!ok(q))throw Error('FEE_PARAMETER_GATE');
 const f=s.fee[kind];return Math.max(f.min,f.perLot*q+ceil(price*s.multiplier*q*100*f.bps/10000));
}
const closeFee=(s,price,q)=>Math.max(fee(s,'CLOSE_TODAY',price,q),fee(s,'CLOSE_PRIOR',price,q));
const margin=(s,price,q,scenario)=>ceil(price*s.multiplier*q*100*Math.max(s.marginRate,scenario.marginRate));
const total=(list,key)=>list.reduce((a,x)=>a+x[key],0);
function setup(model,d,id,symbol,stopModel='STRUCTURE_REFERENCE',exitModel='FIXED_2R',mode='NEXT_OPEN',signalTs=null){
 const s=SPECS[symbol],scenario=SCENARIOS.find(x=>x.id===id);
 if(!MODELS.includes(model)||![1,-1].includes(d)||!scenario||!specOK(s))return blocked('FIXTURE_OR_SPEC_GATE');
 const {f,s:score,channel}=diagnosticFixture(model,d,id);
 if(validateEntry(f,model,channel).status!=='RESEARCH_CANDIDATE')return blocked('ORIGINAL_ENTRY_GATE');
 const ref=d===1?Math.min(score.referenceStop,f.structure.invalidation):Math.max(score.referenceStop,f.structure.invalidation);
 const stop={STRUCTURE_REFERENCE:ref,SIGNAL_BAR:(d===1?f.base.bar.low:f.base.bar.high)-d,ATR_2:f.base.bar.close-d*4,STRUCTURE_ATR_1:f.structure.invalidation-d*2}[stopModel];
 if(!px(stop)||d*(f.base.bar.close-stop)<=0)return blocked('STOP_GATE');
 const signal=f.base.bar,m=s.multiplier,upperFee=fee(s,'OPEN',200,1)+closeFee(s,200,1);
 const cost={...scenario,marginRate:Math.max(s.marginRate,scenario.marginRate),feeTicks:Math.max(scenario.feeTicks,upperFee/(m*100))};
 const arg={direction:d,signal,stop,obstacle:f.structure.obstacle,spec:{tick:1,multiplier:m},scenario:cost,verified:true};
 const original=planRisk({...arg,stop:ref,scenario:{...scenario,marginRate:cost.marginRate}});
 const conservative=planRisk(arg);
 if(original.status!=='PLANNED'||conservative.status!=='PLANNED')return blocked('ORIGINAL_OR_COST_GATE');
 if(['FIXED_3R','SCALE_1_3'].includes(exitModel)&&planRisk({...arg,scenario:{...cost,targetR:3}}).status!=='PLANNED')return blocked('THREE_R_PLAN_GATE');
 const trigger=mode==='STOP'?(d===1?signal.high+1:signal.low-1):mode==='LIMIT'?signal.close-d:null;
 if(trigger!==null&&(!px(trigger)||d*(trigger-stop)<=0||d*(trigger-f.structure.invalidation)<=0||Math.abs(trigger-signal.close)>scenario.entryGapTicks))return blocked('TRIGGER_GATE');
 const c=signal.close,worst=c+d*(scenario.entryGapTicks+scenario.slipTicks),worstStop=stop-d*scenario.slipTicks;
 const normal=(d*(worst-worstStop)*m*100)+upperFee;
 const risk= Math.max(ceil(conservative.plannedRiskPerLot*100),normal+scenario.gapReserveTicks*m*100);
 return Object.freeze({symbol,model,d,s,scenario,stop,obstacle:f.structure.obstacle,c,availableTs:signalTs===null?f.asOf:signalTs+90000,signalTs:signalTs??f.base.bar.ts,mode,exitModel,trigger,invalid:f.structure.invalidation,originalLots:original.lots,cap:Math.min(original.lots,conservative.lots,s.maxLots),risk,margin:margin(s,c+scenario.entryGapTicks+scenario.slipTicks,1,scenario),feeReserve:fee(s,'OPEN',200,1),upperFee});
}
class Account{
 constructor(){this.cash=INITIAL;this.peak=INITIAL;this.maxDD=0;this.dayStart=INITIAL;this.dayLoss=0;this.streak=0;this.dayHalt=false;this.ddHalt=false;this.ts=T-MS;this.currentDay=day(this.ts);this.fresh=false;this.marks={};this.positions=new Map();this.pending=new Map();this.fees=0;this.gross=0;this.closed=[];this.unknown=new Set();}
 snapshot(){
  let unreal=0,exitFees=0,used=0,risk=0,unrealLoss=0,pendingFees=0;const cluster={ENERGY:0,METAL:0};
  for(const p of this.positions.values()){
   const mark=this.marks[p.symbol]??p.entry;
   const gross=p.d*(mark-p.entry)*p.s.multiplier*p.left*100;
   unreal+=gross;unrealLoss+=Math.max(0,-gross);exitFees+=closeFee(p.s,200,1)*p.left;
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
  if(!ok(ts)||ts<=this.ts||ts<T||ts>=Date.UTC(2000,1,1)||!Object.keys(SPECS).every(k=>px(marks?.[k]))){this.fresh=false;return blocked('MARK_GATE');}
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
  const netRoom=p.d*(p.obstacle-entry)*p.s.multiplier*qty*100-openingFee-closeFee(p.s,200,1)*qty;
  if(denom<=0||netRoom<2*denom)return blocked('NET_ROOM_LOST');
  const r=denom/qty,feeBound=openingFee/qty+closeFee(p.s,200,1),m=p.s.multiplier*100;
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

const STOPS=['STRUCTURE_REFERENCE','SIGNAL_BAR','ATR_2','STRUCTURE_ATR_1'],MODES=['NEXT_OPEN','STOP','LIMIT'],SYMBOLS=Object.keys(SPECS);
const N=768,BLOCK=24,FOLD=192,PURGE=20;
const policy={...POLICY};
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const fixtureCache=new Map();
function df(model,d){const key=model+':'+d;if(!fixtureCache.has(key))fixtureCache.set(key,diagnosticFixture(model,d,ids[0]));return fixtureCache.get(key);}
const actualModels=['H2_L2_CONFIRMED','BREAKOUT_RETEST_CONFIRMED'];
// All variants see exactly the same prebuilt OHLC tape. Context/confirmed signals are
// replayed stage2 synthetic fixtures, not claimed to be full-market classification.
function tape(){
 const out={};for(const [si,symbol] of SYMBOLS.entries()){
  const rows=[],events=[];
  for(let i=0;i<N;i++){
   const block=Math.floor(i/BLOCK),j=i%BLOCK,d=(block+si)%2===0?1:-1,model=actualModels[(block+Math.floor(si/2))%2],f=df(model,d).f,b=f.base.bar,v=x=>d===1?x:200-x,c=v(b.close),kind=(block+si*3)%8;
   const state=kind===6?'RANGE':kind===7?'TRANSITION':d===1?'BULL_CHANNEL':'BEAR_CHANNEL';
   let a=[c,c,c,c],capacity=1000,liquidity='AVAILABLE',extension=0;
   if(j===0)a=[v(b.open),v(d===1?b.high:b.low),v(d===1?b.low:b.high),c];
   if(j===2){
    if(kind===4)a=[c,c+80,c-18,c];else if(kind!==3)a=[c,c+5,c-2,c+1];
    if(kind===5)capacity=1;
   }
   if(j===3){
    if(kind===0||kind===5)a=[c+1,Math.min(199,c+85),c,c+3];
    if(kind===1)a=[c+1,c+3,c-18,c-8];
    if(kind===2){a=[c,c+2,c-25,c-20];capacity=0;liquidity='LOCKED';}
    if(kind===7){a=[c,c+7,c,c+7];extension=3;}
   }
   if(j===4&&kind===2)a=[c-35,c-31,c-39,c-34];
   if(j===4&&kind===7)a=[c+7,c+7,c+2,c+2];
   if(j>=5&&kind===7)a=[c+2,c+4,c,c+2];
   const x=d===1?a:[200-a[0],200-a[2],200-a[1],200-a[3]],ts=T+(i+1)*MS;
   rows.push({id:i,index:i,ts,startTs:ts-MS,endTs:ts,open:x[0],high:x[1],low:x[2],close:x[3],capacity,liquidity,extension});
   if(j===0)events.push({id:symbol+':'+block,index:i,ts,symbol,model,d,state,life:kind===7?'EXHAUSTION_RISK':'DEVELOPING',channel:model==='H2_L2_CONFIRMED'&&block%3!==0,volatility:kind===2||kind===4?'HIGH':'NORMAL'});
  }out[symbol]={rows,events};
 }return out;
}
const TAPE=tape();
const folds=Array.from({length:4},(_,i)=>({id:'F'+(i+1),from:i*FOLD,to:(i+1)*FOLD}));
const validTape=()=>SYMBOLS.every(s=>TAPE[s].rows.every((b,i)=>b.id===i&&b.startTs===T+i*MS&&b.ts===b.startTs+MS&&[b.open,b.high,b.low,b.close].every(px)&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)));
const configs=()=>MODELS.flatMap(model=>MODES.flatMap(mode=>STOPS.flatMap(stop=>EXITS.map(exit=>({model,mode,stop,exit,key:[model,mode,stop,exit].join('|')})))));
const keyref=m=>[m,'NEXT_OPEN','STRUCTURE_REFERENCE','FIXED_2R'].join('|');
const empty=()=>({eligible:0,closed:0,wins:0,losses:0,flat:0,netR:0,netCents:0,grossProfit:0,grossLoss:0,unresolved:0,blocked:0,expired:0,cancelled:0,filtered:0,partialEntry:0,partialExit:0,budgetBreaches:0,maxLossStreak:0,maxRealizedDD:0,maxMarkedDD:0});
function metrics(stats){
 return {...stats,expectancyR:stats.closed?stats.netR/stats.closed:null,winRate:stats.closed?stats.wins/stats.closed:null,profitFactor:stats.grossLoss?stats.grossProfit/stats.grossLoss:null};
}
function newState(){return {account:new Account(),watch:new Map(),positions:new Map(),outcomes:new Map(),stats:empty(),regimes:{},realized:INITIAL,peak:INITIAL,streak:0};}
function finalize(st,w,status,r=null){
 if(st.outcomes.has(w.event.id))throw Error('DUPLICATE_OUTCOME');
 st.outcomes.set(w.event.id,{status,r,regime:w.event.state,life:w.event.life,volatility:w.event.volatility});
 const x=st.stats;if(status==='CLOSED'){
  x.closed++;x.wins+=+(r.net>0);x.losses+=+(r.net<0);x.flat+=+(r.net===0);x.netR+=r.netR;x.netCents+=r.net;x.grossProfit+=Math.max(0,r.net);x.grossLoss+=Math.max(0,-r.net);x.budgetBreaches+=+r.breach;
  st.realized+=r.net;st.peak=Math.max(st.peak,st.realized);x.maxRealizedDD=Math.max(x.maxRealizedDD,(st.peak-st.realized)/st.peak);st.streak=r.net<0?st.streak+1:0;x.maxLossStreak=Math.max(x.maxLossStreak,st.streak);
  const k=w.event.state+'|'+w.event.life+'|'+w.event.volatility,z=st.regimes[k]??={closed:0,netR:0,wins:0};z.closed++;z.netR+=r.netR;z.wins+=+(r.net>0);
 }else x[status.toLowerCase()]++;
}
function remove(st,s,status){
 const w=st.watch.get(s);if(!w)return;st.account.cancel(s);st.watch.delete(s);finalize(st,w,status);
}
function freezeUnknown(st,s,w){st.account.unknown.add(s);st.watch.delete(s);w.ambiguous=true;st.positions.set(s,w);}
function quoteIn(b,price){return px(price)&&price>=b.low&&price<=b.high;}
function closeAt(st,s,w,b,raw,qty,limit){
 const p=st.account.positions.get(s);if(!p)return false;
 const quote=raw-(limit?0:p.d*p.scenario.slipTicks);
 if(!quoteIn(b,quote)){freezeUnknown(st,s,w);return false;}
 const x=st.account.close(s,qty,raw,true,limit);
 if(x.status!=='CLOSED'&&x.status!=='PARTIAL_CLOSED'){freezeUnknown(st,s,w);return false;}
 if(x.status==='PARTIAL_CLOSED'){st.stats.partialExit++;return true;}
 const last=st.account.closed.at(-1);
 finalize(st,w,'CLOSED',{net:last.net,netR:last.netR,breach:-last.net>p.risk*p.qty});st.positions.delete(s);return true;
}
function signal(st,s,event,cfg,id,fold){
 const w={event,active:0};
 if(event.index+PURGE>=fold.to){finalize(st,w,'FILTERED');return;}
 const modelOK=cfg.model===event.model||cfg.model==='TREND_PULLBACK_CANDIDATE'&&event.channel;
 if(!modelOK||event.state==='RANGE'||event.state==='TRANSITION'||event.life==='EXHAUSTION_RISK'){finalize(st,w,'FILTERED');return;}
 st.stats.eligible++;
 if(st.watch.has(s)||st.positions.has(s)||st.account.unknown.size){finalize(st,w,'BLOCKED');return;}
 const p=setup(cfg.model,event.d,id,s,cfg.stop,cfg.exit,cfg.mode,event.ts);
 if(!p.s){finalize(st,w,'BLOCKED');return;}
 st.watch.set(s,{...w,p});
}
function runFold(cfg,id,symbols,fold,until=fold.to,modified=null,checkpoint=null){
 const st=newState(),a=st.account;let captured=null;
 // Entry plans observed after close. Every symbol is marked at the same opening clock
 // before the entry pass; exits occur only after that pass. Fixed lexical priority.
 for(let i=fold.from;i<Math.min(until,fold.to);i++){
  const bs=Object.fromEntries(SYMBOLS.map(s=>[s,modified?.(s,i,TAPE[s].rows[i])??TAPE[s].rows[i]])),ts=bs.A.ts;
  const marks=k=>Object.fromEntries(SYMBOLS.map(s=>[s,bs[s][k]]));
  if(a.mark(ts-MS+1,marks('open')).status!=='MARKED')throw Error('OPEN_MARK_GATE');
  // Reserve the entire opening batch before ANY bar-range information is used.
  // Later simulated partial fills/cancellations cannot enlarge another symbol's reservation.
  for(const s of symbols){
   const w=st.watch.get(s);if(!w)continue;const b=bs[s];
   if(b.startTs<w.p.availableTs)continue;
   if(w.active===0){const r=a.reserve(w.p);if(r.status!=='RESERVED'){remove(st,s,'BLOCKED');continue;}w.reservedQty=r.qty;}
   else if(!a.pending.has(s)){remove(st,s,'CANCELLED');continue;}
  }
  for(const s of symbols){
   const w=st.watch.get(s);if(!w)continue;const {p}=w,b=bs[s],d=p.d,ad=d===1?b.low:b.high,fav=d===1?b.high:b.low,invalid=d===1?Math.max(p.stop,p.invalid):Math.min(p.stop,p.invalid);
   if(b.startTs<p.availableTs){if(d*(ad-invalid)<=0)remove(st,s,'CANCELLED');continue;}
   if(!a.pending.has(s)){remove(st,s,'CANCELLED');continue;}
   w.active++;
   if(d*(b.open-invalid)<=0||Math.abs(b.open-p.c)>p.scenario.entryGapTicks){remove(st,s,'CANCELLED');continue;}
   let raw=null,atOpen=false,touched=false;
   if(cfg.mode==='NEXT_OPEN'){raw=b.open;atOpen=true;}
   if(cfg.mode==='STOP'){touched=d*(fav-p.trigger)>=0;atOpen=d*(b.open-p.trigger)>=0;if(touched)raw=atOpen?b.open:p.trigger;}
   if(cfg.mode==='LIMIT'){touched=d*(ad-p.trigger)<=0;atOpen=d*(b.open-p.trigger)<=-1;if(d*(ad-p.trigger)<=-1)raw=p.trigger;}
   if(d*(ad-invalid)<=0&&!atOpen){if(touched){freezeUnknown(st,s,w);}else remove(st,s,'CANCELLED');continue;}
   if(raw===null){if(w.active>=(cfg.mode==='NEXT_OPEN'?1:3))remove(st,s,'EXPIRED');continue;}
   if(b.liquidity!=='AVAILABLE'||b.capacity===0){a.fill(s,1,raw,false);freezeUnknown(st,s,w);continue;}
   const cap=a.pending.get(s)?.qty??0,qty=Math.min(cap,b.capacity),fill=raw+(cfg.mode==='LIMIT'?0:d*p.scenario.slipTicks);
   if(!quoteIn(b,fill)){freezeUnknown(st,s,w);continue;}
   const r=a.fill(s,qty,raw);
   if(r.status!=='FILLED'){remove(st,s,'BLOCKED');continue;}
   if(r.qty>w.reservedQty)throw Error('OPEN_BATCH_RESERVATION_EXCEEDED');
   if(r.cancelled>0)st.stats.partialEntry++;
   st.watch.delete(s);st.positions.set(s,{...w,entered:i,atOpen,pattern:new PatternMachine({tick:1}),life:new TrendLifecycle({tick:1})});
  }
  for(const s of symbols){
   const w=st.positions.get(s);if(!w||w.ambiguous)continue;
   const p=a.positions.get(s),b=bs[s],d=p.d,adv=d===1?b.low:b.high,fav=d===1?b.high:b.low;
   p.held++;
   if(w.stopRequest&&b.startTs>=w.stopRequest.ts){const n=w.stopRequest.price;if(px(n)&&d*(n-p.stop)>=0&&d*(w.stopRequest.close-n)>0)p.stop=n;w.stopRequest=null;}
   const stopHit=d*(adv-p.stop)<=0,targetHit=p.legs.some(l=>l.left&&d*(fav-l.price)>=1),newEntry=w.entered===i;
   if(newEntry&&!w.atOpen&&(stopHit||targetHit)){freezeUnknown(st,s,w);continue;}
   if(b.liquidity!=='AVAILABLE'||b.capacity===0){
    if(stopHit||p.held>=16||w.exitRequest&&b.startTs>=w.exitRequest){a.close(s,p.left,b.open,false);w.recover=true;}
    continue;
   }
   let raw=null;if(w.recover||(!newEntry&&d*(b.open-p.stop)<=0)||w.exitRequest&&b.startTs>=w.exitRequest)raw=b.open;else if(stopHit)raw=p.stop;
   if(raw!==null){
    const q=Math.min(p.left,b.capacity);
    if(w.recover&&q<p.left)continue;
    if(closeAt(st,s,w,b,raw,q,false)&&a.positions.has(s))w.recover=true;
    continue;
   }
   let capacity=b.capacity;
   for(const l of p.legs){
    if(!l.left||!capacity||d*(fav-l.price)<1)continue;
    const q=Math.min(l.left,capacity);
    if(!closeAt(st,s,w,b,l.price,q,true))break;
    l.left-=q;capacity-=q;if(!a.positions.has(s))break;
   }
   if(!a.positions.has(s)||w.ambiguous)continue;
   if(p.held>=16){
    if(capacity&&closeAt(st,s,w,b,b.close,Math.min(p.left,capacity),false)&&a.positions.has(s))w.recover=true;
    else if(a.positions.has(s))w.recover=true;
    continue;
   }
   w.pattern.step(b,{});
   // Preset synthetic context, original state machines; no market data certification.
   const l=w.life.step(b,{direction:d,structureBias:d,structureConfidence:90,atr14:2,distanceFromEMA_ATR:d*b.extension,emaSlopeATR:d*.3,structure:d===1?{confirmedLow:p.initialStop}:{confirmedHigh:p.initialStop}},{state:d===1?'BULL_CHANNEL':'BEAR_CHANNEL',efficiency:.6});
   const perR=p.denom/p.qty,net=d*(b.close-p.entry)*p.s.multiplier*100-p.openingFee/p.qty-closeFee(p.s,200,1)-p.scenario.slipTicks*p.s.multiplier*100;
   let next=null;
   if(cfg.exit==='BREAK_EVEN'&&net>=perR)next=d===1?Math.ceil(p.entry+(p.openingFee/p.qty+closeFee(p.s,200,1))/(p.s.multiplier*100)+p.scenario.slipTicks):Math.floor(p.entry-(p.openingFee/p.qty+closeFee(p.s,200,1))/(p.s.multiplier*100)-p.scenario.slipTicks);
   if(cfg.exit==='TRAILING_STRUCTURE'&&net>=perR){const z=w.pattern.pivots.find(x=>x.confirmedIndex===w.pattern.index&&x.side===-d);if(z)next=z.price-d;}
   if(next!==null&&!w.stopRequest&&px(next)&&d*(next-p.stop)>0&&d*(b.close-next)>0)w.stopRequest={price:next,close:b.close,ts:b.ts+90000};
   if(cfg.exit==='EXHAUSTION_EXIT'&&!w.exitRequest&&['EXHAUSTION_RISK','STRUCTURE_FAILED','REVERSAL_RISK'].includes(l.phase))w.exitRequest=b.ts+90000;
  }
  if(a.mark(ts,marks('close')).status!=='MARKED')throw Error('CLOSE_MARK_GATE');
  for(const s of symbols){const e=TAPE[s].events.find(x=>x.index===i);if(e)signal(st,s,e,cfg,id,fold);}
  const x=a.snapshot();
  if(Math.abs(x.cash-(INITIAL+x.gross-x.fees))>1e-7)throw Error('ACCOUNT_IDENTITY');
  for(const p of a.positions.values())if(p.d*(p.stop-p.initialStop)<0||p.left<=0||p.left>p.qty||p.denom<=0)throw Error('POSITION_INVARIANT');
  if(i+1===checkpoint)captured=digest({stats:st.stats,regimes:st.regimes,outcomes:[...st.outcomes],account:a.snapshot(),positions:[...a.positions],pending:[...a.pending],watch:[...st.watch].map(([s,w])=>[s,w.event.id,w.active,w.reservedQty]),execution:[...st.positions].map(([s,w])=>[s,w.event.id,w.entered,w.atOpen,w.ambiguous,w.recover,w.stopRequest,w.exitRequest])});
 }
 // At a fold boundary no future quote is used to manufacture exits. Unknowns are censored,
 // never winners or zero-loss fills. A new independent account starts the next fold.
 const terminal=until>=fold.to;
 if(terminal){for(const w of [...st.watch.values(),...st.positions.values()])finalize(st,w,'UNRESOLVED');}
 st.stats.maxMarkedDD=a.snapshot().maxDD;
 return {stats:metrics(st.stats),outcomes:st.outcomes,regimes:st.regimes,terminal,captured,identity:a.snapshot().cash===INITIAL+a.snapshot().gross-a.snapshot().fees};
}
function merge(parts){
 const x=empty(),outcomes=new Map(),regimes={};
 for(const p of parts){
  for(const k of Object.keys(x))x[k]=k.startsWith('max')?Math.max(x[k],p.stats[k]):x[k]+p.stats[k];
  for(const [k,v] of p.outcomes){if(outcomes.has(k))throw Error('DUPLICATE_FOLD');outcomes.set(k,v);}
  for(const [k,v] of Object.entries(p.regimes)){const z=regimes[k]??={closed:0,netR:0,wins:0};for(const n of Object.keys(z))z[n]+=v[n];}
 }return {metrics:metrics(x),outcomes,regimes,folds:parts.map(p=>p.stats)};
}
function run(cfg,id,symbols){return merge(folds.map(f=>runFold(cfg,id,symbols,f)));}
function pair(a,b){
 let both=0,delta=0,candidateOnly=0,referenceOnly=0,unresolved=0;
 for(const [k,v] of a.outcomes){const w=b.outcomes.get(k);if(!w)throw Error('UNPAIRED_UNIVERSE');if(v.status==='UNRESOLVED'||w.status==='UNRESOLVED')unresolved++;if(v.status==='CLOSED'&&w.status==='CLOSED'){both++;delta+=v.r.netR-w.r.netR;}else if(v.status==='CLOSED')candidateOnly++;else if(w.status==='CLOSED')referenceOnly++;}
 return {both,meanDeltaR:both?delta/both:null,candidateOnly,referenceOnly,unresolved};
}
function legacy(id,symbol,scoreGate){
 const {rows,events}=TAPE[symbol],signals=Array(rows.length).fill(null),scenario=SCENARIOS.find(s=>s.id===id);
 for(const e of events){
  const {f,s}=df(e.model,e.d),aligned=e.state!=='RANGE'&&e.state!=='TRANSITION';
  signals[e.index]={ts:e.ts,direction:e.d,stop:s.referenceStop,obstacle:f.structure.obstacle,eligible:aligned&&(!scoreGate||e.life!=='EXHAUSTION_RISK'&&s.researchEligible&&s.score>=80),verified:true,regime:e.state};
 }
 const r=replaySequential({rows,signals,folds,spec:{tick:1,multiplier:SPECS[symbol].multiplier},scenario,maxHold:16});
 return {closed:r.closed,netR:r.netR,expectancyR:r.expectancyR,winRate:r.winRate,profitFactor:r.profitFactor,maxRealizedDD:r.maxDrawdownPct,drawdownBasis:r.drawdownBasis,legacyCostAndExecution:true};
}
function causalAudit(){
 const seed=syntheticBars(15),rows=Array.from({length:1920},(_,i)=>{const q=seed[i%seed.length],ts=Date.UTC(2000,0,1)+(i+1)*MS;return {...q,id:i,ts,startTs:ts-MS,endTs:ts,time:new Date(ts).toISOString()};});
 const higher=Array.from({length:480},(_,i)=>{const a=rows.slice(i*4,i*4+4);return {id:i,ts:a[3].ts,startTs:a[0].startTs,endTs:a[3].ts,time:a[3].time,open:a[0].open,high:Math.max(...a.map(x=>x.high)),low:Math.min(...a.map(x=>x.low)),close:a[3].close};});
 const base=causalSeries(rows,15,'SYNTHETIC',.01),h=causalSeries(higher,60,'SYNTHETIC',.01),bp=causalSeries(rows.slice(0,1600),15,'SYNTHETIC',.01),hp=causalSeries(higher.slice(0,400),60,'SYNTHETIC',.01);
 const counts={};let aligned=0,checked=0;
 for(const b of base){counts[b.state]=(counts[b.state]??0)+1;const x=alignClosed(b,h,60*180000);if(x){if(x.ts>b.ts)throw Error('FUTURE_ALIGNMENT');aligned++;}for(const e of b.events){if(e.observedTs>b.ts||e.originIndex>e.observedIndex)throw Error('FUTURE_EVENT');checked++;}}
 return {baseBars:rows.length,higherBars:higher.length,baseSnapshots:base.length,higherSnapshots:h.length,prefixBase:bp.length,prefixHigher:hp.length,prefixEqual:digest(base.slice(0,bp.length))===digest(bp)&&digest(h.slice(0,hp.length))===digest(hp),aligned,eventsChecked:checked,states:counts,classificationOnly:true};
}
export function researchLab({includeMatrix=false}={}){
 if(!validTape())throw Error('TAPE_GATE');
 const grid=configs(),rows=[],reference={},baseline={};let combinations=0,independentRuns=0,pairChecks=0,closed=0,unresolved=0,conservation=0;
 for(const id of ids){
  const refs=new Map(MODELS.map(m=>[m,run(grid.find(x=>x.key===keyref(m)),id,SYMBOLS)]));
  for(const m of MODELS)reference[id+':'+m]=refs.get(m).metrics;
  baseline[id]=Object.fromEntries(SYMBOLS.map(s=>[s,{STRUCTURE_BASE:legacy(id,s,false),SCORE80_GATE:legacy(id,s,true)}]));
  for(const cfg of grid){
   const a=run(cfg,id,SYMBOLS),p=pair(a,refs.get(cfg.model)),separate=SYMBOLS.map(s=>run(cfg,id,[s]));combinations++;independentRuns+=separate.length;pairChecks++;
   for(const q of [a,...separate]){
    const x=q.metrics;if(x.closed!==x.wins+x.losses+x.flat||Math.abs(x.netCents-x.grossProfit+x.grossLoss)>1e-7||x.closed!==[...q.outcomes.values()].filter(y=>y.status==='CLOSED').length)throw Error('METRICS_GATE');
    if(x.closed+x.unresolved+x.blocked+x.expired+x.cancelled+x.filtered!==q.outcomes.size)throw Error('OPPORTUNITY_ACCOUNTING');
    conservation++;
   }
   if(a.outcomes.size!==96||separate.some(s=>s.outcomes.size!==32))throw Error('SAMPLE_UNIVERSE');
   const x=a.metrics;closed+=x.closed;unresolved+=x.unresolved;
   rows.push({key:cfg.key,cost:id,metrics:x,pair:p,regimes:a.regimes,independent:separate.map((q,i)=>({symbol:SYMBOLS[i],metrics:q.metrics,folds:q.folds.map(x=>({closed:x.closed,netR:x.netR}))}))});
  }
 }
 // Truncate at a fold boundary; mutate every later row. Result must be identical.
 const cfg=grid.find(x=>x.key===keyref(MODELS[0])),f=folds[0];
 const prefix=runFold(cfg,ids[0],SYMBOLS,f,f.to),suffix=runFold(cfg,ids[0],SYMBOLS,f,N,(s,i,b)=>i>=f.to?{...b,close:1}:b);
 // Actually execute a modified suffix INSIDE the same fold and compare captured
 // state before it. The first half of the run is not reclassified after later data.
 const split=f.from+FOLD/2;let changed=0;
 const full=runFold(cfg,ids[0],SYMBOLS,f,f.to,null,split);
 const perturbed=runFold(cfg,ids[0],SYMBOLS,f,f.to,(s,i,b)=>{if(i<split)return b;changed++;return {...b,open:100,high:100,low:100,close:100,capacity:0,liquidity:'LOCKED',extension:0};},split);
 const causalCheckpoint=!!full.captured&&full.captured===perturbed.captured&&changed===(f.to-split)*SYMBOLS.length;
 const causality=causalAudit();
 return {version:'V5.5-stage6-synthetic-candidate',variants:grid.length,combinations,independentRuns,pairChecks,conservation,opportunitiesPerPortfolio:96,folds:4,purgeBars:PURGE,tapeDigest:digest(TAPE),matrixDigest:digest(rows),prefixInvariant:digest([...prefix.outcomes])===digest([...suffix.outcomes])&&digest(prefix.stats)===digest(suffix.stats),causalCheckpoint,changedSuffixBars:changed,openingBatchReservation:true,causality,reference,baseline,diagnosticCounts:{closed,unresolved},noTrade:{closed:0,expectancyR:null,winRate:null,profitFactor:null},policy,...F,realHistoryStatus:'BLOCKED_LICENSE_AND_EXECUTION_EVIDENCE',freshHoldoutStatus:'INSUFFICIENT_NOT_STARTED',researchStatus:'NOT_VALIDATED',...(includeMatrix?{matrix:rows}:{})};
}
