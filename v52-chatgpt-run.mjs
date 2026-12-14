// Read-only GitHub bridge; no TQ credentials, no original workflow rerun.
import fs from 'node:fs';import {createHash} from 'node:crypto';import {spawnSync} from 'node:child_process';
import {validateRequest,validateSource,project} from './v52-chatgpt-bridge.mjs';
const root='https://api.github.com/repos/HuneLei/market-trend-monitor';
const token=process.env.GH_TOKEN;
const headers={Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'};
async function get(url){const r=await fetch(url,{headers,signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('GITHUB_READ_FAILED');return r;}
async function main(){
 if(process.env.GITHUB_ACTIONS!=='true'||process.env.GITHUB_REPOSITORY!=='HuneLei/market-trend-monitor'||!token)throw Error('BRIDGE_SCOPE');
 const q=validateRequest(JSON.parse(fs.readFileSync('v52-display-query.json','utf8')));
 const run=await (await get(root+'/actions/runs/'+q.sourceRunId)).json();
 const a=await (await get(root+'/actions/artifacts/'+q.artifactId)).json();
 validateSource(q,run,a);
 const res=await get(root+'/actions/artifacts/'+q.artifactId+'/zip');
 const zip=Buffer.from(await res.arrayBuffer());
 if(zip.length>2*1024*1024||'sha256:'+createHash('sha256').update(zip).digest('hex')!==q.artifactDigest)throw Error('ARCHIVE_DIGEST_GATE');
 const py="import io,sys,zipfile\nz=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read()))\nassert len(z.namelist())<=3 and z.namelist().count('report.json')==1\nassert z.getinfo('report.json').file_size<=2097152\nsys.stdout.buffer.write(z.read('report.json'))";
 const x=spawnSync('python',[ '-c',py],{input:zip,maxBuffer:3*1024*1024,timeout:10000,env:{PATH:process.env.PATH}});
 if(x.error||x.status!==0)throw Error('ARCHIVE_READ_GATE');
 const out=project(q,run,a,JSON.parse(x.stdout.toString('utf8')));
 fs.mkdirSync('v52-display-result',{recursive:true});fs.writeFileSync('v52-display-result/report.json',JSON.stringify(out,null,2),{flag:'wx'});fs.writeFileSync('v52-display-result/report-zh.md',out.projection.markdown,{flag:'wx'});
 console.log('V52_CHATGPT_BEGIN');console.log(JSON.stringify(out));console.log('V52_CHATGPT_END');
}
try{await main();}catch(e){console.error('V52_CHATGPT_BLOCKED '+(/^[A-Z_]{1,80}$/.test(e.message)?e.message:'BRIDGE_FAILED'));process.exitCode=1;}
