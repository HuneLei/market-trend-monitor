// V4.9 descriptive cross-product screen. Does not authorize production promotion.
const finite=Number.isFinite;
const sum=(a,k)=>a.reduce((s,x)=>s+x[k],0);
const frac=(n,d)=>d?n/d:null;
const nonnegative=x=>finite(x)&&x>=0;
const counts=['closed','wins','losses','flat','budgetBreaches','maxLossStreak'];
const valid=m=>m&&counts.every(k=>Number.isInteger(m[k])&&m[k]>=0)&&m.closed===m.wins+m.losses+m.flat&&['netR','netCNY','startEquity','endEquity','returnPct'].every(k=>finite(m[k]))&&m.startEquity>0&&Math.abs(m.endEquity-m.startEquity-m.netCNY)<1e-6&&Math.abs(m.returnPct-(m.endEquity/m.startEquity-1))<1e-8&&['grossProfit','grossLoss','maxDrawdownPct'].every(k=>nonnegative(m[k]))&&Math.abs(m.netCNY-m.grossProfit+m.grossLoss)<1e-6&&m.formalSignalsEnabled===false&&m.drawdownBasis==='REALIZED_EQUITY_ONLY'&&Array.isArray(m.folds)&&m.folds.length===4&&m.folds.every((f,i)=>f.id==='F'+(i+1)&&Number.isInteger(f.closed)&&f.closed>=0&&finite(f.netCNY)&&finite(f.startEquity)&&finite(f.endEquity)&&Math.abs(f.endEquity-f.startEquity-f.netCNY)<1e-6&&(!i||Math.abs(f.startEquity-m.folds[i-1].endEquity)<1e-6))&&sum(m.folds,'closed')===m.closed&&Math.abs(sum(m.folds,'netCNY')-m.netCNY)<1e-6&&Math.abs(m.folds[0].startEquity-m.startEquity)<1e-6&&Math.abs(m.folds.at(-1).endEquity-m.endEquity)<1e-6;
export function screenAccounts(accounts,config){
 const t=config.thresholds,seen=new Set(),bad=[];
 const rows=[];
 for(const a of accounts){
  if(!a||!config.cohort.some(x=>x.symbol===a.symbol)||seen.has(a.symbol)||!valid(a.metrics)){bad.push(a?.symbol??'UNKNOWN');continue;}
  seen.add(a.symbol);rows.push({...a.metrics,symbol:a.symbol,sector:config.cohort.find(x=>x.symbol===a.symbol).sector});
 }
 const active=rows.filter(x=>x.closed>0),closed=sum(active,'closed'),netR=sum(active,'netR'),grossProfit=sum(active,'grossProfit'),grossLoss=sum(active,'grossLoss');
 const positives=active.filter(x=>x.netCNY>0).length,folds=active.flatMap(x=>x.folds),af=folds.filter(x=>x.closed>0),pf=af.filter(x=>x.netCNY>0).length;
 const maxDD=Math.max(0,...rows.map(x=>x.maxDrawdownPct)),concentration=closed?Math.max(...active.map(x=>x.closed))/closed:null;
 const leaveOneOut=active.length>=2?Math.min(...active.map(x=>netR-x.netR)):null;
 const sectors=[...new Set(active.map(x=>x.sector))],breaches=sum(rows,'budgetBreaches'),profitFactor=grossLoss>0?grossProfit/grossLoss:null;
 const checks={validCoverage:rows.length>=t.minValidContracts&&!bad.length,activeContracts:active.length>=t.minActiveContracts,tradeCount:closed>=t.minClosedTrades,distributedSamples:active.filter(x=>x.closed>=t.minTradesPerContract).length>=t.minContractsWithMinTrades,sectorCoverage:sectors.length>=t.minActiveSectors,positiveAccounts:active.length>0&&positives/active.length>=t.minPositiveAccountFraction,activeFolds:rows.length>0&&af.length/(rows.length*4)>=t.minActiveFoldFraction,positiveFolds:af.length>0&&pf/af.length>=t.minPositiveActiveFoldFraction,expectancy:closed>0&&netR/closed>0,profitFactor:profitFactor!==null&&profitFactor>=t.minProfitFactor,drawdown:active.length>0&&maxDD<=t.maxAccountDrawdownPct,concentration:concentration!==null&&concentration<=t.maxTradeConcentration,budget:breaches<=t.maxBudgetBreaches,leaveOneOut:leaveOneOut!==null&&leaveOneOut>0};
 return {validContracts:rows.length,expectedContracts:config.cohort.length,invalidAccounts:bad,activeContracts:active.length,activeSectors:sectors,positiveContracts:positives,closed,netR,expectancyR:frac(netR,closed),profitFactor,maxRealizedDrawdownPct:maxDD,tradeConcentration:concentration,activeFolds:af.length,positiveFolds:pf,totalFolds:rows.length*4,budgetBreaches:breaches,leaveOneOutMinNetR:leaveOneOut,checks,passedHistoricalScreen:Object.values(checks).every(Boolean),freshTemporalValidated:false,formalSignalsEnabled:false};
}
export function evaluatePair(accounts,config){
 const scenarios=Object.fromEntries(config.scenarios.map(s=>[s,screenAccounts(accounts.filter(a=>a.scenario===s),config)]));
 return {scenarios,passedBothHistoricalScreens:config.scenarios.every(s=>scenarios[s].passedHistoricalScreen),freshTemporalValidated:false,eligibleForPromotion:false,reason:'Fresh post-freeze temporal validation and independent data/execution verification absent.'};
}
