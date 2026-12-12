import fs from 'node:fs';import path from 'node:path';
const universe=['RU2705','AL2705','SH2701','AU2702','MA2701','FG2701'];
const walk=d=>fs.existsSync(d)?fs.readdirSync(d,{withFileTypes:true}).flatMap(x=>x.isDirectory()?walk(path.join(d,x.name)):[path.join(d,x.name)]):[];
const reports=[];for(const f of walk('v43-artifacts').filter(x=>x.endsWith('.json'))){try{const r=JSON.parse(fs.readFileSync(f,'utf8'));if(r.schema==='v43-pattern-audit'&&universe.includes(r.symbol)&&!reports.some(x=>x.symbol===r.symbol))reports.push(r);}catch{}}
const coverage=reports.flatMap(r=>r.periods.map(({patterns,...p})=>({symbol:r.symbol,...p})));
const totals={};
for(const r of reports)for(const p of r.periods.filter(x=>x.status==='OK'))for(const [type,s] of Object.entries(p.patterns)){
 const k=p.period+'/'+type,t=totals[k]??={period:p.period,type,candidate:0,confirmed:0,invalidated:0,metrics:{}};
 for(const key of ['candidate','confirmed','invalidated'])t[key]+=s[key];
 for(const [h,m] of Object.entries(s.metrics)){const a=t.metrics[h]??={contracts:0};a.contracts+=+(m.n>0);for(const [k,v] of Object.entries(m))a[k]=(a[k]??0)+v;}
}
const out={schema:'v43-pattern-audit',received:reports.length,expected:universe.length,missing:universe.filter(s=>!reports.some(r=>r.symbol===s)),coverage,patterns:Object.values(totals),note:'Descriptive historical study, not verified pattern-label accuracy or fresh temporal OOS; no profitability or promotion claim.'};
fs.mkdirSync('v43-summary',{recursive:true});fs.writeFileSync('v43-summary/summary.json',JSON.stringify(out,null,2));
const pct=(n,d)=>d?(100*n/d).toFixed(2)+'%':'—';
const md=['# V4.3 形态历史研究','','收到 '+out.received+'/'+out.expected+'；通过周期 '+coverage.filter(p=>p.status==='OK').length+'/18。','','| 周期 | 形态 | 未来根数 | 样本 | 方向命中 | 同样本V4 | 上根K线 | 1ATR先有利/不利/双触/超时 |','|---|---|---:|---:|---:|---:|---:|---|',...out.patterns.flatMap(t=>Object.entries(t.metrics).map(([h,m])=>'| '+[t.period+'M',t.type,h,m.n,pct(m.hit,m.n),pct(m.v4Hits,m.n),pct(m.priorHits,m.n),[m.firstWin,m.firstLoss,m.both,m.timeout].join('/')].join(' | ')+' |')),'',out.note].join('\n');fs.writeFileSync('v43-summary/report.md',md);if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,md);
console.log('V43_SUMMARY_BEGIN');console.log(JSON.stringify(out));console.log('V43_SUMMARY_END');