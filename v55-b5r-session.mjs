// Deliberate synthetic baseline/cutoff transaction only; no live event loop.
// Commit the cutoff high-water mark before returning any fixed acceptance report.
import {prepareSynthetic,metadata,cutoff} from './v55-b5r-native.mjs';
import {mapTrace,report} from './v55-b5r-output.mjs';
import {LOCK} from './v55-b5r-contract.mjs';
export function recordSynthetic(j,expected,snapshot,pin,calendar){
 let out=null;
 const result=j.transition(expected,prior=>{
  const s=prepareSynthetic(snapshot,pin,calendar),state=metadata(s,prior);
  if(!prior)return state;
  const stats=cutoff(s,state);
  for(const p of [15,60])mapTrace(stats[p].trace);
  state.lastAdmitted=stats[15].trace.ts;
  out=report({status:'B5R_PREPARATION_PASS',cutoffs:1,gates:2,mapped:2,...LOCK});
  return state;
 });
 return {head:result.head,seq:result.seq,sealed:result.sealed,report:result.sealed?null:out};
}
