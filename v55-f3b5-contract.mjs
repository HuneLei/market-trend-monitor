// Offline contract only. No SDK, no real entry, no existing synthetic IPC.
import {createHash} from 'node:crypto';
export const M=60000, NS=1000000n, CODE='SIM.B5001';
export const LIMITS=Object.freeze({1:8000,15:1024,60:1024,minuteMin:600,dualMin:400,grace:90000,quoteAge:10000,alignment:10800000,aggregation:10,tolerance:1e-8,score:80,netR:2});
export const LOCK=Object.freeze({realShadowEnabled:false,formalSignalsEnabled:false,eligibleForPromotion:false,researchScore:null,riskPassed:null,tradePlan:null});
export const check=(x,reason)=>{if(!x)throw Error(reason);};
export const exact=(x,ks)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
export const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
export const integer=x=>Number.isSafeInteger(x);
export const F=['open','high','low','close'];
export function ms(ns){check(typeof ns==='string'&&/^[1-9][0-9]{0,18}$/.test(ns),'NS_FORMAT');const n=BigInt(ns);check(n%NS===0n&&n/NS<=BigInt(Number.MAX_SAFE_INTEGER),'NS_PRECISION');return Number(n/NS);}
export function realEntry(){return {status:'BLOCKED',reason:'REAL_ENTRY_NOT_IMPLEMENTED',...LOCK};}
