// Deployment must protect the manifest and bootstrap independently.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {registerHooks} from 'node:module';
const root=new URL('./',import.meta.url);
const manifest=JSON.parse(readFileSync(new URL('v55-f3b-manifest.json',root),'utf8'));
const hashes=new Map(Object.entries(manifest).map(([name,digest])=>[new URL(name,root).href,digest]));
export function verifyBytes(url,bytes){
 if(!hashes.has(url)||bytes==null||createHash('sha256').update(Buffer.from(bytes)).digest('hex')!==hashes.get(url))throw Error('INTEGRITY_DENIED');
}
export function verifyRelease(){
 if(typeof registerHooks!=='function'||!['22','24'].includes(process.versions.node.split('.')[0]))throw Error('INTEGRITY_DENIED');
 for(const [url] of hashes)verifyBytes(url,readFileSync(fileURLToPath(url)));
}
