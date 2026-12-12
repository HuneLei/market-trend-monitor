import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {chartConfig,ema20Aligned,prepareChart,renderChart,writePrivateCharts} from './equity-chart.mjs';
import {analyze} from './analyze.mjs';
let n=0;const check=x=>{assert.ok(x);n++;};const eq=(a,b)=>{assert.equal(a,b);n++;};const throws=(f,re)=>{assert.throws(f,re);n++;};
const now=Date.parse('2026-12-12T12:00:00+08:00'),days=[];
for(let t=now-240*86400000;t<now;t+=86400000){const d=new Date(t+8*3600000);if([0,6].includes(d.getUTCDay()))continue;days.push(Date.parse(d.toISOString().slice(0,10)+'T15:00:00+08:00'));}
const rows=days.slice(-140).map((ts,i)=>{const close=10+i*.02+Math.sin(i*.4)*.15,open=close-.02;return {ts,time:new Date(ts+28800000).toISOString().slice(0,19).replace('T',' '),open,high:close+.1,low:open-.1,close};});
const result={...analyze(rows),period:'D',status:'PROVISIONAL',grade:'DUAL_SOURCE_CORROBORATED',source:'TENCENT',sourceGate:{status:'PROVISIONAL'},marketState:{state:'RANGE'}};
const args={symbol:'SH601179',result,rows,now},c=prepareChart(args);
eq(c.bars.length,80);eq(c.bars[0].ts,rows.at(-80).ts);eq(c.bars.at(-1).close,rows.at(-1).close);eq(c.bars.at(-1).ema,ema20Aligned(rows).at(-1));
eq(ema20Aligned(rows).slice(0,19).every(v=>v===null),true);
eq(ema20Aligned(rows)[19],rows.slice(0,20).reduce((a,b)=>a+b.close,0)/20);
eq(Number(c.bars.at(-1).ema.toFixed(4)),result.ema20);
check(c.levels.every(v=>v.kind==='S'?v.price<rows.at(-1).close:v.price>rows.at(-1).close));
const svg=renderChart(c);check(svg.startsWith('<svg')&&svg.includes('EMA20')&&svg.includes('RESEARCH ONLY')&&svg.includes('SH601179'));
eq((svg.match(/<line x1=/g)??[]).length,80);check(!svg.includes('NaN')&&!svg.includes('Infinity')&&!svg.includes('<script'));
check(renderChart({...c,marketState:'<script>alert(1)</script>'}).includes('&lt;script&gt;'));
throws(()=>prepareChart({...args,result:{...result,status:'BLOCKED'}}),/CHART_DATA_GATE/);
throws(()=>prepareChart({...args,result:{...result,grade:'SINGLE_SOURCE'}}),/CHART_DATA_GATE/);
throws(()=>prepareChart({...args,result:{...result,sourceGate:{status:'BLOCKED'}}}),/CHART_DATA_GATE/);
throws(()=>prepareChart({...args,result:{...result,ema20:999}}),/CHART_EMA_MISMATCH/);
throws(()=>prepareChart({...args,rows:rows.slice(1)}),/CHART_INVALID_SERIES/);
throws(()=>prepareChart({...args,rows:rows.map((r,i)=>i===139?{...r,close:r.close+.01}:r)}),/CHART_SNAPSHOT_MISMATCH/);
throws(()=>prepareChart({...args,now:now+5*86400000}),/CHART_SNAPSHOT_MISMATCH/);
throws(()=>prepareChart({...args,now:rows.at(-1).ts+1000}),/CHART_INVALID_SERIES/);
throws(()=>prepareChart({...args,symbol:'<script>'}),/CHART_QUERY_INVALID/);
eq(chartConfig(process.cwd(),{}).status,'DISABLED_LICENSE_UNCONFIRMED');
eq(chartConfig(process.cwd(),{CI:'true'}).status,'DISABLED_CI');
eq(chartConfig(process.cwd(),{GITHUB_ACTIONS:'true'}).status,'DISABLED_CI');
const series=new Map([['D',[{provider:'TENCENT',status:'OK',rows}]]]),query={symbol:'SH601179',results:[result,{period:15,status:'BLOCKED'}],series,now};
eq(writePrivateCharts({status:'DISABLED_CI'},query).status,'DISABLED_CI');
if(process.platform!=='win32'){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'equity-chart-test-'));
 try{
  const dir=path.join(root,'private'),repo=path.join(root,'repo');fs.mkdirSync(dir,{mode:0o700});fs.mkdirSync(repo,{mode:0o700});
  const env={EQUITY_CHART_LICENSE_CONFIRMED:'1',EQUITY_CHART_LICENSED_PROVIDERS:'TENCENT',EQUITY_PRIVATE_CHART_DIR:dir};
  const cfg=chartConfig(repo,env);eq(cfg.status,'ENABLED');
  eq(chartConfig(repo,{...env,EQUITY_PRIVATE_CHART_DIR:repo}).status,'DISABLED_REPOSITORY_PATH');
  eq(chartConfig(repo,{...env,EQUITY_CHART_LICENSED_PROVIDERS:'UNKNOWN'}).status,'DISABLED_LICENSE_UNCONFIRMED');
  eq(writePrivateCharts({...cfg,allowed:['SINA']},query).records[0].status,'BLOCKED_PROVIDER_LICENSE');
  eq(fs.readdirSync(dir).length,0);
  const r=writePrivateCharts(cfg,query);eq(r.status,'PRIVATE_LOCAL_WRITTEN');eq(r.chartCount,1);eq(r.records[1].status,'BLOCKED_DATA_GATE');
  const files=fs.readdirSync(dir);eq(files.length,1);const file=path.join(dir,files[0]);eq(fs.statSync(file).mode&0o777,0o600);
  const html=fs.readFileSync(file,'utf8');check(html.includes('私人多周期图表')&&html.includes('BLOCKED_DATA_GATE')&&html.includes('Content-Security-Policy')&&!html.includes('<script'));
  check(!JSON.stringify(r).includes(dir)&&!JSON.stringify(r).includes('<svg')&&!JSON.stringify(r).includes('"open"')&&r.publicExport===false);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
}
console.log('EQUITY_V15_TESTS '+n+'/'+n+' passed');
