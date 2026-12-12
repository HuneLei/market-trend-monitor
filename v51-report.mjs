// V5.1 report layer. Public output is derived research only; prices/charts are private opt-in.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes} from 'node:crypto';
import {compareHybrid as wide} from './price-action-v51-wide.mjs';
import {shadowGate} from './price-action-v51-shadow.mjs';
const states={RANGE:'震荡',STRONG_BULL:'强多头',STRONG_BEAR:'强空头',BULL_CHANNEL:'多头通道',BEAR_CHANNEL:'空头通道',BULL_PULLBACK:'多头回调',BEAR_PULLBACK:'空头反弹',TRANSITION:'过渡'};
const phases={RANGE:'震荡',FORMING:'形成期',EARLY:'初期',DEVELOPING:'发展期',MATURE:'成熟期',EXTENDED:'过度延伸',EXHAUSTION_RISK:'衰竭风险',STRUCTURE_FAILED:'结构失效',FAILURE_PENDING:'结构失效待确认',REVERSAL_RISK:'反转风险',PULLBACK:'回调',TRANSITION:'过渡',UNCONFIRMED:'未确认'};
const blockers={HIGHER_CONTEXT_UNCONFIRMED:'高周期趋势未确认',STRUCTURE_UNCONFIRMED:'结构未确认',LIFECYCLE_UNCONFIRMED:'生命周期未确认',LIFECYCLE_RISK:'生命周期风险',NO_CLOSED_TRIGGER:'缺少已收盘触发',ROOM_LT_2R_OR_UNKNOWN:'2R空间不足或未知',EXTENDED_OR_INVALID_LOCATION:'位置过度延伸或无效',INVALID_STRUCTURE_STOP:'结构失效位无效',NO_VALID_DIRECTION_OR_BAR:'方向或K线无效',REQUIRED_PERIOD_UNAVAILABLE:'必要周期不可用',V41_DATA_GATE:'原数据门槛未通过',CAUSAL_AUDIT_FAILED:'因果验证失败',V49_AGGREGATION_OR_HISTORY_GATE:'聚合或历史完整性未通过',V49_SERIES_GATE:'序列未通过',SNAPSHOT_MISMATCH:'快照不一致'};
const names={H1:'第一次多头尝试',H2:'第二次多头尝试',L1:'第一次空头尝试',L2:'第二次空头尝试',BULL_WEDGE:'多头楔形',BEAR_WEDGE:'空头楔形',BULL_BREAKOUT:'向上突破',BEAR_BREAKOUT:'向下突破',BULL_RETEST:'向上突破回踩',BEAR_RETEST:'向下突破回踩',BULL_FAILED_BREAKOUT:'向上突破失败',BEAR_FAILED_BREAKOUT:'向下突破失败'};
const statuses={CANDIDATE:'候选',CONFIRMED:'算法确认',INVALIDATED:'失效'};
const safe=x=>typeof x==='string'&&/^[A-Z0-9_]{1,80}$/.test(x)?x:'UNKNOWN';
const label=(d,x)=>d[x]??safe(x);
const dir=d=>d===1?'偏多':d===-1?'偏空':'中性';
const num=x=>Number.isFinite(x)?String(x):'未确认';
const time=t=>Number.isSafeInteger(t)?new Date(t+28800000).toISOString().slice(0,16).replace('T',' '):'未确认';
const stamp=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)?s:'未确认';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function reportZh(r){
 if(!/^[A-Z]{1,3}\d{4}$/.test(r?.symbol)||r.formalSignalsEnabled!==false||r.eligibleForPromotion!==false||r.version!=='V5.1-wide-shadow'||!Array.isArray(r.periods))throw Error('REPORT_INVALID');
 const s=['# '+r.symbol+' · Price Action Pro V5.1 Hybrid','', '研究旁路；正式交易信号未放行；非独立交易所认证。','快照时间（UTC）：'+(Number.isFinite(Date.parse(r.asOf))?new Date(r.asOf).toISOString():'未确认'),'','## 多周期环境与数据质量',''];
 for(const p of r.periods){
  if(![5,15,30,60].includes(p.period))throw Error('INVALID_PERIOD');
  s.push('### '+p.period+'M');
  if(p.shadowStatus!=='OK'||p.baseline?.status!=='PROVISIONAL'||p.causality?.passed!==true){s.push('封锁：'+label(blockers,p.reason)+'；评级 '+safe(p.evidence?.grade)+'。不输出指标、形态或图表。','');continue;}
  const a=p.advanced,ag=p.evidence?.aggregation;
  s.push('收盘（北京时间）：'+stamp(p.baseline.lastTime)+'；评级 '+safe(p.evidence.grade)+'；同源聚合 '+num(ag?.matched)+'/'+num(ag?.comparable)+'；历史前缀检查通过。','环境：'+label(states,a.state)+'；基础方向：'+dir(a.direction)+'；生命周期：'+label(phases,a.lifecycle.phase)+'（观察 '+num(a.lifecycle.episodeAge)+' 根）。','最新K线形态：'+(a.latestEvents.length?a.latestEvents.map(e=>label(names,e.type)+' / '+label(statuses,e.status)+'（'+time(e.observedTs)+'）').join('；'):'无新增形态事件')+'。');
  s.push('最近10根形态事件：'+(a.recentEvents.length?a.recentEvents.map(e=>time(e.observedTs)+' '+label(names,e.type)+' / '+label(statuses,e.status)).join('；'):'无')+'。','价格、EMA20、ATR14、结构价位及真实图表仅在授权私人报告中展示。','');
 }
 for(const [k,title] of [['allPeriods','全周期'],['standard15M60M','15M＋60M']]){
  const c=r.contextComparisons?.[k];s.push('## '+title+'共振与风险研究');
  if(c?.status!=='RESEARCH_ONLY'){s.push('封锁：'+label(blockers,c?.reason),'');continue;}
  s.push('方向一致：'+(c.directionAlignment.direction?dir(c.directionAlignment.direction):'否')+'；趋势环境一致：'+(c.trendEnvironmentAlignment.direction?dir(c.trendEnvironmentAlignment.direction):'否')+'；时间对齐：'+(c.temporalAlignment?'通过':'未通过')+'。','研究评分：'+num(c.score.score)+'/100（不是胜率）；阻断条件：'+(c.score.blockers.map(x=>label(blockers,x)).join('、')||'无评分硬阻断')+'。','风险情景：'+(c.advancedRiskGate==='RESEARCH_SCENARIO_ONLY'?'仅假设研究':'封锁')+'；'+c.riskScenarios.map(x=>safe(x.scenario)+' '+safe(x.status)).join('、')+'。','');
 }
 s.push('## 综合总结','市场环境优先于方向。等待已收盘形态及结构确认，无法确认2R空间时不强行交易。形态确认只是算法标签，不代表独立人工验证。现有程序与数据测试不证明预测准确率或盈利能力。','未授权不输出历史序列或历史图表；本报告不包含真实价格序列。');
 return s.join('\n');
}
export function chartConfig(root,env=process.env){
 if(env.CI||env.GITHUB_ACTIONS)return {status:'DISABLED_CI'};
 if(env.V51_CHART_LICENSE_CONFIRMED!=='1'||!env.V51_PRIVATE_CHART_DIR)return {status:'DISABLED_LICENSE_UNCONFIRMED'};
 if(process.platform==='win32'||typeof process.getuid!=='function')return {status:'DISABLED_UNVERIFIED_ACL'};
 try{
  const d=env.V51_PRIVATE_CHART_DIR;if(!path.isAbsolute(d))throw Error();
  const st=fs.lstatSync(d),real=fs.realpathSync(d),rel=path.relative(fs.realpathSync(root),real);
  if(!st.isDirectory()||st.isSymbolicLink()||(st.mode&0o077)!==0||st.uid!==process.getuid()||!(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel)))throw Error();
  return {status:'ENABLED',dir:real};
 }catch{return {status:'DISABLED_PRIVATE_DIRECTORY_REQUIRED'};}
}
export function prepareChart(input,p){
 const r=input.results.find(x=>x.period===p.period),q=input.reliability.find(x=>x.period===p.period),rows=input.history[p.period],now=Date.parse(input.asOf);
 if(p.shadowStatus!=='OK'||p.causality?.passed!==true||shadowGate(r,q,rows,input.spec)||!Number.isFinite(now)||rows.some(b=>b.ts+90000>now))throw Error('CHART_DATA_GATE');
 const ema=Array(19).fill(null);let v=rows.slice(0,20).reduce((s,b)=>s+b.close,0)/20;ema.push(v);for(const b of rows.slice(20)){v=b.close*(2/21)+v*(1-2/21);ema.push(v);}
 if(Math.abs(Number(v.toFixed(4))-r.ema20)>1e-8)throw Error('EMA_MISMATCH');
 const bars=rows.slice(-80).map((b,i)=>({ts:b.ts,open:b.open,high:b.high,low:b.low,close:b.close,ema:ema[rows.length-Math.min(80,rows.length)+i]}));
 const levels=[...(r.supportCandidates??[]).filter(Number.isFinite).map(price=>({price,kind:'S'})),...(r.resistanceCandidates??[]).filter(Number.isFinite).map(price=>({price,kind:'R'}))];
 return {symbol:input.symbol,period:p.period,bars,levels,ema20:r.ema20,atr14:r.atr14,structure:r.structure,close:rows.at(-1).close,lastTime:time(rows.at(-1).ts),grade:q.grade,phase:p.advanced.lifecycle.phase,events:p.advanced.recentEvents};
}
export function renderChart(c){
 const W=920,H=450,L=45,R=100,T=58,B=45,w=W-L-R,h=H-T-B,values=c.bars.flatMap(b=>[b.low,b.high,b.ema]),lo=Math.min(...values),hi=Math.max(...values),pad=Math.max((hi-lo)*.1,hi*.001),min=lo-pad,max=hi+pad;
 const x=i=>L+(i+.5)*w/c.bars.length,y=v=>T+(max-v)/(max-min)*h,bw=w/c.bars.length*.6;
 const out=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 920 450" role="img"><rect width="920" height="450" fill="#101722"/><g font-family="sans-serif" fill="#dbe5ef"><text x="18" y="22" font-size="17">'+esc(c.symbol+' '+c.period+'M · '+label(phases,c.phase))+'</text><text x="18" y="42" font-size="11">'+esc(c.lastTime+' 北京时间 · TQSDK · '+c.grade+' · 仅研究')+'</text>'];
 for(let i=0;i<=5;i++){const p=min+(max-min)*i/5;out.push('<path d="M'+L+' '+y(p)+' H'+(W-R)+'" stroke="#34404c"/><text x="'+(W-R+5)+'" y="'+(y(p)+4)+'" font-size="11">'+p.toFixed(4)+'</text>');}
 for(const l of c.levels.filter(a=>a.price>=min&&a.price<=max))out.push('<path d="M'+L+' '+y(l.price)+' H'+(W-R)+'" stroke="'+(l.kind==='S'?'#71c99c':'#f4a1a1')+'" stroke-dasharray="5 4"><title>'+l.kind+' '+l.price+'</title></path>');
 c.bars.forEach((b,i)=>{const col=b.close>=b.open?'#ef6666':'#32b989';out.push('<g><title>'+esc(time(b.ts)+' O '+b.open+' H '+b.high+' L '+b.low+' C '+b.close)+'</title><line x1="'+x(i)+'" x2="'+x(i)+'" y1="'+y(b.high)+'" y2="'+y(b.low)+'" stroke="'+col+'"/><rect x="'+(x(i)-bw/2)+'" y="'+y(Math.max(b.open,b.close))+'" width="'+bw+'" height="'+Math.max(1,Math.abs(y(b.open)-y(b.close)))+'" fill="'+col+'"/></g>');});
 out.push('<polyline points="'+c.bars.map((b,i)=>x(i)+','+y(b.ema)).join(' ')+'" stroke="#f8c36b" stroke-width="2" fill="none"/>');
 for(const i of [0,Math.floor((c.bars.length-1)/2),c.bars.length-1])out.push('<text x="'+x(i)+'" y="426" font-size="10" text-anchor="'+(i===0?'start':i===c.bars.length-1?'end':'middle')+'">'+esc(time(c.bars[i].ts))+'</text>');
 return out.join('')+'</g></svg>';
}
export function writeCharts(root,input,r,env=process.env){
 const cfg=chartConfig(root,env),records=r.periods.map(p=>({period:p.period,status:cfg.status==='ENABLED'?'NOT_RENDERED':cfg.status}));
 if(cfg.status!=='ENABLED')return {status:cfg.status,records,publicExport:false};
 const panels=[];
 for(let i=0;i<r.periods.length;i++){
  const p=r.periods[i];try{const c=prepareChart(input,p);
   panels.push('<section>'+renderChart(c)+'<p>'+esc('收盘 '+c.close+'；EMA20 '+c.ema20+'；ATR14 '+c.atr14+'；结构 '+c.structure.high+'/'+c.structure.low+'；支撑压力候选 '+c.levels.map(l=>l.kind+' '+l.price).join('、'))+'</p><p>'+esc(c.events.map(e=>time(e.observedTs)+' '+label(names,e.type)+' '+label(statuses,e.status)).join('；'))+'</p></section>');
   records[i].status='PREPARED';records[i].count=c.bars.length;
  }catch{records[i].status='BLOCKED_CHART_GATE';}
 }
 if(!panels.length)return {status:'NO_ELIGIBLE_CHARTS',records,publicExport:false};
 try{
  const recheck=chartConfig(root,env);if(recheck.status!=='ENABLED'||recheck.dir!==cfg.dir)throw Error();
  const file=path.join(cfg.dir,input.symbol+'-'+randomBytes(12).toString('hex')+'.html');
  const html='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;; style-src &apos;unsafe-inline&apos;"><title>'+esc(input.symbol)+'</title><style>body{background:#101722;color:#dbe5ef;font:14px system-ui;margin:12px}svg{width:100%;height:auto}pre{white-space:pre-wrap}section{margin:16px 0}</style><h1>V5.1 私人研究图表</h1><p>历史行情，禁止未经授权传播；正式信号关闭。</p>'+panels.join('')+'<pre>'+esc(reportZh(r))+'</pre></html>';
  fs.writeFileSync(file,html,{flag:'wx',mode:0o600});
  return {status:'PRIVATE_LOCAL_WRITTEN',records:records.map(p=>p.status==='PREPARED'?{...p,status:'PRIVATE_LOCAL_WRITTEN'}:p),publicExport:false};
 }catch{return {status:'PRIVATE_WRITE_BLOCKED',records:records.map(p=>p.status==='PREPARED'?{...p,status:'PRIVATE_WRITE_BLOCKED'}:p),publicExport:false};}
}
export function compareHybrid(input){
 const r=wide(input),root=path.dirname(fileURLToPath(import.meta.url));
 return {...r,reportZh:reportZh(r),chartPolicy:writeCharts(root,input,r),formalSignalsEnabled:false,eligibleForPromotion:false};
}
