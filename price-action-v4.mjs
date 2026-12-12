// V4 research diagnostics. Deterministic heuristics, not validated trading signals.
const rnd=x=>Number.isFinite(x)?Number(x.toFixed(4)):null;
const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0;
export function sourceDecision(secondary,tick){
 const c=secondary?.cross,d=secondary?.diagnostic;
 if(secondary?.status!=='CANDIDATE'||!c?.latestSameTime)return {status:'PROVISIONAL',grade:'C_TQ_PRIMARY',reason:'SECONDARY_NOT_COMPARABLE'};
 const diff=Math.abs((d?.latest?.primary?.close??NaN)-(d?.latest?.secondary?.close??NaN));
 const ticks=Number.isFinite(tick)&&tick>0&&Number.isFinite(diff)?diff/tick:null;
 if(c.latestCloseMatch)return {status:'PROVISIONAL',grade:c.overlap>=20&&c.matchRate===1?'B_CORROBORATED_PROVISIONAL':'C_TQ_PRIMARY',differenceTicks:0,reason:'LATEST_CLOSE_MATCH'};
 if(ticks!==null&&ticks<=1.000001)return {status:'PROVISIONAL',grade:'C_ONE_TICK_DIFFERENCE',differenceTicks:rnd(ticks),reason:'ONE_TICK_RESEARCH_ONLY'};
 return {status:'SOURCE_CONFLICT',grade:'D_SOURCE_CONFLICT',differenceTicks:rnd(ticks),reason:'MATERIAL_OR_UNKNOWN_DIFFERENCE'};
}
export function aggregationDecision(a){
 if(a?.latest==='MISMATCH'||a?.latest==='INCOMPLETE')return {block:true,reason:'LATEST_AGGREGATION_CONFLICT'};
 if(a?.comparable>=20&&a.matchRate<.95)return {block:false,reason:'HISTORICAL_AGGREGATION_DIFFERENCE'};
 return {block:false,reason:a?.latest==='MATCH'?'LATEST_AGGREGATION_MATCH':'AGGREGATION_UNVERIFIED'};
}
export function marketState(rows,r){
 const recent=rows.slice(-20),d=r.direction,b=r.structureBias,atr=r.atr14;
 const efficiency=Math.abs(recent.at(-1).close-recent[0].close)/Math.max(1e-9,recent.slice(1).reduce((s,x,i)=>s+Math.abs(x.close-recent[i].close),0));
 const overlaps=recent.slice(1).filter((x,i)=>Math.min(x.high,recent[i].high)>Math.max(x.low,recent[i].low)).length/Math.max(1,recent.length-1);
 const directionalBars=recent.filter(x=>d*(x.close-x.open)>0).length/recent.length;
 const extension=Math.abs(r.distanceFromEMA_ATR);
 const range=efficiency<.25&&Math.abs(r.emaSlopeATR)<.35&&overlaps>.6;
 let state='TRANSITION',phase='UNCONFIRMED';
 if(range){state='RANGE';phase='BALANCE';}
 else if(b!==0&&d!==b){state=b===1?'BULL_PULLBACK':'BEAR_PULLBACK';phase='PULLBACK';}
 else if(d!==0){
  const strong=efficiency>=.45&&r.trendStrength>=70&&directionalBars>=.5;
  state=d===1?(strong?'STRONG_BULL':'BULL_CHANNEL'):(strong?'STRONG_BEAR':'BEAR_CHANNEL');
  phase=extension>=2.5?'EXTENDED_RISK':r.newBreakUp||r.newBreakDown?'BREAKOUT_CANDIDATE':extension>=1?'DEVELOPING':'NEAR_EMA';
 }
 return {state,phase,efficiency:rnd(efficiency),overlapRatio:rnd(overlaps),directionalBars:rnd(directionalBars),extensionATR:rnd(extension),note:'Heuristic context, not independently validated lifecycle or reversal prediction'};
}
export function patternResearch(rows,r){
 const a=rows.at(-1),b=rows.at(-2),atr=r.atr14,prior=rows.slice(-22,-2),h=Math.max(...prior.map(x=>x.high)),l=Math.min(...prior.map(x=>x.low));
 const out=(r.patterns??[]).map(type=>({type,status:'CANDIDATE',basis:'LEGACY_HEURISTIC'}));
 if(b.close>h+atr*.1&&a.low<=h&&a.close<h)out.push({type:'FAILED_UP_BREAKOUT',status:'CANDIDATE',level:h});
 if(b.close<l-atr*.1&&a.high>=l&&a.close>l)out.push({type:'FAILED_DOWN_BREAKOUT',status:'CANDIDATE',level:l});
 const range=a.high-a.low;
 if(range>0&&Math.abs(a.close-a.open)/range>=.6&&(a.close-a.low)/range>=.75&&a.close>a.open)out.push({type:'BULL_SIGNAL_BAR',status:'OBSERVED'});
 if(range>0&&Math.abs(a.close-a.open)/range>=.6&&(a.high-a.close)/range>=.75&&a.close<a.open)out.push({type:'BEAR_SIGNAL_BAR',status:'OBSERVED'});
 return out;
}
export function riskAlternatives(main,trigger,tick,multiplier,budget){
 const d=main.direction,entry=trigger.lastOHLC.close;
 if(!d||!Number.isFinite(tick)||tick<=0)return [];
 const obstacle=[...new Set([...main[d===1?'resistanceCandidates':'supportCandidates'],...trigger[d===1?'resistanceCandidates':'supportCandidates']])].filter(x=>d*(x-entry)>0).sort((a,b)=>d*(a-b))[0]??null;
 const pivots=[['SIGNAL_BAR',d===1?trigger.lastOHLC.low:trigger.lastOHLC.high],['PULLBACK_LOCAL',d===1?trigger.localRisk?.low:trigger.localRisk?.high],['TRIGGER_SWING',d===1?trigger.structure.confirmedLow:trigger.structure.confirmedHigh],['MAIN_SWING',d===1?main.structure.confirmedLow:main.structure.confirmedHigh]];
 return pivots.filter(([,p])=>Number.isFinite(p)&&d*(entry-p)>0).map(([basis,pivot])=>{
  const raw=pivot-d*Math.max(tick,trigger.atr14*.1);
  const stop=rnd((d===1?Math.floor(raw/tick):Math.ceil(raw/tick))*tick);
  const risk=rnd(d*(entry-stop));
  const cash=Number.isFinite(multiplier)&&multiplier>0?rnd(risk*multiplier):null;
  return {basis,pivot,entry,stop,riskPoints:risk,riskPerLot:cash,nearestObstacle:obstacle,roomR:obstacle===null?null:rnd(d*(obstacle-entry)/risk),target2R:rnd(entry+d*risk*2),maxLots:cash&&Number.isFinite(budget)&&budget>=0?Math.floor(budget/cash):null,eligible:false,note:'Hypothetical only; local stop validity requires confirmed setup; costs and gap risk excluded'};
 });
}
export function v4Context(results,spec,budget){
 const valid=results.filter(r=>r.status==='PROVISIONAL').sort((a,b)=>b.period-a.period);
 if(!valid.length||valid.length!==results.length)return {status:'BLOCKED_DATA',formalSignalsEnabled:false};
 const main=valid[0],setup=valid.find(r=>r.period===15)??valid.at(-1),trigger=valid.at(-1);
 const legacyContext=main.direction===0?'NEUTRAL':main.direction===setup.direction?'ALIGNED':setup.direction===0?'WAIT_FOR_SETUP':'COUNTERTREND_PULLBACK_OR_REVERSAL';
 const states=valid.map(r=>r.marketState?.state);
 const context=states.some(x=>!x)?'ENVIRONMENT_UNVERIFIED':main.marketState.state==='RANGE'?'MAIN_RANGE_WAIT':main.marketState.state==='TRANSITION'?'MAIN_TRANSITION_WAIT':main.marketState.state.endsWith('_PULLBACK')?'MAIN_PULLBACK_WAIT':setup.marketState.state==='RANGE'?'SETUP_RANGE_WAIT':trigger.marketState.state==='RANGE'?'TRIGGER_RANGE_WAIT':legacyContext;
 const directionalContext=context==='ALIGNED'&&main.structureBias===main.direction&&main.direction!==0;
 return {status:'RESEARCH_ONLY',mainPeriod:main.period,setupPeriod:setup.period,triggerPeriod:trigger.period,context,legacyContext,mainDirection:main.direction,setupDirection:setup.direction,triggerDirection:trigger.direction,directionalContext,contextNote:'Market environment takes precedence in interpretation; legacy score and backtest unchanged. Stop alternatives are hypothetical, not signals.',stopAlternatives:riskAlternatives(main,trigger,spec?.tick,spec?.multiplier,budget),formalSignalsEnabled:false};
}
export function selfTestV4(){
 const sec=(a,b)=>({status:'CANDIDATE',cross:{latestSameTime:true,latestCloseMatch:a===b,overlap:100,matchRate:.6},diagnostic:{latest:{primary:{close:a},secondary:{close:b}}}});
 const mock=(period,state,d=-1,b=-1)=>({period,status:'PROVISIONAL',direction:d,structureBias:b,marketState:{state},lastOHLC:{close:100}});
 const ctx=(...r)=>v4Context(r,null);
 const tests={rangeOverridesAlignment:ctx(mock(60,'RANGE'),mock(15,'BEAR_CHANNEL')).context==='MAIN_RANGE_WAIT',pullbackOverridesAlignment:ctx(mock(60,'BULL_PULLBACK',-1,1),mock(15,'BEAR_CHANNEL')).context==='MAIN_PULLBACK_WAIT',setupRangeOverridesAlignment:ctx(mock(60,'STRONG_BEAR'),mock(15,'RANGE')).context==='SETUP_RANGE_WAIT',alignedTrendContext:ctx(mock(60,'STRONG_BEAR'),mock(15,'BEAR_CHANNEL')).directionalContext===true,missingEnvironmentNotAligned:ctx({...mock(60,'RANGE'),marketState:undefined},mock(15,'BEAR_CHANNEL')).context==='ENVIRONMENT_UNVERIFIED',oneTick:sourceDecision(sec(20015,20010),5).grade==='C_ONE_TICK_DIFFERENCE',largeConflict:sourceDecision(sec(20015,20000),5).status==='SOURCE_CONFLICT',quarantine:sourceDecision({...sec(100,1),status:'QUARANTINED'},1).status==='PROVISIONAL',sameProviderMismatch:aggregationDecision({latest:'MISMATCH'}).block,missingMinute:aggregationDecision({latest:'INCOMPLETE'}).block,unknownNotVerified:aggregationDecision({latest:'OUTSIDE_COVERAGE'}).reason==='AGGREGATION_UNVERIFIED',noData:v4Context([],null).status==='BLOCKED_DATA'};
 if(!Object.values(tests).every(Boolean))throw Error('V4 self-test failed');return tests;
}
