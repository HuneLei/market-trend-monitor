// ChatGPT workbench routing and read-only V5.2 report bridge; original engines frozen.
import {integrate,COHORT} from './v52-integrated.mjs';
const REPO='HuneLei/market-trend-monitor';
const gate=(ok,reason)=>{if(!ok)throw Error(reason);};
const positive=x=>Number.isSafeInteger(x)&&x>0;
const sha=x=>typeof x==='string'&&/^[0-9a-f]{40}$/.test(x);
const digest=x=>typeof x==='string'&&/^sha256:[0-9a-f]{64}$/.test(x);
const contract=x=>typeof x==='string'&&/^[A-Z]{1,3}\d{4}$/.test(x)&&Number(x.slice(-2))>=1&&Number(x.slice(-2))<=12;
const eq=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>x===b[i]);
const sort=p=>[...p].sort((a,b)=>a==='D'?1:b==='D'?-1:a-b);
export function route({market='FUTURES',symbol,periods,mode='V52',analysis='QUICK'}={}){
 gate(['FUTURES','EQUITY','INDEX'].includes(market)&&['QUICK','BACKTEST'].includes(analysis),'ROUTE_GATE');
 const fut=market==='FUTURES',allowed=fut?[5,15,30,60]:[5,15,30,60,'D'];
 const ps=periods??(fut?[15,60]:[15,60,'D']);
 gate(Array.isArray(ps)&&ps.length>0&&new Set(ps).size===ps.length&&ps.every(p=>allowed.includes(p)),'PERIOD_GATE');
 if(!fut){
  gate(typeof symbol==='string'&&/^(SH|SZ)\d{6}$/.test(symbol)&&analysis==='QUICK','EQUITY_ROUTE_GATE');
  return {market,display:'EQUITY_EXISTING',queryFile:'equity-query.json',query:{symbol,periods:sort(ps)},bridge:false,holdPeriods:[],dailyEntryChanged:false};
 }
 gate(contract(symbol)&&['V52','V51','V41'].includes(mode),'FUTURES_ROUTE_GATE');
 const held=symbol==='I2705'?ps:symbol==='CF2705'?ps.filter(p=>p===60):[];
 if(held.length===ps.length)return {market,display:'BLOCKED_EXISTING_HOLD',queryFile:null,query:null,bridge:false,holdPeriods:sort(held),dailyEntryChanged:false};
 const bridge=mode==='V52'&&analysis==='QUICK'&&COHORT.includes(symbol);
 const display=bridge?'V52_RESTRICTED':mode==='V41'?'V41_ONLY':'V51_EXISTING';
 const reason=mode==='V52'&&!bridge?(analysis==='BACKTEST'?'LEGACY_BACKTEST_ONLY':'OUTSIDE_V52_COHORT'):null;
 return {market,display,reason,queryFile:'query.json',query:{symbol,periods:sort(ps),profile:analysis==='BACKTEST'?'RESEARCH':'QUICK',backtest:analysis==='BACKTEST',crossCheck:true,engine:mode==='V41'?'V41_ONLY':'HYBRID'},bridge,holdPeriods:sort(held),dailyEntryChanged:false};
}
export function validateRequest(q){
 gate(q?.version==='V5.2-display-request-v1'&&q.mode==='V52'&&typeof q.requestId==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(q.requestId)&&positive(q.sourceRunId)&&positive(q.sourceAttempt)&&sha(q.sourceSha)&&positive(q.artifactId)&&digest(q.artifactDigest),'REQUEST_GATE');
 const r=route({symbol:q.symbol,periods:q.periods,mode:q.mode});
 gate(r.bridge&&eq(q.periods,r.query.periods),'REQUEST_SCOPE_GATE');
 return q;
}
export function validateSource(q,run,artifact){
 validateRequest(q);
 gate(run?.id===q.sourceRunId&&run.run_attempt===q.sourceAttempt&&run.head_sha===q.sourceSha&&run.path==='.github/workflows/on-demand.yml'&&run.head_repository?.full_name===REPO&&run.status==='completed'&&['success','failure'].includes(run.conclusion),'SOURCE_RUN_GATE');
 gate(artifact?.id===q.artifactId&&artifact.name==='market-report'&&artifact.expired===false&&artifact.digest===q.artifactDigest&&artifact.workflow_run?.id===q.sourceRunId&&artifact.workflow_run.head_sha===q.sourceSha&&positive(artifact.size_in_bytes)&&artifact.size_in_bytes<=2*1024*1024,'ARTIFACT_GATE');
 gate(Number.isFinite(Date.parse(run.created_at))&&Number.isFinite(Date.parse(run.updated_at))&&Date.parse(run.updated_at)>=Date.parse(run.created_at),'RUN_TIME_GATE');
}
export function project(q,run,artifact,report){
 validateSource(q,run,artifact);
 const g=Date.parse(report?.generatedAt);
 gate(report?.query?.symbol===q.symbol&&eq(report.query.periods,q.periods)&&report.query.backtest===false&&report.query.profile==='QUICK'&&Number.isFinite(g)&&g>=Date.parse(run.created_at)&&g<=Date.parse(run.updated_at),'REPORT_IDENTITY_OR_TIME_GATE');
 const p=integrate(report,{mode:'HYBRID'});
 gate(p.formalSignalsEnabled===false&&p.eligibleForPromotion===false&&p.realChartEnabled===false&&p.publicChartExport===false&&p.publicHistoryExport===false&&p.marketRequests===0,'PROJECTION_GATE');
 if(run.conclusion!=='success')gate(p.model.periods.some(x=>!x.baseAvailable),'FAILED_RUN_NOT_EXPLAINED');
 return {version:'V5.2-chatgpt-restricted-v1',requestId:q.requestId,sourceRunId:q.sourceRunId,sourceSha:q.sourceSha,sourceAttempt:q.sourceAttempt,artifactId:q.artifactId,artifactDigest:q.artifactDigest,sourceConclusion:run.conclusion,artifactProvenanceVerified:true,independentExchangeVerified:false,sourceAuthenticated:false,historicalOnly:true,requestedDisplay:'V52',actualDisplay:p.view==='V41_ONLY'?'V41_BASELINE_RESTRICTED':'V52_RESTRICTED',projection:p,formalSignalsEnabled:false,eligibleForPromotion:false,realChartEnabled:false,publicHistoryExport:false,publicChartExport:false,marketRequests:0};
}
