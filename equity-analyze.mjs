// Independent mainland equity/index adapter. No futures execution or credentials.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {analyze} from './analyze.mjs';
import {requestEquityJson} from './equity-transport.mjs';
import {cacheConfig,archiveSnapshot} from './equity-cache.mjs';
import {chartConfig,writePrivateCharts} from './equity-chart.mjs';
import {fetchSina,chooseEquitySources} from './equity-sina.mjs';
import {aggregateFive,compareAggregate,fieldDiff,calendarDiagnostic} from './equity-accuracy.mjs';
import {marketState,patternResearch} from './price-action-v4.mjs';

export function parseEquityQuery(input){
 const t=typeof input==='string'?input.trim().toUpperCase().replace(/[，、,]/g,' ').replace(/\s+/g,' '):null;
 const m=t?.match(/^(?:(?:分析|ANALYZE) )?((?:SH|SZ)\d{6})(?: ((?:5M?|15M?|30M?|60M?|D|1D|日线)(?: (?:5M?|15M?|30M?|60M?|D|1D|日线))*))?$/);
 if(t!==null&&!m)throw Error('Use explicit SH/SZ six-digit symbol, e.g. SH000001 15M 60M D');
 const symbol=String(m?m[1]:input?.symbol??'').toUpperCase();
 const index=/^(SH000\d{3}|SZ399\d{3})$/.test(symbol);
 const stock=/^(SH(?:60[0135]|688|689)\d{3}|SZ(?:000|001|002|003|300|301)\d{3})$/.test(symbol);
 if(!index&&!stock)throw Error('UNSUPPORTED_EQUITY_SYMBOL');
 const raw=m?(m[2]?.split(' ')??['15','60','D']):(input.periods??[15,60,'D']);
 if(!Array.isArray(raw)||!raw.length)throw Error('INVALID_PERIODS');
 const periods=[...new Set(raw.map(x=>['D','1D','日线'].includes(String(x).toUpperCase())?'D':Number(String(x).toUpperCase().replace(/M$/,''))))];
 if(periods.some(x=>![5,15,30,60,'D'].includes(x)))throw Error('INVALID_PERIODS');
 periods.sort((a,b)=>(a==='D'?1440:a)-(b==='D'?1440:b));
 return {symbol,assetType:index?'INDEX':'A_SHARE',periods};
}
const local=ts=>new Date(ts+8*3600000).toISOString().slice(0,19).replace('T',' ');
const day=ts=>local(ts).slice(0,10);
function timestamp(s,p){
 s=String(s);
 if(/^\d{12}$/.test(s))s=s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6,8)+' '+s.slice(8,10)+':'+s.slice(10,12);
 if(p==='D'&&/^\d{4}-\d{2}-\d{2}$/.test(s))s+=' 15:00';
 if(!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(?::00)?$/.test(s))throw Error('INVALID_BAR_TIMESTAMP');
 const ts=Date.parse(s.replace(' ','T')+(s.length===16?':00':'')+'+08:00');
 if(!Number.isFinite(ts)||local(ts).slice(0,16)!==s.slice(0,16))throw Error('INVALID_BAR_TIMESTAMP');
 return ts;
}
export function sessionEnds(p){
 if(p==='D')return [900];
 return [[570,690],[780,900]].flatMap(([start,end])=>Array.from({length:(end-start)/p},(_,i)=>start+(i+1)*p));
}
const minute=ts=>{const d=new Date(ts+8*3600000);return d.getUTCHours()*60+d.getUTCMinutes();};
export function decodeTencent(payload,symbol,p){
 const key=symbol.toLowerCase(),block=payload?.data?.[key],rows=block?.[p==='D'?'day':'m'+p];
 if(payload?.code!==0||!Array.isArray(rows)||!rows.length)throw Error('TENCENT_NO_UNADJUSTED_DATA');
 return rows.map(r=>[r[0],r[1],r[3],r[4],r[2]]);
}
export function decodeEastmoney(payload,symbol){
 const d=payload?.data;
 if(payload?.rc!==0||d?.code!==symbol.slice(2)||Number(d.market)!==(symbol.startsWith('SH')?1:0)||!Array.isArray(d.klines)||!d.klines.length)throw Error('EASTMONEY_IDENTITY_OR_DATA');
 return d.klines.map(x=>{const r=x.split(',');return [r[0],r[1],r[3],r[4],r[2]];});
}
export function validateRows(raw,p,now){
 if(!Array.isArray(raw)||!raw.length)throw Error('NO_BARS');
 const slots=sessionEnds(p),rows=[];let prev=-Infinity,excluded=0;
 for(const a of raw){
  const ts=timestamp(a[0],p),[open,high,low,close]=a.slice(1,5).map(Number);
  if(ts<=prev)throw Error('DUPLICATE_OR_UNORDERED_BARS');prev=ts;
  if(![open,high,low,close].every(x=>Number.isFinite(x)&&x>0)||high<Math.max(open,close)||low>Math.min(open,close))throw Error('INVALID_OHLC');
  if(!slots.includes(minute(ts))||[0,6].includes(new Date(ts+8*3600000).getUTCDay()))throw Error('SESSION_LABEL_MISMATCH');
  const maxFuture=(p==='D'?330:p)*60000;
  if(ts>now+maxFuture||day(ts)>day(now))throw Error('FUTURE_BAR');
  if(ts+120000>now){excluded++;continue;}
  rows.push({ts,time:local(ts),open,high,low,close});
 }
 if(rows.length<100)throw Error('INSUFFICIENT_CLOSED_BARS');
 if(now-rows.at(-1).ts>4*86400000)throw Error('STALE_OR_SUSPENDED');
 if(p!=='D'){
  const groups=new Map();
  for(const b of rows){const d=day(b.ts);if(!groups.has(d))groups.set(d,[]);groups.get(d).push(minute(b.ts));}
  const days=[...groups];
  for(let i=0;i<days.length;i++){
   const [d,actual]=days[i],expected=slots.filter(x=>d!==day(now)||x*60000+120000<=minute(now)*60000);
   const want=i===0?expected.filter(x=>x>=actual[0]):expected;
   if(actual.join(',')!==want.join(','))throw Error('INTRADAY_MISSING_OR_WRONG_LABEL');
  }
 }
 return {rows,excluded};
}
export function compareOHLC(a,b){
 const map=new Map(b.map(x=>[x.ts,x]));let overlap=0,matched=0;
 for(const r of a){const s=map.get(r.ts);if(!s)continue;overlap++;if(['open','high','low','close'].every(k=>Math.abs(r[k]-s[k])<=0.00001))matched++;}
 const last=a.at(-1),other=b.at(-1);
 return {overlap,matched,matchRate:overlap?matched/overlap:null,latestSameTime:last.ts===other.ts,latestMatch:last.ts===other.ts&&['open','high','low','close'].every(k=>Math.abs(last[k]-other[k])<=.00001)};
}
export function chooseSources(sources){return chooseEquitySources(sources,compareOHLC);}
async function tencent(symbol,p){
 const s=symbol.toLowerCase(),param=p==='D'?s+',day,,,320,':s+',m'+p+',,320';
 const route=p==='D'?'/appstock/app/fqkline/get':'/appstock/app/kline/mkline';
 const urls=['https://ifzq.gtimg.cn','https://web.ifzq.gtimg.cn'].map(host=>host+route+'?param='+encodeURIComponent(param));
 const r=await requestEquityJson(urls);
 try{return {raw:decodeTencent(r.json,symbol,p),transport:r.transport};}
 catch(e){throw Object.assign(e,{transport:r.transport,stage:'DECODE'});}
}
async function eastmoney(symbol,p){
 const params=new URLSearchParams({secid:(symbol.startsWith('SH')?'1.':'0.')+symbol.slice(2),klt:String(p==='D'?101:p),fqt:'0',lmt:'320',end:'20500101',fields1:'f1,f2,f3,f4,f5,f6',fields2:'f51,f52,f53,f54,f55'});
 const r=await requestEquityJson(['https://push2his.eastmoney.com/api/qt/stock/kline/get?'+params]);
 try{return {raw:decodeEastmoney(r.json,symbol),transport:r.transport};}
 catch(e){throw Object.assign(e,{transport:r.transport,stage:'DECODE'});}
}
async function collect(provider,fn,symbol,p,now){
 let transport;
 try{const r=await fn(symbol,p);transport=r.transport;return {provider,status:'OK',transport,meta:r.meta,...validateRows(r.raw,p,now)};}
 catch(e){return {provider,status:'FAILED',stage:e.stage??(transport?'VALIDATE':'TRANSPORT'),error:/^[A-Z0-9_]+$/.test(e.message)?e.message:e.name,transport:e.transport??transport??null};}
}
export async function runEquity(input){
 const q=parseEquityQuery(input),now=Date.now(),results=[],series=new Map();
 const cache=cacheConfig(path.dirname(fileURLToPath(import.meta.url)));
 const collectPeriods=[...new Set(['D',...(q.periods.some(p=>[15,30,60].includes(p))?[5]:[]),...q.periods])];
 for(const p of collectPeriods){
  const sources=await Promise.all([collect('TENCENT',tencent,q.symbol,p,now),collect('EASTMONEY',eastmoney,q.symbol,p,now),collect('SINA',fetchSina,q.symbol,p,now)]);
  series.set(p,sources);
  const chosen=chooseSources(sources),legacy=chooseSources(sources.filter(x=>x.provider!=='SINA')),sourceGate={status:chosen.status,grade:chosen.grade,reason:chosen.reason,legacyStatus:legacy.status,legacyGrade:legacy.grade,legacyReason:legacy.reason,pairComparisons:chosen.pairComparisons},diagnostics=sources.map(({rows,...x})=>({...x,count:rows?.length??0,latest:rows?.at(-1)?.time??null}));
  if(chosen.status!=='PROVISIONAL'){results.push({period:p,status:'BLOCKED',reason:chosen.reason,comparison:chosen.comparison,sourceGate,diagnostics});continue;}
  try{
   const rows=chosen.selected.rows,r=analyze(rows);
   const {lastOHLC,zones,...derived}=r;
   results.push({period:p,status:'PROVISIONAL',source:chosen.selected.provider,grade:chosen.grade,comparison:chosen.comparison,sourceGate,diagnostics,...derived,lastOHLC,marketState:marketState(rows,r),patternResearch:patternResearch(rows,r)});
  }catch(e){results.push({period:p,status:'BLOCKED',reason:'ANALYSIS_FAILED',diagnostics});}
 }
 // V1.3 diagnostics only: retain the existing selection gate and never substitute aggregated bars.
 for(const r of results){
  const sources=series.get(r.period)??[],good=sources.filter(s=>s.status==='OK'),pairs=[],sameSource=[],calendar=[];
  for(let i=0;i<good.length;i++)for(let j=i+1;j<good.length;j++){
   pairs.push({providers:[good[i].provider,good[j].provider],...fieldDiff(good[i].rows,good[j].rows,r.period)});
  }
  for(const s of good){
   const low=series.get(5)?.find(x=>x.provider===s.provider&&x.status==='OK');
   if(low&&r.period!==5){
    const a=aggregateFive(low.rows,r.period,now);
    sameSource.push({provider:s.provider,...compareAggregate(a,s.rows,r.period),lowCount:low.rows.length,scope:'SAME_PROVIDER_ONLY'});
   }
   const d=series.get('D')?.find(x=>x.provider===s.provider&&x.status==='OK');
   if(d&&r.period!=='D')calendar.push({provider:s.provider,...calendarDiagnostic(s.rows,d.rows,r.period,now)});
  }
  r.accuracy={pairs,sameSource,calendar,mode:'SHADOW_DIAGNOSTIC_ONLY',sourceGateUnchanged:true};
 }
 const daily=results.find(x=>x.period==='D');
 for(const r of results.filter(x=>x.period!=='D'&&x.status==='PROVISIONAL')){
  const latest=r.lastTime.slice(0,10),today=day(now),d=daily?.lastTime?.slice(0,10);
  const expectedToday=latest===today&&minute(now)<902;
  if(daily?.status!=='PROVISIONAL'||(!expectedToday&&latest!==d)){
   r.status='BLOCKED';r.reason='DAILY_INTRADAY_DATE_UNCONFIRMED';
   // Do not expose derived analysis of blocked periods.
   for(const k of Object.keys(r))if(!['period','status','reason','diagnostics','source','grade','comparison','sourceGate','accuracy'].includes(k))delete r[k];
  }
 }
 // Local archival writes only after the final live analysis gate. Cached prices never enter analysis.
 for(const r of results.filter(x=>q.periods.includes(x.period))){
  const eligible=r.status==='PROVISIONAL'&&['DUAL_SOURCE_CORROBORATED','TRIPLE_SOURCE_CORROBORATED'].includes(r.grade);
  const archive=cache.status!=='ENABLED'?[]:eligible?(series.get(r.period)??[]).filter(x=>x.status==='OK').map(x=>({provider:x.provider,...archiveSnapshot(cache,{symbol:q.symbol,provider:x.provider,period:r.period},x.rows,now,r.grade)})):[];
  r.cache={status:cache.status!=='ENABLED'?cache.status:eligible?'ARCHIVE_CHECKED':'SKIPPED_DATA_GATE',archive,usedForAnalysis:false};
 }
 const chart=writePrivateCharts(chartConfig(path.dirname(fileURLToPath(import.meta.url))),{symbol:q.symbol,results:results.filter(x=>q.periods.includes(x.period)),series,now});
 for(const r of results.filter(x=>q.periods.includes(x.period)))r.chartStatus=chart.records.find(x=>x.period===r.period)?.status??'NOT_RENDERED';
 return {version:'equity-1.5-research',query:q,generatedAt:new Date(now).toISOString(),results:results.filter(x=>q.periods.includes(x.period)),dailyReference:{status:daily?.status??'BLOCKED',lastTime:daily?.lastTime??null},auxiliary5M:!q.periods.includes(5)?results.find(x=>x.period===5)?.diagnostics??null:null,chartPolicy:chart,cachePolicy:{status:cache.status,mode:'LOCAL_APPEND_ONLY_ARCHIVE',usedForAnalysis:false,networkRequestReduction:false},formalSignalsEnabled:false,limitations:['Historical chart export is local-only after explicit provider license confirmation; disabled in CI. No public historical series or chart export. Only dual/triple corroborated live periods eligible.','Local archive requires explicit permission and private directory; disabled in CI. No cache substitution, no reduced network fetch yet.','5M aggregation and field/calendar diagnostics do not override original source gate. Limited 5M history, incomplete buckets omitted; no official calendar or auction attribution.','Unadjusted prices only; corporate actions not independently verified.','Sina identity is request-scoped, not independently echoed; never accepted alone. All available valid source pairs must pass unchanged thresholds; no majority override.','Unofficial endpoints may fail or lag; no official calendar/suspension verification. Session checks do not certify omitted whole trading days.','Shared PA engine heuristics not validated for equities. No futures scoring, sizing, backtest or orders.']};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 await import('./test-equity-transport.mjs');
 await import('./test-equity-cache.mjs');
 await import('./test-equity-chart.mjs');
 (await import('./test-equity-sina.mjs')).runSinaTests({compareOHLC,validateRows,sessionEnds});
 const input=process.env.EQUITY_QUERY_TEXT?.trim()||process.argv.slice(2).join(' ')||JSON.parse(fs.readFileSync('equity-query.json','utf8'));
 const r=await runEquity(input);
 fs.mkdirSync('equity-reports',{recursive:true});fs.writeFileSync('equity-reports/report.json',JSON.stringify(r,null,2));
 const md=['# '+r.query.symbol+' 股票/指数研究报告','','不复权；正式交易信号关闭。','| 周期 | 状态 | 来源 | 最新收盘时间 | 收盘 | EMA20 | 市场环境 |','|---|---|---|---|---:|---:|---|',...r.results.map(x=>'| '+[x.period,x.status,x.source??x.reason,x.lastTime??'—',x.lastOHLC?.close??'—',x.ema20??'—',x.marketState?.state??'—'].join(' | ')+' |'),'','## 限制',...r.limitations.map(x=>'- '+x)].join('\n');
 fs.writeFileSync('equity-reports/report.md',md);if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,md);
 console.log('EQUITY_REPORT_BEGIN');console.log(JSON.stringify(r));console.log('EQUITY_REPORT_END');
 if(r.results.some(x=>x.status!=='PROVISIONAL'))process.exitCode=1;
}
