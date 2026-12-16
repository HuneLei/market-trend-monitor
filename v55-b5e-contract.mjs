// Synthetic-only integration candidate; not a real authentication boundary.
import {createHmac,timingSafeEqual} from 'node:crypto';
export const M=60000,D=86400000,S='SIM.NATIVE01',T=Date.UTC(2004,0,4,16),P=[1,15,60],F=['open','high','low','close'];
export const LIMIT=Object.freeze({1:8000,15:1024,60:1024,minute:600,dual:400,grace:90000,quote:10000,align:10800000,aggregate:10,tolerance:1e-8,score:80,netBase:2,netStress:2});
export const LOCK=Object.freeze({realShadowEnabled:false,formalSignalsEnabled:false,eligibleForPromotion:false,researchScore:null,riskPassed:null,tradePlan:null});
export const need=(v,r='GATE')=>{if(!v)throw Error(r)};
export function exact(x,k){need(x&&Object.getPrototypeOf(x)===Object.prototype&&Reflect.ownKeys(x).length===k.length&&k.every(s=>Object.hasOwn(x,s)&&'value'in Object.getOwnPropertyDescriptor(x,s)),'SCHEMA')}
export function age(c,q){need(Number.isSafeInteger(c)&&Number.isSafeInteger(q)&&c>=q&&c-q<=LIMIT.quote,'QUOTE')}
export function ms(s){need(typeof s==='string'&&/^[1-9][0-9]{18}$/.test(s),'NS');const n=BigInt(s),m=Number(n/1000000n);need(n<=9223372036854775807n&&Number.isSafeInteger(m)&&BigInt(m)*1000000n===n,'NS');return m}
export function visible(end,next,first,cut){need([end,next,first,cut].every(Number.isSafeInteger)&&next>=end&&first>=next,'SUCCESSOR');const t=Math.max(end+LIMIT.grace,first);need(t<=cut,'EARLY');return t}
export const date=t=>new Date(t+480*M).toISOString().slice(0,10);
function china(s){need(typeof s==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:00\+08:00$/.test(s),'ZONE');const t=Date.parse(s);need(Number.isSafeInteger(t)&&new Date(t+480*M).toISOString().slice(0,19)===s.slice(0,19),'DATE');return t}
export function calendar(days){
 need(Array.isArray(days)&&days.length>0&&days.length<=366,'CALENDAR');
 const slots={1:[],15:[],60:[]};let prior=null,last=-Infinity;
 for(const day of days){exact(day,['date','state','segments']);const d=china(day.date+'T00:00:00+08:00');need(d>=T-D&&d<T+366*D&&(prior===null||d-prior===D)&&['OPEN','NO_NIGHT','REST','HALT'].includes(day.state),'CALENDAR');prior=d;
 need(Array.isArray(day.segments)&&day.segments.length<=8&&(['REST','HALT'].includes(day.state)?day.segments.length===0:day.segments.length>0),'REST');
 for(const s of day.segments){exact(s,['kind','from','to']);const a=china(s.from),z=china(s.to);need(a>=last&&z>a&&z-a<=12*60*M&&z<=d+D,'SEGMENT');if(s.kind==='NIGHT')need(day.state==='OPEN'&&a>=d-3*D&&a<d,'NIGHT');else need(s.kind==='DAY'&&a>=d&&z<=d+18*60*M,'DAY');last=z;
 for(const p of P)for(let t=a;t<z;t+=p*M)slots[p].push({startTs:t,endTs:Math.min(t+p*M,z),tradingDay:day.date});}}
 return slots
}
export function mac(key,body){need(Buffer.isBuffer(key)&&key.length===32&&typeof body==='string','KEY');return createHmac('sha256',key).update(body).digest()}
export function channel(key){const secret=Buffer.from(key);let state='COLD';return Object.freeze({status:()=>state,receive(packet){try{need(state==='COLD','REPLAY');exact(packet,['body','tag']);need(typeof packet.body==='string'&&Buffer.byteLength(packet.body)<=8*1024*1024&&typeof packet.tag==='string'&&/^[0-9a-f]{64}$/.test(packet.tag)&&timingSafeEqual(mac(secret,packet.body),Buffer.from(packet.tag,'hex')),'AUTH');const x=JSON.parse(packet.body);exact(x,['scope','contract','generation','batch','before','after','now','quote','days','frames','oracle','cutoffs']);need(x.scope==='SIM_B5_E2E'&&x.contract===S&&x.generation===1&&x.batch===1&&x.before===8&&x.after===8,'EPOCH');age(x.now,x.quote);state='CONSUMED';secret.fill(0);return x}catch(e){state='SEALED';secret.fill(0);throw e}}})}
export function realEntry(){return {status:'BLOCKED',reason:'REAL_ENTRY_NOT_IMPLEMENTED',...LOCK}}
