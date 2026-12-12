import fs from 'node:fs';import path from 'node:path';
const cfg=JSON.parse(fs.readFileSync('wide-v2-config.json','utf8'));
const walk=d=>fs.existsSync(d)?fs.readdirSync(d,{withFileTypes:true}).flatMap(x=>x.isDirectory()?walk(path.join(d,x.name)):[path.join(d,x.name)]):[];
const reports=[];for(const f of walk('wide-v2-artifacts').filter(f=>f.endsWith('.json'))){try{const r=JSON.parse(fs.readFileSync(f,'utf8'));if(r.schema===cfg.schema&&[...cfg.holdout,...cfg.diagnostics].includes(r.symbol)&&!reports.some(x=>x.symbol===r.symbol))reports.push(r);}catch{}}
const ratio=(a,b)=>b?a/b:null;
const sum=(a,k)=>a.reduce((s,r)=>s+(r[k]??0),0);
const evaluations=Object.entries(cfg.locked).map(([key,model])=>{
 const [period,horizon]=key.split('/').map(Number);
 const perContract=reports.filter(r=>cfg.holdout.includes(r.symbol)).flatMap(r=>{const p=r.periods.find(x=>x.period===period&&x.status==='OK');const m=p?.scores?.holdout?.horizons?.[horizon]?.[model];return m?[{symbol:r.symbol,...m}]:[];});
 const active=sum(perContract,'active'),total=sum(perContract,'total'),conditionalN=sum(perContract,'conditionalN');
 const hits=sum(perContract,'correctActive'),prior=sum(perContract,'benchmarkPriorHits'),legacy=sum(perContract,'v4MatchedHits'),conditionalHits=sum(perContract,'conditionalHits'),conditionalPrior=sum(perContract,'benchmarkPriorConditionalHits');
 const contracts=perContract.filter(x=>x.active>0).length,positiveContracts=perContract.filter(x=>x.active>0&&x.correctActive>x.benchmarkPriorHits).length;
 const coverage=ratio(active,total),advantage=ratio(hits-prior,active),conditionalAdvantage=ratio(conditionalHits-conditionalPrior,conditionalN),legacyAdvantage=ratio(hits-legacy,active);
 const passed=contracts>=cfg.minimumContracts&&active>=cfg.minimumActive&&coverage>=cfg.minimumCoverage&&conditionalN>=cfg.minimumConditional&&advantage>0&&conditionalAdvantage>0&&positiveContracts>contracts/2&&(model==='V4_DIRECTION'||legacyAdvantage>0);
 return {period,horizon,model,contracts,positiveContracts,total,active,coverage,conditionalN,accuracy:ratio(hits,active),priorAccuracy:ratio(prior,active),legacyMatchedAccuracy:ratio(legacy,active),advantage,conditionalAdvantage,legacyAdvantage,barrierWin:sum(perContract,'barrierWin'),barrierLoss:sum(perContract,'barrierLoss'),barrierBoth:sum(perContract,'barrierBoth'),barrierTimeout:sum(perContract,'barrierTimeout'),passedCrossProductScreen:passed,perContract};
});
const coverage=reports.map(r=>({symbol:r.symbol,cohort:r.cohort,periods:r.periods.map(({scores,...d})=>d)}));
const missing=[...cfg.holdout,...cfg.diagnostics].filter(s=>!reports.some(r=>r.symbol===s));
const out={schema:cfg.schema,sourceRun:cfg.sourceRun,received:reports.length,missing,coverage,evaluations,note:'Cross-product test only, not an independent temporal validation. No automatic promotion. All failed periods are retained. Diagnostic cohort excluded from accuracy results.'};
fs.mkdirSync('wide-v2-summary',{recursive:true});fs.writeFileSync('wide-v2-summary/summary.json',JSON.stringify(out,null,2));
const pct=x=>x===null?'—':(100*x).toFixed(2)+'%';
const md=['# V4.1 跨品种独立复验（非时间独立）','','收到 '+reports.length+'/'+(cfg.holdout.length+cfg.diagnostics.length)+' 份报告；缺失 '+(missing.join('、')||'无'),'','| 周期 | 未来根数 | 锁定模型 | 样本 | 覆盖 | 候选命中 | 同样本上一根 | 同样本V4 | 跨品种初筛 |','|---|---:|---|---:|---:|---:|---:|---:|---|',...evaluations.map(r=>'| '+[r.period+'M',r.horizon,r.model,r.active,pct(r.coverage),pct(r.accuracy),pct(r.priorAccuracy),pct(r.legacyMatchedAccuracy),r.passedCrossProductScreen?'通过':'未通过'].join(' | ')+' |'),'','仍须独立时间段复验；不自动升级预测算法。'].join('\n');fs.writeFileSync('wide-v2-summary/report.md',md);if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,md);
console.log('WIDE_V2_SUMMARY_BEGIN');console.log(JSON.stringify({...out,evaluations:evaluations.map(({perContract,...x})=>x)}));console.log('WIDE_V2_SUMMARY_END');