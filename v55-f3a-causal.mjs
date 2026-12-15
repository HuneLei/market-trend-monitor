// No opportunity scorer or plan invocation. Static original imports.
import {causalSeries} from './price-action-v51-shadow.mjs';
import {inspectCausality} from './price-action-v51-wide.mjs';
import {alignClosed} from './price-action-v45.mjs';
import {admitSynthetic} from './v55-f3a-admission.mjs';
import {fixture,exact,require,CODE,LIMITS,LOCK,deny} from './v55-f3a-safety.mjs';
export function runOffline(request){
 try{
  require(exact(request,['profile'])&&['BULL','BEAR','RANGE'].includes(request.profile),'SYNTHETIC_SCOPE');
  const {rows,evidence}=admitSynthetic(fixture(request.profile));
  const stats={};
  const traces={};
  for(const p of [15,60]){
   const trace=causalSeries(rows[p],p,CODE,.01);
   const audit=inspectCausality(rows[p],p,CODE,.01);
   require(audit.passed&&trace.length===rows[p].length-99,'CAUSAL_GATE');
   traces[p]=trace;
   stats[p]={count:evidence[p].count,comparable:evidence[p].aggregation.comparable,snapshots:trace.length,compared:audit.comparedSnapshots,prefixPass:audit.prefixPass,chronological:audit.chronological,duplicateConfirmations:audit.duplicateConfirmations};
  }
  require(alignClosed(traces[15].at(-1),traces[60],LIMITS.alignmentMs)!==null,'ALIGNMENT');
  return {status:'F3A_SYNTHETIC_PASS',periods:stats,...LOCK};
 }catch{return deny('OFFLINE_INPUT_OR_GATE');}
}
export function realEntry(){return deny('REAL_ENTRY_NOT_IMPLEMENTED');}
