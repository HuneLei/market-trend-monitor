// Fixed fictional observations: baseline, then a newly observed legal successor.
import {M,D,P,F,SIM,hash} from './v55-b5r-contract.mjs';
import {compile} from './v55-b5r-calendar.mjs';
const T=Date.UTC(2004,0,4,16),date=t=>new Date(t+480*M).toISOString().slice(0,10);
export function fixture(){
 const days=[];for(let i=0;i<103;i++){const d=T+i*D;days.push({date:date(d),state:'OPEN',segments:[{kind:'NIGHT',from:date(d-D)+'T23:00:00+08:00',to:date(d)+'T01:00:00+08:00'},{kind:'DAY',from:date(d)+'T09:00:00+08:00',to:date(d)+'T11:00:00+08:00'}]})}
 const calendar={scope:'SYNTHETIC_ONLY',version:'SIM-CALENDAR-1',contract:SIM,days};
 const pin={scope:'SYNTHETIC_ONLY',provider:'SIMULATED',contract:SIM,sdk:'SIMULATED',sdkDigest:'a'.repeat(64),collectorDigest:'b'.repeat(64),calendarDigest:hash(calendar),generation:'SIM-ABCDEF01'};
 const slots=compile(calendar,pin.calendarDigest),minute=new Map(slots[1].map((b,i)=>{const q=(20000+Math.round(40*Math.sin(i/13)+15*Math.cos(i/19)))/100;return [b.startTs,{open:q-.01,close:q,high:q+.02,low:q-.03}]}));
 const start=T+102*D+540*M,cut=start+62*M+2000;
 function snap(observed,batch){const frames={},witness={},secondary={};
 for(const p of P){const a=slots[p].map((b,i)=>({...b,id:i+501})).filter(b=>b.startTs<=observed).slice(-(p===1?8000:1024)).map(b=>{const z=[];for(let t=b.startTs;t<b.endTs&&t<=observed;t+=M)z.push(minute.get(t));return {...b,open:z[0].open,close:z.at(-1).close,high:Math.max(...z.map(v=>v.high)),low:Math.min(...z.map(v=>v.low))}});
 frames[p]=a.map(b=>({id:b.id,ns:String(BigInt(b.startTs)*1000000n),period:p,contract:SIM,generation:pin.generation,batch,...Object.fromEntries(F.map(k=>[k,b[k]]))}));
 const i=a.findLastIndex((b,i)=>i<a.length-1&&b.endTs+90000<=observed),b=a[i];
 witness[p]={contract:SIM,generation:pin.generation,batch,period:p,count:i+1,id:b.id,ts:b.endTs,...Object.fromEntries(F.map(k=>[k,b[k]]))};
 secondary[p]={contract:SIM,generation:pin.generation,batch,period:p,source:'SIM_SECONDARY',ts:b.endTs,close:b.close,observedAt:observed};
 }
 return {source:{...pin},batch,before:batch,after:batch,observed,quote:observed-500,tick:.01,multiplier:10,frames,witness,secondary}
 }
 return {pin,calendar,baseline:snap(start+59*M+59000,1),next:snap(cut,2)}
}
