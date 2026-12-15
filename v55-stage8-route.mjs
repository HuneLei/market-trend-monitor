// Read-only planning contract, no provider, credentials, writes or order API.
import {route as existingRoute} from './v52-chatgpt-bridge.mjs';
const F=Object.freeze({realHistoryEnabled:false,realPlanEnabled:false,realChartEnabled:false,formalSignalsEnabled:false,eligibleForPromotion:false,publicHistoryExport:false,publicChartExport:false,marketRequests:0,dailyEntryChanged:false});
const profiles=['RETEST_WITH_HISTORICAL_HEADROOM','SECOND_ATTEMPT_WITH_HISTORICAL_HEADROOM','RETEST_NEAR_OBSTACLE_CONTROL','RETEST_POST_CONFIRMATION_ADVERSE_CONTROL'];
export function plan(request={}){
 if(!request||typeof request!=='object'||Array.isArray(request))throw Error('REQUEST_GATE');
 const allowed=new Set(['mode','market','symbol','periods','analysis','profile','direction','cost','end']);
 if(Object.keys(request).some(k=>!allowed.has(k)))throw Error('UNKNOWN_FIELD');
 const mode=request.mode??'V52';
 if(mode==='V55_RESEARCH'){
  if(request.symbol!==undefined||request.market!==undefined||request.periods!==undefined||request.analysis!==undefined)throw Error('RESEARCH_REAL_INPUT_BLOCKED');
  const profile=request.profile??profiles[0],direction=request.direction??1,cost=request.cost??'BASE_ASSUMPTION',end=request.end??2013;
  if(!profiles.includes(profile)||![1,-1].includes(direction)||!['BASE_ASSUMPTION','STRESS_ASSUMPTION'].includes(cost)||!Number.isInteger(end)||end<1940||end>2040)throw Error('SYNTHETIC_VIEW_GATE');
  return {...F,mode,display:'SYNTHETIC_REPLAY_ONLY',scenario:'ASYMMETRIC:'+profile+':'+direction,cost,end,queryFile:null,query:null,bridge:false,requiresExistingWorkflow:false,maySubmit:false,sourceRun:49430996389,sourceArtifact:16828059887,researchStatus:'INSUFFICIENT',freshHoldout:'NOT_STARTED'};
 }
 if(!['V52','V51','V41'].includes(mode)||['profile','direction','cost','end'].some(k=>request[k]!==undefined))throw Error('LEGACY_MODE_GATE');
 const r=existingRoute({...request,mode});
 // Existing I/CF hold stays effective in all display modes. A mixed request
 // only plans unheld periods; never auto-submit or auto-retry a failed projection.
 const q=r.query?{...r.query,periods:r.query.periods.filter(p=>!r.holdPeriods.includes(p))}:null;
 return {...r,...F,mode,query:q,requiresExistingWorkflow:!!q,maySubmit:false,reason:r.reason??null,automaticFallback:false,forcedV41Policy:'EXISTING_RUNTIME_OVERRIDE_WINS',researchStatus:'INSUFFICIENT',freshHoldout:'NOT_STARTED'};
}
