import fs from 'node:fs';import path from 'node:path';
const universe=['RU2705','AL2705','SH2701','AU2702','MA2701','FG2701','FU2701','RB2705'];
const walk=d=>fs.existsSync(d)?fs.readdirSync(d,{withFileTypes:true}).flatMap(x=>x.isDirectory()?walk(path.join(d,x.name)):[path.join(d,x.name)]):[];
const reports=[];for(const f of walk('v44-artifacts').filter(x=>x.endsWith('.json'))){try{const r=JSON.parse(fs.readFileSync(f,'utf8'));if(r.schema==='v44-lifecycle-audit'&&universe.includes(r.symbol)&&!reports.some(x=>x.symbol===r.symbol))reports.push(r);}catch{}}
const coverage=reports.flatMap(r=>r.periods.map(({folds,transitions,...p})=>({symbol:r.symbol,...p})));
const totals={};
const add=(dest,src)=>{for(const [k,v] of Object.entries(src))dest[k]=(dest[k]??0)+v;};
for(const r of reports)for(const p of r.periods.filter(x=>x.status==='OK'))for(const [fold,f] of Object.entries(p.folds))for(const [h,m] of Object.entries(f.horizons)){
 const k=[p.period,fold,h].join('/'),t=totals[k]??={period:p.period,fold,horizon:Number(h),contracts:0,all:{},byPhase:{},positiveContracts:0};
 t.contracts++;t.positiveContracts+=+(m.all.LIFECYCLE.activeHits>m.all.LIFECYCLE.v4MatchedHits);
 for(const [model,metrics] of Object.entries(m.all))add(t.all[model]??={},metrics);
 for(const [phase,models] of Object.entries(m.byPhase)){const z=t.byPhase[phase]??={};for(const [model,metrics] of Object.entries(models))add(z[model]??={},metrics);}
}
const out={schema:'v44-lifecycle-audit',received:reports.length,expected:universe.length,missing:universe.filter(s=>!reports.some(r=>r.symbol===s)),coverage,comparisons:Object.values(totals),note:'No manual label accuracy or fresh temporal OOS. Abstention is not evidence of predictive edge. No automatic promotion.'};
fs.mkdirSync('v44-summary',{recursive:true});fs.writeFileSync('v44-summary/summary.json',JSON.stringify(out,null,2));
const pct=(n,d)=>d?(100*n/d).toFixed(2)+'%':'—';
const md=['# V4.4 趋势生命周期历史研究','','收到 '+out.received+'/'+out.expected+'；通过周期 '+coverage.filter(p=>p.status==='OK').length+'/48。','','| 周期 | 时段 | 未来根数 | 样本 | 有方向覆盖 | 生命周期命中 | 同样本V4 | 同样本上一根 | 正优势品种 |','|---|---|---:|---:|---:|---:|---:|---:|---:|',...out.comparisons.map(t=>{const m=t.all.LIFECYCLE;return '| '+[t.period+'M',t.fold,t.horizon,m.active,pct(m.active,m.total),pct(m.activeHits,m.active),pct(m.v4MatchedHits,m.active),pct(m.priorMatchedHits,m.active),t.positiveContracts+'/'+t.contracts].join(' | ')+' |';}),'',out.note].join('\n');
fs.writeFileSync('v44-summary/report.md',md);if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,md);
console.log('V44_SUMMARY_BEGIN');console.log(JSON.stringify({...out,comparisons:out.comparisons.map(({byPhase,...x})=>x)}));console.log('V44_SUMMARY_END');
