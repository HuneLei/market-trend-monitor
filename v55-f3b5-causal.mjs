import {causalSeries} from './price-action-v51-shadow.mjs';
import {inspectCausality} from './price-action-v51-wide.mjs';
import {alignClosed} from './price-action-v45.mjs';
import {consumeOffline,issueOffline} from './v55-f3b5-admission.mjs';
import {CODE,LIMITS,LOCK,check} from './v55-f3b5-contract.mjs';
export function runOffline(profile){
 try{
  const {rows,evidence}=consumeOffline(issueOffline(profile)),periods={},traces={};
  for(const p of [15,60]){
   // Original functions receive closed rows only; no scoring or planning.
   const t=causalSeries(rows[p],p,CODE,.01),a=inspectCausality(rows[p],p,CODE,.01);
   check(a.passed&&t.length===rows[p].length-99,'CAUSAL');
   traces[p]=t;periods[p]={count:rows[p].length,comparable:evidence[p],snapshots:t.length,compared:a.comparedSnapshots};
  }
  let aligned=0,unavailable=0;
  for(const b of rows[15].slice(99)){
   const eligible=rows[60].filter(h=>h.visibleAt<=b.visibleAt&&h.ts<=b.ts);
   if(eligible.length<100){unavailable++;continue;}
   const h=alignClosed(b,eligible,LIMITS.alignment);
   if(!h){unavailable++;continue;}
   check(h.ts<=b.ts&&h.visibleAt<=b.visibleAt,'FUTURE_ALIGNMENT');aligned++;
  }
  check(aligned>0,'ALIGNMENT');
  // Current latest context must satisfy full warmup and alignment.
  const b=rows[15].at(-1),higher=rows[60].filter(h=>h.visibleAt<=b.visibleAt&&h.ts<=b.ts);
  check(higher.length>=400&&alignClosed(b,higher,LIMITS.alignment),'LATEST_ALIGNMENT');
  return {status:'B5_OFFLINE_PASS',periods,aligned,unavailable,...LOCK};
 }catch{return {status:'BLOCKED',reason:'OFFLINE_GATE',...LOCK};}
}
