// Browser projection: fixed synthetic module only; never a real chart importer.
export const flags=Object.freeze({realHistoryEnabled:false,realPlanEnabled:false,realChartEnabled:false,formalSignalsEnabled:false,eligibleForPromotion:false,publicHistoryExport:false,marketRequests:0});
const pointNames={context:'60M市场环境',structure:'市场结构',lifecycle:'生命周期',location:'入场位置',signalBar:'信号K线',pattern:'确认形态',room:'目标空间'};
export const labels={RETEST_WITH_HISTORICAL_HEADROOM:'突破回踩 · 合格空间',SECOND_ATTEMPT_WITH_HISTORICAL_HEADROOM:'二次尝试 · 未验证',RETEST_NEAR_OBSTACLE_CONTROL:'近端障碍 · 拒绝',RETEST_POST_CONFIRMATION_ADVERSE_CONTROL:'确认后逆向 · 拒绝成交'};
export const states={STRONG_BULL:'强势多头',STRONG_BEAR:'强势空头',BULL_CHANNEL:'多头通道',BEAR_CHANNEL:'空头通道',BULL_PULLBACK:'多头回调',BEAR_PULLBACK:'空头反弹',RANGE:'震荡',TRANSITION:'过渡',EARLY:'趋势早期',DEVELOPING:'趋势发展',MATURE:'成熟趋势',PULLBACK:'回调阶段',UNCONFIRMED:'未确认',EXTENDED:'过度延伸',EXHAUSTION_RISK:'衰竭风险'};
const blockers={HIGHER_WARMUP_OR_TIME:'高周期热身或时效不足',RESONANCE:'多周期共振不足','SCORE:HIGHER_CONTEXT_UNCONFIRMED':'高周期环境未确认','SCORE:STRUCTURE_UNCONFIRMED':'结构未确认','SCORE:LIFECYCLE_UNCONFIRMED':'生命周期未确认','SCORE:LIFECYCLE_RISK':'生命周期风险','SCORE:EXTENDED_OR_INVALID_LOCATION':'入场位置不足','SCORE:ROOM_LT_2R_OR_UNKNOWN':'目标空间不足或未知','SCORE:INVALID_STRUCTURE_STOP':'结构止损无效',SCORE_LT_80:'低于80分',NO_P0_MODEL:'无确认P0模型',OPEN_GAP_OR_INVALID:'开盘偏离或结构失效',PRE_ACTIVATION_INVALIDATION:'激活前结构失效'};
const finite=Number.isFinite,validPrice=x=>finite(x)&&x>0,fmt=(x,n=2)=>finite(x)?x.toFixed(n):'—';
export function project(data,{id,period=15,end=2013,count=60,mode='ORIGINAL',cost='BASE_ASSUMPTION',layers={ema:true,levels:true,events:true,risk:true,ledger:true}}={}){
 if(data?.version!=='V5.5-stage7-fixed-synthetic-v1'||data.source!=='SYNTHETIC_ONLY'||data.contract!=='SIM.A0001'||data.sourceSha!=='788b038827a9c7e732d70986f5bb6ef15ea58d5d'||data.sourceRun!==49430996389||Object.entries(flags).some(([k,v])=>data[k]!==v)||data.scenarios?.length!==8)throw Error('SOURCE_GATE');
 if(![15,60].includes(period)||!Number.isInteger(end)||end<1940||end>2040||![40,60,100].includes(count)||!['ORIGINAL','CANDIDATE'].includes(mode)||!['BASE_ASSUMPTION','STRESS_ASSUMPTION'].includes(cost))throw Error('VIEW_GATE');
 const s=data.scenarios.find(x=>x.id===id);if(!s||!Object.hasOwn(labels,s.profile)||![1,-1].includes(s.d))throw Error('SCENARIO_GATE');
 for(const p of [15,60]){
  const bars=s.periods[p];if(!Array.isArray(bars)||bars.length!==(p===15?141:35)||bars.some((b,i)=>b.index!==(p===15?1900:475)+i||!Number.isSafeInteger(b.ts)||b.ts<Date.UTC(2000,0,1)||b.ts>=Date.UTC(2001,0,1)||(i&&b.ts<=bars[i-1].ts)||!['open','high','low','close','ema','atr'].every(k=>validPrice(b[k]))||b.low>Math.min(b.open,b.close)||b.high<Math.max(b.open,b.close)||b.low>b.high||!Object.hasOwn(states,b.state)||![-1,0,1].includes(b.direction)||!Array.isArray(b.events)||b.events.some(e=>e.observedIndex!==b.index||e.observedTs!==b.ts||!Number.isInteger(e.originIndex)||e.originIndex>e.observedIndex||!['CANDIDATE','CONFIRMED','INVALIDATED'].includes(e.status))||!Array.isArray(b.supports)||!Array.isArray(b.resistances)||[...b.supports,...b.resistances].some(x=>!validPrice(x))))throw Error('BAR_GATE');
 }
 const base=s.periods[15].find(b=>b.index===end),higher=s.periods[60].filter(b=>b.ts<=base.ts).at(-1);
 const visible=s.periods[period].filter(b=>b.ts<=base.ts).slice(-count),last=visible.at(-1);
 const focus=s.focus;if(focus.index!==2013||focus.ts!==s.periods[15].find(b=>b.index===2013).ts||focus.availableTs!==focus.ts+90000)throw Error('FOCUS_GATE');
 const decision=end>=2013?{score:mode==='ORIGINAL'?focus.score:focus.alternativeScore,points:mode==='ORIGINAL'?focus.points:focus.alternativePoints,gates:mode==='ORIGINAL'?focus.gates:focus.alternativeGates,eligible:mode==='ORIGINAL'?focus.eligible:focus.alternativeEligible,room:mode==='ORIGINAL'?focus.roomR:focus.alternativeRoomR,stop:focus.structureStop,obstacle:mode==='ORIGINAL'?focus.obstacle:focus.alternativeObstacle,models:focus.models,state:focus.state,higherState:focus.higherState,life:focus.life,ts:focus.ts,availableTs:focus.availableTs}:null;
 if(decision&&(!Number.isInteger(decision.score)||decision.score<0||decision.score>100||Object.values(decision.points).reduce((a,b)=>a+b,0)!==decision.score||decision.eligible&&(decision.score<80||decision.gates.length||!decision.models.length||decision.room<2)))throw Error('SCORE_GATE');
 const q=s.ledger[mode][cost],ledger=q.entries.filter(e=>e.index<=end);
 if(ledger.some(e=>!['ENTRY','EXIT'].includes(e.kind)||!Number.isInteger(e.index)||!Number.isInteger(e.qty)||e.qty<1||e.initialRCents<=0)||ledger.length>2||ledger.some(e=>e.kind==='EXIT')&&!ledger.some(e=>e.kind==='ENTRY'))throw Error('LEDGER_GATE');
 const entry=ledger.find(e=>e.kind==='ENTRY'),exit=ledger.find(e=>e.kind==='EXIT');
 const observedAttempts=q.attempts.filter(e=>Number.isInteger(e.activationIndex)&&e.activationIndex<=end);
 // An outcome is only displayed once the corresponding attempt is observable.
 const reasons=observedAttempts.length&&!entry?q.blockedReasons:{};
 const levels=layers.levels?[...last.supports.map(price=>({price,kind:'支撑'})),...last.resistances.map(price=>({price,kind:'压力'}))]:[];
 const risk=layers.risk&&entry?[{price:entry.entryTicks/100,kind:'模拟入场'},{price:entry.initialStopTicks/100,kind:'初始止损'},{price:entry.targetTicks/100,kind:'模拟目标'}]:[];
 return {id,period,end,mode,cost,label:labels[s.profile],d:s.d,base,higher,bars:visible.map(b=>({...b,ema:layers.ema?b.ema:null,events:layers.events?b.events:[]})),levels,risk,markers:layers.ledger?ledger:[],ledger,entry,exit,decision,reasons,last,...flags};
}
export function reportZh(m){
 const d=m.decision,e=m.entry,x=m.exit,lines=['合成研究 · SIM.A0001 · 非真实行情','研究场景：'+m.label+' / '+(m.d===1?'多头':'空头'),'1. 市场环境与时间','15M '+states[m.base.state]+'；60M '+states[m.higher.state]+'；人工UTC收盘 '+new Date(m.base.ts).toISOString(),'2. 指标与结构','15M EMA20 '+fmt(m.base.ema)+' / ATR14 '+fmt(m.base.atr)+'；60M EMA20 '+fmt(m.higher.ema)+' / ATR14 '+fmt(m.higher.atr),'3. 决策时点评分'];
 if(!d)lines.push('尚未到达固定观察帧，不显示后续评分。');
 else {lines.push('研究分 '+d.score+'/100（不是胜率）；形态 '+(d.models.join('、')||'未确认P0')+'；生命周期 '+(states[d.life]??d.life),'毛空间 '+fmt(d.room,3)+'R；历史障碍 '+fmt(d.obstacle)+'；结构止损参考 '+fmt(d.stop),...Object.entries(d.points).map(([k,v])=>pointNames[k]+' '+v),'研究资格：'+(d.eligible?'双成本门槛通过，等待执行':'阻断/观望'),...d.gates.map(v=>'阻断：'+(blockers[v]??v)));}
 lines.push('4. 执行与风险','NEXT_OPEN / 结构止损 / 固定净2R；90秒后可用开盘；不构成实际委托');
 if(e)lines.push('合成入场 '+fmt(e.entryTicks/100)+'；止损 '+fmt(e.initialStopTicks/100)+'；目标 '+fmt(e.targetTicks/100)+'；'+e.qty+'手','初始1R ¥'+fmt(e.initialRCents/100)+'；压力风险 ¥'+fmt(e.stressedRiskCents/100)+'；保证金 ¥'+fmt(e.marginCents/100)+'；开仓费 ¥'+fmt(e.openingFeeCents/100)+'；净空间 '+fmt(e.plannedNetRoomR,3)+'R');
 else lines.push('当前观察时点无模拟成交；不生成仓位及执行价格。',...Object.entries(m.reasons).map(([k])=>'执行拒绝：'+(blockers[k]??k)));
 lines.push('5. 逐笔结算',x?'模拟平仓 '+fmt(x.exitTicks/100)+'；平仓费 ¥'+fmt(x.closingFeeCents/100)+'；净收益 ¥'+fmt(x.netCents/100)+'；净R '+fmt(x.netR,3)+'；结余 ¥'+fmt(x.cashCents/100):'尚无已观察的平仓记录。','6. 研究限制与老师总结','突破回踩基准自然链路通过；H2/L2、其他自然执行组合、真实历史收益、胜率及冻结后样本外未验证。真实计划、图表、正式信号及生产晋级关闭。观察不是下单理由。');
 return lines.join('\n');
}
export function renderChart(m){
 const W=760,H=340,L=44,R=78,T=30,B=36,bs=m.bars,w=W-L-R,h=H-T-B,vals=bs.flatMap(b=>[b.low,b.high,b.ema??b.close]),lo=Math.min(...vals),hi=Math.max(...vals),pad=Math.max(.06,(hi-lo)*.12),min=lo-pad,max=hi+pad,x=i=>L+(i+.5)*w/bs.length,y=v=>T+(max-v)/(max-min)*h,bw=Math.max(1,w/bs.length*.62);
 const o=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 340" role="img" aria-label="合成K线，非真实行情"><rect width="760" height="340" fill="#101722"/><g font-family="system-ui,sans-serif" font-size="11" fill="#dbe5ef"><text x="12" y="18" fill="#fbbf24">合成行情 · '+m.period+'M · 截止 K'+m.end+'</text>'];
 for(let i=0;i<5;i++){const v=min+(max-min)*i/4;o.push('<line x1="'+L+'" x2="'+(W-R)+'" y1="'+y(v)+'" y2="'+y(v)+'" stroke="#334155"/><text x="'+(W-R+4)+'" y="'+(y(v)+4)+'">'+fmt(v)+'</text>');}
 for(const q of m.levels.filter(q=>q.price>=min&&q.price<=max))o.push('<line data-layer="level" x1="'+L+'" x2="'+(W-R)+'" y1="'+y(q.price)+'" y2="'+y(q.price)+'" stroke="#64748b" stroke-dasharray="3 4"/>');
 for(const [i,b] of bs.entries()){const c=b.close>=b.open?'#ef6666':'#32b989';o.push('<g data-bar="'+b.index+'"><title>K'+b.index+' O '+fmt(b.open)+' H '+fmt(b.high)+' L '+fmt(b.low)+' C '+fmt(b.close)+'</title><line x1="'+x(i)+'" x2="'+x(i)+'" y1="'+y(b.high)+'" y2="'+y(b.low)+'" stroke="'+c+'"/><rect x="'+(x(i)-bw/2)+'" y="'+y(Math.max(b.open,b.close))+'" width="'+bw+'" height="'+Math.max(1,Math.abs(y(b.open)-y(b.close)))+'" fill="'+c+'"/></g>');if(b.events.length){const color=b.events.some(e=>e.status==='CONFIRMED')?'#60a5fa':'#d97706';o.push('<circle data-layer="event" cx="'+x(i)+'" cy="'+(y(b.high)-5)+'" r="3" fill="'+color+'"/>');}}
 const ema=bs.map((b,i)=>finite(b.ema)?x(i)+','+y(b.ema):null).filter(Boolean);if(ema.length>1)o.push('<polyline data-layer="ema" points="'+ema.join(' ')+'" fill="none" stroke="#eab308" stroke-width="1.4"/>');
 for(const q of m.risk.filter(q=>q.price>=min&&q.price<=max))o.push('<line data-layer="risk" x1="'+L+'" x2="'+(W-R)+'" y1="'+y(q.price)+'" y2="'+y(q.price)+'" stroke="#c084fc" stroke-dasharray="6 4"/><text x="'+(L+3)+'" y="'+(y(q.price)-4)+'" fill="#c084fc">'+q.kind+'</text>');
 if(m.period===15)for(const q of m.markers){const i=bs.findIndex(b=>b.index===q.index);if(i>=0){const px=(q.entryTicks??q.exitTicks)/100;o.push('<circle data-layer="ledger" cx="'+x(i)+'" cy="'+y(px)+'" r="5" stroke="#fff" fill="#2563eb"/><text x="'+x(i)+'" y="'+(y(px)-8)+'" text-anchor="middle">'+(q.kind==='ENTRY'?'入':'出')+'</text>');}}
 o.push('<text x="'+L+'" y="329">K'+bs[0].index+'</text><text x="'+(W-R)+'" y="329" text-anchor="end">K'+bs.at(-1).index+'</text></g></svg>');return o.join('');
}
