// Synthetic metadata-only append journal. External checkpoint and secret required.
// No real market rows persisted. No automatic stale-lock removal or rollback recovery.
import {openSync,closeSync,readFileSync,writeFileSync,fsyncSync,unlinkSync,statSync} from 'node:fs';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {need,exact,hex} from './v55-b5r-contract.mjs';
const ZERO='0'.repeat(64),MAX=32*1024*1024;
export const genesis=ZERO;
const mac=(key,x)=>createHmac('sha256',key).update(JSON.stringify(x)).digest('hex');
export function journal(path,key){
 need(Buffer.isBuffer(key)&&key.length===32,'KEY');const secret=Buffer.from(key);
 function locked(fn){const l=path+'.lock';let fd;try{fd=openSync(l,'wx',0o600);return fn()}finally{if(fd!==undefined){closeSync(fd);unlinkSync(l)}}}
 function read(expected){
 need(hex(expected),'CHECKPOINT');let raw;try{need(statSync(path).size<=MAX,'SIZE');raw=readFileSync(path,'utf8')}catch(e){if(e.code==='ENOENT'){need(expected===ZERO,'ROLLBACK');return {head:ZERO,seq:0,state:null,sealed:false}}throw e}
 need(raw.endsWith('\n'),'TORN');let head=ZERO,seq=0,state=null,sealed=false;
 for(const line of raw.trimEnd().split('\n')){const x=JSON.parse(line);exact(x,['seq','prev','kind','state','tag']);const {tag,...body}=x;need(!sealed&&x.seq===seq+1&&x.prev===head&&hex(tag)&&timingSafeEqual(Buffer.from(tag,'hex'),Buffer.from(mac(secret,body),'hex'))&&['OBSERVE','SEAL'].includes(x.kind),'JOURNAL');seq=x.seq;head=tag;sealed=x.kind==='SEAL';state=x.state}
 need(head===expected,'ROLLBACK');return {head,seq,state,sealed}
 }
 function append(old,kind,state){need(!old.sealed,'SEALED');const body={seq:old.seq+1,prev:old.head,kind,state};const tag=mac(secret,body),line=JSON.stringify({...body,tag})+'\n';let size=0;try{size=statSync(path).size}catch(e){if(e.code!=='ENOENT')throw e}need(size+Buffer.byteLength(line)<=MAX,'SIZE');const fd=openSync(path,'a',0o600);try{writeFileSync(fd,line);fsyncSync(fd)}finally{closeSync(fd)}return {head:tag,seq:body.seq,state,sealed:kind==='SEAL'}}
 return Object.freeze({read:expected=>locked(()=>read(expected)),transition(expected,fn){return locked(()=>{const old=read(expected);need(!old.sealed,'SEALED');let state;try{state=fn(old.state)}catch{return append(old,'SEAL',null)}return append(old,'OBSERVE',state)})},seal:expected=>locked(()=>append(read(expected),'SEAL',null)),close:()=>secret.fill(0)})
}
