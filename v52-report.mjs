// Stage 4: allowlisted public-report projection. No values or arbitrary input text copied.
const states={RANGE:'震荡区间',STRONG_BULL:'强多头',STRONG_BEAR:'强空头',BULL_CHANNEL:'多头通道',BEAR_CHANNEL:'空头通道',BULL_PULLBACK:'多头回调',BEAR_PULLBACK:'空头反弹',TRANSITION:'过渡'};
const phases={RANGE:'震荡',FORMING:'形成期',EARLY:'初期',DEVELOPING:'发展期',MATURE:'成熟期',EXTENDED:'过度延伸',EXHAUSTION_RISK:'衰竭风险',STRUCTURE_FAILED:'结构失效',FAILURE_PENDING:'失效待确认',REVERSAL_RISK:'反转风险',PULLBACK:'回调',TRANSITION:'过渡',UNCONFIRMED:'未确认'};
const grades=new Set(['C_TQ_PRIMARY','C_ONE_TICK_DIFFERENCE','B_CORROBORATED_PROVISIONAL','D_PRIMARY_FAILED','D_SOURCE_CONFLICT','D_AGGREGATION_CONFLICT','D_SECONDARY_SCALE','D_QUARANTINED','D_CALENDAR_SUSPECT','C_UNVERIFIED']);
const stateset=new Set(['PROVISIONAL','FAILED','SOURCE_CONFLICT','SUSPECT_AGGREGATION','SUSPECT_CALENDAR','SUSPECT_COMPLETENESS','STALE']);
const types=new Set(['H1','H2','L1','L2','BULL_WEDGE','BEAR_WEDGE','BULL_BREAKOUT','BEAR_BREAKOUT','BULL_RETEST','BEAR_RETEST','BULL_FAILED_BREAKOUT','BEAR_FAILED_BREAKOUT']);
const eventStatus={CANDIDATE:'候选',CONFIRMED:'算法确认',INVALIDATED:'失效'};
const reasons={HIGHER_CONTEXT_UNCONFIRMED:'高周期未确认',STRUCTURE_UNCONFIRMED:'结构未确认',LIFECYCLE_UNCONFIRMED:'生命周期未确认',LIFECYCLE_RISK:'生命周期风险',NO_CLOSED_TRIGGER:'缺少已收盘触发',ROOM_LT_2R_OR_UNKNOWN:'2R空间不足或未知',EXTENDED_OR_INVALID_LOCATION:'位置过度延伸或无效',INVALID_STRUCTURE_STOP:'结构失效位无效',NO_VALID_DIRECTION_OR_BAR:'方向或K线无效',REQUIRED_PERIOD_UNAVAILABLE:'必要周期不可用',V41_DATA_GATE:'原数据门槛未通过',CAUSAL_AUDIT_FAILED:'因果验证失败',V49_AGGREGATION_OR_HISTORY_GATE:'聚合或历史完整性未通过',V49_SERIES_GATE:'序列未通过',SNAPSHOT_MISMATCH:'快照不一致',EXPANDED_CONTEXT_OR_SCORE_GATE:'共振或评分门槛未通过'};
const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=10000000?n:null;
const stamp=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)&&Number.isFinite(Date.parse(s.replace(' ','T')+'+08:00'))?s:null;
const label=(map,v)=>Object.hasOwn(map,v)?map[v]:'未确认';
const direction=v=>v===1?'偏多':v===-1?'偏空':'中性';
const safeEvent=e=>types.has(e?.type)&&Object.hasOwn(eventStatus,e?.status)?{type:e.type,status:eventStatus[e.status]}:null;
const reason=v=>label(reasons,v);
const safeScore=v=>Number.isFinite(v)&&v>=0&&v<=100?v:null;
const integrationModes=new Set(['RESEARCH_ONLY','FALLBACK_V41_SAME_SNAPSHOT','DISABLED_BY_ROLLBACK','LEGACY_BACKTEST_ONLY','UNAVAILABLE']);
export function projectPublic(input){
 if(!input||!['5.1-hybrid-research','4.1-research-safe'].includes(input.version)||input.formalSignalsEnabled!==false||input.eligibleForPromotion!==false||input.integration?.publicHistoryExport!==false||input.integration?.publicChartExport!==false||input.integration?.formalSignalsEnabled!==false||input.integration?.sameSnapshot!==true||input.integration?.collectorInvocations!==1||!integrationModes.has(input.integration?.status))throw Error('PUBLIC_REPORT_GATE');
 const symbol=input.query?.symbol,ps=input.query?.periods;
 if(typeof symbol!=='string'||!/^[A-Z]{1,3}\d{4}$/.test(symbol)||!Array.isArray(ps)||!ps.length||ps.length>4||new Set(ps).size!==ps.length||!ps.every(p=>[5,15,30,60].includes(p))||!Array.isArray(input.results)||input.results.length!==ps.length)throw Error('IDENTITY_GATE');
 const h=input.hybrid;
 if(input.version==='5.1-hybrid-research'&&(!h||h.version!=='V5.1-wide-shadow'||h.symbol!==symbol||h.formalSignalsEnabled!==false||h.eligibleForPromotion!==false||h.chartPolicy?.publicExport!==false||h.chartPolicy?.status==='PRIVATE_LOCAL_WRITTEN'||!Array.isArray(h.periods)||h.periods.length!==ps.length||!ps.every(p=>h.periods.filter(x=>x.period===p).length===1)||input.integration.status!=='RESEARCH_ONLY'))throw Error('HYBRID_GATE');
 if(input.version==='4.1-research-safe'&&h!=null)throw Error('FALLBACK_GATE');
 const periods=ps.map(p=>{
  const matches=input.results.filter(x=>x.period===p&&x.symbol===symbol);
  if(matches.length!==1)throw Error('PERIOD_IDENTITY');
  const b=matches[0],a=h?.periods?.find(x=>x.period===p);
  if(b.formalSignalsEnabled!==false||b.productionEligible!==false||!stateset.has(b.status)||!grades.has(b.grade)||a&&(a.baseline?.status!==b.status||a.baseline?.grade!==b.grade||a.formalSignalsEnabled!==false))throw Error('PERIOD_GATE');
  const base=b.status==='PROVISIONAL',advanced=base&&a?.shadowStatus==='OK'&&a?.causality?.passed===true;
  // No blocked-period indicators, events, timestamps or derived trend values.
  if(!base)return {period:p,status:b.status,grade:b.grade,baseAvailable:false,advancedAvailable:false,observation:'数据封锁',reason:'原数据门槛未通过'};
  const last=stamp(b.lastTime);if(!last||count(b.candleCount)===null)throw Error('BASE_TIME_GATE');
  const row={period:p,status:b.status,grade:b.grade,baseAvailable:true,advancedAvailable:advanced,lastTime:last,count:count(b.candleCount),environment:label(states,b.marketState?.state),direction:direction(b.direction),observation:'继续观察'};
  if(!advanced)return {...row,reason:a?reason(a.reason):'高级研究未输出'};
  const ag=a.evidence?.aggregation;
  if(count(ag?.matched)===null||count(ag?.comparable)===null||ag.comparable<10||ag.matched!==ag.comparable||ag.latest!=='MATCH'||ag.mismatch!==0||ag.incomplete!==0||a.evidence?.missingCount!==0||row.count<400)throw Error('ADVANCED_EVIDENCE_GATE');
  return {...row,environment:label(states,a.advanced?.state),direction:direction(a.advanced?.direction),lifecycle:label(phases,a.advanced?.lifecycle?.phase),aggregation:{matched:ag.matched,comparable:ag.comparable},events:(Array.isArray(a.advanced?.latestEvents)?a.advanced.latestEvents:[]).slice(0,30).map(safeEvent).filter(Boolean),observation:'等待确认'};
 });
 function context(key){
  const req=key==='standard15M60M'?periods.filter(x=>[15,60].includes(x.period)):periods;
  const c=h?.contextComparisons?.[key];
  if(req.length<2||req.some(p=>!p.advancedAvailable)||c?.status!=='RESEARCH_ONLY'||c.formalSignalsEnabled!==false)return {status:'BLOCKED',reason:'必要周期或共振未确认'};
  return {status:'RESEARCH_ONLY',direction:direction(c.directionAlignment?.direction),trend:direction(c.trendEnvironmentAlignment?.direction),timeAligned:c.temporalAlignment===true,score:safeScore(c.score?.score),blockers:(Array.isArray(c.score?.blockers)?c.score.blockers:[]).slice(0,30).map(reason),risk:c.advancedRiskGate==='RESEARCH_SCENARIO_ONLY'?'仅假设研究':'封锁'};
 }
 return {version:'5.2-offline-preview',sourceVersion:input.version,symbol,periods,integration:input.integration.status,contexts:{all:context('allPeriods'),standard:context('standard15M60M')},chartPolicy:'真实图表关闭，待授权',formalSignalsEnabled:false,eligibleForPromotion:false,publicHistoryExport:false,publicChartExport:false};
}
export function reportZh(model){
 const lines=['# '+model.symbol+' · V5.2 离线报告预览','研究用途；非交易信号；非独立行情认证。','## 01 行情概况','来源版本：'+model.sourceVersion+'；入口状态：'+model.integration,'## 02—07 环境、结构、形态及共振'];
 for(const p of model.periods){lines.push('### '+p.period+'M');if(!p.baseAvailable){lines.push('封锁：'+p.status+' / '+p.grade);continue;}lines.push('已收盘：'+p.lastTime+'；评级 '+p.grade+'；'+p.environment+' / '+p.direction+'；'+p.observation);if(p.advancedAvailable)lines.push('生命周期：'+p.lifecycle+'；同源聚合 '+p.aggregation.matched+'/'+p.aggregation.comparable+'；形态：'+(p.events.map(e=>e.type+' '+e.status).join('、')||'无最新事件'));else lines.push(p.reason);}
 for(const [k,c] of Object.entries(model.contexts))lines.push(k==='standard'?'15M＋60M：':'全周期：',c.status==='BLOCKED'?c.reason:'方向 '+c.direction+'；趋势环境 '+c.trend+'；时间对齐 '+(c.timeAligned?'是':'否')+'；研究评分 '+(c.score??'未知')+'（非胜率）；风险 '+c.risk+'；阻断 '+(c.blockers.join('、')||'无评分硬阻断'));
 lines.push('## 08 条件情景','观察趋势延续、结构失效或震荡；本预览不新增价格预测。','## 09 风险与数据限制','等待已收盘触发，结构失效位及2R空间不明确时不强行交易；不扩大止损。真实价格、指标数值、价位及图表未授权不输出。','## 10 老师总结','优先市场环境，其次方向与结构。候选形态不等于算法确认，算法确认不等于人工标注或盈利证据。'+model.chartPolicy);
 return lines.join('\n');
}
