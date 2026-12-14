// V5.5 stage 5. Fixed synthetic account laboratory; never accepts real account or execution inputs.
import {diagnosticFixture,validateEntry} from './v55-entry.mjs';
import {planRisk,SCENARIOS} from './price-action-v47.mjs';
import {runExitCase} from './v55-exit.mjs';
const F=Object.freeze({syntheticOnly:true,formalSignalsEnabled:false,realPlanEnabled:false,realChartEnabled:false,eligibleForPromotion:false,actualExecutionVerified:false,publicHistoryExport:false,publicChartExport:false,marketRequests:0});
const MS=900000,DAY=86400000,T=Date.UTC(2000,0,21,0,15),INITIAL=5000000;
const POLICY=Object.freeze({trade:.01,day:.02,portfolio:.02,cluster:.01,margin:.30,drawdown:.10,streak:3});
const MODELS=['H2_L2_CONFIRMED','BREAKOUT_RETEST_CONFIRMED','TREND_PULLBACK_CANDIDATE'];
const ids=['BASE_ASSUMPTION','STRESS_ASSUMPTION'];
// Fees in integer cents; rate in basis points of turnover. These are NOT exchange specifications.
const flat=(perLot,min)=>Object.freeze({perLot,bps:0,min});
const rate=(bps,min)=>Object.freeze({perLot:0,bps,min});
const spec=(group,multiplier,marginRate,fee,maxLots=8)=>Object.freeze({source:'SYNTHETIC_FIXED',group,tick:1,multiplier,marginRate,fee:Object.freeze(fee),maxLots,lastDay:Math.floor(T/DAY)+2});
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
function setup(model,d,id,symbol){
 const s=SPECS[symbol],scenario=SCENARIOS.find(x=>x.id===id);
 if(!MODELS.includes(model)||![1,-1].includes(d)||!scenario||!specOK(s))return blocked('FIXTURE_OR_SPEC_GATE');
 const {f,s:score,channel}=diagnosticFixture(model,d,id);
 if(validateEntry(f,model,channel).status!=='RESEARCH_CANDIDATE')return blocked('ORIGINAL_ENTRY_GATE');
 const stop=d===1?Math.min(score.referenceStop,f.structure.invalidation):Math.max(score.referenceStop,f.structure.invalidation);
 const signal=f.base.bar,m=s.multiplier,upperFee=fee(s,'OPEN',200,1)+closeFee(s,200,1);
 const cost={...scenario,marginRate:Math.max(s.marginRate,scenario.marginRate),feeTicks:Math.max(scenario.feeTicks,upperFee/(m*100))};
 const arg={direction:d,signal,stop,obstacle:f.structure.obstacle,spec:{tick:1,multiplier:m},scenario:cost,verified:true};
 const original=planRisk({...arg,scenario:{...scenario,marginRate:cost.marginRate}});
 const conservative=planRisk(arg);
 if(original.status!=='PLANNED'||conservative.status!=='PLANNED')return blocked('ORIGINAL_OR_COST_GATE');
 const c=signal.close,worst=c+d*(scenario.entryGapTicks+scenario.slipTicks),worstStop=stop-d*scenario.slipTicks;
 const normal=(d*(worst-worstStop)*m*100)+upperFee;
 const risk= Math.max(ceil(conservative.plannedRiskPerLot*100),normal+scenario.gapReserveTicks*m*100);
 return Object.freeze({symbol,model,d,s,scenario,stop,obstacle:f.structure.obstacle,c,availableTs:f.asOf,originalLots:original.lots,cap:Math.min(original.lots,conservative.lots,s.maxLots),risk,margin:margin(s,c+scenario.entryGapTicks+scenario.slipTicks,1,scenario),feeReserve:fee(s,'OPEN',200,1),upperFee});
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
  const entry=raw+p.d*p.scenario.slipTicks,stopQuote=p.stop-p.d*p.scenario.slipTicks;
  if(!px(entry)||!px(stopQuote)||p.d*(entry-p.stop)<=0)return blocked('ENTRY_STOP_GATE');
  const openingFee=fee(p.s,'OPEN',entry,qty);
  const denom=p.d*(entry-stopQuote)*p.s.multiplier*qty*100+openingFee+closeFee(p.s,stopQuote,1)*qty;
  // Worst target fee is bounded at 200 in the fixed synthetic price domain, with per-fill minimum.
  const netRoom=p.d*(p.obstacle-entry)*p.s.multiplier*qty*100-openingFee-closeFee(p.s,200,1)*qty;
  if(denom<=0||netRoom<2*denom)return blocked('NET_ROOM_LOST');
  const x=this.snapshot();
  if((denom+p.scenario.gapReserveTicks*p.s.multiplier*qty*100)>p.risk*qty||margin(p.s,entry,qty,p.scenario)>p.margin*qty||openingFee>x.free)return blocked('ENTRY_STRESS_RECHECK');
  this.cash-=openingFee;this.fees+=openingFee;this.dayLoss+=openingFee;
  this.positions.set(symbol,{...p,entry,qty,left:qty,denom,openingFee,closingFees:0,gross:0,openDay:this.currentDay,closeCount:0});
  this.refresh();return {status:'FILLED',qty,cancelled:p.qty-qty,initialR:denom,plannedNetRoomR:netRoom/denom,openingFee,...F};
 }
 close(symbol,qty,raw,available=true){
  const p=this.positions.get(symbol);
  if(!p||!this.fresh||!ok(qty)||qty>p.left||!px(raw))return blocked('CLOSE_GATE');
  if(!available){this.unknown.add(symbol);return {status:'UNRESOLVED',reason:'EXIT_LIQUIDITY_UNKNOWN',...F};}
  if(this.unknown.has(symbol)&&qty!==p.left)return blocked('RECOVERY_FULL_REMAINDER_ONLY');
  const exit=raw-p.d*p.scenario.slipTicks;if(!px(exit))return blocked('EXIT_PRICE_GATE');
  const kind=p.openDay===this.currentDay?'CLOSE_TODAY':'CLOSE_PRIOR',f=fee(p.s,kind,exit,qty),gross=p.d*(exit-p.entry)*p.s.multiplier*qty*100;
  this.cash+=gross-f;this.gross+=gross;this.fees+=f;this.dayLoss+=Math.max(0,-gross)+f;
  p.left-=qty;p.closingFees+=f;p.gross+=gross;p.closeCount++;
  const record={status:p.left?'PARTIAL_CLOSED':'CLOSED',kind,fee:f,gross,remaining:p.left,initialR:p.denom,netR:p.left?null:(p.gross-p.openingFee-p.closingFees)/p.denom,...F};
  if(!p.left){this.positions.delete(symbol);this.unknown.delete(symbol);const net=p.gross-p.openingFee-p.closingFees;this.streak=net<0?this.streak+1:0;this.closed.push({net,initialR:p.denom,netR:net/p.denom});}
  this.refresh();return record;
 }
}
function mark(a,ts=T,over={}){return a.mark(ts,{A:104,B:104,C:104,...over});}
function expect(ok,name){if(!ok)throw Error('CHECK_'+name);}
function matrixOne(model,d,id,symbol){
 const p=setup(model,d,id,symbol);expect(!!p.s,'PLAN');const a=new Account();mark(a,T,{[symbol]:p.c});
 const before=a.snapshot(),r=a.reserve(p);expect(r.status==='RESERVED','RESERVE');
 const held=a.snapshot(),filled=a.fill(symbol,1,p.c);expect(filled.status==='FILLED','FILL');
 const post=a.snapshot(),z=a.positions.get(symbol);
 const release=r.qty-1;
 const expectedOpen=fee(p.s,'OPEN',z.entry,1),qtyFee=fee(p.s,'CLOSE_TODAY',z.entry,1);
 expect(held.used===p.margin*r.qty&&held.risk===p.risk*r.qty&&held.pendingFees===p.feeReserve*r.qty,'RESERVATION');
 expect(post.pending===0&&post.positions===1&&post.used===margin(p.s,Math.max(p.c,z.entry),1,p.scenario)&&post.cash===before.cash-expectedOpen,'PARTIAL_ENTRY');
 expect(filled.cancelled===release&&filled.plannedNetRoomR>=2&&r.qty<=p.originalLots&&r.qty<=p.s.maxLots,'CAP_AND_ROOM');
 expect(z.denom===filled.initialR,'FIXED_R');
 const close=a.close(symbol,1,z.entry+d*p.scenario.slipTicks),end=a.snapshot();
 expect(close.status==='CLOSED'&&close.kind==='CLOSE_TODAY'&&close.fee===qtyFee&&end.positions===0&&end.used===0&&end.risk===0,'CLOSE_RELEASE');
 expect(end.cash===INITIAL-end.fees&&end.gross===0&&close.netR===-end.fees/filled.initialR,'ACCOUNT_IDENTITY');
 return {model,d,scenario:id,symbol,plannedCap:r.qty,partial:release>0,checks:7};
}
function audit(){
 const results={};const test=(name,fn)=>{expect(fn(),name);results[name]=true;};
 const p=setup(MODELS[0],1,ids[0],'A'),q=setup(MODELS[0],-1,ids[0],'B'),other=setup(MODELS[0],1,ids[0],'C');
 const start=()=>{const a=new Account();mark(a,T,{A:p.c,B:q.c,C:other.c});return a;};
 const enter=(a,p,n=1)=>{const r=a.reserve(p);expect(r.status==='RESERVED','AUDIT_RESERVE');return a.fill(p.symbol,Math.min(n,r.qty),p.c);};
 test('missingSpecAndRealScope',()=>!setup(MODELS[0],1,ids[0],'EG2701').s&&!setup('I2705',1,ids[0],'A').s&&!setup('CF2705',1,ids[0],'A').s&&!specOK({...p.s,fee:{OPEN:p.s.fee.OPEN,CLOSE_PRIOR:p.s.fee.CLOSE_PRIOR}})&&!specOK({...p.s,multiplier:0})&&!specOK({...p.s,marginRate:NaN})&&!specOK({...p.s,group:'UNKNOWN'}));
 test('feeSchedules',()=>fee(p.s,'OPEN',100,1)===150&&fee(p.s,'OPEN',100,2)===220&&fee(p.s,'CLOSE_TODAY',100,1)===350&&fee(p.s,'CLOSE_PRIOR',100,1)===150&&fee(q.s,'CLOSE_TODAY',100,2)===400&&fee(q.s,'CLOSE_TODAY',200,4)===480);
 test('feePerExecutionMinimum',()=>fee(p.s,'CLOSE_TODAY',100,1)*2>fee(p.s,'CLOSE_TODAY',100,2));
 test('integerAndDuplicate',()=>{const a=start(),r=a.reserve(p);return a.fill('A',1.5,p.c).reason==='FILL_GATE'&&a.fill('A',r.qty+1,p.c).reason==='FILL_GATE'&&a.reserve(p).reason==='DUPLICATE_EXPOSURE'&&a.snapshot().pending===1;});
 test('cancelRelease',()=>{const a=start();a.reserve(p);return a.cancel('A').status==='CANCELLED'&&a.snapshot().used===0&&a.snapshot().risk===0;});
 test('sameClusterNoHedgeCredit',()=>{const a=start();a.reserve(p);const before=a.snapshot(),r=a.reserve(q),after=a.snapshot();return after.cluster.ENERGY===after.risk&&after.risk>=before.risk&&after.cluster.ENERGY<=INITIAL*POLICY.cluster&&(r.status!=='RESERVED'||after.risk===before.risk+q.risk*r.qty);});
 test('crossClusterGrossRisk',()=>{const a=start(),x=a.reserve(p),y=a.reserve(other),s=a.snapshot();return x.status==='RESERVED'&&y.status==='RESERVED'&&s.risk===x.qty*p.risk+y.qty*other.risk&&s.risk<=INITIAL*POLICY.portfolio&&s.used<=INITIAL*POLICY.margin;});
 test('staleMarkBlocks',()=>{const a=start();return a.mark(T+MS,{A:100,B:100}).reason==='MARK_GATE'&&a.reserve(p).reason==='STALE_MARK';});
 test('expiryBlocks',()=>{const a=start();mark(a,(p.s.lastDay)*DAY,{A:p.c});return a.reserve(p).reason==='EXPIRY_GATE';});
 test('partialExitFeesAndMargin',()=>{const a=start(),r=a.reserve(p);expect(r.qty>=2,'TWO_LOTS');const f=a.fill('A',2,p.c),z=a.positions.get('A'),before=a.snapshot();const x=a.close('A',1,z.entry+p.scenario.slipTicks),mid=a.snapshot();const y=a.close('A',1,z.entry+p.scenario.slipTicks),end=a.snapshot();return f.status==='FILLED'&&x.status==='PARTIAL_CLOSED'&&x.netR===null&&mid.used*2===before.used&&x.initialR===y.initialR&&y.initialR===f.initialR&&x.fee===350&&y.fee===350&&end.fees===f.openingFee+700&&end.cash===INITIAL-end.fees&&end.used===0;});
 test('priorTradingDayFees',()=>{const a=start();const f=enter(a,p);const z=a.positions.get('A');mark(a,T+DAY,{A:z.entry});const x=a.close('A',1,z.entry+p.scenario.slipTicks);return f.status==='FILLED'&&x.kind==='CLOSE_PRIOR'&&x.fee===150&&x.initialR===f.initialR&&a.snapshot().fees===f.openingFee+150;});
 test('unknownExitKeepsMarginAndRisk',()=>{const a=start(),f=enter(a,p,2),before=a.snapshot(),x=a.close('A',1,p.c,false),mid=a.snapshot();return f.status==='FILLED'&&x.status==='UNRESOLVED'&&mid.used===before.used&&mid.risk===before.risk&&a.reserve(other).reason==='UNRESOLVED_EXECUTION';});
 test('unknownEntryKeepsReservation',()=>{const a=start(),r=a.reserve(p),before=a.snapshot(),x=a.fill('A',1,p.c,false),after=a.snapshot();return r.status==='RESERVED'&&x.status==='UNRESOLVED'&&after.used===before.used&&after.risk===before.risk&&a.reserve(other).reason==='UNRESOLVED_EXECUTION';});
 test('unknownAcrossDay',()=>{const a=start();a.reserve(p);a.fill('A',1,p.c,false);const before=a.snapshot();mark(a,T+DAY);const after=a.snapshot();return after.pending===1&&after.used===before.used&&after.risk===before.risk&&after.unknown===1&&a.reserve(other).reason==='UNRESOLVED_EXECUTION';});
 test('unknownCannotCancel',()=>{const a=start();a.reserve(p);a.fill('A',1,p.c,false);const before=JSON.stringify(a.snapshot());return a.cancel('A').reason==='UNRESOLVED_EXECUTION'&&JSON.stringify(a.snapshot())===before;});
 test('lockedRecoveryGapAndFixedR',()=>{const a=start(),f=enter(a,p,2);a.close('A',1,p.c,false);mark(a,T+MS,{A:10});const before=a.snapshot();const partial=a.close('A',1,10);const x=a.close('A',2,10),end=a.snapshot();return partial.reason==='RECOVERY_FULL_REMAINDER_ONLY'&&before.risk>p.risk*2&&x.status==='CLOSED'&&x.netR< -1&&x.initialR===f.initialR&&end.used===0&&end.dayHalt;});
 test('gapLossNotClipped',()=>{const a=start(),f=enter(a,p,2),z=a.positions.get('A');const x=a.close('A',2,10);return x.netR< -1&&x.initialR===f.initialR&&a.closed[0].net< -p.risk*2&&a.snapshot().dayHalt;});
 test('markToMarketAndDrawdownLatch',()=>{const a=start();enter(a,p,8);enter(a,other,8);mark(a,T+MS,{A:200,C:200});const peak=a.snapshot();mark(a,T+2*MS,{A:1,C:1});const x=a.snapshot();mark(a,T+3*MS,{A:200,C:200});const y=a.snapshot();return peak.equity>INITIAL&&x.unreal<0&&x.equity<x.cash&&x.maxDD>=.10&&Math.abs(x.maxDD-(peak.equity-x.equity)/peak.equity)<1e-9&&x.ddHalt&&y.equity===peak.equity&&y.ddHalt&&a.reserve(q).reason==='DRAWDOWN_HALT';});
 test('threeLossHalt',()=>{const a=start();for(let i=0;i<3;i++){const f=enter(a,p);expect(f.status==='FILLED','STREAK_FILL');a.close('A',1,p.c);}const x=a.snapshot();return x.streak===3&&x.dayHalt&&a.reserve(other).reason==='DAY_HALT';});
 test('profitsDoNotResetDailyLoss',()=>{const a=start();enter(a,p);a.close('A',1,p.c);const loss=a.snapshot().dayLoss;enter(a,p);a.close('A',1,p.c+12);return a.snapshot().dayLoss>loss&&a.snapshot().streak===0;});
 test('dayResetAndPendingExpiry',()=>{const a=start();enter(a,p);a.close('A',1,p.c);const r=a.reserve(other);mark(a,T+DAY);return r.status==='RESERVED'&&a.snapshot().dayLoss===0&&a.snapshot().pending===0&&a.snapshot().streak===0;});
 test('invalidCloseNoMutation',()=>{const a=start();enter(a,p);const before=JSON.stringify(a.snapshot());return a.close('A',2,p.c).reason==='CLOSE_GATE'&&JSON.stringify(a.snapshot())===before;});
 test('fillRecheckAfterAdverseMark',()=>{const a=start();enter(a,other,8);const r=a.reserve(p);expect(r.status==='RESERVED','RECHECK_RESERVE');mark(a,T+MS,{C:1});const x=a.fill('A',1,p.c);return x.status==='BLOCKED'&&a.snapshot().positions===1;});
 return results;
}
// Fixed synthetic close-to-close returns: diagnostic only, never used for risk reduction.
function correlationAudit(){
 const x=[-3,-2,1,3,2,-1],positive=x.map(v=>v*2),negative=x.map(v=>-v),flat=x.map(()=>1);
 function pearson(a,b){const n=a.length,m=a.reduce((s,v)=>s+v,0)/n,k=b.reduce((s,v)=>s+v,0)/n,dx=a.map(v=>v-m),dy=b.map(v=>v-k),den=Math.sqrt(dx.reduce((s,v)=>s+v*v,0)*dy.reduce((s,v)=>s+v*v,0));return den?dx.reduce((s,v,i)=>s+v*dy[i],0)/den:null;}
 return {positive:pearson(x,positive),negative:pearson(x,negative),undefinedConstant:pearson(x,flat)===null,observations:x.length,creditApplied:false};
}
export function accountLab(){
 const matrix=[];for(const m of MODELS)for(const d of [1,-1])for(const id of ids)for(const symbol of Object.keys(SPECS))matrix.push(matrixOne(m,d,id,symbol));
 const prior=[];for(const d of [1,-1])for(const id of ids){
  const args=[MODELS[0],d,id,'STRUCTURE_REFERENCE','NEXT_OPEN','SCALE_1_3'];
  const mid=runExitCase(...args,'partialTarget',{prefix:3}),end=runExitCase(...args,'partialTarget');
  prior.push({d,id,partialUnresolved:mid.status==='OPEN_UNRESOLVED'&&mid.netR===null&&mid.closedQuantity+mid.remainingQuantity===mid.entryQuantity,denominatorStable:mid.initialRisk===end.initialRisk,feesReconciled:end.status==='CLOSED'&&end.realizedNet===end.grossRealized-end.totalFeesPaid});
 }
 return {version:'V5.5-stage5-candidate',matrix,checks:matrix.reduce((n,x)=>n+x.checks,0),audit:audit(),correlation:correlationAudit(),prior,...F};
}
