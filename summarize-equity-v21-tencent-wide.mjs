import fs from 'node:fs';
import path from 'node:path';
import {summarize} from './equity-v21-tencent-wide-report.mjs';
function read(dir){
 if(!fs.existsSync(dir))return [];
 return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{const p=path.join(dir,e.name);if(e.isDirectory())return read(p);if(!e.name.endsWith('.json'))return [];try{return [JSON.parse(fs.readFileSync(p,'utf8'))];}catch{return [{symbol:null,status:'INVALID_JSON'}];}});
}
const summary=summarize(read('equity-v21-wide-artifacts'));
fs.mkdirSync('equity-v21-wide-summary',{recursive:true});fs.writeFileSync('equity-v21-wide-summary/summary.json',JSON.stringify(summary,null,2));
const t=summary.total,d=summary.daily;
const md=['# Equity V2.1 腾讯单源扩大验证','','固定20证券、100周期。研究可用不等于独立价格认证。','完整报告：'+summary.validReports+'/20；有效采集：'+t.nativeValid+'/100；研究可用：'+t.usable+'/100；封锁：'+t.blocked+'；缺失：'+t.missing,'','|周期|有效采集|研究可用|封锁|缺失|','|---|---:|---:|---:|---:|',...Object.entries(summary.periods).map(([p,b])=>'|'+p+'|'+b.nativeValid+'|'+b.usable+'|'+b.blocked+'|'+b.missing+'|'),'','日线聚合匹配：'+d.matched+'/'+d.overlap+'，至少20窗口证券数：'+d.minimum20+'；不放行独立认证。','正式信号关闭；不公开原始行情、图表或价格。'].join('\n');
fs.writeFileSync('equity-v21-wide-summary/report.md',md);if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,md);
console.log('EQUITY_TENCENT_WIDE_SUMMARY_BEGIN');console.log(JSON.stringify(summary));console.log('EQUITY_TENCENT_WIDE_SUMMARY_END');
if(!summary.complete)process.exitCode=1;
