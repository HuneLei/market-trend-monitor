// Equity V1.2: public Sina candidate and conservative N-source gate.
// No eval/JSONP, no synthetic price repairs, no raw historical series logging.
import {requestEquityJson} from './equity-transport.mjs';
const PERIODS=new Set([5,15,30,60,'D']);
const isPrice=x=>(typeof x==='number'||(typeof x==='string'&&/^\d+(?:\.\d+)?$/.test(x)))&&Number.isFinite(Number(x))&&Number(x)>0;
export function sinaUrl(symbol,period){
 if(!/^(SH|SZ)\d{6}$/.test(symbol)||!PERIODS.has(period))throw Error('SINA_QUERY_INVALID');
 const params=new URLSearchParams({symbol:symbol.toLowerCase(),scale:String(period==='D'?240:period),ma:'no',datalen:'320'});
 return 'https://quotes.sina.cn/cn/api/json_v2.php/CN_MarketDataService.getKLineData?'+params;
}
export function decodeSina(payload,period){
 if(!PERIODS.has(period)||!Array.isArray(payload)||!payload.length||payload.length>320)throw Error('SINA_NO_VALID_ARRAY');
 return payload.map(row=>{
  if(!row||typeof row!=='object'||Array.isArray(row)||typeof row.day!=='string'||!['open','high','low','close'].every(k=>isPrice(row[k])))throw Error('SINA_INVALID_BAR');
  // Do not shift timestamps or guess candle labels. Shared validator checks sessions.
  const stamp=period==='D'&&/^\d{4}-\d{2}-\d{2}$/.test(row.day)?row.day:row.day;
  return [stamp,row.open,row.high,row.low,row.close];
 });
}
export async function fetchSina(symbol,period){
 const r=await requestEquityJson([sinaUrl(symbol,period)]);
 try{return {raw:decodeSina(r.json,period),transport:r.transport,meta:{identityMode:'REQUEST_SCOPED_NO_ECHO',adjustmentMode:'PROVIDER_KLINE_UNADJUSTED_CANDIDATE'}};}
 catch(e){throw Object.assign(e,{transport:r.transport,stage:'DECODE'});}
}
const passes=c=>c.latestMatch===true&&c.overlap>=20&&c.matchRate>=.95;
export function chooseEquitySources(sources,compare){
 const good=sources.filter(x=>x.status==='OK'),first=good[0],pairComparisons=[];
 if(!first)return {status:'BLOCKED',reason:'NO_VALID_SOURCE',pairComparisons};
 if(good.some(x=>!['TENCENT','EASTMONEY','SINA'].includes(x.provider))||new Set(good.map(x=>x.provider)).size!==good.length)return {status:'BLOCKED',reason:'INVALID_PROVIDER_SET',pairComparisons};
 if(good.length===1){
  if(first.provider==='SINA')return {status:'BLOCKED',reason:'SINA_IDENTITY_UNCORROBORATED',pairComparisons};
  return {status:'PROVISIONAL',grade:'SINGLE_SOURCE',selected:first,pairComparisons};
 }
 for(let i=0;i<good.length;i++)for(let j=i+1;j<good.length;j++){
  const c=compare(good[i].rows,good[j].rows);
  pairComparisons.push({...c,providers:[good[i].provider,good[j].provider],passed:passes(c)});
 }
 // Every available valid provider pair must meet the unchanged V1.1 threshold.
 // Do not remove an outvoted source, average prices, or select bars opportunistically.
 const comparison=[...pairComparisons].sort((a,b)=>Number(a.passed)-Number(b.passed)||Number(a.latestMatch)-Number(b.latestMatch)||(a.matchRate??-1)-(b.matchRate??-1)||a.overlap-b.overlap)[0];
 if(pairComparisons.some(c=>!c.passed))return {status:'BLOCKED',reason:'SOURCE_CONFLICT_OR_INSUFFICIENT_OVERLAP',comparison,pairComparisons};
 return {status:'PROVISIONAL',grade:good.length===3?'TRIPLE_SOURCE_CORROBORATED':'DUAL_SOURCE_CORROBORATED',selected:first,comparison,pairComparisons};
}
