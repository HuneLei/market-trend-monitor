// F3-B candidate: fixed synthetic requests only. No real enable switch.
export const LIMITS=Object.freeze({minuteMin:600,dualMin:400,graceMs:90000,alignmentMs:10800000,aggregationMin:10,scoreMin:80,netR:2});
export const LOCK=Object.freeze({realShadowEnabled:false,formalSignalsEnabled:false,eligibleForPromotion:false,researchScore:null,riskPassed:null,tradePlan:null});
export const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
export function check(ok){if(!ok)throw Error('REFUSED');}
export const profiles=Object.freeze(['BULL','BEAR','RANGE']);
export const reason=Object.freeze(['REQUEST','WORKER','OUTPUT','REAL_ENTRY_NOT_IMPLEMENTED']);
export function blocked(code){check(reason.includes(code));return {status:'BLOCKED',reason:code,...LOCK};}
export function request(x){check(exact(x,['profile'])&&profiles.includes(x.profile));return {profile:x.profile};}
export function output(x){
 check(exact(x,['status','periods',...Object.keys(LOCK)])&&x.status==='F3B_SYNTHETIC_PASS');
 for(const [k,v] of Object.entries(LOCK))check(x[k]===v);
 check(exact(x.periods,['15','60']));
 const periods={};
 for(const p of [15,60]){
  const z=x.periods[p];
  check(exact(z,['count','comparable','snapshots','compared','prefixPass','chronological','duplicateConfirmations']));
  check(Number.isSafeInteger(z.count)&&z.count>=400&&z.count<=1024&&Number.isSafeInteger(z.comparable)&&z.comparable>=10&&z.comparable<=z.count&&z.snapshots===z.count-99&&z.compared===z.count-119&&z.prefixPass===true&&z.chronological===true&&z.duplicateConfirmations===0);
  periods[p]={count:z.count,comparable:z.comparable,snapshots:z.snapshots,compared:z.compared,prefixPass:true,chronological:true,duplicateConfirmations:0};
 }
 return {status:'F3B_SYNTHETIC_PASS',periods,...LOCK};
}
