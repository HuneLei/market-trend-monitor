// V1.3 six-security one-off accuracy audit; aggregate diagnostics only.
import fs from 'node:fs';
import {runEquity,compareOHLC,validateRows,sessionEnds} from './equity-analyze.mjs';
import {runSinaTests} from './test-equity-sina.mjs';
runSinaTests({compareOHLC,validateRows,sessionEnds});
const symbol=process.env.AUDIT_SYMBOL;
if(!['SH000001','SZ000001','SZ002555','SZ300007','SH601179','SZ399001'].includes(symbol))throw Error('INVALID_AUDIT_SYMBOL');
const r=await runEquity({symbol,periods:[5,15,30,60,'D']});
if(r.version!=='equity-1.3-research'||r.query.symbol!==symbol||r.results.length!==5)throw Error('REPORT_MISMATCH');
const out={version:r.version,symbol,generatedAt:r.generatedAt,periods:r.results.map(x=>({period:x.period,status:x.status,grade:x.grade,reason:x.reason,sourceGate:x.sourceGate,accuracy:x.accuracy,diagnostics:x.diagnostics}))};
fs.mkdirSync('equity-v13-audit',{recursive:true});fs.writeFileSync('equity-v13-audit/'+symbol+'.json',JSON.stringify(out,null,2));
console.log('EQUITY_V13_AUDIT_BEGIN');console.log(JSON.stringify(out));console.log('EQUITY_V13_AUDIT_END');
