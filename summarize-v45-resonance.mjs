import fs from 'node:fs';import path from 'node:path';
const walk=d=>fs.existsSync(d)?fs.readdirSync(d,{withFileTypes:true}).flatMap(x=>x.isDirectory()?walk(path.join(d,x.name)):[path.join(d,x.name)]):[];
const reports=walk('v45-artifacts').filter(x=>x.endsWith('.json')).map(x=>JSON.parse(fs.readFileSync(x,'utf8'))).filter(x=>x.version==='V4.5');
const totals={};for(const r of reports)for(const p of r.periods.filter(x=>x.status==='OK'))for(const m of p.metrics){const k=[p.pair.join('/'),m.fold,m.h].join(':');const t=totals[k]??={contracts:0};t.contracts++;for(const [key,v] of Object.entries(m))if(typeof v==='number'&&key!=='h')t[key]=(t[key]??0)+v;}
const out={received:reports.length,expected:8,coverage:reports.map(r=>({symbol:r.symbol,error:r.error,periods:r.periods.map(({metrics,...p})=>p)})),totals,note:'Filtering only; same-sample direction identical to V4 by construction. No promotion.'};
fs.mkdirSync('v45-summary',{recursive:true});fs.writeFileSync('v45-summary/summary.json',JSON.stringify(out,null,2));console.log('V45_SUMMARY_BEGIN');console.log(JSON.stringify(out));console.log('V45_SUMMARY_END');
