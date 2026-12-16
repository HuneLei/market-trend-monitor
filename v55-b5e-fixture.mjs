// Based on uploaded local 101-day oracle. Collector builds fictional data only.
import {M,D,S,T,P,F,date,mac} from './v55-b5e-contract.mjs';
export function fixture(){
 const days=[],starts=[],frames={},oracle={},cutoffs=[];
 const seg=(kind,d,h,e)=>({kind,from:date(d)+'T'+h+':00+08:00',to:date(e[0])+'T'+e[1]+':00+08:00'});
 for(let i=0;i<102;i++){const d=T+i*D;days.push({date:date(d),state:'OPEN',segments:[seg('NIGHT',d-D,'23:00',[d,'01:00']),seg('DAY',d,'09:00',[d,'11:00'])]});starts.push(d-60*M,d+540*M)}
 const now=starts[202]+10000;
 const point=i=>20000+Math.round(40*Math.sin(i/13)+15*Math.cos(i/19));
 for(const p of P){
  const a=[];for(let i=0;i<=202;i++)for(let j=0;j<(i===202?1:120);j+=p){
   const startTs=starts[i]+j*M,ts=startTs+p*M,id=501+a.length,z=Array.from({length:i===202?1:p},(_,k)=>point(i*120+j+k));
   a.push({id,startTs,ts,endTs:ts,open:(z[0]-1)/100,close:z.at(-1)/100,high:(Math.max(...z)+2)/100,low:(Math.min(...z)-3)/100});
  }
  const raw=a.slice(-(p===1?8000:1024));oracle[p]=raw.slice(0,-1);
  frames[p]=raw.map(b=>({id:b.id,period:p,contract:S,generation:1,batch:1,ns:String(BigInt(b.startTs)*1000000n),first:b.startTs+500,...Object.fromEntries(F.map(k=>[k,b[k]]))}));
 }
 // Separate arithmetic oracle produces modeled per-cutoff quote and witness.
 // Same fixture origin: never a claim of independent market evidence.
 const seen=(p,i)=>Math.max(oracle[p][i].ts+90000,frames[p][i+1].first);
 for(const [i,b] of oracle[15].entries()){
  const cut=seen(15,i),w={},s={};
  for(const p of P){
   const a=oracle[p].filter((v,j)=>v.ts<=b.ts&&seen(p,j)<=cut),v=a.at(-1);
   if(!v)continue;
   w[p]={contract:S,generation:1,batch:1,period:p,count:a.length,id:v.id,ts:v.ts,...Object.fromEntries(F.map(k=>[k,v[k]]))};
   s[p]={contract:S,generation:1,batch:1,period:p,source:'SIM_SECONDARY',ts:v.ts,close:v.close,observedAt:cut};
  }
  cutoffs.push({id:b.id,cut,quote:cut-500,witness:w,secondary:s});
 }
 return {scope:'SIM_B5_E2E',contract:S,generation:1,batch:1,before:8,after:8,now,quote:now-500,days,frames,oracle,cutoffs};
}
export function packet(key,x=fixture()){const body=JSON.stringify(x);return {body,tag:mac(key,body).toString('hex')}}
