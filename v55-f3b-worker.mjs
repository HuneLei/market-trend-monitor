import {causalSeries} from './price-action-v51-shadow.mjs';
import {inspectCausality} from './price-action-v51-wide.mjs';
import {syntheticToken,consume} from './v55-f3b-admission.mjs';
import {request,output,LOCK,check} from './v55-f3b-policy.mjs';
// Network global is denied before processing any request.
globalThis.fetch=()=>{throw Error('NETWORK_DENIED');};
Object.defineProperty(globalThis,'fetch',{writable:false,configurable:false});
try{
 let raw='';for await(const b of process.stdin){raw+=b;check(Buffer.byteLength(raw)<=128);}
 const {profile}=request(JSON.parse(raw)),{rows,evidence,code}=consume(syntheticToken(profile)),periods={};
 for(const p of [15,60]){
  const trace=causalSeries(rows[p],p,code,.01),a=inspectCausality(rows[p],p,code,.01);
  check(a.passed&&trace.length===rows[p].length-99);
  periods[p]={count:rows[p].length,comparable:evidence[p],snapshots:trace.length,compared:a.comparedSnapshots,prefixPass:a.prefixPass,chronological:a.chronological,duplicateConfirmations:a.duplicateConfirmations};
 }
 process.stdout.write(JSON.stringify(output({status:'F3B_SYNTHETIC_PASS',periods,...LOCK})));
}catch{process.exitCode=2;}
