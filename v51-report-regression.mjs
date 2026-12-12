// Reuse completed wide-audit artifacts. No API requests, no raw history.
import fs from 'node:fs';import path from 'node:path';
import {reportZh} from './v51-report.mjs';import {COHORT,PERIODS} from './price-action-v51-wide.mjs';
const walk=d=>fs.existsSync(d)?fs.readdirSync(d,{withFileTypes:true}).flatMap(x=>x.isDirectory()?walk(path.join(d,x.name)):[path.join(d,x.name)]):[];
const files=walk('v51-existing-artifacts').filter(x=>x.endsWith('.json'));
const all=files.map(f=>JSON.parse(fs.readFileSync(f,'utf8'))),summary=all.find(x=>x.complete===true&&x.receivedReports===8&&x.receivedPeriods===32);
if(!summary||summary.version!=='V5.1-wide-shadow'||summary.formalSignalsEnabled!==false||summary.eligibleForPromotion!==false)throw Error('SOURCE_SUMMARY_INVALID');
const outDir='v51-chinese-reports';fs.mkdirSync(outDir,{recursive:true});
const rows=[];
for(const symbol of COHORT){
 const matches=all.filter(x=>x.symbol===symbol);if(matches.length!==1)throw Error('SOURCE_REPORT_MISSING_OR_DUPLICATE');
 const r=matches[0];if(r.periods?.length!==4||!PERIODS.every(p=>r.periods.filter(x=>x.period===p).length===1))throw Error('SOURCE_PERIOD_MISMATCH');
 const original=summary.bySymbol.find(x=>x.symbol===symbol);
 if(!original||r.periods.some(p=>!original.periods.some(q=>q.period===p.period&&q.shadow===p.shadowStatus&&q.baseline===p.baseline.status)))throw Error('SUMMARY_MISMATCH');
 const md=reportZh(r);if(!md.includes('正式交易信号未放行')||md.includes('<svg')||md.includes('"open":'))throw Error('REPORT_PRIVACY_OR_SIGNAL_GATE');
 const ok=r.periods.filter(p=>p.shadowStatus==='OK').length;
 fs.writeFileSync(path.join(outDir,symbol+'.md'),'来源工作流：49000533176；复用已完成报告，不是新行情。\n\n'+md);
 rows.push({symbol,validPeriods:ok,blockedPeriods:4-ok,chartStatus:'DISABLED_LICENSE_AND_CI',reportStatus:'WRITTEN'});
}
if(rows.reduce((s,x)=>s+x.validPeriods,0)!==27)throw Error('COVERAGE_MISMATCH');
const out={version:'V5.1-report-regression',sourceRun:49000533176,reports:rows,validPeriods:27,blockedPeriods:5,reportCount:8,marketRequests:0,publicChartExport:false,formalSignalsEnabled:false,eligibleForPromotion:false};
fs.writeFileSync(path.join(outDir,'summary.json'),JSON.stringify(out,null,2));
console.log('V51_REPORT_BEGIN');console.log(JSON.stringify(out));console.log('V51_REPORT_END');
