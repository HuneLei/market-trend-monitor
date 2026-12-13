// Independent mainland equity/index adapter. No futures execution or credentials.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {analyze} from './analyze.mjs';
import {requestEquityJson} from './equity-transport.mjs';
import {chooseEquitySources} from './equity-sina.mjs'; // historical pure comparator, never fetches
import {strictDecodedRows} from './equity-v21-precision.mjs';
import {aggregateFive,compareAggregate,calendarDiagnostic} from './equity-accuracy.mjs';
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
 strictDecodedRows(raw);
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
async function tencent(symbol,p,fetcher){
 const s=symbol.toLowerCase(),param=p==='D'?s+',day,,,320,':s+',m'+p+',,320';
 const route=p==='D'?'/appstock/app/fqkline/get':'/appstock/app/kline/mkline';
 const urls=['https://ifzq.gtimg.cn','https://web.ifzq.gtimg.cn'].map(host=>host+route+'?param='+encodeURIComponent(param));
 const r=await requestEquityJson(urls,{fetcher});
 try{return {raw:decodeTencent(r.json,symbol,p),transport:r.transport};}
 catch(e){throw Object.assign(e,{transport:r.transport,stage:'DECODE'});}
}
// Tencent-only runtime. Legacy comparators remain for offline historical regression only.
export function singleSourceGate(period,native,five,daily,now){
 if(native?.status!=='OK')return {status:'BLOCKED',reason:native?.error??'TENCENT_UNAVAILABLE'};
 const out={status:'PROVISIONAL',grade:period==='D'||period===5?'TENCENT_SINGLE_SOURCE_NATIVE':'TENCENT_SINGLE_SOURCE_AGGREGATED_CHECK',independentOHLC:false,sourceMode:'TENCENT_ONLY'};
 if(period==='D')return out;
 if(daily?.status!=='OK')return {...out,status:'BLOCKED',reason:'DAILY_INTRADAY_DATE_UNCONFIRMED'};
 const latest=day(native.rows.at(-1).ts),d=day(daily.rows.at(-1).ts),today=day(now);
 if(!(latest===today&&minute(now)<902)&&latest!==d)return {...out,status:'BLOCKED',reason:'DAILY_INTRADAY_DATE_UNCONFIRMED'};
 const calendar=calendarDiagnostic(native.rows,daily.rows,period,now);
 out.calendar=calendar;
 if(calendar.missingDailyDates||calendar.extraIntradayDates||calendar.latestSlotOK===false)return {...out,status:'BLOCKED',reason:'SAME_SOURCE_CALENDAR_OR_SLOT_CONFLICT'};
 if(period!==5){
  if(five?.status!=='OK')return {...out,status:'BLOCKED',reason:'TENCENT_5M_REQUIRED'};
  const agg=compareAggregate(aggregateFive(five.rows,period,now),native.rows,period);
  out.aggregation=agg;
  if(agg.status!=='DIAGNOSTIC_MATCH')return {...out,status:'BLOCKED',reason:'TENCENT_AGGREGATION_CONFLICT_OR_INSUFFICIENT_OVERLAP'};
 }
 return out;
}
export async function runEquity(input,{fetcher=globalThis.fetch,now=Date.now()}={}){
 const q=parseEquityQuery(input),results=[],series=new Map();
 const collectPeriods=[...new Set(['D',...(q.periods.some(p=>p!=='D')?[5]:[]),...q.periods])];
 for(const p of collectPeriods){
  let transport;
  try{
   const r=await tencent(q.symbol,p,fetcher);transport=r.transport;
   series.set(p,{provider:'TENCENT',status:'OK',transport,...validateRows(r.raw,p,now)});
  }catch(e){series.set(p,{provider:'TENCENT',status:'FAILED',stage:e.stage??(transport?'VALIDATE':'TRANSPORT'),error:/^[A-Z0-9_]+$/.test(e.message)?e.message:'UNCLASSIFIED_ERROR',transport:e.transport??transport??null});}
 }
 const daily=series.get('D'),five=series.get(5);
 // Native daily bars and intraday aggregates may differ in auction coverage. Explicit diagnostic only;
 // daily data never certified by a short 5M window, and no derived daily prices are substituted.
 const dailyAggregation=daily?.status==='OK'&&five?.status==='OK'?compareAggregate(aggregateFive(five.rows,'D',now),daily.rows,'D'):null;
 for(const p of q.periods){
  const native=series.get(p),gate=singleSourceGate(p,native,five,daily,now);
  const {rows,...diagnostic}=native??{};
  const diagnostics=[{...diagnostic,count:rows?.length??0,latest:rows?.at(-1)?.time??null}];
  const shared={period:p,source:'TENCENT',sourceGate:gate,diagnostics,formalSignalsEnabled:false,chartStatus:'BLOCKED_SINGLE_SOURCE',cache:{status:'DISABLED_SINGLE_SOURCE',usedForAnalysis:false}};
  if(gate.status!=='PROVISIONAL'){results.push({...shared,status:'BLOCKED',reason:gate.reason});continue;}
  try{
   const r=analyze(rows),{lastOHLC,zones,...derived}=r;
   results.push({...shared,status:'PROVISIONAL',grade:gate.grade,...derived,lastOHLC,marketState:marketState(rows,r),patternResearch:patternResearch(rows,r)});
  }catch(e){results.push({...shared,status:'BLOCKED',reason:'ANALYSIS_FAILED'});}
 }
 return {version:'equity-2.1-tencent-research',query:q,generatedAt:new Date(now).toISOString(),sourceMode:'TENCENT_ONLY',providers:['TENCENT'],collection:{plannedPeriods:collectPeriods,providerCalls:collectPeriods.length,successfulPeriods:[...series.values()].filter(x=>x.status==='OK').length,requestAttempts:[...series.values()].reduce((n,x)=>n+(x.transport?.attempts?.length??0),0)},results,dailyReference:{status:daily?.status==='OK'?'PROVISIONAL':'BLOCKED',lastTime:daily?.rows?.at(-1)?.time??null,aggregation:dailyAggregation,aggregationMode:'DIAGNOSTIC_ONLY_NO_OFFICIAL_AUCTION_VERIFICATION'},auxiliary5M:{status:five?.status??'NOT_REQUESTED',count:five?.rows?.length??0},chartPolicy:{status:'DISABLED_SINGLE_SOURCE',publicExport:false},cachePolicy:{status:'DISABLED_SINGLE_SOURCE',usedForAnalysis:false},independentOHLC:false,calendarVerified:false,productionEligible:false,formalSignalsEnabled:false,limitations:['Tencent only; no independent cross-source price certification. Previous multi-source NO_GO is unchanged.','Native unadjusted candidate data; corporate actions, calendar and auction rules not independently verified.','5M and D native checks are not independent accuracy tests; higher intraday periods require same-source aggregation >=95%, >=20 overlaps, exact latest OHLC. Daily versus 5M is a diagnostic only because auction coverage and short overlap are unverified.','No raw historical export, charts or cache; data licence remains unconfirmed.','No formal signals, orders, or equity backtest.']};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 await import('./test-equity-transport.mjs');
 await import('./test-equity-cache.mjs');
 await import('./test-equity-chart.mjs');
 (await import('./test-equity-sina.mjs')).runSinaTests({compareOHLC,validateRows,sessionEnds});
 const input=process.env.EQUITY_QUERY_TEXT?.trim()||process.argv.slice(2).join(' ')||JSON.parse(fs.readFileSync('equity-query.json','utf8'));
 const r=await runEquity(input);
 fs.mkdirSync('equity-reports',{recursive:true});fs.writeFileSync('equity-reports/report.json',JSON.stringify(r,null,2));
 const md=['# '+r.query.symbol+' 股票/指数研究报告','','腾讯单源研究；未经独立行情认证；正式交易信号关闭。','| 周期 | 状态 | 来源 | 最新收盘时间 | 收盘 | EMA20 | 市场环境 |','|---|---|---|---|---:|---:|---|',...r.results.map(x=>'| '+[x.period,x.status,x.source??x.reason,x.lastTime??'—',x.lastOHLC?.close??'—',x.ema20??'—',x.marketState?.state??'—'].join(' | ')+' |'),'','## 限制',...r.limitations.map(x=>'- '+x)].join('\n');
 fs.writeFileSync('equity-reports/report.md',md);if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,md);
 console.log('EQUITY_REPORT_BEGIN');console.log(JSON.stringify(r));console.log('EQUITY_REPORT_END');
 if(r.results.some(x=>x.status!=='PROVISIONAL'))process.exitCode=1;
}
