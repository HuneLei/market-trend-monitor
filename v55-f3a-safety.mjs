// Offline candidate. No caller can enable a real provider or release.
export const LIMITS=Object.freeze({minuteMin:600,dualMin:400,graceMs:90000,alignmentMs:10800000,aggregationMin:10,scoreMin:80,netR:2});
export const LOCK=Object.freeze({marketRequests:0,realShadowEnabled:false,formalSignalsEnabled:false,eligibleForPromotion:false,researchScore:null,riskPassed:null,tradePlan:null});
export const CODE='SIM.A0001', MIN=60000, START=Date.UTC(2000,0,3,0), DAYS=270;
export const PERIODS=Object.freeze([1,15,60]);
export const CAP=Object.freeze({1:8000,15:1024,60:1024});
export const FIELDS=Object.freeze(['open','high','low','close']);
export const deny=reason=>({status:'BLOCKED',reason,...LOCK});
export function require(ok,reason){if(!ok)throw Error(reason);}
export const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
export const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function slots(p){
 const out=[];
 for(let i=0;i<DAYS;i++){const a=START+i*86400000+9*60*MIN;for(let t=a;t<a+240*MIN;t+=p*MIN)out.push(t);}
 return out;
}
// Synthetic fixture issuer is internal and deterministic. No external rows admitted.
export function fixture(profile='BULL'){
 require(['BULL','BEAR','RANGE'].includes(profile),'FIXTURE_SCOPE');
 const sign=profile==='BULL'?1:profile==='BEAR'?-1:0;
 const all=slots(1).map((startTs,id)=>{
  const close=(10000+sign*Math.floor(id/10)+Math.round(20*Math.sin(id/31)))/100;
  const open=close-.01;
  return {id,startTs,endTs:startTs+MIN,ts:startTs+MIN,open,high:close+.02,low:open-.02,close};
 });
 const map=new Map(all.map(b=>[b.startTs,b]));
 const frames={1:all.slice(-CAP[1])};
 // Observe during final 60M bar, before end. Every period's latest
 // confirmed bar has a successor and the latest aggregate is covered.
 const asOf=START+(DAYS-1)*86400000+12*60*MIN+2*MIN;
 for(const p of PERIODS){
  // Generate the rolling window at the observation cutoff, not from future rows.
  if(p===1)frames[p]=all.filter(b=>b.startTs<=asOf).slice(-CAP[p]);
  else {
   frames[p]=slots(p).filter(t=>t<=asOf).map(startTs=>{
    const a=Array.from({length:p},(_,i)=>map.get(startTs+i*MIN));
    const endTs=startTs+p*MIN;
    // Synthetic open tail is only a placeholder and never used by research.
    const visible=a.filter(b=>b.endTs<=asOf);
    const z=visible.length?visible:[a[0]];
    return {id:slotsIndex(p,startTs),startTs,endTs,ts:endTs,open:z[0].open,high:Math.max(...z.map(b=>b.high)),low:Math.min(...z.map(b=>b.low)),close:z.at(-1).close};
   }).slice(-CAP[p]);
  }
 }
 return {profile,asOf,frames};
}
function slotsIndex(p,t){const day=Math.floor((t-START)/86400000);return day*(240/p)+(t-START-day*86400000-9*60*MIN)/(p*MIN);}
