import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {randomBytes} from 'node:crypto';import {spawnSync} from 'node:child_process';
import {buildShadowEntry} from './v51-shadow-audit.mjs';
import {project} from './v52-data-diagnostic.mjs';
import {compareHybrid} from './price-action-v51-shadow.mjs';
export function candidateReport({symbol,query,results,reliability,tq,history,spec,contextV4,opportunity,provider,asOf}){
 const base=project({symbol,query,results,reliability,tq,provider,asOf});
 if(symbol!=='CF2705')throw Error('CANDIDATE_SYMBOL');
 const hybrid=compareHybrid({symbol,query,results,reliability,history,spec,contextV4,opportunity,provider,asOf});
 if(hybrid.formalSignalsEnabled!==false||hybrid.eligibleForPromotion!==false)throw Error('CANDIDATE_SAFETY');
 const e=tq?.v52CandidateEvidence;
 if(!Array.isArray(e)||e.map(x=>x.period).join(',')!=='1,5,15,30,60')throw Error('CANDIDATE_EVIDENCE_MISSING');
 const allowed=['BASELINE_UNCHANGED','SNAPSHOT_TAIL_UNCHANGED','ROW_SYMBOL_MISMATCH','ROW_DURATION_MISMATCH','IDENTITY_WINDOW_REJECTED','PREFIX_NOT_FULLY_EXPLAINED','NON_PREFIX_ISOLATION_DENIED','ORIGINAL_GATES_REJECTED','PREFIX_ISOLATED_ORIGINAL_COLLECTOR_PASSED'];
 const safeCode=v=>typeof v==='string'&&/^[A-Z_]{1,60}$/.test(v)?v:null;
 const num=v=>Number.isSafeInteger(v)&&v>=0?v:null;
 const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(v)?v:null;
 const evidence=e.map(x=>{
  if(!allowed.includes(x.decision)||x.period!==60&&(x.attempted||x.isolated!==0||x.decision!=='BASELINE_UNCHANGED'))throw Error('CANDIDATE_SCOPE');
  return {period:x.period,baselineStatus:safeCode(x.baselineStatus),baselineError:safeCode(x.baselineError),decision:x.decision,attempted:x.attempted===true,isolated:num(x.isolated),observed:num(x.observed),retained:num(x.retained),excludedMonth:x.excludedMonth==='2017-05'?x.excludedMonth:null,firstRetained:date(x.firstRetained),windowLower:date(x.windowLower),candidateStatus:safeCode(x.candidateStatus),candidateError:safeCode(x.candidateError),listingDateVerified:false};
 });
 return {...base,version:'V5.2-cf-history-candidate',mode:'CANDIDATE_ONLY',evidence,advanced:hybrid.periods.map(p=>({period:p.period,status:p.shadowStatus,reason:p.reason,historyCount:p.advanced?.historyCount??null})),formalSignalsEnabled:false,eligibleForPromotion:false,rawHistoryExport:false};
}
export function buildCandidateEntry(source){
 const old="import {compareHybrid} from './price-action-v51-shadow.mjs';",call="compareHybrid({symbol,query,results,reliability,history,spec:providerSpec,contextV4,opportunity,provider,asOf:new Date(NOW).toISOString()})",collector="['tq_collect.py']";
 const entry=buildShadowEntry(source);
 if([old,call,collector].some(a=>entry.split(a).length!==2))throw Error('CANDIDATE_ANCHOR');
 return entry.replace(old,"import {candidateReport} from './v52-cf-history-candidate.mjs';").replace(call,"candidateReport({symbol,query,results,reliability,tq,history,spec:providerSpec,contextV4,opportunity,provider,asOf:new Date(NOW).toISOString()})").replace(collector,"['v52_cf_history_candidate.py']");
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.resolve('v52-cf-history-candidate.mjs')){
 if(process.env.GITHUB_ACTIONS!=='true'||process.env.AUDIT_SYMBOL!=='CF2705')throw Error('CI_ONLY');
 let report;
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v52-candidate-')),script='.v52-candidate-'+randomBytes(12).toString('hex')+'.mjs',out=path.join(dir,'out.json');
 try{
  fs.writeFileSync(script,buildCandidateEntry(fs.readFileSync('analyze.mjs','utf8')),{flag:'wx',mode:0o600});
  const p=spawnSync(process.execPath,[script],{env:{...process.env,MARKET_PROVIDER:'TQSDK',MARKET_QUERY_TEXT:'',MARKET_QUERY_JSON:JSON.stringify({symbol:'CF2705',periods:[5,15,30,60],profile:'QUICK',backtest:false,crossCheck:true,fundamentals:false}),V51_RESULT_PATH:out},stdio:'ignore',timeout:240000});
  if(p.error||p.status!==0||!fs.existsSync(out))throw Error('CANDIDATE_PROCESS_FAILED');
  report=JSON.parse(fs.readFileSync(out,'utf8'));
  if(report.version!=='V5.2-cf-history-candidate'||report.symbol!=='CF2705'||report.rawHistoryExport!==false||report.formalSignalsEnabled!==false||report.eligibleForPromotion!==false)throw Error('CANDIDATE_REPORT_GATE');
 }catch{report={version:'V5.2-cf-history-candidate',symbol:'CF2705',status:'FAILED',reason:'CANDIDATE_PROCESS_OR_REPORT_FAILED',formalSignalsEnabled:false,eligibleForPromotion:false,rawHistoryExport:false};process.exitCode=1;}
 finally{fs.rmSync(script,{force:true});fs.rmSync(dir,{recursive:true,force:true});}
 fs.mkdirSync('v52-cf-candidate-results',{recursive:true});fs.writeFileSync('v52-cf-candidate-results/report.json',JSON.stringify(report,null,2));console.log('V52_CF_CANDIDATE_BEGIN');console.log(JSON.stringify(report));console.log('V52_CF_CANDIDATE_END');
}
