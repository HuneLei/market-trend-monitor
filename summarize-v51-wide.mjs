// Aggregate-only wide shadow audit summary. Missing/invalid results never count as passes.
import fs from 'node:fs';import path from 'node:path';
import {COHORT,PERIODS} from './price-action-v51-wide.mjs';
const files=d=>fs.existsSync(d)?fs.readdirSync(d,{withFileTypes:true}).flatMap(x=>x.isDirectory()?files(path.join(d,x.name)):[path.join(d,x.name)]):[];
const inc=(o,k)=>o[k]=(o[k]??0)+1,empty=()=>({expected:COHORT.length,baselinePass:0,shadowPass:0,directionAgreement:0,stateAgreement:0,causalPass:0,comparedSnapshots:0,grades:{},blockedReasons:{},confirmedEvents:0,candidateEvents:0,invalidatedEvents:0,aggregationComparable:0,aggregationMatched:0,aggregationIncomplete:0,aggregationMismatch:0});
const reports=[],failed=[],invalid=[],seen=new Set();
for(const f of files('v51-wide-artifacts').filter(f=>f.endsWith('.json'))){
 try{
  const r=JSON.parse(fs.readFileSync(f,'utf8'));
  if(!COHORT.includes(r.symbol)||seen.has(r.symbol)||r.version!=='V5.1-wide-shadow'||r.formalSignalsEnabled!==false||r.eligibleForPromotion!==false){invalid.push(r.symbol??'UNKNOWN');continue;}
  seen.add(r.symbol);
  if(r.status==='FAILED'){failed.push({symbol:r.symbol,reason:r.reason});continue;}
  if(!Array.isArray(r.periods)||r.periods.length!==4||!PERIODS.every(p=>r.periods.filter(x=>x.period===p).length===1)||r.periods.some(p=>!['OK','BLOCKED'].includes(p.shadowStatus)||p.formalSignalsEnabled!==false||(p.shadowStatus==='OK'&&(!p.causality?.passed||p.baseline?.status!=='PROVISIONAL'||p.evidence?.aggregation?.latest!=='MATCH'||p.evidence?.missingCount!==0||p.evidence.aggregation.mismatch!==0||p.evidence.aggregation.incomplete!==0||p.evidence.aggregation.comparable<10||p.evidence.aggregation.matched!==p.evidence.aggregation.comparable)))||!['allPeriods','standard15M60M'].every(k=>r.contextComparisons?.[k]?.formalSignalsEnabled===false)){invalid.push(r.symbol);continue;}
  reports.push(r);
 }catch{invalid.push('UNREADABLE_REPORT');}
}
const byPeriod=Object.fromEntries(PERIODS.map(p=>[p,empty()])),bySymbol=[],contexts={allPeriods:{observed:0,available:0,directionAligned:0,trendAligned:0,temporalAligned:0,riskGate:0,riskPlanned:0,blockers:{}},standard15M60M:{observed:0,available:0,directionAligned:0,trendAligned:0,temporalAligned:0,riskGate:0,riskPlanned:0,blockers:{}}};
for(const r of reports){
 for(const p of r.periods){
  const t=byPeriod[p.period],a=p.evidence?.aggregation;
  t.baselinePass+=+(p.baseline?.status==='PROVISIONAL');inc(t.grades,p.evidence?.grade??'UNKNOWN');
  if(a){for(const [key,name] of [['comparable','aggregationComparable'],['matched','aggregationMatched'],['incomplete','aggregationIncomplete'],['mismatch','aggregationMismatch']])if(Number.isInteger(a[key]))t[name]+=a[key];}
  if(p.shadowStatus!=='OK'){inc(t.blockedReasons,p.reason??'UNKNOWN');continue;}
  t.shadowPass++;t.causalPass+=+p.causality.passed;t.comparedSnapshots+=p.causality.comparedSnapshots;t.directionAgreement+=+p.advanced.directionAgreement;t.stateAgreement+=+p.advanced.stateAgreement;
  for(const [key,count] of Object.entries(p.advanced.eventCounts??{})){if(key.endsWith(':CONFIRMED'))t.confirmedEvents+=count;else if(key.endsWith(':CANDIDATE'))t.candidateEvents+=count;else if(key.endsWith(':INVALIDATED'))t.invalidatedEvents+=count;}
 }
 for(const [k,t] of Object.entries(contexts)){const c=r.contextComparisons[k];t.observed++;if(c.status!=='RESEARCH_ONLY'){inc(t.blockers,c.reason??'UNKNOWN');continue;}t.available++;t.directionAligned+=+(c.directionAlignment.direction!==0);t.trendAligned+=+(c.trendEnvironmentAlignment.direction!==0);t.temporalAligned+=+(c.temporalAlignment===true);t.riskGate+=+(c.advancedRiskGate==='RESEARCH_SCENARIO_ONLY');t.riskPlanned+=c.riskScenarios.filter(s=>s.status==='PLANNED').length;for(const b of c.score.blockers)inc(t.blockers,b);}
 bySymbol.push({symbol:r.symbol,elapsedMs:r.elapsedMs,periods:r.periods.map(p=>({period:p.period,baseline:p.baseline.status,grade:p.evidence?.grade,shadow:p.shadowStatus,reason:p.reason,state:p.advanced?.state,direction:p.advanced?.direction,phase:p.advanced?.lifecycle?.phase,causality:p.causality?.passed})),contexts:r.contextComparisons});
}
const out={version:'V5.1-wide-shadow',referenceRun:48999943989,expectedReports:COHORT.length,receivedReports:reports.length,expectedPeriods:COHORT.length*PERIODS.length,receivedPeriods:reports.reduce((s,r)=>s+r.periods.length,0),complete:reports.length===COHORT.length&&!failed.length&&!invalid.length,missing:COHORT.filter(x=>!seen.has(x)),failed,invalid,byPeriod,contexts,bySymbol,formalSignalsEnabled:false,eligibleForPromotion:false,note:'Counts are overlapping historical events and prefix checks, not labeled accuracy, profitability or fresh independent temporal evidence. Same-provider aggregation is not exchange verification.'};
fs.mkdirSync('v51-wide-summary',{recursive:true});fs.writeFileSync('v51-wide-summary/summary.json',JSON.stringify(out,null,2));
console.log('V51_WIDE_SUMMARY_BEGIN');console.log(JSON.stringify(out));console.log('V51_WIDE_SUMMARY_END');if(!out.complete)process.exitCode=1;
