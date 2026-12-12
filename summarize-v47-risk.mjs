import fs from 'node:fs';import path from 'node:path';
const universe=['RU2705','AL2705','SH2701','AU2702','MA2701','FG2701','FU2701','RB2705'];
const walk=d=>fs.existsSync(d)?fs.readdirSync(d,{withFileTypes:true}).flatMap(x=>x.isDirectory()?walk(path.join(d,x.name)):[path.join(d,x.name)]):[];
const reports=[];for(const f of walk('v47-artifacts').filter(x=>x.endsWith('.json'))){try{const r=JSON.parse(fs.readFileSync(f,'utf8'));if(r.version==='V4.7'&&universe.includes(r.symbol)&&!reports.some(x=>x.symbol===r.symbol))reports.push(r);}catch{}}
const totals={};const add=(a,b)=>{for(const [k,v] of Object.entries(b))a[k]=(a[k]??0)+v;};
for(const r of reports)for(const p of r.periods.filter(x=>x.status==='OK'))for(const f of p.folds)for(const [scenario,m] of Object.entries(f.outcomes)){
 const k=[p.pair.join('/'),f.fold,scenario].join(':'),t=totals[k]??={contracts:0,closedContracts:0,rejections:{},exits:{},worstR:0,maxLossCNY:0};
 t.contracts++;t.closedContracts+=+(m.closed>0);
 for(const [key,v] of Object.entries(m)){if(key==='worstR')t[key]=Math.min(t[key],v);else if(key==='maxLossCNY')t[key]=Math.max(t[key],v);else if(typeof v==='number')t[key]=(t[key]??0)+v;else add(t[key],v);}
}
const out={version:'V4.7',received:reports.length,expected:universe.length,missing:universe.filter(s=>!reports.some(r=>r.symbol===s)),scenarios:reports[0]?.scenarios,coverage:reports.map(r=>({symbol:r.symbol,error:r.error,periods:r.periods.map(({folds,...p})=>p)})),totals,note:'Hypothetical costs and margin, independent fixed budgets, no live fills, no portfolio returns. Stops are not guaranteed; price limits and liquidity can worsen losses. Historical samples reused.'};
fs.mkdirSync('v47-summary',{recursive:true});fs.writeFileSync('v47-summary/summary.json',JSON.stringify(out,null,2));
const pct=(n,d)=>d?(100*n/d).toFixed(2)+'%':'—';
const md=['# V4.7 止损与仓位压力测试','','收到 '+out.received+'/'+out.expected+' 份报告','','| 组合:时段:情景 | 候选 | 计划 | 平仓 | 净盈利比例 | 平均R | 最差R | 超预算次数 |','|---|---:|---:|---:|---:|---:|---:|---:|',...Object.entries(totals).map(([k,t])=>'| '+[k,t.structureCandidates,t.planned,t.closed,pct(t.win,t.closed),t.closed?(t.totalR/t.closed).toFixed(3):'—',t.closed?t.worstR.toFixed(3):'—',t.lossExceedsBudget].join(' | ')+' |'),'','仅为假设情景，非真实收益或保证止损。'].join('\n');
fs.writeFileSync('v47-summary/report.md',md);if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,md);
console.log('V47_SUMMARY_BEGIN');console.log(JSON.stringify(out));console.log('V47_SUMMARY_END');
