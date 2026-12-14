// Offline fixed synthetic statistical laboratory. No actual market inputs or promotion.
import fs from 'node:fs';
import {screenAccounts} from './price-action-v49.mjs';
const CFG=JSON.parse(fs.readFileSync(new URL('./v55-research-config.json',import.meta.url),'utf8'));
const REPS=19999,BLOCK=5,SEED=0x55b2026,FAMILY=504;
const flag={syntheticOnly:true,realHistoryEnabled:false,formalSignalsEnabled:false,eligibleForPromotion:false,realChartEnabled:false,marketRequests:0};
const mean=(a,n)=>n?a/n:null;
function rng(seed){let s=seed>>>0;return ()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return (s>>>0)/4294967296;};}
const DAY=86400000;
const calendar=Array.from({length:80},(_,i)=>({day:new Date(Date.UTC(2000,0,3)+i*DAY).toISOString().slice(0,10),fold:Math.floor(i/20)}));
const sum=(arr,k)=>arr.reduce((a,b)=>a+b[k],0);
function pairRows(days,candidate,reference){
 if(!Array.isArray(days)||!days.length||days.some((d,i)=>typeof d.day!=='string'||!Number.isInteger(d.fold)||d.fold<0||d.fold>3||(i&&(d.day<=days[i-1].day||d.fold<days[i-1].fold))))throw Error('CALENDAR_GATE');
 const allowed=new Set(days.map(d=>d.day));
 const index=rows=>{const map=new Map();for(const r of rows){
  if(!r||typeof r.id!=='string'||!r.id||map.has(r.id)||!allowed.has(r.day)||typeof r.symbol!=='string'||!['CLOSED','FILTERED','BLOCKED','EXPIRED','CANCELLED','UNRESOLVED'].includes(r.status)||(r.status==='CLOSED'?!Number.isFinite(r.r):r.r!==null))throw Error('ROW_GATE');
  map.set(r.id,r);
 }return map;};
 const a=index(candidate),b=index(reference);
 if(a.size!==b.size)throw Error('UNIVERSE_GATE');
 const counts={both:0,candidateOnly:0,referenceOnly:0,neither:0,unresolved:0},daily=new Map(days.map(d=>[d.day,{fold:d.fold,n:0,delta:0,candidate:0,wins:0}]));
 for(const [id,x] of a){const y=b.get(id);if(!y||x.day!==y.day||x.symbol!==y.symbol)throw Error('UNIVERSE_GATE');
  if(x.status==='UNRESOLVED'||y.status==='UNRESOLVED')counts.unresolved++;
  if(x.status==='CLOSED'&&y.status==='CLOSED'){
   counts.both++;const d=daily.get(x.day);d.n++;d.delta+=x.r-y.r;d.candidate+=x.r;d.wins+=+(x.r>0);
  }else if(x.status==='CLOSED')counts.candidateOnly++;else if(y.status==='CLOSED')counts.referenceOnly++;else counts.neither++;
 }
 return {counts,daily:[...daily.values()]};
}
const quantile=(a,p)=>a[Math.floor((a.length-1)*p)];
function bootstrap(days,candidate,reference){
 const {counts,daily}=pairRows(days,candidate,reference),n=sum(daily,'n'),observed=mean(sum(daily,'delta'),n),est=mean(sum(daily,'candidate'),n),win=mean(sum(daily,'wins'),n);
 const groups=Array.from({length:4},(_,i)=>daily.filter(d=>d.fold===i).reduce((a,d,j)=>{if(j%BLOCK===0)a.push({n:0,delta:0,candidate:0,wins:0});const b=a.at(-1);for(const k of Object.keys(b))b[k]+=d[k];return a;},[]));
 const blocks=groups.reduce((a,g)=>a+g.length,0);
 const base={counts,days:daily.length,blocks,pairedMeanDeltaR:observed,pairedCandidateExpectancyR:est,pairedCandidateWinRate:win};
 // Predeclared conservative inferential floor. Unresolved outcomes are censored
 // and explicitly block inference; unilateral closed outcomes are separately disclosed.
 if(n<100||daily.length<60||blocks<12||groups.some(g=>g.length<2)||counts.unresolved)return {...base,status:'INSUFFICIENT',p:null,deltaCI:null,expectancyCI:null,winRateCI:null};
 const rnd=rng(SEED),deltas=[],expect=[],wins=[];let tails=0;
 for(let i=0;i<REPS;i++){
  let N=0,D=0,C=0,W=0;
  for(const g of groups)for(let k=0;k<g.length;k++){const x=g[Math.floor(rnd()*g.length)];N+=x.n;D+=x.delta;C+=x.candidate;W+=x.wins;}
  if(!N)continue;
  const d=D/N;deltas.push(d);expect.push(C/N);wins.push(W/N);
  // Centered bootstrap null, one-sided improvement over zero.
  if(d-observed>=observed-1e-12)tails++;
 }
 if(deltas.length!==REPS)return {...base,status:'INSUFFICIENT_RESAMPLES',p:null,deltaCI:null,expectancyCI:null,winRateCI:null};
 const ci=a=>{a.sort((x,y)=>x-y);return [quantile(a,.025),quantile(a,.975)];};
 return {...base,status:'SYNTHETIC_INFERENCE',p:(tails+1)/(REPS+1),deltaCI:ci(deltas),expectancyCI:ci(expect),winRateCI:ci(wins)};
}
function holm(tests){
 if(!Array.isArray(tests)||tests.length!==FAMILY||new Set(tests.map(t=>t.id)).size!==FAMILY||tests.some(t=>typeof t.id!=='string'||(t.p!==null&&(!Number.isFinite(t.p)||t.p<0||t.p>1))))throw Error('FAMILY_GATE');
 const sorted=tests.map(t=>({...t,value:t.p??1})).sort((a,b)=>a.value-b.value||a.id.localeCompare(b.id));
 let running=0;
 const rows=sorted.map((t,i)=>{running=Math.max(running,Math.min(1,t.value*(FAMILY-i)));return {id:t.id,adjusted:running,reject:t.p!==null&&running<=.05,available:t.p!==null};});
 return {family:FAMILY,available:tests.filter(t=>t.p!==null).length,complete:tests.every(t=>t.p!==null),rows};
}
function accountsFixture(){
 return Array.from({length:10},(_,i)=>{
  const symbol='S'+i,sector=['ENERGY','METAL','AGRI'][i%3],f=Array.from({length:4},(_,j)=>({id:'F'+(j+1),closed:3,netCNY:150,startEquity:50000+150*j,endEquity:50000+150*(j+1)}));
  return {symbol,sector,metrics:{closed:12,wins:8,losses:4,flat:0,budgetBreaches:0,maxLossStreak:1,netR:6,netCNY:600,startEquity:50000,endEquity:50600,returnPct:.012,grossProfit:800,grossLoss:200,maxDrawdownPct:.002,formalSignalsEnabled:false,drawdownBasis:'REALIZED_EQUITY_ONLY',folds:f}};
 });
}
function screen(a){
 const t=CFG.historicalScreen,cohort=accountsFixture().map(({symbol,sector})=>({symbol,sector}));
 const cfg={cohort,thresholds:{minValidContracts:t.minimumValidContracts,minActiveContracts:t.minimumActiveContracts,minClosedTrades:t.minimumClosedTrades,minTradesPerContract:5,minContractsWithMinTrades:t.minimumContractsWith5Trades,minActiveSectors:t.minimumSectors,minPositiveAccountFraction:t.minimumPositiveContractFraction,minActiveFoldFraction:t.minimumActiveFoldFraction,minPositiveActiveFoldFraction:t.minimumPositiveActiveFoldFraction,minProfitFactor:t.minimumProfitFactor,maxAccountDrawdownPct:t.maximumAccountRealizedDrawdownPct,maxTradeConcentration:t.maximumTradeConcentration,maxBudgetBreaches:t.maximumBudgetBreaches}};
 const s=screenAccounts(a,cfg),total=a.reduce((n,x)=>n+x.metrics.netR,0),leave=a.map(x=>({symbol:x.symbol,netR:total-x.metrics.netR}));
 return {screen:s,leave,leaveStrict:leave.length>=2&&leave.every(x=>x.netR>0)};
}
export function statisticsLab(){
 const refs=calendar.flatMap((d,i)=>[0,1].map(j=>({id:i+':'+j,day:d.day,symbol:'S'+j,status:'CLOSED',r:(i+j)%3===0?-1:1.5})));
 const candidate=refs.map((r,i)=>({...r,r:r.r+.25+(i%5)*.05}));
 const good=bootstrap(calendar,candidate,refs),same=bootstrap(calendar,refs,refs),negative=bootstrap(calendar,refs,candidate),repeat=bootstrap(calendar,candidate,refs);
 const sparse=bootstrap(calendar,candidate.slice(0,20),refs.slice(0,20)),unresolved=bootstrap(calendar,candidate.map((r,i)=>i? r:{...r,status:'UNRESOLVED',r:null}),refs);
 const unilateral=bootstrap(calendar,candidate.map((r,i)=>i===0?{...r,status:'EXPIRED',r:null}:r),refs);
 const family=Array.from({length:FAMILY},(_,i)=>({id:'H'+String(i).padStart(3,'0'),p:[good.p,same.p,negative.p][i]??null})),h=holm(family);
 const full=holm(Array.from({length:FAMILY},(_,i)=>({id:'H'+String(i).padStart(3,'0'),p:i===0?.00005:i===1?.00009:.8})));
 const a=accountsFixture(),s=screen(a),thin=screen(a.slice(0,7)),bad=structuredClone(a);
 bad[0].metrics.budgetBreaches=1;const breach=screen(bad);
 const concentrated=structuredClone(a);concentrated[0].metrics.netR=70;for(let i=1;i<10;i++)concentrated[i].metrics.netR=-1;const dependence=screen(concentrated);
 const duplicate=screen([...a,a[0]]);
 const checks={reproducible:JSON.stringify(good)===JSON.stringify(repeat),positiveDelta:good.deltaCI[0]>0&&good.p===1/(REPS+1),zeroDelta:same.p===1&&same.deltaCI.every(x=>x===0),negativeDelta:negative.deltaCI[1]<0&&negative.p===1,ciFinite:[...good.deltaCI,...good.expectancyCI,...good.winRateCI].every(Number.isFinite),sparse:sparse.status==='INSUFFICIENT'&&sparse.p===null,unresolved:unresolved.status==='INSUFFICIENT'&&unresolved.counts.unresolved===1,unilateral:unilateral.counts.referenceOnly===1&&unilateral.counts.both===159,holmMissing:!h.complete&&h.available===3&&h.rows.filter(r=>!r.available).every(r=>!r.reject&&r.adjusted===1),holmFull:full.complete&&full.rows[0].reject&&full.rows[1].reject&&full.rows.slice(2).every(r=>!r.reject),holmMonotone:full.rows.every((r,i)=>!i||r.adjusted>=full.rows[i-1].adjusted),screenPositive:s.screen.passedHistoricalScreen&&s.leaveStrict,screenSparse:!thin.screen.passedHistoricalScreen,screenBreach:!breach.screen.checks.budget,leaveOneOut:!dependence.leaveStrict&&!dependence.screen.checks.leaveOneOut,duplicateRejected:!duplicate.screen.checks.validCoverage};
 const throws=(fn)=>{try{fn();return false;}catch{return true;}};
 Object.assign(checks,{duplicateOpportunity:throws(()=>bootstrap(calendar,[...candidate,candidate[0]],refs)),missingPair:throws(()=>bootstrap(calendar,candidate.slice(1),refs)),falseZero:throws(()=>bootstrap(calendar,candidate.map((r,i)=>i?r:{...r,status:'EXPIRED',r:0}),refs)),calendarOrder:throws(()=>bootstrap([...calendar].reverse(),candidate,refs)),familySize:throws(()=>holm(family.slice(1))),invalidP:throws(()=>holm(family.map((t,i)=>i?t:{...t,p:-1})))});
 if(Object.values(checks).some(v=>!v))throw Error('STAT_CHECK_'+Object.keys(checks).filter(k=>!checks[k]).join(','));
 return {version:'V5.5-stage6B-statistics',reps:REPS,blockTradingDays:BLOCK,seed:SEED,family:FAMILY,checks,positive:good,zero:same,negative,sparse,unresolved,unilateral,holm:{available:h.available,complete:h.complete,fullExampleRejected:full.rows.filter(r=>r.reject).length},leaveOneOut:{positive:s.leave,dependent:dependence.leave,screenChecks:s.screen.checks},...flag};
}
