import fs from 'node:fs';import path from 'node:path';
const universe=['RU2705','AL2705','SH2701','AU2702','MA2701','FG2701','FU2701','RB2705'];
const walk=d=>fs.existsSync(d)?fs.readdirSync(d,{withFileTypes:true}).flatMap(x=>x.isDirectory()?walk(path.join(d,x.name)):[path.join(d,x.name)]):[];
const reports=[];for(const f of walk('v46-artifacts').filter(x=>x.endsWith('.json'))){try{const r=JSON.parse(fs.readFileSync(f,'utf8'));if(r.version==='V4.6'&&universe.includes(r.symbol)&&!reports.some(x=>x.symbol===r.symbol))reports.push(r);}catch{}}
const totals={};const add=(a,b)=>{for(const [k,v] of Object.entries(b??{}))a[k]=(a[k]??0)+v;};
for(const r of reports)for(const p of r.periods.filter(x=>x.status==='OK'))for(const m of p.metrics){
 const k=[p.pair.join('/'),m.fold,m.h].join(':'),t=totals[k]??={contracts:0,total:0,base:{},eligible:{},highScore:{},eligibleHighScore:{},bands:{},eligibleBands:{},blockers:{},eligibleContracts:0,eligibleHighContracts:0};
 t.contracts++;t.total+=m.total;t.eligibleContracts+=+(m.eligible.n>0);t.eligibleHighContracts+=+(m.eligibleHighScore.n>0);
 for(const key of ['base','eligible','highScore','eligibleHighScore','blockers'])add(t[key],m[key]);
 for(const key of ['bands','eligibleBands'])for(const [band,v] of Object.entries(m[key]))add(t[key][band]??={},v);
}
const out={version:'V4.6',received:reports.length,expected:universe.length,missing:universe.filter(s=>!reports.some(r=>r.symbol===s)),coverage:reports.map(r=>({symbol:r.symbol,error:r.error,periods:r.periods.map(({metrics,...p})=>p)})),totals,note:'Fixed heuristic score, not probability. Direction unchanged by design. Sparse gates and overlapping histories preclude profitability claims or promotion.'};
fs.mkdirSync('v46-summary',{recursive:true});fs.writeFileSync('v46-summary/summary.json',JSON.stringify(out,null,2));
const pct=(n,d)=>d?(100*n/d).toFixed(2)+'%':'—';
const md=['# V4.6 机会评分研究','','收到 '+out.received+'/'+out.expected+' 份报告','','| 组合:时段:未来根数 | 原方向样本 | 80分以上 | 通过硬门槛 | 高分且过门槛 | 覆盖 | 高分且过门槛命中 | 同样本V4 |','|---|---:|---:|---:|---:|---:|---:|---:|',...Object.entries(totals).map(([k,t])=>'| '+[k,t.base.n??0,t.highScore.n??0,t.eligible.n??0,t.eligibleHighScore.n??0,pct(t.eligibleHighScore.n,t.total),pct(t.eligibleHighScore.hits,t.eligibleHighScore.n),pct(t.eligibleHighScore.v4Hits,t.eligibleHighScore.n)].join(' | ')+' |'),'','不自动晋级；评分不代表概率。'].join('\n');fs.writeFileSync('v46-summary/report.md',md);if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,md);
console.log('V46_SUMMARY_BEGIN');console.log(JSON.stringify(out));console.log('V46_SUMMARY_END');
