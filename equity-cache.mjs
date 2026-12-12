// Equity V1.4: opt-in local archive. Cache never supplies live analysis.
import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
const H=3600000,DAY=24*H,MAX_ROWS=4096,MAX_FILE=2_000_000,EPS=.00001;
const fields=['open','high','low','close'];
const digest=s=>createHash('sha256').update(s).digest('hex');
const outside=(dir,root)=>{const r=path.relative(root,dir);return r==='..'||r.startsWith('..'+path.sep)||path.isAbsolute(r);};
const safeError=e=>typeof e?.code==='string'&&/^[A-Z0-9_]{1,60}$/.test(e.code)?e.code:'CACHE_IO_ERROR';
function privateDir(dir){
 const s=fs.lstatSync(dir);
 if(!s.isDirectory()||s.isSymbolicLink()||(s.mode&0o077)!==0||s.uid!==process.getuid())throw Error('CACHE_DIRECTORY_NOT_PRIVATE');
 return fs.realpathSync(dir);
}
export function cacheConfig(repoRoot,env=process.env){
 if(env.GITHUB_ACTIONS||env.CI)return {status:'DISABLED_CI'};
 if(env.EQUITY_CACHE_LICENSE_CONFIRMED!=='1'||!env.EQUITY_PRIVATE_CACHE_DIR)return {status:'DISABLED_OPT_IN_REQUIRED'};
 if(process.platform==='win32'||typeof process.getuid!=='function')return {status:'DISABLED_UNVERIFIED_ACL'};
 try{
  const dir=env.EQUITY_PRIVATE_CACHE_DIR;
  if(!path.isAbsolute(dir))return {status:'DISABLED_PATH_NOT_ABSOLUTE'};
  const root=fs.realpathSync(repoRoot),real=privateDir(dir);
  if(!outside(real,root))return {status:'DISABLED_REPOSITORY_PATH'};
  return {status:'ENABLED',dir:real};
 }catch{return {status:'DISABLED_PRIVATE_DIRECTORY_REQUIRED'};}
}
function keyOf({symbol,provider,period}){
 if(!/^(SH|SZ)\d{6}$/.test(symbol)||!['TENCENT','EASTMONEY','SINA'].includes(provider)||![5,15,30,60,'D'].includes(period))throw Error('CACHE_KEY_INVALID');
 return {symbol,provider,period,adjustment:'UNADJUSTED',timestamp:'ASIA_SHANGHAI_BAR_END',schema:1};
}
function normalized(rows,asOf){
 if(!Array.isArray(rows)||!rows.length||rows.length>MAX_ROWS||!Number.isFinite(asOf))throw Error('CACHE_SERIES_INVALID');
 return rows.map((r,i)=>{
  if(!Number.isSafeInteger(r.ts)||r.ts%60000!==0||r.ts+120000>asOf||(i&&r.ts<=rows[i-1].ts)||!fields.every(k=>typeof r[k]==='number'&&Number.isFinite(r[k])&&r[k]>0)||r.high<Math.max(r.open,r.close)||r.low>Math.min(r.open,r.close))throw Error('CACHE_BAR_INVALID');
  return {ts:r.ts,open:r.open,high:r.high,low:r.low,close:r.close};
 });
}
export function cacheAge(entry,now){
 if(!entry)return {state:'EMPTY'};
 if(!Number.isFinite(now)||!Number.isFinite(entry.verifiedAt)||!Number.isFinite(entry.rows?.at(-1)?.ts)||entry.verifiedAt>now||entry.rows.at(-1).ts>now)return {state:'INVALID_CLOCK'};
 const ageMs=now-entry.verifiedAt,barAgeMs=now-entry.rows.at(-1).ts;
 return {state:ageMs>24*H||barAgeMs>4*DAY?'STALE':'RECENT_ARCHIVE_ONLY',ageMs,barAgeMs};
}
export function mergeArchive(previous,fresh,now){
 const next=normalized(fresh,now);
 if(next.length<100)return {status:'REJECTED_SHORT_SNAPSHOT'};
 if(now-next.at(-1).ts>4*DAY)return {status:'REJECTED_STALE_SNAPSHOT'};
 if(!previous)return {status:'SEEDED',rows:next,added:next.length,overlap:0};
 const old=normalized(previous,now),oldLast=old.at(-1).ts;
 if(next.at(-1).ts<oldLast)return {status:'REJECTED_TIME_REGRESSION'};
 const a=new Map(old.map(r=>[r.ts,r])),b=new Map(next.map(r=>[r.ts,r]));
 const lo=Math.max(old[0].ts,next[0].ts),hi=Math.min(oldLast,next.at(-1).ts);
 if(lo>hi)return {status:'RESEED_REQUIRED_NO_OVERLAP'};
 let overlap=0;
 for(const r of old.filter(r=>r.ts>=lo&&r.ts<=hi)){
  const s=b.get(r.ts);
  if(!s)return {status:'QUARANTINED_MISSING_OVERLAP'};
  if(!fields.every(k=>Math.abs(r[k]-s[k])<=EPS))return {status:'QUARANTINED_REVISION'};
  overlap++;
 }
 if(next.some(r=>r.ts>=lo&&r.ts<=hi&&!a.has(r.ts)))return {status:'QUARANTINED_MISSING_OVERLAP'};
 if(overlap<20)return {status:'RESEED_REQUIRED_SHORT_OVERLAP',overlap};
 // No historical prepend; append only newly closed bars beyond previously archived end.
 const appended=next.filter(r=>r.ts>oldLast),all=[...old,...appended];
 const retained=all.slice(-MAX_ROWS);
 return {status:appended.length?'APPENDED':'UNCHANGED',rows:retained,added:appended.length,overlap,evicted:all.length-retained.length};
}
function checkFile(file){
 const s=fs.lstatSync(file);
 if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||(s.mode&0o077)!==0||s.uid!==process.getuid()||s.size>MAX_FILE)throw Error('CACHE_FILE_NOT_PRIVATE');
}
function load(file,key,now){
 try{checkFile(file);}catch(e){if(e.code==='ENOENT')return null;throw e;}
 const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
 let data;try{data=JSON.parse(fs.readFileSync(fd,'utf8'));}finally{fs.closeSync(fd);}
 if(typeof data?.body!=='string'||digest(data.body)!==data.sha256)throw Error('CACHE_CHECKSUM_MISMATCH');
 const body=JSON.parse(data.body);
 if(JSON.stringify(body.key)!==JSON.stringify(key)||!Number.isFinite(body.verifiedAt)||body.verifiedAt>now||body.verifiedAt<0)throw Error('CACHE_METADATA_MISMATCH');
 return {...body,rows:normalized(body.rows,body.verifiedAt)};
}
function atomic(file,value){
 const tmp=file+'.'+randomBytes(8).toString('hex')+'.tmp';
 let fd;
 try{fd=fs.openSync(tmp,'wx',0o600);fs.writeFileSync(fd,value,'utf8');fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;fs.renameSync(tmp,file);}
 finally{if(fd!==undefined)fs.closeSync(fd);try{fs.unlinkSync(tmp);}catch{}}
}
export function archiveSnapshot(config,id,fresh,now,gate){
 if(config.status!=='ENABLED')return {status:config.status};
 if(!['DUAL_SOURCE_CORROBORATED','TRIPLE_SOURCE_CORROBORATED'].includes(gate))return {status:'SKIPPED_UNCORROBORATED'};
 let dir,file,lock,lockFd,owned=false;
 try{
  dir=privateDir(config.dir);const key=keyOf(id),stem=key.symbol+'-'+key.provider+'-'+key.period+'-v1';
  file=path.join(dir,stem+'.json');lock=file+'.lock';const marker=file+'.quarantine';
  lockFd=fs.openSync(lock,'wx',0o600);owned=true;
  try{fs.lstatSync(marker);return {status:'QUARANTINED_PREVIOUS_CONFLICT'};}catch(e){if(e.code!=='ENOENT')throw e;}
  let prev;
  try{prev=load(file,key,now);}catch{
   atomic(marker,JSON.stringify({reason:'CORRUPT_OR_UNSAFE_CACHE',at:now}));
   return {status:'QUARANTINED_CORRUPT_CACHE'};
  }
  const age=cacheAge(prev,now),m=mergeArchive(prev?.rows,fresh,now);
  if(!m.rows){
   if(m.status.startsWith('QUARANTINED')||m.status.startsWith('RESEED_REQUIRED'))atomic(marker,JSON.stringify({reason:m.status,at:now}));
   return {status:m.status,previousAge:age.state,overlap:m.overlap??0};
  }
  const body=JSON.stringify({key,verifiedAt:now,rows:m.rows});
  atomic(file,JSON.stringify({sha256:digest(body),body}));
  return {status:m.status,count:m.rows.length,added:m.added,overlap:m.overlap,evicted:m.evicted??0,previousAge:age.state,latestTs:m.rows.at(-1).ts,usedForAnalysis:false};
 }catch(e){return {status:e?.code==='EEXIST'?'CACHE_LOCKED':'CACHE_IO_BLOCKED',error:safeError(e)};}
 finally{if(owned){try{fs.closeSync(lockFd);}catch{}try{fs.unlinkSync(lock);}catch{}}}
}
