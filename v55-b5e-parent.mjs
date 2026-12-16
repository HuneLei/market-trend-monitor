import {spawnSync} from 'node:child_process';
import {randomBytes,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {output} from './v55-b5e-output.mjs';
import {LOCK,need} from './v55-b5e-contract.mjs';
const path=p=>fileURLToPath(new URL(p,import.meta.url));
const blocked=()=>({status:'BLOCKED',...LOCK});
export function verifyRelease(){const manifest=JSON.parse(readFileSync(path('v55-b5e-manifest.json'),'utf8'));for(const [p,h] of Object.entries(manifest))need(createHash('sha256').update(readFileSync(path(p))).digest('hex')===h,'INTEGRITY')}
export function runOffline(){
 const key=randomBytes(32);
 try{verifyRelease();const env={};for(const k of ['SystemRoot','WINDIR','TEMP','TMP'])if(process.env[k])env[k]=process.env[k];
 const a=spawnSync(process.execPath,[path('v55-b5e-collector.mjs')],{input:key,env,timeout:6000,maxBuffer:12*1024*1024,windowsHide:true});
 need(!a.error&&a.status===0&&a.stderr.length===0,'COLLECTOR');
 const b=spawnSync(process.execPath,['--import',new URL('./v55-b5e-loader.mjs',import.meta.url).href,path('v55-b5e-worker.mjs')],{input:Buffer.concat([key,a.stdout]),env,timeout:60000,maxBuffer:4096,windowsHide:true});
 need(!b.error&&b.status===0&&b.stderr.length===0,'WORKER');return output(JSON.parse(b.stdout.toString()))
 }catch{return blocked()}finally{key.fill(0)}
}
