// V2.1 shadow-only: identify causes without altering the frozen source gate.
import {compareOHLC,sessionEnds} from './equity-analyze.mjs';
import {aggregateFive,fieldDiff} from './equity-accuracy.mjs';
const K=['open','high','low','close'], M=60000, EPS=1e-5;
const date=t=>new Date(t+8*3600000).toISOString().slice(0,10);
const minute=t=>{const d=new Date(t+8*3600000);return d.getUTCHours()*60+d.getUTCMinutes();};
const session=t=>minute(t)<=690?0:1;
const eq=(a,b)=>K.every(k=>Math.abs(a[k]-b[k])<=EPS);
const compact=c=>({overlap:c.overlap,matched:c.matched,matchRate:c.matchRate,latestMatch:c.latestMatch});
export function diagnosePair(a,b,p){
 const base=fieldDiff(a,b,p), map=new Map(b.map(x=>[x.ts,x])), ratios=[];
 let closeOnly=0,extremaOnly=0,withinCent=0,allFieldsDifferent=0;
 for(const x of a){
  const y=map.get(x.ts);if(!y)continue;
  const mask=K.filter(k=>Math.abs(x[k]-y[k])>EPS);
  closeOnly+=+(mask.length===1&&mask[0]==='close');
  extremaOnly+=+(mask.length>0&&mask.every(k=>k==='high'||k==='low'));
  withinCent+=+K.every(k=>Math.abs(x[k]-y[k])<=.01+EPS);
  allFieldsDifferent+=+(mask.length===4);
  ratios.push(y.close/x.close);
 }
 ratios.sort((x,y)=>x-y);
 const median=ratios.length?ratios[Math.floor(ratios.length/2)]:null;
 const scale={n:ratios.length,nearUnit:ratios.filter(x=>Math.abs(x-1)<=.0001).length,
 stableNonUnit:median!==null&&Math.abs(median-1)>.001?ratios.filter(x=>Math.abs(x/median-1)<=.0001).length:0};
 const lag=p==='D'?[]:[-p,p].map(offset=>{
  let overlap=0,matched=0,zeroOnSameOverlap=0,zeroOverlap=0;
  for(const x of a){
   const t=x.ts+offset*M;
   if(date(t)!==date(x.ts)||session(t)!==session(x.ts)||!sessionEnds(p).includes(minute(t)))continue;
   const y=map.get(t),z=map.get(x.ts);if(!y||!z)continue;
   overlap++;matched+=+eq(x,y);zeroOverlap++;zeroOnSameOverlap+=+eq(x,z);
  }
  return {offsetMinutes:offset,overlap,matched,zeroOverlap,zeroOnSameOverlap};
 });
 return {baseline:compact(base),groups:base.groups,maskCounts:base.maskCounts,fieldMismatches:Object.fromEntries(K.map(k=>[k,base.fields[k].mismatched])),closeOnly,extremaOnly,withinCent,allFieldsDifferent,scale,lag,diagnosticOnly:true};
}
export function diagnoseAggregation(five,native,p,now){
 const agg=aggregateFive(five,p,now);
 if(!agg.rows.length)return {complete:0,incomplete:agg.incomplete,comparison:null};
 return {complete:agg.complete,incomplete:agg.incomplete,comparison:compact(compareOHLC(agg.rows,native)),diagnosticOnly:true};
}
