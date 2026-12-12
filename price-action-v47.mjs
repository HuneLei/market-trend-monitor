// V4.7 research-only risk planning and OHLC replay. Assumed costs/margin, never live orders.
const finite=Number.isFinite;
const positive=x=>finite(x)&&x>0;
const snap=(x,t,d)=>Number(((d===1?Math.ceil(x/t-1e-9):Math.floor(x/t+1e-9))*t).toFixed(10));
const goodBar=b=>b&&['open','high','low','close'].every(k=>positive(b[k]))&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close);
const blocked=reason=>({status:'BLOCKED',reason,formalSignalsEnabled:false});
export function planRisk({direction:d,signal,stop,obstacle,spec,scenario,verified=false}={}){
 if(!verified)return blocked('DATA_GATE');
 const t=spec?.tick,m=spec?.multiplier,s=scenario;
 if(![1,-1].includes(d)||!goodBar(signal)||!positive(t)||!positive(m)||!positive(stop)||!positive(obstacle)||!s)return blocked('MISSING_INPUT');
 if(!positive(s.equity)||!positive(s.riskFraction)||s.riskFraction>1||!positive(s.marginRate)||s.marginRate>1||!positive(s.marginFraction)||s.marginFraction>1||!positive(s.targetR)||!['slipTicks','feeTicks','gapReserveTicks','entryGapTicks'].every(k=>finite(s[k])&&s[k]>=0))return blocked('INVALID_SCENARIO');
 if(d*(signal.close-stop)<=0||d*(obstacle-signal.close)<=0)return blocked('INVALID_STRUCTURE');
 const fixedStop=snap(stop,t,-d);
 if(!positive(fixedStop))return blocked('INVALID_STRUCTURE');
 const worstEntry=snap(signal.close+d*(s.entryGapTicks+s.slipTicks)*t,t,d);
 const worstRisk=d*(worstEntry-fixedStop);
 const fee=s.feeTicks*t*m, reserve=(s.gapReserveTicks+s.slipTicks)*t*m;
 const budget=s.equity*s.riskFraction,marginBudget=s.equity*s.marginFraction;
 const perLot=worstRisk*m+fee+reserve;
 const worstMarginPrice=snap(signal.close+(s.entryGapTicks+s.slipTicks)*t,t,1);
 const marginPerLot=worstMarginPrice*m*s.marginRate;
 if(!positive(worstRisk)||!positive(perLot)||!positive(marginPerLot))return blocked('INVALID_RISK');
 const riskLots=Math.floor(budget/perLot+1e-10),marginLots=Math.floor(marginBudget/marginPerLot+1e-10),lots=Math.min(riskLots,marginLots);
 if(lots<1)return blocked(riskLots<1?'RISK_BUDGET_LT_ONE_LOT':'MARGIN_BUDGET_LT_ONE_LOT');
 // Net target at least targetR times modeled stop loss including fees/slippage, excluding stress gap reserve.
 const normalLoss=worstRisk*m+fee+s.slipTicks*t*m;
 const worstTarget=snap(worstEntry+d*(s.targetR*normalLoss+fee)/m,t,d);
 if(!positive(worstTarget)||d*(obstacle-worstTarget)<-t*1e-8)return blocked('NET_TARGET_ROOM_INSUFFICIENT');
 return {status:'PLANNED',direction:d,signalClose:signal.close,stop:fixedStop,obstacle,spec:{tick:t,multiplier:m},scenario:{...s},lots,riskLots,marginLots,budget,marginBudget,plannedRiskPerLot:perLot,plannedTotalRisk:lots*perLot,plannedMargin:lots*marginPerLot,formalSignalsEnabled:false};
}
export function simulateRisk(plan,bars){
 if(plan?.status!=='PLANNED')return blocked('NO_PLAN');
 if(!Array.isArray(bars)||!bars.length||!bars.every(goodBar))return blocked('INVALID_REPLAY_BARS');
 const {direction:d,spec:{tick:t,multiplier:m},scenario:s,stop,obstacle,lots}=plan;
 const open=bars[0].open;
 if(Math.abs(open-plan.signalClose)>s.entryGapTicks*t+t*1e-8)return blocked('ENTRY_GAP_LIMIT');
 const entry=snap(open+d*s.slipTicks*t,t,d),risk=d*(entry-stop),fee=s.feeTicks*t*m;
 if(!positive(entry)||!positive(risk)||d*(open-stop)<=0)return blocked('ENTRY_BEYOND_STOP');
 const normalLoss=risk*m+fee+s.slipTicks*t*m;
 const stressLoss=normalLoss+s.gapReserveTicks*t*m;
 const target=snap(entry+d*(s.targetR*normalLoss+fee)/m,t,d);
 const margin=entry*m*s.marginRate*lots;
 if(!positive(target)||d*(obstacle-target)<-t*1e-8)return blocked('ENTRY_ROOM_LOST');
 if(stressLoss*lots>plan.budget+1e-7||margin>plan.marginBudget+1e-7)return blocked('ENTRY_BUDGET_LOST');
 let exit=null,reason=null,held=0,ambiguous=false;
 for(const b of bars){
  held++;
  if(d*(b.open-stop)<=0){exit=snap(b.open-d*s.slipTicks*t,t,-d);reason='STOP_GAP';break;}
  if(d*(b.open-target)>=0){exit=target;reason='TARGET_GAP_CONSERVATIVE';break;}
  const sl=d===1?b.low<=stop:b.high>=stop,tp=d===1?b.high>=target:b.low<=target;
  if(sl){ambiguous=tp;exit=snap(stop-d*s.slipTicks*t,t,-d);reason=tp?'BOTH_STOP_FIRST':'STOP';break;}
  if(tp){exit=target;reason='TARGET';break;}
 }
 if(exit===null){exit=snap(bars.at(-1).close-d*s.slipTicks*t,t,-d);reason='TIMEOUT';}
 if(!positive(exit))return blocked('INVALID_EXIT');
 const netPerLot=d*(exit-entry)*m-fee,net=netPerLot*lots;
 return {status:'CLOSED',reason,entry,exit,target,held,lots,netCNY:net,netR:netPerLot/normalLoss,lossExceedsBudget:-net>plan.budget+1e-7,lossExceedsPlanned:-net>plan.plannedTotalRisk+1e-7,ambiguous,formalSignalsEnabled:false};
}
export const SCENARIOS=[
 {id:'BASE_ASSUMPTION',equity:50000,riskFraction:.01,marginFraction:.3,marginRate:.15,slipTicks:1,feeTicks:1,gapReserveTicks:2,entryGapTicks:2,targetR:2},
 {id:'STRESS_ASSUMPTION',equity:50000,riskFraction:.01,marginFraction:.3,marginRate:.25,slipTicks:2,feeTicks:2,gapReserveTicks:4,entryGapTicks:2,targetR:2}
];
