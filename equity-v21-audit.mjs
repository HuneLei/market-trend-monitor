// Fixed small cohort; existing endpoints and transport bounds only; no raw data output.
import {parseEquityQuery,decodeTencent,decodeEastmoney,validateRows,chooseSources} from './equity-analyze.mjs';
import {fetchSina} from './equity-sina.mjs';
import {requestEquityJson} from './equity-transport.mjs';
import {diagnosePair,diagnoseAggregation} from './equity-v21-diagnose.mjs';
const symbols=['SH601179','SZ002155','SH000001','SZ399001'];
const periods=[5,15,30,60,'D'];
const symbol=process.env.AUDIT_SYMBOL;
if(process.env.GITHUB_ACTIONS!=='true'||process.env.CI!=='true'||!symbols.includes(symbol))throw Error('INVALID_AUDIT_CONTEXT');
parseEquityQuery({symbol,periods});
const now=Date.now(),series=new Map(),results=[];
async function collect(provider,p){
 let transport;
 try{
  let raw;
  if(provider==='SINA'){const r=await fetchSina(symbol,p);raw=r.raw;transport=r.transport;}
  else if(provider==='TENCENT'){
   const s=symbol.toLowerCase(),param=p==='D'?s+',day,,,320,':s+',m'+p+',,320';
   const route=p==='D'?'/appstock/app/fqkline/get':'/appstock/app/kline/mkline';
   const r=await requestEquityJson(['https://ifzq.gtimg.cn','https://web.ifzq.gtimg.cn'].map(host=>host+route+'?param='+encodeURIComponent(param)));transport=r.transport;raw=decodeTencent(r.json,symbol,p);
  }else{
   const params=new URLSearchParams({secid:(symbol.startsWith('SH')?'1.':'0.')+symbol.slice(2),klt:String(p==='D'?101:p),fqt:'0',lmt:'320',end:'20500101',fields1:'f1,f2,f3,f4,f5,f6',fields2:'f51,f52,f53,f54,f55'});
   const r=await requestEquityJson(['https://push2his.eastmoney.com/api/qt/stock/kline/get?'+params]);transport=r.transport;raw=decodeEastmoney(r.json,symbol);
  }
  return {provider,status:'OK',transport,...validateRows(raw,p,now)};
 }catch(e){return {provider,status:'FAILED',error:/^[A-Z0-9_]{1,80}$/.test(e.message)?e.message:'UNCLASSIFIED_ERROR',transport:e.transport??transport??null};}
}
for(const p of periods){
 const sources=await Promise.all(['TENCENT','EASTMONEY','SINA'].map(s=>collect(s,p)));
 series.set(p,sources);
 const gate=chooseSources(sources),good=sources.filter(s=>s.status==='OK'),pairs=[],aggregation=[];
 for(let i=0;i<good.length;i++)for(let j=i+1;j<good.length;j++)pairs.push({providers:[good[i].provider,good[j].provider],...diagnosePair(good[i].rows,good[j].rows,p)});
 if(p!==5)for(const a of series.get(5).filter(s=>s.status==='OK'))for(const b of good)aggregation.push({from:a.provider,to:b.provider,...diagnoseAggregation(a.rows,b.rows,p,now)});
 results.push({period:p,sourceGate:{status:gate.status,grade:gate.grade??null,reason:gate.reason??null,pairs:gate.pairComparisons},providers:sources.map(s=>({provider:s.provider,status:s.status,error:s.error??null,count:s.rows?.length??0,elapsedMs:s.transport?.elapsedMs??null,attempts:s.transport?.attempts?.length??0})),pairs,aggregation});
}
const out={version:'equity-2.1-shadow-diagnostic',symbol,asOf:new Date(now).toISOString(),results,formalSignalsEnabled:false,sourceGateUnchanged:true,productionPromotion:false,rawHistoryExport:false,calendarVerified:false};
console.log('EQUITY_V21_BEGIN');console.log(JSON.stringify(out));console.log('EQUITY_V21_END');
