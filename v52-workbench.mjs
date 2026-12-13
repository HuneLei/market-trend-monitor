// Stage 5: local presentation, no data collection, no remote actions, no storage.
import {projectPublic,reportZh} from './v52-report.mjs';
export function createWorkbench(project=projectPublic){
 let previous=null,model=null,md=null,computations=0;
 return {load(input){
  // Always project again: caller may mutate the same object. Deduplicate only safe projected content.
  const next=project(input),key=JSON.stringify(next);
  if(key!==previous){model=next;md=reportZh(next);previous=key;computations++;}
  return {model:structuredClone(model),markdown:md,computations};
 },clear(){previous=null;model=null;md=null;},stats(){return {renderComputations:computations,marketRequests:0,formalSignalsEnabled:false};}};
}
export function queryText(symbol,periods){
 const s=String(symbol??'').trim().toUpperCase();
 if(!/^[A-Z]{1,3}\d{4}$/.test(s)||!Array.isArray(periods)||!periods.length||new Set(periods).size!==periods.length||!periods.every(p=>[5,15,30,60].includes(p)))throw Error('INVALID_QUERY');
 return '分析 '+s+' '+[...periods].sort((a,b)=>a-b).map(p=>p+'M').join(' ');
}
export function rollbackChoice(mode){if(!['HYBRID','V41_ONLY'].includes(mode))throw Error('INVALID_ROLLBACK_MODE');return {requestedMode:mode,applied:false,note:'仅生成手动查询选择，未修改仓库或运行入口'};}
export function latency(samples){if(!Array.isArray(samples)||!samples.length||!samples.every(x=>Number.isFinite(x)&&x>=0))throw Error('INVALID_LATENCY');const s=[...samples].sort((a,b)=>a-b);return {n:s.length,p50Ms:s[Math.ceil(s.length*.5)-1],p95Ms:s[Math.ceil(s.length*.95)-1],maxMs:s.at(-1),scope:'OFFLINE_REPORT_PROJECTION_ONLY'};}
