// V4.2 isolated evidence probe. Never writes raw market bars to artifacts.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const periods=[5,15,30,60,120,240];
const cleanCode=x=>typeof x==='string'&&/^[A-Za-z_]{1,80}$/.test(x)?x:null;
const count=x=>Number.isSafeInteger(x)&&x>=0?x:null;
const stamp=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}:\d{2})?$/.test(x)?x:null;
const pickCounts=(o,keys)=>Object.fromEntries(keys.map(k=>[k,count(o?.[k])]));
const pickDates=(o,keys)=>Object.fromEntries(keys.map(k=>[k,stamp(o?.[k])]));
function evidence(d,period){
 const a=d?.aggregation,e=d?.calendarEvidence;
 const comparisonComplete=d?.status==='OK'&&a?.latest==='MATCH'&&a?.comparable>=10&&a?.mismatch===0&&a?.incomplete===0;
 // A recent overlapping minute window never certifies the whole history or exchange accuracy.
 return {period,status:cleanCode(d?.status)??'MISSING',error:cleanCode(d?.error),
  ...pickCounts(d,['count','excluded','unexpectedCount','missingCount','recentMissingCount']),
  calendar:e?{...pickCounts(e,['outsideCalendar','insideCalendarUnexpected','insideNonTradingNaturalAndPrevious']),
    ...pickDates(e,['calendarStart','calendarEnd','oldestRecord','newestRecord','outsideFirst','outsideLast','insideFirst','insideLast'])}:null,
  aggregation:a?{...pickCounts(a,['comparable','matched','closeMatched','incomplete','mismatch']),
    fieldMismatches:pickCounts(a.fieldMismatches,['open','high','low','close']),
    ...pickDates(a,['firstMinute','lastMinuteEnd']),latest:cleanCode(a.latest)}:null,
  sameProviderOverlapVerified:comparisonComplete,fullHistoryVerified:false,exchangeVerified:false,
  historicalIdentityVerified:false,formalSignals:false};
}
function selfTest(){
 const good={status:'OK',count:8000,aggregation:{latest:'MATCH',comparable:100,mismatch:0,incomplete:0}};
 assert.equal(evidence(good,5).sameProviderOverlapVerified,true);
 assert.equal(evidence(good,5).fullHistoryVerified,false);
 assert.equal(evidence({...good,aggregation:{...good.aggregation,mismatch:1}},5).sameProviderOverlapVerified,false);
 assert.equal(evidence({...good,aggregation:{latest:'MATCH',comparable:100}},5).sameProviderOverlapVerified,false);
 assert.equal(evidence({status:'FAILED',error:'SESSION_BUCKET_MISMATCH',calendarEvidence:{outsideCalendar:12,insideCalendarUnexpected:0}},60).sameProviderOverlapVerified,false);
 assert.equal(evidence(undefined,60).status,'MISSING');
 assert.equal(evidence({...good,rows:[{open:12345}]},5).rows,undefined);
 assert.equal(evidence(good,5).formalSignals,false);
 console.log('V4.2 evidence gate: 8 assertions passed');
}
selfTest();
if(process.argv.includes('--self-test'))process.exit(0);
const symbol=process.env.AUDIT_SYMBOL;
if(!/^[A-Z]{1,3}\d{4}$/.test(symbol??''))throw Error('Invalid audit symbol');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v42-')),file=path.join(dir,'data.json');
let result;
try{
 const p=spawnSync('python',['research-collect.py'],{env:{...process.env,TQ_QUERY_JSON:JSON.stringify({symbol,periods,backtest:true}),TQ_RESULT_PATH:file},timeout:240000,stdio:'ignore'});
 const d=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):null;
 result={schema:'v42-data-evidence',symbol,stage:cleanCode(d?.stage),error:cleanCode(d?.error),collector:{exitCode:p.status,signal:cleanCode(p.signal),errorCode:cleanCode(p.error?.code),resultPresent:!!d},calendarRange:d?.calendarRange?{...pickDates(d.calendarRange,['start','end']),days:count(d.calendarRange.days)}:null,periods:periods.map(p=>evidence(d?.periods?.find(x=>x.period===p),p))};
}catch(e){result={schema:'v42-data-evidence',symbol,error:cleanCode(e?.name)??'UNKNOWN',periods:periods.map(p=>evidence(undefined,p))};}
finally{fs.rmSync(dir,{recursive:true,force:true});}
fs.mkdirSync('v42-evidence',{recursive:true});
fs.writeFileSync('v42-evidence/'+symbol+'.json',JSON.stringify(result,null,2));
console.log(JSON.stringify(result));
if(!result.periods.some(p=>p.sameProviderOverlapVerified))process.exitCode=1;
