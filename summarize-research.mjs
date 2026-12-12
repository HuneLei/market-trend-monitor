import fs from 'node:fs';
const root='research-artifacts', symbols=['SH2701','RU2705','FU2701','MA2701','FG2701','AU2702','AL2705'], models=['BASELINE','ZONES_RESEARCH','PULLBACK_RESEARCH','BREAKOUT_RESEARCH','RANGE_RESEARCH'];
const report=[];
for(const symbol of symbols){
 const path=root+'/research-'+symbol+'/report.json';
 if(!fs.existsSync(path)){report.push({symbol,status:'MISSING_REPORT'});continue;}
 const p=JSON.parse(fs.readFileSync(path,'utf8'));
 if(p.version!=='4.0'||p.query?.symbol!==symbol){report.push({symbol,status:'REPORT_MISMATCH'});continue;}
 const valid=p.results.every(r=>r.status==='PROVISIONAL');
 const summarize=r=>({status:r?.status??'MISSING',evaluated:r?.evaluated??null,trades:r?.closedTrades??null,wins:r?.wins??null,netR:r?.totalNetR??null,expectancyR:r?.expectancyR??null,maxDrawdownR:r?.maxDrawdownR??null});
 report.push({symbol,reliability:p.reliability??null,sensitivity:p.sensitivity??null,status:valid?'PROVISIONAL':'DATA_FAILURE_OR_STALE',periods:p.results.map(r=>({period:r.period,status:r.status,error:r.error})),models:Object.fromEntries(models.map(m=>[m,{full:summarize(m==='BASELINE'?p.replay:m==='ZONES_RESEARCH'?p.experimentalReplay:p.strategies?.[m]?.replay),holdout:summarize(m==='BASELINE'?p.holdout?.baseline?.holdout:m==='ZONES_RESEARCH'?p.holdout?.zones?.holdout:p.strategies?.[m]?.holdout?.holdout)}]))});
}
const aggregate=Object.fromEntries(models.map(m=>{const rows=report.filter(r=>r.status==='PROVISIONAL').map(r=>r.models[m].full).filter(r=>r.status==='RESEARCH_ONLY');const trades=rows.reduce((s,r)=>s+r.trades,0),wins=rows.reduce((s,r)=>s+r.wins,0),netR=rows.reduce((s,r)=>s+r.netR,0);return [m,{contracts:rows.length,trades,wins,netR:Number(netR.toFixed(4)),winRate:trades?wins/trades:null,expectancyR:trades?netR/trades:null}];}));
fs.mkdirSync('summary',{recursive:true});const data={status:'RESEARCH_ONLY',report,aggregate,note:'Equal-R sum across independent contracts, not a portfolio return or portfolio drawdown. Models can overlap; do not add model totals. Missing or failed contracts excluded. No independent calendar or timestamp verification.'};
fs.writeFileSync('summary/research-summary.json',JSON.stringify(data,null,2));console.log('RESEARCH_SUMMARY_BEGIN');console.log(JSON.stringify(data,null,2));console.log('RESEARCH_SUMMARY_END');
const md=['# V4.0 research summary','','| Model | Contracts | Trades | Wins | Net R |','|---|---:|---:|---:|---:|',...models.map(m=>{const r=aggregate[m];return '| '+m+' | '+r.contracts+' | '+r.trades+' | '+r.wins+' | '+r.netR+' |';}),'',data.note].join('\n');if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,md);
