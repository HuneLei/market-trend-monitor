import assert from 'node:assert/strict';
import {inspectDecodedRows,strictDecodedRows,precisionEvidence,transportEvidence} from './equity-v21-precision.mjs';
import {chooseSources} from './equity-analyze.mjs';
let n=0;const eq=(a,b)=>{assert.deepEqual(a,b);n++;};const throws=(fn,err)=>{assert.throws(fn,err);n++;};
const valid=[['2026-12-11 15:00','10.10','10.20','10.00',10.11]];
eq(strictDecodedRows(valid),valid);eq(inspectDecodedRows(valid).profiles,{'STRING:2':3,'NUMBER:2':1});
for(const value of [true,null,[],[10],{},' 10','1e1','Infinity',NaN,0,-1]){
 const bad=valid.map(r=>[...r]);bad[0][1]=value;
 throws(()=>strictDecodedRows(bad),/STRICT_INVALID_DECODED_ROW/);
}
throws(()=>strictDecodedRows([['t',1,2,1,1,5]]),/STRICT_INVALID_DECODED_ROW/);
const a=Array.from({length:24},(_,i)=>({ts:i+1,open:10.124+i,high:10.136+i,low:10.111+i,close:10.125+i}));
const b=a.map(r=>({...r,open:Math.round(r.open*100+1e-8)/100,high:Math.round(r.high*100+1e-8)/100,low:Math.round(r.low*100+1e-8)/100,close:Math.round(r.close*100+1e-8)/100}));
const before=JSON.stringify([a,b]),p=precisionEvidence(a,b),h=p.hypotheses.find(x=>x.digits===2&&x.mode==='ROUND'&&x.direction==='A_TO_B');
eq(p.overlap,24);eq(p.exact,0);eq(h.matched,24);eq(h.mismatchesExplained,24);eq(h.latestMatched,true);
eq(p.hypotheses.find(x=>x.digits===2&&x.mode==='TRUNCATE'&&x.direction==='A_TO_B').matched,0);
eq(chooseSources([{provider:'TENCENT',status:'OK',rows:a},{provider:'SINA',status:'OK',rows:b}]).status,'BLOCKED');
eq(JSON.stringify([a,b]),before);eq(p.officialPrecisionVerified,false);
eq(precisionEvidence(a,b.slice(0,-1)).hypotheses[0].latestMatched,null);
const tr=transportEvidence({elapsedMs:12,attempts:[{status:'FAILED',error:'NETWORK_ERROR',cause:'UND_ERR_SOCKET',elapsedMs:12,host:'private'}]});
eq(tr.attempts[0].cause,'UND_ERR_SOCKET');eq('host' in tr.attempts[0],false);
console.log('EQUITY_V21_PRECISION_TESTS '+n+'/'+n+' assertions passed');
