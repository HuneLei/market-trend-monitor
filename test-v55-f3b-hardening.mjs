import assert from 'node:assert/strict';
import {mkdtempSync,cpSync,appendFileSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {verifyRelease,verifyBytes} from './v55-f3b-integrity.mjs';
import {runSynthetic,realEntry} from './v55-f3b-parent.mjs';
verifyRelease();
const root=fileURLToPath(new URL('./',import.meta.url));
const manifest=JSON.parse(readFileSync(join(root,'v55-f3b-manifest.json'),'utf8'));
assert.throws(()=>verifyBytes(new URL('./v55-f3b-worker.mjs',import.meta.url).href,Buffer.from('wrong')), /INTEGRITY_DENIED/);
const child=spawnSync(process.execPath,['--import',new URL('./v55-f3b-loader.mjs',import.meta.url).href,join(root,'v55-f3b-worker.mjs')],{input:'x'.repeat(129),encoding:'utf8',timeout:10000});
assert.equal(child.status,2);assert.equal(child.stdout,'');assert.equal(child.stderr,'');
const tmp=mkdtempSync(join(tmpdir(),'f3b-integrity-'));
try{
 for(const p of [...Object.keys(manifest),'v55-f3b-manifest.json'])cpSync(join(root,p),join(tmp,p));
 appendFileSync(join(tmp,'v55-f3b-worker.mjs'),'\n// synthetic tamper test\n');
 const entry=pathToFileURL(join(tmp,'v55-f3b-parent.mjs')).href;
 const bad=spawnSync(process.execPath,['--input-type=module','-e','import {runSynthetic} from '+JSON.stringify(entry)+';console.log(JSON.stringify(runSynthetic(\'{"profile":"BULL"}\')));'],{encoding:'utf8',timeout:10000});
 assert.equal(bad.status,0);assert.equal(bad.stderr,'');assert.equal(JSON.parse(bad.stdout).reason,'WORKER');
}finally{rmSync(tmp,{recursive:true,force:true});}
assert.equal(runSynthetic('{"profile":"RANGE"}').status,'F3B_SYNTHETIC_PASS');
assert.equal(realEntry().reason,'REAL_ENTRY_NOT_IMPLEMENTED');
console.log(JSON.stringify({status:'F3B_HARDENING_PASS',manifestFiles:Object.keys(manifest).length,tamperRejected:2,oversizeSealed:true,realShadowEnabled:false,osContainment:'UNVERIFIED'}));
