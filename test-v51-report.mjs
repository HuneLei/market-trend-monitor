import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {PERIODS} from './price-action-v51-wide.mjs';import {analyze} from './analyze.mjs';import {marketState,patternResearch} from './price-action-v4.mjs';import {compareHybrid,reportZh,prepareChart,renderChart,chartConfig,writeCharts} from './v51-report.mjs';
let n=0;const eq=(x,y)=>{assert.equal(x,y);n++;};const ok=x=>{assert.ok(x);n++;};
const now=Date.UTC(2026,11,11,7),symbol='BR2702',spec={tick:.2,multiplier:10};
const mk=p=>Array.from({length:420},(_,i)=>{const ts=now-(419-i)*p*60000,close=100+i*.035+Math.sin(i*.35)*.7,open=close-Math.cos(i*.27)*.2;return {id:i,ts,endTs:ts,startTs:ts-p*60000,time:new Date(ts+28800000).toISOString().slice(0,19).replace('T',' '),open,high:Math.max(open,close)+.2,low:Math.min(open,close)-.2,close};});
const history=Object.fromEntries(PERIODS.map(p=>[p,mk(p)]));
const results=PERIODS.map(period=>{const rows=history[period],r=analyze(rows);return {...r,period,status:'PROVISIONAL',contractIdentityVerified:true,researchEndLabel:true,marketState:marketState(rows,r),patternResearch:patternResearch(rows,r)};});
const reliability=results.map(r=>({period:r.period,primary:'TQSDK',grade:'C_TQ_PRIMARY',providerPeriod:{count:r.candleCount,missingCount:0,aggregation:{latest:'MATCH',comparable:40,matched:40,mismatch:0,incomplete:0}}}));
const input={symbol,query:{symbol,periods:PERIODS},results,reliability,history,spec,contextV4:{context:'ALIGNED'},opportunity:{score:40},provider:'TQSDK',asOf:new Date(now+90000).toISOString()};

const r=compareHybrid(input),p=r.periods[0],c=prepareChart(input,p);
eq(c.bars.length,80);eq(c.bars.at(-1).close,history[5].at(-1).close);eq(Number(c.bars.at(-1).ema.toFixed(4)),results[0].ema20);
const svg=renderChart(c);eq((svg.match(/<line x1=/g)??[]).length,80);ok(svg.includes('TQSDK')&&svg.includes('polyline')&&!svg.includes('NaN')&&!svg.includes('<script'));
ok(r.reportZh.includes('正式交易信号未放行')&&r.reportZh.includes('15M＋60M')&&r.reportZh.includes('不是胜率'));
eq(chartConfig(process.cwd(),{}).status,'DISABLED_LICENSE_UNCONFIRMED');eq(chartConfig(process.cwd(),{CI:'true'}).status,'DISABLED_CI');
eq(writeCharts(process.cwd(),input,r,{GITHUB_ACTIONS:'true'}).status,'DISABLED_CI');
const bad=compareHybrid({...input,results:results.map(x=>x.period===5?{...x,status:'SOURCE_CONFLICT'}:x)});
eq(bad.periods[0].shadowStatus,'BLOCKED');ok(bad.reportZh.includes('封锁：原数据门槛未通过'));assert.throws(()=>prepareChart(input,bad.periods[0]),/CHART_DATA_GATE/);n++;
assert.throws(()=>prepareChart({...input,asOf:new Date(now+1000).toISOString()},p),/CHART_DATA_GATE/);n++;
assert.throws(()=>prepareChart({...input,results:results.map(x=>x.period===5?{...x,ema20:999}:x)},p),/EMA_MISMATCH/);n++;
eq(r.formalSignalsEnabled,false);eq(r.eligibleForPromotion,false);
ok(!JSON.stringify(r).includes('"open":')&&!JSON.stringify(r).includes('<svg'));
if(process.platform!=='win32'){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'v51-report-test-'));
 try{const dir=path.join(root,'private'),repo=path.join(root,'repo');fs.mkdirSync(dir,{mode:0o700});fs.mkdirSync(repo,{mode:0o700});
 const env={V51_CHART_LICENSE_CONFIRMED:'1',V51_PRIVATE_CHART_DIR:dir};
 eq(chartConfig(repo,env).status,'ENABLED');
 eq(chartConfig(repo,{...env,V51_PRIVATE_CHART_DIR:repo}).status,'DISABLED_PRIVATE_DIRECTORY_REQUIRED');
 const saved=writeCharts(repo,input,bad,env);eq(saved.status,'PRIVATE_LOCAL_WRITTEN');eq(saved.records[0].status,'BLOCKED_CHART_GATE');eq(saved.records.filter(x=>x.status==='PRIVATE_LOCAL_WRITTEN').length,3);
 const files=fs.readdirSync(dir);eq(files.length,1);const file=path.join(dir,files[0]);eq(fs.statSync(file).mode&0o777,0o600);const html=fs.readFileSync(file,'utf8');eq((html.match(/<svg /g)??[]).length,3);ok(html.includes('EMA20')&&html.includes('ATR14')&&html.includes('Content-Security-Policy'));
 ok(!JSON.stringify(saved).includes(dir)&&!JSON.stringify(saved).includes('<svg'));
 }finally{fs.rmSync(root,{recursive:true,force:true});}
}
console.log('V51_REPORT_TESTS '+n+'/'+n+' passed');
