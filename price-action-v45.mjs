// Research only. Timestamps are actual closed-bar end times, not nominal buckets.
export function alignClosed(base, higher, maxAgeMs){
 if(!Number.isFinite(base.ts)||!Number.isFinite(maxAgeMs)||maxAgeMs<=0)throw Error('INVALID_CLOCK');
 let lo=0,hi=higher.length;
 while(lo<hi){const mid=(lo+hi)>>>1;if(higher[mid].ts<=base.ts)lo=mid+1;else hi=mid;}
 const x=higher[lo-1];
 return x&&base.ts-x.ts<=maxAgeMs?x:null;
}
export function resonance(base, higher){
 const d=base?.direction;
 const result=(direction,reason)=>({direction,reason,researchOnly:true,formalSignalsEnabled:false});
 if(![1,-1].includes(d))return result(0,'BASE_NEUTRAL');
 if(!higher.length||higher.some(x=>!x||x.ts>base.ts||x.contract!==base.contract))return result(0,'MISSING_OR_INVALID_CONTEXT');
 if(higher.some(x=>x.direction===-d))return result(0,'CONFLICT');
 if(higher.some(x=>x.direction!==d))return result(0,'UNCONFIRMED');
 return result(d,'ALIGNED');
}
