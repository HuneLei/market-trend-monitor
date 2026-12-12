// V5.0 research delivery acceptance. Never promotes trading signals.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
export const FREEZE='4c43eb26debc645dcf12ca49ac0f8c06185f9773';
export const EVIDENCE=[
 {stage:'wide-v1',run:48940829958,artifact:'wide-summary',expected:32},
 {stage:'wide-v2',run:48958852801,artifact:'wide-v2-summary',expected:21},
 {stage:'V4.2',run:48970705190,artifact:'v42-summary',expected:10,combos:60},
 {stage:'V4.3',run:48971226398,artifact:'v43-summary',expected:6,combos:18},
 {stage:'V4.4',run:48972011824,artifact:'v44-summary',expected:8,combos:48},
 {stage:'V4.5',run:48975908854,artifact:'v45-summary',expected:8,combos:40},
 {stage:'V4.6',run:48976959314,artifact:'v46-summary',expected:8,combos:40},
 {stage:'V4.7',run:48977482305,artifact:'v47-summary',expected:8,combos:40},
 {stage:'V4.8',run:48977929076,artifact:'v48-summary',expected:8,combos:40},
 {stage:'V4.9',run:48978961351,artifact:'v49-summary',expected:12,combos:60}
];
const int=x=>Number.isInteger(x)&&x>=0;
const countOK=s=>s==='OK'||s==='DIAGNOSTIC_OK';
export function summarizeEvidence(e,p){
 const fail=reason=>({...e,status:'EVIDENCE_INVALID',reason});
 if(!p||!int(p.received)||p.received>e.expected)return fail('INVALID_RECEIVED_COUNT');
 if(p.expected!==undefined&&p.expected!==e.expected)return fail('UNEXPECTED_COHORT');
 const version=p.version??p.schema;
 if(/^V4\.[5-9]$/.test(e.stage)&&version!==undefined&&version!==e.stage)return fail('UNEXPECTED_VERSION');
 if(e.stage==='V4.9'&&(p.version!=='V4.9'||p.referenceRun!==48977929076||p.eligibleForPromotion!==false||!Array.isArray(p.screens)||p.screens.length!==10||p.screens.some(s=>s.eligibleForPromotion!==false||s.freshTemporalValidated!==false)))return fail('V49_GATE_INVALID');
 let rows=[];
 if(e.stage==='V4.2')rows=p.rows??[];
 else if(Array.isArray(p.coverage))rows=p.coverage.flatMap(x=>Array.isArray(x.periods)?x.periods:[x]);
 const passed=e.stage==='V4.2'?p.passed:rows.filter(x=>countOK(x.status)).length;
 if(e.combos&&(!int(passed)||passed>e.combos||rows.length>e.combos))return fail('INVALID_COVERAGE');
 if(e.combos&&!rows.length)return fail('MISSING_COVERAGE');
 const missing=Array.isArray(p.missing)?p.missing:[];
 if(e.stage==='V4.9'&&(!int(p.passedBothCount)||p.passedBothCount!==p.screens.filter(s=>s.passedBothHistoricalScreens===true).length))return fail('SCREEN_COUNT_MISMATCH');
 const outcome=e.stage==='V4.8'&&p.totals?Object.fromEntries(['STRUCTURE_BASE','SCORE80_GATE'].flatMap(model=>['BASE_ASSUMPTION','STRESS_ASSUMPTION'].map(scenario=>{const records=Object.entries(p.totals).filter(([key])=>key.endsWith(':'+model+':'+scenario)).map(([,x])=>x);return [model+':'+scenario,{closed:records.reduce((s,x)=>s+x.closed,0),netR:records.reduce((s,x)=>s+x.netR,0),note:'Independent accounts and overlapping timeframes; not portfolio return.'}];}))):e.stage==='V4.9'?p.screens.map(s=>({pair:s.pair,model:s.model,passedBothHistoricalScreens:s.passedBothHistoricalScreens,scenarios:Object.fromEntries(Object.entries(s.scenarios??{}).map(([k,v])=>[k,{closed:v.closed,activeContracts:v.activeContracts,netR:v.netR,profitFactor:v.profitFactor,failedChecks:Object.entries(v.checks??{}).filter(([,ok])=>!ok).map(([k])=>k)}]))})):null;
 return {...e,status:'EVIDENCE_READ',received:p.received,missing,outcome,passed:e.combos?passed:null,blockedOrMissing:e.combos?e.combos-passed:null,passedBothHistoricalScreens:e.stage==='V4.9'?p.passedBothCount:null};
}
export function finalDecision(stages,regressionVerified){
 const complete=stages.length===EVIDENCE.length&&EVIDENCE.every(e=>stages.some(s=>s.stage===e.stage&&s.status==='EVIDENCE_READ'));
 return {deliveryVersion:'5.0-research',productionEngineVersion:'4.1',engineeringStatus:complete&&regressionVerified?'RESEARCH_DELIVERY_ACCEPTED_WITH_LIMITATIONS':'INCOMPLETE_ACCEPTANCE',evidenceComplete:complete,regressionVerified:regressionVerified===true,formalSignalsEnabled:false,eligibleForPromotion:false,freshTemporalValidated:false,independentExchangeOHLCVerified:false,actualExecutionVerified:false};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const stages=EVIDENCE.map(e=>{
  try{const bytes=fs.readFileSync(path.join('v50-evidence',e.artifact,'summary.json'));return {...summarizeEvidence(e,JSON.parse(bytes)),sha256:createHash('sha256').update(bytes).digest('hex')};}
  catch{return {...e,status:'EVIDENCE_UNAVAILABLE'};}
 });
 const decision=finalDecision(stages,process.env.V50_REGRESSION_VERIFIED==='true');
 const out={...decision,freezeCommit:FREEZE,stages,limitations:['V4.2 history window is not verified listing date; PF/AP and other failed data stay excluded in research. V4.2 research collector is not merged into production V4.1.','Pattern and lifecycle labels are heuristics; no manually labeled accuracy benchmark.','Cross-product historical tests reuse dates and previously studied products; no independent post-freeze temporal sample.','Score is not probability; sparse trades and negative research expectancy prevent promotion.','Hypothetical fees, margin, slippage, and realized-only drawdown; no limit-lock, liquidity or actual fill guarantee.','No international data, AI API, automated orders or newly scheduled repository jobs.']};
 fs.mkdirSync('v50-acceptance',{recursive:true});fs.writeFileSync('v50-acceptance/acceptance.json',JSON.stringify(out,null,2));
 const md=['# V5.0 研究交付验收','','工程交付：'+out.engineeringStatus,'正式分析引擎：V'+out.productionEngineVersion,'正式交易信号：关闭；策略晋级：禁止','冻结研究提交：'+FREEZE,'','| 阶段 | 运行 | 报告 | 数据组合通过/计划 | 证据状态 |','|---|---|---|---|---|',...stages.map(s=>'| '+[s.stage,'['+s.run+'](https://github.com/HuneLei/market-trend-monitor/actions/runs/'+s.run+')',(s.received??'—')+'/'+s.expected,s.combos?(s.passed??'—')+'/'+s.combos:'—',s.status].join(' | ')+' |'),'','V4.9 双情景历史筛选通过数：'+(stages.find(s=>s.stage==='V4.9')?.passedBothHistoricalScreens??'未取得')+'/10。','','## 剩余限制',...out.limitations.map(s=>'- '+s),'','工程交付与交易策略验证分开。即使工程交付完成，也没有获得正式交易资格。'].join('\n');
 fs.writeFileSync('v50-acceptance/report.md',md);if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,md);
 console.log('V50_ACCEPTANCE_BEGIN');console.log(JSON.stringify(out));console.log('V50_ACCEPTANCE_END');
 if(out.engineeringStatus!=='RESEARCH_DELIVERY_ACCEPTED_WITH_LIMITATIONS')process.exitCode=1;
}
