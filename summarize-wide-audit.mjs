import fs from 'node:fs';
import path from 'node:path';
const cfg=JSON.parse(fs.readFileSync('wide-audit-config.json','utf8'));
const root='wide-artifacts';
const find=(dir)=>fs.existsSync(dir)?fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?find(path.join(dir,e.name)):[path.join(dir,e.name)]):[];
const files=find(root).filter(x=>x.endsWith('.json'));
const reports=[];
for(const f of files){try{const r=JSON.parse(fs.readFileSync(f,'utf8'));if(r.schema===cfg.schema&&cfg.universe.includes(r.symbol)&&!reports.some(x=>x.symbol===r.symbol))reports.push(r);}catch{}}
const candidates=['V4_DIRECTION','STRUCTURE','STATE_GATED','EFFICIENCY_GATED','STRUCTURE_EMA_AGREE','PULLBACK_CONTEXT'];
const rate=(a,b)=>b?a/b:null;
const sum=(xs)=>xs.reduce((a,b)=>a+b,0);
function stats(period,h,model,folds){
 const entries=reports.flatMap(r=>{const d=r.periods.find(x=>x.period===period&&x.status==='OK');return d?[{symbol:r.symbol,items:folds.map(f=>d.scores[f]?.horizons[h]?.[model]).filter(Boolean)}]:[]});
 const rows=entries.flatMap(x=>x.items),metrics={contracts:entries.filter(x=>x.items.some(s=>s.active>0)).length,availableContracts:entries.length};
 for(const k of ['total','active','hits','correctActive','conditionalN','conditionalHits','benchmarkPriorConditionalHits','benchmarkPriorHits','benchmarkUpHits','benchmarkDownHits','benchmarkFlatHits','barrierN','barrierWin','barrierLoss','barrierBoth','barrierTimeout'])metrics[k]=sum(rows.map(x=>x[k]??0));
 return {...metrics,coverage:rate(metrics.active,metrics.total),activeAccuracy:rate(metrics.correctActive,metrics.active),conditionalAccuracy:rate(metrics.conditionalHits,metrics.conditionalN),priorActiveAccuracy:rate(metrics.benchmarkPriorHits,metrics.active),priorConditionalAccuracy:rate(metrics.benchmarkPriorConditionalHits,metrics.conditionalN),allAccuracy:rate(metrics.hits,metrics.total),barrierWinRate:rate(metrics.barrierWin,metrics.barrierN),activeAdvantage:metrics.active?rate(metrics.correctActive-metrics.benchmarkPriorHits,metrics.active):null,conditionalAdvantage:metrics.conditionalN?rate(metrics.conditionalHits-metrics.benchmarkPriorConditionalHits,metrics.conditionalN):null};
}
const comparisons=[];
for(const p of cfg.periods)for(const h of cfg.horizons){
 const val=candidates.map(m=>({model:m,...stats(p,h,m,['validation1','validation2'])}));
 const eligible=val.filter(x=>x.active>=cfg.minValidationActive&&x.contracts>=cfg.minValidationContracts&&x.coverage>=cfg.minCoverage&&x.conditionalN>=cfg.minValidationConditionalN&&x.activeAdvantage>0&&x.conditionalAdvantage>0).sort((a,b)=>b.activeAdvantage-a.activeAdvantage||b.conditionalAdvantage-a.conditionalAdvantage||a.model.localeCompare(b.model));
 const selected=eligible[0]?.model??null;
 const testBaseline=stats(p,h,'V4_DIRECTION',['test']),testCandidate=selected?stats(p,h,selected,['test']):null;
 const passed=!!(testCandidate&&testCandidate.contracts>=cfg.minValidationContracts&&testCandidate.active>=cfg.minValidationActive&&testCandidate.coverage>=cfg.minCoverage&&testCandidate.conditionalN>=cfg.minValidationConditionalN&&testCandidate.activeAdvantage>0&&testCandidate.conditionalAdvantage>0);
 comparisons.push({period:p,horizon:h,validation:val,selected,testBaseline,testCandidate,passedResearchGate:passed});
}
const summary={schema:cfg.schema,universeCount:cfg.universe.length,received:reports.length,missing:cfg.universe.filter(s=>!reports.some(r=>r.symbol===s)),coverage:reports.map(r=>({symbol:r.symbol,stage:r.stage,periods:r.periods.map(({scores,...d})=>d)})),comparisons,note:'No live promotion. Candidate selected without final test; gate is descriptive, no multiple-comparison correction, no proof of profitability. Same contracts and horizons correlated; current active contract universe has selection bias; repeated use of these final dates contaminates future research.'};
fs.mkdirSync('wide-summary',{recursive:true});fs.writeFileSync('wide-summary/summary.json',JSON.stringify(summary,null,2));
const pct=v=>v===null||v===undefined?'—':(100*v).toFixed(1)+'%';
const md=['# 多品种长期历史验证','','收到报告 '+reports.length+'/'+cfg.universe.length+'；实际成功周期与失败原因见 JSON。','','| 周期 | 未来K线 | 验证阶段选中模型 | 测试样本 | 覆盖 | 测试命中率 | 同样本基准 | 研究门槛 |','|---|---:|---|---:|---:|---:|---:|---|',...comparisons.map(r=>{const t=r.testCandidate??r.testBaseline;return '| '+[r.period+'M',r.horizon,r.selected??'无（显示V4）',t.active,pct(t.coverage),pct(t.activeAccuracy),pct(t.priorActiveAccuracy),r.passedResearchGate?'通过初筛':'未通过'].join(' | ')+' |';}),'',summary.note].join('\n');fs.writeFileSync('wide-summary/report.md',md);if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,md);
console.log('WIDE_SUMMARY_BEGIN');console.log(JSON.stringify({universeCount:summary.universeCount,received:summary.received,missing:summary.missing,coverage:summary.coverage.map(r=>({symbol:r.symbol,periods:r.periods.map(p=>({period:p.period,status:p.status,count:p.count,error:p.error}))})),comparisons:comparisons.map(r=>({period:r.period,horizon:r.horizon,selected:r.selected,testBaseline:r.testBaseline,testCandidate:r.testCandidate,passedResearchGate:r.passedResearchGate}))}));console.log('WIDE_SUMMARY_END');
