import fs from 'node:fs';import path from 'node:path';
import {evaluatePair} from './price-action-v49.mjs';
const cfg=JSON.parse(fs.readFileSync(new URL('./v49-stability-config.json',import.meta.url),'utf8'));
const walk=d=>fs.existsSync(d)?fs.readdirSync(d,{withFileTypes:true}).flatMap(x=>x.isDirectory()?walk(path.join(d,x.name)):[path.join(d,x.name)]):[];
const reports=[],invalidReports=[];
for(const f of walk('v49-artifacts').filter(x=>x.endsWith('.json'))){
 try{const r=JSON.parse(fs.readFileSync(f,'utf8'));if(r.version!=='V4.9'||r.referenceRun!==cfg.referenceRun||!cfg.cohort.some(x=>x.symbol===r.symbol)||reports.some(x=>x.symbol===r.symbol)||!Array.isArray(r.periods)){invalidReports.push(path.basename(f));continue;}reports.push(r);}catch{invalidReports.push(path.basename(f));}
}
const coverage=cfg.cohort.map(({symbol,sector})=>{const r=reports.find(x=>x.symbol===symbol);return {symbol,sector,error:r?.error??(r?null:'REPORT_MISSING'),periods:cfg.pairs.map(pair=>{const matches=r?.periods.filter(p=>String(p.pair)===String(pair))??[];const p=matches.length===1?matches[0]:null;return {pair,status:p?.status==='OK'?'OK':'BLOCKED',error:p?.error??(p?.status==='OK'?null:'PAIR_MISSING_OR_BLOCKED'),count:p?.count??0,start:p?.start??null,end:p?.end??null};})};});
const screens=[];
for(const pair of cfg.pairs)for(const model of cfg.models){
 const accounts=[];
 for(const r of reports){const matches=r.periods.filter(p=>String(p.pair)===String(pair));if(matches.length!==1||matches[0].status!=='OK')continue;
 for(const scenario of cfg.scenarios){accounts.push({symbol:r.symbol,scenario,metrics:matches[0].outcomes?.[model+':'+scenario]});}}
 screens.push({pair,model,...evaluatePair(accounts,cfg)});
}
const out={version:cfg.version,referenceRun:cfg.referenceRun,expected:cfg.cohort.length,received:reports.length,missing:cfg.cohort.filter(x=>!reports.some(r=>r.symbol===x.symbol)).map(x=>x.symbol),invalidReports,coverage,thresholds:cfg.thresholds,screens,passedBothCount:screens.filter(x=>x.passedBothHistoricalScreens).length,eligibleForPromotion:false,note:cfg.note};
fs.mkdirSync('v49-summary',{recursive:true});fs.writeFileSync('v49-summary/summary.json',JSON.stringify(out,null,2));
const fmt=x=>Number.isFinite(x)?x.toFixed(3):'—';
const md=['# V4.9 跨品种稳定性研究','','报告 '+out.received+'/'+out.expected+'；通过数据检查的组合 '+coverage.flatMap(r=>r.periods).filter(p=>p.status==='OK').length+'/'+(cfg.cohort.length*cfg.pairs.length),'','| 周期 | 模型 | 成本情景 | 有效/活跃品种 | 平仓 | 平均R | 盈利因子 | 历史筛选 | 未通过项 |','|---|---|---|---|---:|---:|---:|---|---|',...screens.flatMap(s=>Object.entries(s.scenarios).map(([k,m])=>'| '+[s.pair.join('/'),s.model,k,m.validContracts+'/'+m.activeContracts,m.closed,fmt(m.expectancyR),fmt(m.profitFactor),m.passedHistoricalScreen?'通过':'未通过',Object.entries(m.checks).filter(([,ok])=>!ok).map(([key])=>key).join(', ')].join(' | ')+' |')),'','未取得全新时间样本；所有策略继续封锁正式信号。'].join('\n');
fs.writeFileSync('v49-summary/report.md',md);if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,md);
console.log('V49_SUMMARY_BEGIN');console.log(JSON.stringify(out));console.log('V49_SUMMARY_END');
