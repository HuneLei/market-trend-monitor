// Offline preparation only. No SDK import, real data entry or authorization switch.
import {createHash} from 'node:crypto';
export const M=60000,D=86400000,P=Object.freeze([1,15,60]),F=Object.freeze(['open','high','low','close']);
export const LIMIT=Object.freeze({1:8000,15:1024,60:1024,minute:600,dual:400,grace:90000,quote:10000,alignment:10800000,aggregate:10,tolerance:1e-8,score:80,netBase:2,netStress:2});
export const LOCK=Object.freeze({realShadowEnabled:false,formalSignalsEnabled:false,eligibleForPromotion:false,researchScore:null,riskPassed:null,tradePlan:null});
export const need=(v,r='GATE')=>{if(!v)throw Error(r)};
export function exact(x,k){need(x&&Object.getPrototypeOf(x)===Object.prototype&&Reflect.ownKeys(x).length===k.length&&k.every(s=>Object.hasOwn(x,s)&&'value'in Object.getOwnPropertyDescriptor(x,s)),'SCHEMA')}
export const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
export const hex=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
export const integer=Number.isSafeInteger;
export function ns(s){need(typeof s==='string'&&/^[1-9][0-9]{18}$/.test(s),'NS');const n=BigInt(s),m=Number(n/1000000n);need(n<=9223372036854775807n&&integer(m)&&BigInt(m)*1000000n===n,'NS');return m}
export function age(c,q){need(integer(c)&&integer(q)&&q<=c&&c-q<=LIMIT.quote,'QUOTE')}
export function visible(end,next,observed,cut){need([end,next,observed,cut].every(integer)&&next>=end&&observed>=next&&observed<=cut,'SUCCESSOR');const t=Math.max(end+LIMIT.grace,observed);need(t<=cut,'EARLY');return t}
export const SIM='SIM.B5R01';
// Contract describes future evidence requirements; values are not a permission switch.
export const READONLY_REQUIREMENTS=Object.freeze(['exact EG2701 provider identity','SDK binary and dependency manifest','collector executable and signed release','account entitlement and local-use authorization','exchange calendar version and effective dates','monotonic clock and local offset evidence','native integer cache and row equivalence','independent last-row/source witness','persistent checkpoint and exclusive ownership','isolated worker and authorized output']);
export function realEntry(){return {status:'BLOCKED',reason:'REAL_ENTRY_NOT_IMPLEMENTED',...LOCK}}
export function source(x,pin){exact(x,['scope','provider','contract','sdk','sdkDigest','collectorDigest','calendarDigest','generation']);exact(pin,Object.keys(x));need(x.scope==='SYNTHETIC_ONLY'&&x.provider==='SIMULATED'&&x.contract===SIM&&x.sdk==='SIMULATED'&&[x.sdkDigest,x.collectorDigest,x.calendarDigest].every(hex)&&typeof x.generation==='string'&&/^SIM-[A-Z0-9]{8}$/.test(x.generation)&&hash(x)===hash(pin),'SOURCE_BINDING');return hash(x)}
