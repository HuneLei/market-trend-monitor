import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {verifyRelease} from './v55-f3b-integrity.mjs';
import {request,output,blocked} from './v55-f3b-policy.mjs';
const path=p=>fileURLToPath(new URL(p,import.meta.url));
export function runSynthetic(raw){
 let q;try{if(typeof raw!=='string'||raw.length>128)throw Error();q=request(JSON.parse(raw));}catch{return blocked('REQUEST');}
 // No inherited application credentials. OS-level network isolation not claimed.
 const env={};for(const k of ['SystemRoot','WINDIR','TEMP','TMP'])if(process.env[k])env[k]=process.env[k];
 let r;try{verifyRelease();r=spawnSync(process.execPath,['--import',new URL('./v55-f3b-loader.mjs',import.meta.url).href,path('v55-f3b-worker.mjs')],{input:JSON.stringify(q),encoding:'utf8',env,timeout:60000,maxBuffer:4096,windowsHide:true});}catch{return blocked('WORKER');}
 if(r.status!==0||r.error||r.stderr)return blocked('WORKER');
 try{return output(JSON.parse(r.stdout));}catch{return blocked('OUTPUT');}
}
export function realEntry(){return blocked('REAL_ENTRY_NOT_IMPLEMENTED');}
