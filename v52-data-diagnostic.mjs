// V5.2 stage 1: read-only evidence projection, no release decisions.
import {buildShadowEntry} from './v51-shadow-audit.mjs';
export const SYMBOLS=['I2705','CF2705'];
export const PERIODS=[5,15,30,60];
const statuses=new Set(['OK','FAILED','PROVISIONAL','SOURCE_CONFLICT','SUSPECT_AGGREGATION','SUSPECT_COMPLETENESS','SUSPECT_CALENDAR','CANDIDATE','UNAVAILABLE','QUARANTINED','SCALE_ANOMALY','DISABLED','CHECKED','MATCH','MISMATCH','INCOMPLETE','OUTSIDE_COVERAGE','NO_COMPLETE_WINDOWS']);
const enums=new Set(['C_TQ_PRIMARY','C_ONE_TICK_DIFFERENCE','B_CORROBORATED_PROVISIONAL','D_PRIMARY_FAILED','D_SOURCE_CONFLICT','D_AGGREGATION_CONFLICT','D_SECONDARY_SCALE','D_QUARANTINED','D_CALENDAR_SUSPECT','C_UNVERIFIED','LATEST_CLOSE_MATCH','ONE_TICK_RESEARCH_ONLY','MATERIAL_OR_UNKNOWN_DIFFERENCE','SECONDARY_NOT_COMPARABLE','LATEST_AGGREGATION_CONFLICT','LATEST_AGGREGATION_MATCH','HISTORICAL_AGGREGATION_DIFFERENCE','AGGREGATION_UNVERIFIED','COMPLETE','COLLECTOR_FAILED','START','AUTH','CONTRACT','CALENDAR','DATA']);
const codes=new Set(['OHLC_INVALID','HISTORY_SEQUENCE_INVALID','FUTURE_TIMESTAMP','CALENDAR_EMPTY','INSUFFICIENT_SNAPSHOT_HISTORY','SESSION_BUCKET_MISMATCH','OVERLAPPING_BAR','INSUFFICIENT_CLOSED_HISTORY','RECENT_COMPLETENESS_UNVERIFIED','TQ_PERIOD_UNAVAILABLE','TQ_INSUFFICIENT_HISTORY','TQ_ROW_VALIDATION_FAILED','TQ_COLLECTION_INCOMPLETE','MISSING_SECRETS','CONTRACT_NOT_UNIQUE_OR_NOT_LISTED','SELF_TEST_FAILED','TIMEOUT','COLLECTOR_EXIT','SYMBOL_MISMATCH','INVALID_COLLECTOR_RESULT','NO_ELIGIBLE_ROWS','ValueError','TypeError','KeyError','TimeoutError','ConnectionError','RuntimeError','OSError','AttributeError','IndexError','TqTimeoutError','SESSION_FORMAT','SESSION_ORDER']);
const enumVal=v=>enums.has(v)||statuses.has(v)?v:null;
const n=v=>Number.isSafeInteger(v)&&v>=0?v:null;
const time=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(v)?v:null;
const bool=v=>typeof v==='boolean'?v:null;
export function errorCode(v){
 if(v==null)return null;
 if(codes.has(v))return v;
 if(typeof v==='string'&&/^HTTP [1-5]\d\d$/.test(v))return 'HTTP_'+v.slice(5);
 if(typeof v==='string'&&v.startsWith('Invalid candles:'))return 'SECONDARY_INVALID_CANDLES';
 if(typeof v==='string'&&v.startsWith('Conflicting duplicate candle'))return 'SECONDARY_DUPLICATE_CONFLICT';
 if(v==='Unexpected data schema')return 'SECONDARY_SCHEMA';
 if(v==='Future quarantine outside bounds')return 'SECONDARY_FUTURE_QUARANTINE';
 if(v==='fetch failed')return 'NETWORK_ERROR';
 return 'UNCLASSIFIED_ERROR';
}
export function tickBand(a,b,tick){
 if(![a,b,tick].every(Number.isFinite)||tick<=0)return 'UNKNOWN';
 const d=Math.abs(a-b)/tick;
 return d<1e-6?'EXACT':d<=1.000001?'WITHIN_ONE_TICK':'ABOVE_ONE_TICK';
}
const fields=['open','high','low','close'];
function gridCount(rows,tick){
 if(!Array.isArray(rows)||!Number.isFinite(tick)||tick<=0)return null;
 let fieldsChecked=0,offGrid=0;
 for(const r of rows)for(const k of fields){const v=r[k];if(!Number.isFinite(v))continue;fieldsChecked++;if(Math.abs(v/tick-Math.round(v/tick))>1e-5)offGrid++;}
 return {fieldsChecked,offGrid};
}
function aggregation(a){return {status:enumVal(a?.status),latest:enumVal(a?.latest),comparable:n(a?.comparable),matched:n(a?.matched),mismatch:n(a?.mismatch),incomplete:n(a?.incomplete)};}
function offsets(d,p){return (d?.offsets??[]).filter(x=>[0,-p,p,-2*p,2*p,-60,60].includes(x.offsetMinutes)).map(x=>({offsetMinutes:x.offsetMinutes,overlap:n(x.overlap),exact:n(x.exact),fieldMatches:Object.fromEntries(fields.map(k=>[k,n(x.fieldMatches?.[k])]))}));}
export function project({symbol,query,results,reliability,tq,provider,asOf}){
 if(!SYMBOLS.includes(symbol)||provider!=='TQSDK'||JSON.stringify(query.periods)!==JSON.stringify(PERIODS)||results.length!==4||reliability.length!==4||!PERIODS.every(p=>results.filter(r=>r.period===p).length===1&&reliability.filter(r=>r.period===p).length===1))throw Error('DIAGNOSTIC_IDENTITY_GATE');
 const tick=tq?.contract?.tick;
 const periods=PERIODS.map(p=>{
  const r=results.find(x=>x.period===p),q=reliability.find(x=>x.period===p),data=tq?.periods?.find(x=>x.period===p),m=q.providerPeriod??{},d=q.diagnostic,c=q.cross;
  return {period:p,status:enumVal(r.status),grade:enumVal(q.grade),sourceReason:enumVal(q.sourceCheck?.reason),primaryError:errorCode(q.primaryError),collector:{status:enumVal(data?.status),error:errorCode(data?.error),count:n(data?.count),excluded:n(data?.excluded),missing:n(data?.missingCount),recentMissing:n(data?.recentMissingCount),unexpected:n(data?.unexpectedCount),lastStart:time(data?.lastStart),lastEnd:time(data?.lastEnd),latestExpectedEnd:time(data?.latestExpectedEnd),lastProviderIncluded:bool(data?.lastProviderIncluded),grid:gridCount(data?.rows,tick)},aggregation:aggregation(data?.aggregation??m.aggregation),secondary:{status:enumVal(q.secondary?.status),error:errorCode(q.secondary?.error),quarantined:n(q.secondary?.quarantined?.length),identity:'REQUEST_SCOPED_NOT_INDEPENDENTLY_ECHOED',overlap:n(c?.overlap),matched:n(c?.matched),closeMatched:n(c?.closeMatched),latestSameTime:bool(c?.latestSameTime),latestCloseMatch:bool(c?.latestCloseMatch),latestPrimaryTime:time(d?.latest?.primary?.time),latestSecondaryTime:time(d?.latest?.secondary?.time),latestFieldBands:Object.fromEntries(fields.map(k=>[k,tickBand(d?.latest?.primary?.[k],d?.latest?.secondary?.[k],tick)])),scaleAnomalyCount:n(d?.scaleAnomalyCount),offsets:offsets(d,p),shiftCandidate:[-p,p,-2*p,2*p,-60,60].includes(d?.shiftCandidate)?d.shiftCandidate:null}};
 });
 return {version:'V5.2-stage1-diagnostic',symbol,asOf,collectorStage:enumVal(tq?.stage),collectorError:errorCode(tq?.error),contractVerified:!!tq?.contract&&typeof tq.contract.code==='string'&&/^(DCE\.i2705|CZCE\.CF705)$/i.test(tq.contract.code),tickMetadataValid:Number.isFinite(tick)&&tick>0,minuteValidation:{status:enumVal(tq?.minuteValidation?.status),error:errorCode(tq?.minuteValidation?.error),count:n(tq?.minuteValidation?.count)},periods,formalSignalsEnabled:false,eligibleForPromotion:false,independentExchangeVerified:false,rawHistoryExport:false,mode:'DIAGNOSTIC_ONLY'};
}
export function buildDiagnosticEntry(source){
 const entry=buildShadowEntry(source);
 const old="import {compareHybrid} from './price-action-v51-shadow.mjs';";
 const call="compareHybrid({symbol,query,results,reliability,history,spec:providerSpec,contextV4,opportunity,provider,asOf:new Date(NOW).toISOString()})";
 if(entry.split(old).length!==2||entry.split(call).length!==2)throw Error('DIAGNOSTIC_ANCHOR_MISMATCH');
 return entry.replace(old,"import {project} from './v52-data-diagnostic.mjs';").replace(call,"project({symbol,query,results,reliability,tq,provider,asOf:new Date(NOW).toISOString()})");
}
