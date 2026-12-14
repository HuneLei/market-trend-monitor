// Stage2 targeted diagnostic. Read-only original analysis, never changes eligibility.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {fileURLToPath} from 'node:url';import {randomBytes} from 'node:crypto';import {spawnSync} from 'node:child_process';
import {buildShadowEntry} from './v51-shadow-audit.mjs';
import {errorCode} from './v52-data-diagnostic.mjs';
export const COHORT=['SH2701','I2705','AU2702'],PERIODS=[15,30,60];
const version='V5.2-stage2-timing-diagnostic',root=path.dirname(fileURLToPath(import.meta.url)),target=Date.parse('2026-12-14T15:00:00+08:00'),checkpoint=target+20*60000;
const safe={formalSignalsEnabled:false,eligibleForPromotion:false,rawHistoryExport:false,independentExchangeVerified:false,calendarVerified:false,sessionVerified:false};
const label=t=>Number.isSafeInteger(t)?new Date(t+8*3600000).toISOString().slice(0,19).replace('T',' '):null;
const code=v=>typeof v==='string'&&/^[A-Z][A-Z0-9_]{0,80}$/.test(v)?v:null;
const fields=['open','high','low','close'],eq=(a,b,k)=>Number.isFinite(a?.[k])&&Number.isFinite(b?.[k])&&Math.abs(a[k]-b[k])<1e-7;
export function timing(primary,normalized,secondary,period,now){
 if(!PERIODS.includes(period)||!Number.isSafeInteger(now))throw Error('TIMING_INPUT');
 const a=primary.find(x=>x.ts===target),b=normalized.find(x=>x.ts===target);
 const atCheckpoint=normalized.filter(r=>r.ts+period*60000<=checkpoint);
 const slice=primary.filter(r=>r.ts<=target).slice(-100),m=new Map(normalized.map(r=>[r.ts,r]));
 const compare=k=>{const pairs=slice.map(r=>[r,m.get(r[k])]).filter(x=>x[1]);return {overlap:pairs.length,exact:pairs.filter(([a,b])=>fields.every(k=>eq(a,b,k))).length,close:pairs.filter(([a,b])=>eq(a,b,'close')).length};};
 return {primaryLast:label(primary.at(-1)?.ts),normalizedLastBeforeFilter:label(normalized.at(-1)?.ts),legacyLastAfterFilter:label(secondary.at(-1)?.ts),now:label(now),normalizedCount:normalized.length,legacyCount:secondary.length,checkpoint:label(checkpoint),checkpointLegacyLast:label(atCheckpoint.at(-1)?.ts),target:label(target),targetPrimaryPresent:!!a,targetSecondaryPresent:!!b,targetExcludedAtCheckpoint:!!b&&!atCheckpoint.some(r=>r.ts===target),targetSameTimeFieldMatches:a&&b?Object.fromEntries(fields.map(k=>[k,eq(a,b,k)])):null,endLabelEvidence:compare('ts'),startLabelEvidence:compare('startTs'),retrospectiveCheckpointOnly:true};
}
export function buildEntry(source,s){
 if(!COHORT.includes(s))throw Error('SCOPE');let e=buildShadowEntry(source);
 const imp="import {compareHybrid} from './price-action-v51-shadow.mjs';",call="compareHybrid({symbol,query,results,reliability,history,spec:providerSpec,contextV4,opportunity,provider,asOf:new Date(NOW).toISOString()})",collector="['tq_collect.py']",filter="const secondary=n.rows.filter(r=>r.ts+period*60000<=NOW);";
 if([imp,call,collector,filter].some(x=>e.split(x).length!==2))throw Error('ENTRY_ANCHOR');
 return e.replace(imp,"import {timing,project} from './v52-stage2-timing.mjs';\nconst stage2Timing=new Map();").replace(collector,"['v52_stage2_reference.py']").replace(filter,filter+"\n  stage2Timing.set(period,timing(primary,n.rows,secondary,period,NOW));").replace(call,"project({symbol,query,results,reliability,tq,provider,asOf:new Date(NOW).toISOString(),stage2Timing})");
}
export function project({symbol,query,results,reliability,tq,provider,asOf,stage2Timing}){
 if(!COHORT.includes(symbol)||provider!=='TQSDK'||query.symbol!==symbol||query.periods.join(',')!=='15,30,60'||query.backtest!==false||query.crossCheck!==true||results.length!==3||reliability.length!==3)throw Error('IDENTITY_GATE');
 const reference=tq?.v52Stage2Reference??null;
 if(reference&&(reference.calendarVerified!==false||reference.sessionVerified!==false||reference.independentExchangeVerified!==false))throw Error('REFERENCE_FLAG');
 return {version,symbol,asOf,collectorInvocations:1,diagnosticOnly:true,i2705Hold:symbol==='I2705',cfCandidateUntouched:true,reference,periods:PERIODS.map(p=>{
  const r=results.find(x=>x.period===p),q=reliability.find(x=>x.period===p),d=tq?.periods?.find(x=>x.period===p),a=d?.aggregation;
  return {period:p,collectorStatus:code(d?.status),collectorError:errorCode(d?.error),lastEnd:d?.lastEnd??null,missing:d?.missingCount??null,aggregation:a?{latest:code(a.latest),comparable:a.comparable,matched:a.matched,mismatch:a.mismatch,incomplete:a.incomplete}:null,originalSourceStatus:code(r?.status),originalGrade:code(q?.grade),originalReason:code(q?.sourceCheck?.reason),originalLatestSameTime:q?.cross?.latestSameTime??null,originalLatestCloseMatch:q?.cross?.latestCloseMatch??null,timing:stage2Timing.get(p)??null,diagnosticStatus:'NO_RELEASE_CHANGE',formalSignalsEnabled:false};
 }),...safe};
}
function run(){
 const s=process.env.AUDIT_SYMBOL;if(!COHORT.includes(s)||process.env.GITHUB_ACTIONS!=='true'||process.env.GITHUB_RUN_ATTEMPT!=='1')throw Error('ONE_OFF_SCOPE');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v52-stage2-')),script=path.join(root,'.v52-stage2-'+randomBytes(12).toString('hex')+'.mjs'),file=path.join(dir,'out.json');let r;
 try{
  fs.writeFileSync(script,buildEntry(fs.readFileSync(path.join(root,'analyze.mjs'),'utf8'),s),{flag:'wx',mode:0o600});
  const p=spawnSync(process.execPath,[script],{cwd:root,env:{...process.env,MARKET_PROVIDER:'TQSDK',MARKET_QUERY_TEXT:'',MARKET_QUERY_JSON:JSON.stringify({symbol:s,periods:PERIODS,profile:'QUICK',backtest:false,crossCheck:true,fundamentals:false}),V51_RESULT_PATH:file},stdio:'ignore',timeout:240000});
  if(p.error||p.status!==0||!fs.existsSync(file))throw Error('DIAGNOSTIC_PROCESS_FAILED');
  r=JSON.parse(fs.readFileSync(file,'utf8'));if(r.symbol!==s||r.version!==version||Object.keys(safe).some(k=>r[k]!==false)||r.periods?.length!==3)throw Error('REPORT_GATE');
 }catch(e){r={version,symbol:s,status:'FAILED',reason:code(e.message)??'DIAGNOSTIC_FAILED',...safe};process.exitCode=1;}
 finally{fs.rmSync(script,{force:true});fs.rmSync(dir,{recursive:true,force:true});}
 fs.mkdirSync('v52-stage2-results',{recursive:true});fs.writeFileSync(path.join('v52-stage2-results',s+'.json'),JSON.stringify(r,null,2),{flag:'wx'});
 console.log('V52_STAGE2_BEGIN');console.log(JSON.stringify(r));console.log('V52_STAGE2_END');
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))run();
