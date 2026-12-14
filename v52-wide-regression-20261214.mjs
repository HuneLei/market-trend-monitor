// One-off V5.2 preregistered fresh 12-contract audit. Frozen algorithm and collector.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {fileURLToPath} from 'node:url';import {randomBytes} from 'node:crypto';import {spawnSync} from 'node:child_process';
import {buildShadowEntry} from './v51-shadow-audit.mjs';
import {compareHybrid} from './price-action-v51-wide.mjs';
import {errorCode,tickBand} from './v52-data-diagnostic.mjs';
export const COHORT=Object.freeze(['RU2705','SH2701','EG2701','AU2702','BR2702','M2705','NI2702','I2705','CF2705','SP2705','SA2705','Y2705']);
export const periods=s=>{if(!COHORT.includes(s))throw Error('INVALID_SYMBOL');return COHORT.indexOf(s)<4?[15,60]:[5,15,30,60];};
export const oldEnd=s=>s==='AU2702'?'2026-12-12 02:30:00':s==='NI2702'?'2026-12-12 01:00:00':'2026-12-11 23:00:00';
const target='2026-12-14 15:00:00',version='V5.2-stage1-fresh-20261214',root=path.dirname(fileURLToPath(import.meta.url));
const code=v=>typeof v==='string'&&/^[A-Z][A-Z0-9_]{0,80}$/.test(v)?v:null;
const n=v=>Number.isSafeInteger(v)&&v>=0?v:null, flag=v=>typeof v==='boolean'?v:null;
const time=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(v)&&Number.isFinite(Date.parse(v.replace(' ','T')+'+08:00'))?v:null;
const millis=v=>Date.parse(v.replace(' ','T')+'+08:00');
const safety={formalSignalsEnabled:false,eligibleForPromotion:false,rawHistoryExport:false,independentExchangeVerified:false};
const oldPass=(s,p)=>s!=='I2705'&&!(s==='CF2705'&&p===60);
export function fresh(s,d,snapshot){
 const end=time(d?.lastEnd),asOf=time(snapshot);
 return d?.status==='OK'&&!!end&&!!asOf&&end>oldEnd(s)&&end>=target&&end===d.latestExpectedEnd&&millis(end)+90000<=millis(asOf);
}
export function candidateEvidence(symbol,tq){
 const e=tq?.v52CandidateEvidence;
 if(symbol!=='CF2705'){if(e!==undefined)throw Error('CANDIDATE_SCOPE');return null;}
 if(!Array.isArray(e)||e.map(x=>x.period).join(',')!=='1,5,15,30,60')throw Error('CANDIDATE_EVIDENCE_MISSING');
 const allowed=['BASELINE_UNCHANGED','SNAPSHOT_TAIL_UNCHANGED','ROW_SYMBOL_MISMATCH','ROW_DURATION_MISMATCH','IDENTITY_WINDOW_REJECTED','PREFIX_NOT_FULLY_EXPLAINED','NON_PREFIX_ISOLATION_DENIED','ORIGINAL_GATES_REJECTED','PREFIX_ISOLATED_ORIGINAL_COLLECTOR_PASSED'];
 for(const x of e){
  if(!allowed.includes(x.decision)||x.period!==60&&(x.attempted!==false||x.isolated!==0||x.decision!=='BASELINE_UNCHANGED'))throw Error('CANDIDATE_SCOPE');
  if(x.period===60&&x.decision==='PREFIX_ISOLATED_ORIGINAL_COLLECTOR_PASSED'&&!(x.attempted===true&&x.baselineStatus==='FAILED'&&x.baselineError==='SESSION_BUCKET_MISMATCH'&&x.excludedMonth==='2017-05'&&Number.isSafeInteger(x.isolated)&&x.isolated>0&&Number.isSafeInteger(x.retained)&&x.retained>=400&&x.observed===x.isolated+x.retained&&x.candidateStatus==='OK'))throw Error('CANDIDATE_EVIDENCE_INVALID');
 }
 const x=e.at(-1);
 return {decision:x.decision,baselineStatus:code(x.baselineStatus),baselineError:code(x.baselineError),candidateStatus:code(x.candidateStatus),candidateError:code(x.candidateError),attempted:x.attempted===true,isolated:n(x.isolated),observed:n(x.observed),retained:n(x.retained),excludedMonth:x.excludedMonth==='2017-05'?'2017-05':null,firstRetained:time(x.firstRetained),windowLower:time(x.windowLower),listingDateVerified:false,nonCandidatePathsUnchanged:true};
}
const agg=a=>({latest:code(a?.latest),comparable:n(a?.comparable),matched:n(a?.matched),mismatch:n(a?.mismatch),incomplete:n(a?.incomplete)});
const strictAgg=a=>a?.latest==='MATCH'&&a.comparable>=10&&a.matched===a.comparable&&a.mismatch===0&&a.incomplete===0;
function context(c){return {status:code(c?.status),reason:code(c?.reason),direction:[-1,0,1].includes(c?.directionAlignment?.direction)?c.directionAlignment.direction:null,trendDirection:[-1,0,1].includes(c?.trendEnvironmentAlignment?.direction)?c.trendEnvironmentAlignment.direction:null,temporalAlignment:flag(c?.temporalAlignment),score:n(c?.score?.score),riskGate:code(c?.advancedRiskGate),formalSignalsEnabled:false};}
export function project(input,compare=compareHybrid){
 const {symbol,query,results,reliability,tq,history,provider,asOf}=input,ps=periods(symbol);
 if(provider!=='TQSDK'||query.symbol!==symbol||query.periods.join(',')!==ps.join(',')||query.backtest!==false||query.crossCheck!==true||results.length!==ps.length||reliability.length!==ps.length||ps.some(p=>results.filter(r=>r.period===p).length!==1||reliability.filter(r=>r.period===p).length!==1))throw Error('IDENTITY_GATE');
 const candidate=candidateEvidence(symbol,tq),snapshot=time(tq?.snapshotAt),rows=tq?.periods??[];
 const isFresh=new Map(ps.map(p=>[p,fresh(symbol,rows.find(d=>d.period===p),snapshot)]));
 // Freshness and the pre-existing I2705 hold are audit-only extra gates; frozen original outputs retained separately.
 const denied=p=>!isFresh.get(p)||symbol==='I2705';
 const h={...history};for(const p of ps)if(denied(p))delete h[p];
 const gated={...input,history:h,results:results.map(r=>denied(r.period)?{...r,status:'FAILED'}:r)};
 const wide=compare(gated);
 if(wide.version!=='V5.1-wide-shadow'||wide.symbol!==symbol||wide.formalSignalsEnabled!==false||wide.eligibleForPromotion!==false||wide.periods.length!==ps.length||ps.some(p=>wide.periods.filter(x=>x.period===p).length!==1)||!['allPeriods','standard15M60M'].every(k=>wide.contextComparisons?.[k]?.formalSignalsEnabled===false))throw Error('WIDE_GATE');
 const out=ps.map(p=>{
  const r=results.find(x=>x.period===p),q=reliability.find(x=>x.period===p),d=rows.find(x=>x.period===p),w=wide.periods.find(x=>x.period===p),a=agg(d?.aggregation??q.providerPeriod?.aggregation);
  const expected=oldPass(symbol,p),c=w.causality,ad=w.advanced;
  const oldCollector=symbol==='CF2705'&&p===60?candidate.baselineStatus:code(d?.status);
  const oldError=symbol==='CF2705'&&p===60?candidate.baselineError:errorCode(d?.error);
  const valid=!(denied(p))&&r.status==='PROVISIONAL'&&q.primary==='TQSDK'&&w.shadowStatus==='OK'&&w.formalSignalsEnabled===false&&c?.passed===true&&c.prefixPass===true&&c.chronological===true&&c.duplicateConfirmations===0&&d?.missingCount===0&&d?.recentMissingCount===0&&d?.count>=400&&ad?.historyCount===d.count&&strictAgg(a);
  if(w.shadowStatus==='OK'&&!valid)throw Error('UNEXPECTED_ADVANCED_PASS');
  if(symbol==='CF2705'&&p===60&&candidate.decision==='PREFIX_ISOLATED_ORIGINAL_COLLECTOR_PASSED'&&(d?.status!=='OK'||d?.count<400))throw Error('CANDIDATE_POST_GATE');
  return {period:p,oldExpectedPass:expected,oldEnd:oldEnd(symbol),fresh:isFresh.get(p),lastEnd:time(d?.lastEnd),latestExpectedEnd:time(d?.latestExpectedEnd),originalCollectorStatus:oldCollector,originalCollectorError:oldError,collectorStatus:code(d?.status),collectorError:errorCode(d?.error),count:n(d?.count),missing:n(d?.missingCount),recentMissing:n(d?.recentMissingCount),sourceStatus:code(r.status),grade:code(q.grade),sourceReason:code(q.sourceCheck?.reason),cross:{overlap:n(q.cross?.overlap),matched:n(q.cross?.matched),closeMatched:n(q.cross?.closeMatched),latestSameTime:flag(q.cross?.latestSameTime),latestCloseMatch:flag(q.cross?.latestCloseMatch),latestCloseBand:tickBand(q.diagnostic?.latest?.primary?.close,q.diagnostic?.latest?.secondary?.close,tq?.contract?.tick)},aggregation:a,pass:valid,status:valid?'OK':'BLOCKED',reason:valid?null:symbol==='I2705'?'I2705_EXISTING_HOLD':!isFresh.get(p)?'NEW_CLOSED_BAR_UNVERIFIED':code(w.reason)??'ORIGINAL_GATE',baselineState:valid?code(w.baseline?.state):null,advancedState:valid?code(ad.state):null,baselineDirection:valid?w.baseline.direction:null,advancedDirection:valid?ad.direction:null,stateAgreement:valid?flag(ad.stateAgreement):null,directionAgreement:valid?flag(ad.directionAgreement):null,causality:valid?{passed:true,prefixPass:true,chronological:true,duplicateConfirmations:0,comparedSnapshots:n(c.comparedSnapshots),fullSnapshots:n(c.fullSnapshots)}:null,formalSignalsEnabled:false};
 });
 return {version,symbol,asOf:typeof asOf==='string'&&/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(asOf)?asOf:null,snapshot,collectorStage:code(tq?.stage),collectorError:errorCode(tq?.error),minuteCount:n(tq?.minuteValidation?.count),collectorInvocations:1,sameSnapshot:true,periods:out,candidate,contexts:{allPeriods:context(wide.contextComparisons.allPeriods),standard15M60M:context(wide.contextComparisons.standard15M60M)},...safety};
}
export function buildEntry(source,symbol){
 periods(symbol);let e=buildShadowEntry(source);
 const imp="import {compareHybrid} from './price-action-v51-shadow.mjs';",call="compareHybrid({symbol,query,results,reliability,history,spec:providerSpec,contextV4,opportunity,provider,asOf:new Date(NOW).toISOString()})",collector="['tq_collect.py']";
 if([imp,call,collector].some(x=>e.split(x).length!==2))throw Error('ENTRY_ANCHOR');
 e=e.replace(imp,"import {project} from './v52-wide-regression-20261214.mjs';").replace(call,"project({symbol,query,results,reliability,tq,history,spec:providerSpec,contextV4,opportunity,provider,asOf:new Date(NOW).toISOString()})");
 return symbol==='CF2705'?e.replace(collector,"['v52_cf_history_candidate.py']"):e;
}
export function validReport(r){
 if(!r||r.version!==version||!COHORT.includes(r.symbol)||Object.keys(safety).some(k=>r[k]!==false)||r.failed===true||r.collectorInvocations!==1||r.sameSnapshot!==true||!Array.isArray(r.periods)||r.periods.map(p=>p.period).join(',')!==periods(r.symbol).join(',')||!['allPeriods','standard15M60M'].every(k=>r.contexts?.[k]?.formalSignalsEnabled===false))return false;
 if(r.symbol==='CF2705'?!r.candidate||r.candidate.nonCandidatePathsUnchanged!==true:r.candidate!==null)return false;
 return r.periods.every(p=>p.formalSignalsEnabled===false&&p.oldExpectedPass===oldPass(r.symbol,p.period)&&typeof p.fresh==='boolean'&&typeof p.pass==='boolean'&&(p.pass?p.status==='OK'&&r.symbol!=='I2705'&&p.fresh&&p.sourceStatus==='PROVISIONAL'&&p.collectorStatus==='OK'&&p.count>=400&&p.missing===0&&p.recentMissing===0&&strictAgg(p.aggregation)&&p.causality?.passed===true&&p.causality.prefixPass===true&&p.causality.chronological===true&&p.causality.duplicateConfirmations===0:p.status==='BLOCKED'));
}
export function summarize(reports){
 const seen=new Set(),valid=[],invalid=[],failed=[];
 for(const r of reports){if(!COHORT.includes(r?.symbol)||seen.has(r.symbol)){invalid.push('INVALID_OR_DUPLICATE');continue;}seen.add(r.symbol);if(r.failed===true){failed.push(r.symbol);continue;}if(!validReport(r)){invalid.push(r.symbol);continue;}valid.push(r);}
 const all=valid.flatMap(r=>r.periods.map(p=>({...p,symbol:r.symbol}))),passes=all.filter(p=>p.pass),loss=all.filter(p=>p.oldExpectedPass&&!p.pass),cf=valid.find(r=>r.symbol==='CF2705'),cp=cf?.periods.find(p=>p.period===60),i=valid.find(r=>r.symbol==='I2705'),a=all.reduce((s,p)=>{for(const k of ['comparable','matched','mismatch','incomplete'])s[k]+=p.aggregation[k]??0;return s;},{comparable:0,matched:0,mismatch:0,incomplete:0});
 const complete=valid.length===12&&all.length===40&&!invalid.length&&!failed.length;
 const reproduced=cp?.pass===true&&cf.candidate.decision==='PREFIX_ISOLATED_ORIGINAL_COLLECTOR_PASSED',untriggered=cp?.pass===true&&cf.candidate.decision==='BASELINE_UNCHANGED';
 return {version,expectedReports:12,expectedPeriods:40,receivedReports:valid.length,receivedPeriods:all.length,complete,invalid,failed,missing:COHORT.filter(s=>!seen.has(s)),freshPeriods:all.filter(p=>p.fresh).length,passes:passes.length,blocked:all.length-passes.length,oldReferencePass:35,oldNormalPass:passes.filter(p=>p.oldExpectedPass).length,oldNormalLost:loss.map(p=>({symbol:p.symbol,period:p.period,reason:p.reason})),aggregation:a,causalPass:passes.filter(p=>p.causality?.passed).length,comparedSnapshots:passes.reduce((s,p)=>s+(p.causality?.comparedSnapshots??0),0),directionAgreement:passes.filter(p=>p.directionAgreement).length,stateAgreement:passes.filter(p=>p.stateAgreement).length,cfCandidate:cf?.candidate??null,cfReproducedAndPassed:reproduced,cfUntriggeredNativePass:untriggered,iExistingHold:i?.periods.every(p=>p.status==='BLOCKED'&&p.reason==='I2705_EXISTING_HOLD')??false,iObservedSourceConflicts:i?.periods.filter(p=>p.grade==='D_SOURCE_CONFLICT').length??null,researchRegressionConditionsMet:complete&&all.every(p=>p.fresh)&&loss.length===0&&passes.length===36&&reproduced&&i?.periods.every(p=>!p.pass)===true,reports:valid,...safety};
}
function run(){
 const symbol=process.env.AUDIT_SYMBOL;periods(symbol);
 if(process.env.GITHUB_ACTIONS!=='true'||process.env.GITHUB_RUN_ATTEMPT!=='1')throw Error('ONE_OFF_CI_ONLY');
 const start=performance.now(),dir=fs.mkdtempSync(path.join(os.tmpdir(),'v52-fresh-')),script=path.join(root,'.v52-fresh-'+randomBytes(12).toString('hex')+'.mjs'),file=path.join(dir,'report.json');let report;
 try{
  fs.writeFileSync(script,buildEntry(fs.readFileSync(path.join(root,'analyze.mjs'),'utf8'),symbol),{flag:'wx',mode:0o600});
  const p=spawnSync(process.execPath,[script],{cwd:root,env:{...process.env,MARKET_PROVIDER:'TQSDK',MARKET_QUERY_TEXT:'',MARKET_QUERY_JSON:JSON.stringify({symbol,periods:periods(symbol),profile:'QUICK',backtest:false,crossCheck:true,fundamentals:false}),V51_RESULT_PATH:file},stdio:'ignore',timeout:240000});
  if(p.error||p.status!==0||!fs.existsSync(file))throw Error(p.error?.code==='ETIMEDOUT'?'AUDIT_TIMEOUT':'AUDIT_PROCESS_FAILED');
  report=JSON.parse(fs.readFileSync(file,'utf8'));if(!validReport(report)||report.symbol!==symbol)throw Error('AUDIT_REPORT_GATE');
 }catch(e){report={version,symbol,failed:true,reason:code(e.message)??'AUDIT_ERROR',periods:[],...safety};process.exitCode=1;}
 finally{fs.rmSync(script,{force:true});fs.rmSync(dir,{recursive:true,force:true});}
 report.elapsedMs=Math.round(performance.now()-start);
 fs.mkdirSync('v52-fresh-results',{recursive:true});fs.writeFileSync(path.join('v52-fresh-results',symbol+'.json'),JSON.stringify(report,null,2),{flag:'wx'});
 console.log('V52_FRESH_BEGIN');console.log(JSON.stringify(report));console.log('V52_FRESH_END');
}
function summary(){
 const files=d=>fs.existsSync(d)?fs.readdirSync(d,{withFileTypes:true}).flatMap(x=>x.isDirectory()?files(path.join(d,x.name)):[path.join(d,x.name)]):[];
 const reports=files('v52-fresh-artifacts').filter(f=>f.endsWith('.json')).map(f=>{try{return JSON.parse(fs.readFileSync(f,'utf8'));}catch{return null;}});
 const r=summarize(reports);fs.mkdirSync('v52-fresh-summary',{recursive:true});fs.writeFileSync('v52-fresh-summary/summary.json',JSON.stringify(r,null,2),{flag:'wx'});
 console.log('V52_FRESH_SUMMARY_BEGIN');console.log(JSON.stringify(r));console.log('V52_FRESH_SUMMARY_END');
 if(!r.researchRegressionConditionsMet)process.exitCode=1;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){if(process.argv[2]==='--summary')summary();else run();}
