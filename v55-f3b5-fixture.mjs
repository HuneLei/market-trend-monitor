import {M,NS,CODE,digest,check} from './v55-f3b5-contract.mjs';
import {calendar} from './v55-f3b5-calendar.mjs';
// Deterministic fictional sessions including midnight, breaks, short bars and omitted days.
const T=Date.UTC(2000,0,3),D=180;
export function fixture(profile){
 check(['BULL','BEAR','RANGE'].includes(profile),'PROFILE');
 const sessions=[];
 for(let d=0;d<D;d++){
  if(d%7===5||d%7===6)continue;
  const t=T+d*86400000;
  for(const [a,b] of [[60,185],[240,315],[540,660],[780,900]])sessions.push({start:t+a*M,end:t+b*M});
  if(d%11!==0)sessions.push({start:t+1260*M,end:t+1440*M});
 }
 const maps=calendar(sessions),last=sessions.at(-1),asOf=last.start+62*M+2000;
 const sign=profile==='BULL'?1:profile==='BEAR'?-1:0;
 const one=maps[1].map((b,id)=>{const close=(20000+sign*Math.floor(id/10)+Math.round(20*Math.sin(id/31)))/100;return {...b,id,open:close-.01,high:close+.02,low:close-.03,close};});
 const map=new Map(one.map(b=>[b.startTs,b])),frames={},witness={},secondary={};
 for(const p of [1,15,60]){
  const slots=maps[p].map((b,id)=>({...b,id})).filter(b=>b.startTs<=asOf).slice(-(p===1?8000:1024));
  const bars=slots.map(b=>{const a=[];for(let t=b.startTs;t<b.endTs&&t<=asOf;t+=M)a.push(map.get(t));return {...b,open:a[0].open,high:Math.max(...a.map(x=>x.high)),low:Math.min(...a.map(x=>x.low)),close:a.at(-1).close};});
  frames[p]=bars.map(b=>({id:b.id,ns:String(BigInt(b.startTs)*NS),open:b.open,high:b.high,low:b.low,close:b.close,firstSeen:b.startTs+500}));
  // Last eligible closed row is observed independently of conversion in fixture.
  const i=bars.findLastIndex((b,i)=>i<bars.length-1&&b.endTs+90000<=asOf&&frames[p][i+1].firstSeen<=asOf);
  const b=bars[i];witness[p]={count:i+1,id:b.id,ts:b.endTs,open:b.open,high:b.high,low:b.low,close:b.close};
  // Separate synthetic observation, not independent market provenance.
  secondary[p]={ts:b.endTs,close:b.close,source:'SIM_SECONDARY',observedAt:asOf};
 }
 return {scope:'SYNTHETIC_ONLY',contract:CODE,session:'SIM_SESSION_1',batch:1,quoteTs:asOf-500,asOf,tick:.01,multiplier:10,sessions,frames,witness,secondary};
}
