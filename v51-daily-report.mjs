// V5.1 daily integration: same snapshot, safe baseline fallback, no raw historical exports.
const tok=x=>typeof x==='string'&&/^[A-Z0-9_]{1,80}$/.test(x)?x:'UNKNOWN';
const num=x=>Number.isFinite(x)?x:null;
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(x)?x:null;
const dir=x=>[-1,0,1].includes(x)?x:null;
const mode=(v)=>{if(!['HYBRID','V41_ONLY'].includes(v))throw Error('INVALID_DAILY_MODE');return v;};
export function dailyMode(query,env=process.env){return mode(env.V51_DAILY_MODE==='V41_ONLY'?'V41_ONLY':query.engine??(env.V51_DAILY_MODE||'HYBRID'));}
function replaySummary(r){
 if(!r||typeof r!=='object')return {status:'UNAVAILABLE'};
 // Aggregate-only legacy backtest; never expose trades or historical equity curve.
 const out={status:tok(r.status)};
 for(const k of ['tradeCount','tradesCount','closedTrades','winRate','totalR','netR','averageR','avgR','maxDrawdownR','profitFactor','wins','losses','breakeven','expectancyR','totalNetR','evaluated','signals','pending','maxConsecutiveLosses','costR','maxHoldBars','maxScore','eligibleBeforeScore'])if(Number.isFinite(r[k]))out[k]=r[k];
 return out;
}
const stateText={RANGE:'震荡',STRONG_BULL:'强多头',STRONG_BEAR:'强空头',BULL_CHANNEL:'多头通道',BEAR_CHANNEL:'空头通道',BULL_PULLBACK:'多头回调',BEAR_PULLBACK:'空头反弹',TRANSITION:'过渡'};
export async function buildDaily(input,extra={},load=async()=>{const w=await import('./price-action-v51-wide.mjs'),m=await import('./v51-report.mjs');return {compareHybrid:input=>{const r=w.compareHybrid(input);return {...r,reportZh:m.reportZh(r),chartPolicy:{status:'DISABLED_PUBLIC_EXPORT',publicExport:false}};}};},env=process.env){
 const selected=dailyMode(input.query,env);
 const {symbol,query,results,reliability}=input;
 if(!/^[A-Z]{1,3}\d{4}$/.test(symbol)||!Array.isArray(query.periods)||!query.periods.length||!query.periods.every(p=>[5,15,30,60].includes(p))||results.length!==query.periods.length||!query.periods.every(p=>results.filter(r=>r.period===p).length===1&&reliability.filter(r=>r.period===p).length===1))throw Error('DAILY_IDENTITY_GATE');
 const baseline=results.map(r=>{
  const q=reliability.find(x=>x.period===r.period),a=q.providerPeriod?.aggregation;
  const row={symbol,period:r.period,status:tok(r.status),grade:tok(q.grade),formalSignalsEnabled:false,productionEligible:false};
  if(r.status!=='PROVISIONAL')return row;
  return {...row,lastTime:date(r.lastTime),candleCount:num(r.candleCount),marketState:{state:tok(r.marketState?.state)},direction:dir(r.direction),structure:{high:tok(r.structure?.high),low:tok(r.structure?.low)},trendStrength:num(r.trendStrength),patternResearch:(r.patternResearch??[]).map(e=>({type:tok(e.type),status:tok(e.status)})),aggregation:a?{comparable:num(a.comparable),matched:num(a.matched),latest:tok(a.latest)}:null};
 });
 let hybrid=null,enhancementStatus=selected==='V41_ONLY'?'DISABLED_BY_ROLLBACK':'UNAVAILABLE';
 if(selected==='HYBRID'&&!query.backtest){
  try{
   const {compareHybrid}=await load();
   // Force private chart disabled on this public report path, even outside CI.
   const report=compareHybrid(input);
   if(report.version!=='V5.1-wide-shadow'||report.symbol!==symbol||report.formalSignalsEnabled!==false||report.eligibleForPromotion!==false||report.chartPolicy?.publicExport!==false||report.chartPolicy?.status==='PRIVATE_LOCAL_WRITTEN'||report.periods?.length!==baseline.length||!baseline.every(b=>report.periods.filter(p=>p.period===b.period&&p.baseline?.status===b.status&&p.baseline?.grade===b.grade).length===1)||report.periods.some(p=>p.shadowStatus==='OK'&&(p.baseline.status!=='PROVISIONAL'||p.causality?.passed!==true)))throw Error('HYBRID_OUTPUT_GATE');
   hybrid=report;enhancementStatus='RESEARCH_ONLY';
  }catch{enhancementStatus='FALLBACK_V41_SAME_SNAPSHOT';}
 }else if(query.backtest)enhancementStatus='LEGACY_BACKTEST_ONLY';
 const backtest={status:query.backtest?'LEGACY_AGGREGATE_ONLY':'DISABLED',baseline:replaySummary(extra.replay),experimental:replaySummary(extra.experimentalReplay),strategies:Object.fromEntries(Object.entries(extra.strategies??{}).map(([k,v])=>[tok(k),replaySummary(v.replay)]))};
 const out={version:hybrid?'5.1-hybrid-research':'4.1-research-safe',baselineVersion:'4.1',query:{symbol,periods:query.periods,profile:query.backtest?'RESEARCH':'QUICK',backtest:!!query.backtest},generatedAt:input.asOf,provider:tok(input.provider),integration:{requestedMode:selected,status:enhancementStatus,sameSnapshot:true,collectorInvocations:1,publicHistoryExport:false,publicChartExport:false,formalSignalsEnabled:false},release:{release:'RESEARCH_ONLY',formalSignalsEnabled:false,failedChecks:Array.isArray(extra.release?.failedChecks)?extra.release.failedChecks.filter(x=>typeof x==='string'&&/^[A-Za-z]+$/.test(x)):[]},results:baseline,hybrid,backtest,formalSignalsEnabled:false,eligibleForPromotion:false};
 const md=['# '+symbol+' · '+out.version,'','研究分析，正式交易信号未放行。','入口状态：'+enhancementStatus+'；V4.1采集与校验不变；公开历史图表关闭。','',...baseline.flatMap(b=>['## '+b.period+'M',b.status==='PROVISIONAL'?'北京时间 '+b.lastTime+'；'+b.grade+'；'+(stateText[b.marketState.state]??b.marketState.state)+'；结构 '+b.structure.high+'/'+b.structure.low:'封锁：'+b.status+' / '+b.grade,'']),hybrid?.reportZh??'高级研究未输出；不降低任何原门槛。',query.backtest?'历史回测保持原算法，仅导出汇总指标；详见JSON。':'','价格序列及历史图表须在有授权的私人环境查看。'].join('\n');
 return {out,md,exitCode:baseline.some(b=>b.status!=='PROVISIONAL')?1:0};
}
