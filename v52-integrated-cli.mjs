// Optional local preview CLI; not a collector or release switch.
import fs from 'node:fs';import {integrate} from './v52-integrated.mjs';
try{
 const [file,mode='HYBRID',...extra]=process.argv.slice(2);if(!file||extra.length||!['HYBRID','V41_ONLY'].includes(mode))throw Error();
 const st=fs.lstatSync(file);if(!st.isFile()||st.isSymbolicLink()||st.size>2*1024*1024)throw Error();
 const r=integrate(JSON.parse(fs.readFileSync(file,'utf8')),{mode});console.log(r.markdown);
}catch{console.error('RESTRICTED_PREVIEW_BLOCKED');process.exitCode=1;}
