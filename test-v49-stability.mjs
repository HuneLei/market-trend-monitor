import assert from 'node:assert/strict';
import fs from 'node:fs';
import {screenAccounts,evaluatePair} from './price-action-v49.mjs';
const cfg=JSON.parse(fs.readFileSync(new URL('./v49-stability-config.json',import.meta.url),'utf8'));
function metrics({closed=12,net=100,netR=3,dd=.01,breaches=0}={}){
 const n=closed/4,folds=Array.from({length:4},(_,i)=>({id:'F'+(i+1),closed:n,netCNY:net/4,startEquity:50000+i*net/4,endEquity:50000+(i+1)*net/4}));
 return {closed,wins:closed/2,losses:closed/2,flat:0,netR,netCNY:net,startEquity:50000,endEquity:50000+net,returnPct:net/50000,grossProfit:Math.max(net,0)+100,grossLoss:Math.max(-net,0)+100,maxDrawdownPct:dd,maxLossStreak:2,budgetBreaches:breaches,folds,formalSignalsEnabled:false,drawdownBasis:'REALIZED_EQUITY_ONLY'};
}
const rows=cfg.cohort.map(x=>({symbol:x.symbol,metrics:metrics()}));
const good=screenAccounts(rows,cfg),pair=evaluatePair(cfg.scenarios.flatMap(s=>rows.map(a=>({...a,scenario:s}))),cfg);
const check=(a,key)=>!screenAccounts(a,cfg).checks[key];
const replace=(i,m)=>rows.map((a,j)=>i===j?{...a,metrics:m}:a);
const empty=screenAccounts([],cfg);
const tests={validSynthetic:good.passedHistoricalScreen,bothScenarios:pair.passedBothHistoricalScreens,neverPromotion:!pair.eligibleForPromotion&&!pair.freshTemporalValidated,missingStress:!evaluatePair(rows.map(a=>({...a,scenario:cfg.scenarios[0]})),cfg).passedBothHistoricalScreens,emptyBlocked:!empty.passedHistoricalScreen&&empty.expectancyR===null,missingCoverage:check(rows.slice(0,9),'validCoverage'),duplicateBlocked:check([...rows,rows[0]],'validCoverage'),badAccounting:check(replace(0,{...metrics(),netCNY:999}),'validCoverage'),badFold:check(replace(0,{...metrics(),folds:[] }),'validCoverage'),formalSignalBlocked:check(replace(0,{...metrics(),formalSignalsEnabled:true}),'validCoverage'),noTrades:check(rows.map(a=>({...a,metrics:metrics({closed:0,net:0,netR:0})})),'tradeCount'),concentration:check(replace(0,metrics({closed:200})),'concentration'),budget:check(replace(0,metrics({breaches:1})),'budget'),drawdown:check(replace(0,metrics({dd:.11})),'drawdown'),leaveOneOut:check(rows.map((a,i)=>({...a,metrics:metrics({netR:i===0?100:-1})})),'leaveOneOut'),negativeExpectancy:check(rows.map(a=>({...a,metrics:metrics({netR:-1})})),'expectancy'),negativeAccounts:check(rows.map(a=>({...a,metrics:metrics({net:-100,netR:-1})})),'positiveAccounts')};
console.log('V49_TESTS',JSON.stringify(tests));assert.ok(Object.values(tests).every(Boolean),JSON.stringify(tests));
