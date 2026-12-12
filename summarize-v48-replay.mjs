import fs from 'node:fs';import path from 'node:path';
const universe=['RU2705','AL2705','SH2701','AU2702','MA2701','FG2701','FU2701','RB2705'];
const walk=d=>fs.existsSync(d)?fs.readdirSync(d,{withFileTypes:true}).flatMap(x=>x.isDirectory()?walk(path.join(d,x.name)):[path.join(d,x.name)]):[];
const reports=[];for(const f of walk('v48-artifacts').filter(x=>x.endsWith('.json'))){try{const r=JSON.parse(fs.readFileSync(f,'utf8'));if(r.version==='V4.8'&&universe.includes(r.symbol)&&!reports.some(x=>x.symbol===r.symbol))reports.push(r);}catch{}}
const totals={},accounts=[];
for(const r of reports)for(const p of r.periods.filter(x=>x.status==='OK'))for(const [model,m] of Object.entries(p.outcomes)){
 const k=p.pair.join('/')+':'+model,t=totals[k]??={accounts:0,activeAccounts:0,positiveAccounts:0,closed:0,wins:0,losses:0,flat:0,netR:0,grossProfit:0,grossLoss:0,budgetBreaches:0,maxAccountDrawdownPct:0,maxLossStreak:0,positiveFolds:0,activeFolds:0,totalFolds:0};
 t.accounts++;t.activeAccounts+=+(m.closed>0);t.positiveAccounts+=+(m.closed>0&&m.netCNY>0);
 for(const key of ['closed','wins','losses','flat','netR','grossProfit','grossLoss','budgetBreaches'])t[key]+=m[key];
 t.maxAccountDrawdownPct=Math.max(t.maxAccountDrawdownPct,m.maxDrawdownPct);t.maxLossStreak=Math.max(t.maxLossStreak,m.maxLossStreak);
 t.positiveFolds+=m.folds.filter(f=>f.closed>0&&f.netCNY>0).length;t.activeFolds+=m.folds.filter(f=>f.closed>0).length;t.totalFolds+=m.folds.length;
 accounts.push({symbol:r.symbol,pair:p.pair,model,closed:m.closed,returnPct:m.returnPct,netR:m.netR,maxDrawdownPct:m.maxDrawdownPct,maxLossStreak:m.maxLossStreak,profitFactor:m.profitFactor,expectancyR:m.expectancyR,budgetBreaches:m.budgetBreaches,folds:m.folds.map(({regimes,rejections,exits,...f})=>f)});
}
const out={version:'V4.8',received:reports.length,expected:universe.length,missing:universe.filter(s=>!reports.some(r=>r.symbol===s)),coverage:reports.map(r=>({symbol:r.symbol,error:r.error,periods:r.periods.map(({outcomes,...p})=>p)})),totals,accounts,note:'Independent accounts, not a portfolio. Maximum realized-equity drawdown across accounts, not intrabar drawdown. Pooled trade R and profit factor are descriptive only; overlapping timeframes and reused historical periods are not independent. No promotion or fresh OOS claim.'};
fs.mkdirSync('v48-summary',{recursive:true});fs.writeFileSync('v48-summary/summary.json',JSON.stringify(out,null,2));
const pct=(n,d)=>d?(100*n/d).toFixed(2)+'%':'—';
const md=['# V4.8 滚动回测研究','','收到 '+out.received+'/'+out.expected+' 份报告','','| 周期:模型:情景 | 平仓数 | 净盈利比例 | 平均R | 盈利因子 | 最大账户已实现回撤 | 最长连亏 | 正收益账户/活跃 |','|---|---:|---:|---:|---:|---:|---:|---|',...Object.entries(totals).map(([k,t])=>'| '+[k,t.closed,pct(t.wins,t.closed),t.closed?(t.netR/t.closed).toFixed(3):'—',t.grossLoss>0?(t.grossProfit/t.grossLoss).toFixed(3):'—',pct(t.maxAccountDrawdownPct,1),t.maxLossStreak,t.positiveAccounts+'/'+t.activeAccounts].join(' | ')+' |'),'','独立账户，不合成投资组合收益；不代表真实成交或新时间留出。'].join('\n');fs.writeFileSync('v48-summary/report.md',md);if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,md);
console.log('V48_SUMMARY_BEGIN');console.log(JSON.stringify({...out,accounts:accounts.map(({folds,...a})=>a)}));console.log('V48_SUMMARY_END');
