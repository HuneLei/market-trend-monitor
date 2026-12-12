import {sourceDecision,aggregationDecision,marketState,patternResearch,v4Context,selfTestV4} from './price-action-v4.mjs';
let NOW = Date.now();
const HOUR = 3600000;

const BASE =
  'https://stock2.finance.sina.com.cn' +
  '/futures/api/json.php/';

const headers = {
  'User-Agent': 'Mozilla/5.0',
  'Referer': 'https://finance.sina.com.cn/'
};

const round = v =>
  Number.isFinite(v)
    ? Number(v.toFixed(4))
    : null;

async function request(url, extra = {}) {
  const res = await fetch(url, {
    headers: { ...headers, ...extra },
    signal: AbortSignal.timeout(20000)
  });

  if (!res.ok) {
    throw new Error('HTTP ' + res.status);
  }

  return res.json();
}

function validate(rows) {
  return [...new Map(
    rows.filter(r =>
      Number.isFinite(r.ts) &&
      r.ts <= NOW &&
      [r.open, r.high, r.low, r.close]
        .every(v => Number.isFinite(v) && v > 0) &&
      r.high >= Math.max(r.open, r.close, r.low) &&
      r.low <= Math.min(r.open, r.close)
    ).map(r => [r.ts, r])
  ).values()].sort((a, b) => a.ts - b.ts);
}

function normalize(data,{quarantineFutureTail=false}={}) {
  if (!Array.isArray(data)) throw Error('Unexpected data schema');
  const seen=new Map(); let duplicates=0,invalid=0; const invalidExamples=[],quarantined=[];
  for(const r of data){
    const v=Array.isArray(r)?r:[r.d??r.datetime??r.date,r.o??r.open,r.h??r.high,r.l??r.low,r.c??r.close];
    const time=String(v[0]??'');
    const ts=/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(time)?Date.parse(time.replace(' ','T')+'+08:00'):NaN;
    const [open,high,low,close]=v.slice(1,5).map(Number);
    const reason=!Number.isFinite(ts)?'INVALID_TIMESTAMP':ts>NOW?'FUTURE_TIMESTAMP':![open,high,low,close].every(x=>Number.isFinite(x)&&x>0)?'INVALID_PRICE':high<Math.max(open,close,low)||low>Math.min(open,close)?'OHLC_INCONSISTENT':null;
    if(reason==='FUTURE_TIMESTAMP'&&quarantineFutureTail&&[open,high,low,close].every(x=>Number.isFinite(x)&&x>0)&&high>=Math.max(open,close,low)&&low<=Math.min(open,close)){quarantined.push({time,ts,open,high,low,close,reason});continue;}
    if(reason){invalid++;if(invalidExamples.length<3)invalidExamples.push({time,reason,open,high,low,close});continue;}
    const bar={time,ts,open,high,low,close};
    if(seen.has(ts)){if(JSON.stringify(seen.get(ts))!==JSON.stringify(bar))throw Error('Conflicting duplicate candle '+time);duplicates++;}
    seen.set(ts,bar);
  }
  if(invalid)throw Error('Invalid candles: '+invalid+' '+JSON.stringify(invalidExamples));
  const rows=[...seen.values()].sort((a,b)=>a.ts-b.ts);
  if(quarantined.length>1||quarantined.some(r=>r.ts<=rows.at(-1)?.ts||r.ts-NOW>72*3600000))throw Error('Future quarantine outside bounds');
  return {rows,duplicates,invalid,quarantined};
}

function ema(values, period = 20) {
  if (values.length < period) return [];

  const k = 2 / (period + 1);
  let value = values.slice(0, period)
    .reduce((a, b) => a + b, 0) / period;

  const result = [value];

  for (const v of values.slice(period)) {
    value = v * k + value * (1 - k);
    result.push(value);
  }

  return result;
}

function atr(rows, period = 14) {
  const tr = rows.map((r, i) => {
    if (!i) return r.high - r.low;

    const prev = rows[i - 1].close;

    return Math.max(
      r.high - r.low,
      Math.abs(r.high - prev),
      Math.abs(r.low - prev)
    );
  });

  let value = tr.slice(0, period)
    .reduce((a, b) => a + b, 0) / period;

  for (const v of tr.slice(period)) {
    value =
      (value * (period - 1) + v) / period;
  }

  return value;
}

function swings(rows, width = 2) {
  const highs = [];
  const lows = [];

  for (
    let i = width;
    i < rows.length - width;
    i++
  ) {
    const r = rows[i];

    const neighbors = rows
      .slice(i - width, i + width + 1)
      .filter((_, j) => j !== width);

    if (neighbors.every(n => r.high > n.high)) {
      highs.push({
        time: r.time,
        ts: r.ts,
        price: r.high
      });
    }

    if (neighbors.every(n => r.low < n.low)) {
      lows.push({
        time: r.time,
        ts: r.ts,
        price: r.low
      });
    }
  }

  return { highs, lows };
}

// Candidate H1/H2/L1/L2: causal bar-by-bar pullback attempt counter.
// Outside bars with simultaneous continuation and countertrend breaks are ambiguous and reset the count.
function pullbackAttempts(rows,d){
 let active=false, attempts=0, armed=false, result=null;
 for(let i=1;i<rows.length;i++){
  const a=rows[i-1],b=rows[i];
  const adverse=d===1?b.low<a.low:b.high>a.high;
  const attempt=d===1?b.high>a.high:b.low<a.low;
  result=null;
  if(adverse&&attempt){active=false;attempts=0;armed=false;continue;}
  if(adverse){if(!active){active=true;attempts=0;}armed=true;continue;}
  if(active&&armed&&attempt){attempts++;armed=false;if(attempts<=2)result=(d===1?'H':'L')+attempts+'_CANDIDATE';else {active=false;attempts=0;}}
 }
 return result;
}
function selfTestPatterns(){
 const bars=[{high:10,low:8},{high:9,low:7},{high:10,low:7},{high:9,low:6},{high:10,low:6}];
 const mirror=bars.map(b=>({high:20-b.low,low:20-b.high}));
 const tests={h1:pullbackAttempts(bars.slice(0,3),1)==='H1_CANDIDATE',h2:pullbackAttempts(bars,1)==='H2_CANDIDATE',l1:pullbackAttempts(mirror.slice(0,3),-1)==='L1_CANDIDATE',l2:pullbackAttempts(mirror,-1)==='L2_CANDIDATE',outsideAmbiguous:pullbackAttempts([...bars.slice(0,2),{high:11,low:6}],1)===null};
 if(Object.values(tests).some(v=>!v))throw Error('Pattern test failed '+JSON.stringify(tests));return tests;
}
// SH regular session template, calendar exceptions not verified.
// Day session is counted in trading minutes across scheduled breaks.
function shSlots(period){
 const blocks=[[[540,615],[630,690],[810,900]],[[1260,1380]]];
 const result=[];
 for(const block of blocks){let mins=[];for(const [start,end] of block)for(let t=start+1;t<=end;t++)mins.push(t);
 for(let i=0;i<mins.length;i+=period)result.push(mins[Math.min(i+period,mins.length)-1]);}
 return result;
}
function sessionAudit(symbol,history){
 if(!/^SH\d{4}$/.test(symbol))return {status:'UNSUPPORTED_TEMPLATE'};
 const diagnostics={};
 for(const [period,rows] of Object.entries(history)){
  const expected=new Set(shSlots(Number(period)));
  const mismatches=rows.filter(r=>{const date=new Date(r.ts+8*3600000);return date.getUTCDay()===0||date.getUTCDay()===6||!expected.has(date.getUTCHours()*60+date.getUTCMinutes());});
  diagnostics[period]={total:rows.length,mismatchCount:mismatches.length,examples:mismatches.slice(0,6).map(r=>r.time),expectedEndMinutes:[...expected]};
 }
 const fine=history[15],coarse=history[60];let comparison=null;
 if(fine&&coarse){
 // Match by exact epoch instead of assuming wall-clock continuity through breaks.
 const byTs=new Map(fine.map(r=>[r.ts,r]));
 const endpoints=shSlots(60),quarter=shSlots(15);
 let comparable=0,matched=0,closeMatched=0;const mismatches=[];
 for(const b of coarse){
 const dt=new Date(b.ts+8*3600000),minute=dt.getUTCHours()*60+dt.getUTCMinutes(),i=endpoints.indexOf(minute);
 if(i<0)continue;
 const prev=i===0||minute===1320? (minute===1320?1260:540):endpoints[i-1];
 const parts=quarter.filter(m=>m>prev&&m<=minute).map(m=>byTs.get(b.ts+(m-minute)*60000));
 if(!parts.length||parts.some(x=>!x))continue;
 comparable++;
 const a={open:parts[0].open,high:Math.max(...parts.map(x=>x.high)),low:Math.min(...parts.map(x=>x.low)),close:parts.at(-1).close};
 if(a.close===b.close)closeMatched++;
 if(['open','high','low','close'].every(k=>a[k]===b[k]))matched++;
 else if(mismatches.length<5)mismatches.push({time:b.time,aggregate:a,provider:{open:b.open,high:b.high,low:b.low,close:b.close}});
 }
 comparison={comparable,matched,closeMatched,matchRate:comparable?round(matched/comparable):null,mismatches};
 }
 return {status:'DIAGNOSTIC_ONLY',source:'https://policy.mofcom.gov.cn/claw/clawContent.shtml?id=101337',calendarVerified:false,diagnostics,comparison,note:'Regular session template and end-label hypothesis only; no holiday or emergency session verification.'};
}
function selfTestSessions(){
 const tests={day60:JSON.stringify(shSlots(60))===JSON.stringify([600,675,855,900,1320,1380]),day15:shSlots(15).length===23,breakExcluded:!shSlots(15).includes(630)};
 if(Object.values(tests).some(v=>!v))throw Error('Session test failed '+JSON.stringify(tests));return tests;
}

// V2.3 research-only structural zones. Fixed ATR-scaled width, no chained expansion.
function buildZones(highs,lows,atrValue){
 const points=[...highs.slice(-8).map(p=>({...p,kind:'HIGH'})),...lows.slice(-8).map(p=>({...p,kind:'LOW'}))].sort((a,b)=>a.price-b.price);
 const width=atrValue*.25, groups=[];
 for(const p of points){
  const g=groups.at(-1);
  if(g&&p.price-g[0].price<=width)g.push(p);else groups.push([p]);
 }
 return groups.map(g=>({low:g[0].price,high:g.at(-1).price,center:round(g.reduce((a,b)=>a+b.price,0)/g.length),touches:new Set(g.map(p=>p.ts)).size,highTouches:g.filter(p=>p.kind==='HIGH').length,lowTouches:g.filter(p=>p.kind==='LOW').length,lastTouch:Math.max(...g.map(p=>p.ts))}));
}
function structuralObstacle(valid,entry,d){
 if(!d)return null;
 const candidates=valid.flatMap(r=>(r.zones??[]).filter(z=>d===1?z.high>=entry:z.low<=entry).map(z=>({period:r.period,...z,edge:d===1?Math.max(entry,z.low):Math.min(entry,z.high)})));
 candidates.sort((a,b)=>d*(a.edge-b.edge)||b.period-a.period||b.touches-a.touches);
 return candidates[0]??null;
}
function chooseStop(trigger,d,entry,model){
 const pivot=d===1?trigger.structure.confirmedLow:d===-1?trigger.structure.confirmedHigh:null;
 if(!d)return {pivot:null,stop:null,basis:'NONE'};
 const buffer=trigger.atr14*.1;
 if(model==='ZONES_RESEARCH'){
  const pullback=d===1?trigger.patterns.some(x=>['H1_CANDIDATE','H2_CANDIDATE','BULL_RETEST_CANDIDATE'].includes(x)):trigger.patterns.some(x=>['L1_CANDIDATE','L2_CANDIDATE','BEAR_RETEST_CANDIDATE'].includes(x));
  const local=d===1?trigger.localRisk?.low:trigger.localRisk?.high;
  if(pullback&&Number.isFinite(local)&&d*(entry-local)>=trigger.atr14*.5&&Number.isFinite(pivot)&&d*(entry-local)<d*(entry-pivot)){
   return {pivot:local,stop:round(local-d*buffer),basis:'THREE_BAR_PULLBACK_EXTREME_RESEARCH'};
  }
 }
 return Number.isFinite(pivot)&&d*(entry-pivot)>0?{pivot,stop:round(pivot-d*buffer),basis:'CONFIRMED_SWING'}:{pivot:null,stop:null,basis:'NONE'};
}
function selfTestZones(){
 const p=(price,ts)=>({price,ts});
 const zones=buildZones([p(100,1),p(102,2),p(104,3)],[p(101,4)],8);
 const a=structuralObstacle([{period:60,zones}],99,1),b=structuralObstacle([{period:60,zones}],101,-1);
 const t={atr14:10,structure:{confirmedLow:80,confirmedHigh:120},patterns:['H2_CANDIDATE'],localRisk:{low:94,high:103}};
 const tests={noChaining:zones.length===2,clusterTouches:zones[0].touches===3,nearestEdge:a?.edge===100,insideZoneBlocks:b?.edge===101,unknownNotInfinite:structuralObstacle([{period:60,zones}],110,1)===null,localStop:chooseStop(t,1,100,'ZONES_RESEARCH').stop===93,baselineStop:chooseStop(t,1,100,'BASELINE').stop===79,tooTightFallback:chooseStop({...t,localRisk:{low:99}},1,100,'ZONES_RESEARCH').stop===79};
 if(Object.values(tests).some(v=>!v))throw Error('Zone tests failed '+JSON.stringify(tests));return tests;
}

function analyze(rows) {
  if (rows.length < 100) {
    throw new Error('Insufficient candles');
  }

  const last = rows.at(-1);
  const prev = rows.at(-2);
  const series = ema(rows.map(r => r.close));

  const ema20 = series.at(-1);
  const atr14 = atr(rows);

  if (!(atr14 > 0)) {
    throw new Error('Invalid ATR');
  }

  const slope =
    (ema20 - series.at(-6)) / atr14;

  const distance =
    (last.close - ema20) / atr14;

  // Only use pivots confirmed before
  // the latest candle.
  const { highs, lows } = swings(
    rows.slice(-101, -1)
  );

  const h1 = highs.at(-2)?.price;
  const h2 = highs.at(-1)?.price;
  const l1 = lows.at(-2)?.price;
  const l2 = lows.at(-1)?.price;

  const relation=(a,b,up,down,equal)=>!Number.isFinite(a)||!Number.isFinite(b)?'UNKNOWN':a>b?up:a<b?down:equal;
  const highRelation=relation(h2,h1,'HH','LH','EH');
  const lowRelation=relation(l2,l1,'HL','LL','EL');
  const votes=(points)=>{let up=0,down=0,equal=0;const p=points.slice(-5);for(let i=1;i<p.length;i++){const d=p[i].price-p[i-1].price;if(d>0)up++;else if(d<0)down++;else equal++;}return {up,down,equal};};
  const hv=votes(highs),lv=votes(lows);
  const up=hv.up+lv.up,down=hv.down+lv.down,total=up+down+hv.equal+lv.equal;
  const bias=up>down?1:down>up?-1:0;
  const confidence=total?Math.round(100*Math.max(up,down)/total):0;
  const bullStructure=bias===1&&confidence>=60&&hv.up>0&&lv.up>0;
  const bearStructure=bias===-1&&confidence>=60&&hv.down>0&&lv.down>0;
  const buffer=atr14*.1;
  const breakUp=Number.isFinite(h2)&&last.close>h2+buffer;
  const breakDown=Number.isFinite(l2)&&last.close<l2-buffer;
  const newBreakUp=breakUp&&prev.close<=h2+buffer;
  const newBreakDown=breakDown&&prev.close>=l2-buffer;
  const event=breakUp?(bearStructure?'CHOCH_UP_CANDIDATE':'BOS_UP_CANDIDATE'):breakDown?(bullStructure?'CHOCH_DOWN_CANDIDATE':'BOS_DOWN_CANDIDATE'):'NONE';
  const clamp=(v,max)=>Math.max(0,Math.min(v,max));
  const direction=slope>0&&distance>0?1:slope<0&&distance<0?-1:0;
  const score=direction?Math.round(clamp(direction*slope*25,30)+clamp(direction*distance*10,25)+clamp(direction*(last.close-last.open)/atr14*15,15)+(bias===direction?20:0)+((direction===1?breakUp:breakDown)?10:0)):0;
  let trend='震荡或方向不明确';
  if(bullStructure&&breakDown)trend='上涨疑似反转向下';
  else if(bearStructure&&breakUp)trend='下跌疑似反转向上';
  else if(bullStructure&&direction!==1)trend='上涨回调';
  else if(bearStructure&&direction!==-1)trend='下跌反弹';
  else if(direction===1)trend=score>=70?'强势上涨':'普通上涨';
  else if(direction===-1)trend=score>=70?'强势下跌':'普通下跌';
  const extension=Math.abs(distance);
  const phase=extension>=2.5?'高偏离阶段（非顶部底部确认）':extension>=1?'趋势扩展阶段':'均线附近阶段';
  const patterns=[];
  if(last.high<prev.high&&last.low>prev.low)patterns.push('INSIDE_BAR');
  if(last.high>prev.high&&last.low<prev.low)patterns.push('OUTSIDE_BAR');
  if(newBreakUp||newBreakDown)patterns.push('FRESH_BREAK_CANDIDATE');
  if(Number.isFinite(h2)&&last.low<=h2&&last.close>h2&&prev.close>h2)patterns.push('BULL_RETEST_CANDIDATE');
  if(Number.isFinite(l2)&&last.high>=l2&&last.close<l2&&prev.close<l2)patterns.push('BEAR_RETEST_CANDIDATE');
  const attempt=direction!==0?pullbackAttempts(rows.slice(-30),direction):null;
  if(attempt)patterns.push(attempt);
  const recent = rows.slice(-20);

  const levels = [
    ...highs.slice(-5).map(x => x.price),
    ...lows.slice(-5).map(x => x.price),
    Math.max(...recent.map(x => x.high)),
    Math.min(...recent.map(x => x.low))
  ];

  const unique = [...new Set(levels)];

  const supports = unique
    .filter(v => v < last.close)
    .sort((a, b) => b - a)
    .slice(0, 3);

  const resistances = unique
    .filter(v => v > last.close)
    .sort((a, b) => a - b)
    .slice(0, 3);

  return {
    candleCount: rows.length,
    lastTime: last.time,
    lastOHLC: last,
    ema20: round(ema20),
    atr14: round(atr14),
    emaSlopeATR: round(slope),
    distanceFromEMA_ATR: round(distance),

    structure: {
      high: highRelation,
      low: lowRelation,
      confirmedHigh: h2 ?? null,
      confirmedLow: l2 ?? null
    },

    structureEvent: event,
    newBreakUp,
    newBreakDown,

    provisionalTrend: trend,
    trendStrength: Math.round(score),
    direction, structureBias:bias, structureConfidence:confidence, swingVotes:{highs:hv,lows:lv}, phase, patterns,
    patternStatus:'heuristic candidates; pullback attempts are approximate, not textbook confirmation',

    priorRange:{low:Math.min(...rows.slice(-21,-1).map(r=>r.low)),high:Math.max(...rows.slice(-21,-1).map(r=>r.high))},
    zones:buildZones(highs,lows,atr14),
    localRisk:{low:Math.min(...rows.slice(-3).map(r=>r.low)),high:Math.max(...rows.slice(-3).map(r=>r.high))},
    supportCandidates: supports,
    resistanceCandidates: resistances,

    invalidationReference:
      direction > 0 ? l2 ?? null :
      direction < 0 ? h2 ?? null : null,

    ageHours: round((NOW - last.ts) / HOUR)
  };
}


// V2.1: distinguish bar label from assumed availability; no claim of verified calendar.
function availability(r){return r.lastOHLC.ts+(r.researchEndLabel?0:r.period*60000);}
function alignedAvailability(rows){
 if(!rows.length)return false;
 const newest=Math.max(...rows.map(availability));
 return rows.every(r=>newest-availability(r)<r.period*60000);
}
function compareAggregation(history){
 const fine=history[15],coarse=history[60];
 if(!fine||!coarse)return {status:'NOT_APPLICABLE'};
 const index=new Map(fine.map(r=>[r.ts,r]));
 const modes={};
 for(const mode of ['END_LABEL','START_LABEL']){
  let comparable=0,matched=0,closeMatched=0;const examples=[];
  for(const bar of coarse){
   const start=mode==='END_LABEL'?bar.ts-45*60000:bar.ts;
   const parts=[0,1,2,3].map(i=>index.get(start+i*15*60000));
   if(parts.some(x=>!x))continue;
   comparable++;
   const aggregate={open:parts[0].open,high:Math.max(...parts.map(x=>x.high)),low:Math.min(...parts.map(x=>x.low)),close:parts[3].close};
   if(aggregate.close===bar.close)closeMatched++;
   if(['open','high','low','close'].every(k=>aggregate[k]===bar[k]))matched++;
   else if(examples.length<3)examples.push({time:bar.time,aggregate,provider:{open:bar.open,high:bar.high,low:bar.low,close:bar.close}});
  }
  modes[mode]={comparable,matched,closeMatched,matchRate:comparable?round(matched/comparable):null,mismatchExamples:examples};
 }
 return {status:'DIAGNOSTIC_ONLY',modes,note:'Only exact contiguous four-bar windows compared; excludes split sessions and cannot independently establish timestamp semantics or exchange calendar.'};
}
function selfTestAlignment(){
 const r=(period,ts)=>({period,lastOHLC:{ts}});
 const tests={alignedEndAvailability:alignedAvailability([r(60,0),r(15,45*60000)]),staleSmallPeriodRejected:!alignedAvailability([r(60,60*60000),r(15,45*60000)]),staleLargePeriodRejected:!alignedAvailability([r(60,0),r(15,105*60000)]),emptyRejected:!alignedAvailability([])};
 if(Object.values(tests).some(v=>!v))throw Error('Alignment test failed '+JSON.stringify(tests));
 return tests;
}

function assessOpportunity(results,model='BASELINE') {
  const valid=results.filter(r=>r.status==='PROVISIONAL').sort((a,b)=>b.period-a.period);
  const main=valid[0], trigger=valid.at(-1);
  if(!main||!trigger||valid.length!==results.length) return {status:'BLOCKED',direction:'UNKNOWN',score:null,blockers:['DATA_UNAVAILABLE_OR_STALE'],plan:null};
  const d=main.direction;
  const multi=valid.length>1;
  const aligned=multi&&d!==0&&valid.every(r=>r.direction===d);
  const timeAligned=alignedAvailability(valid);
  const dataVerified=valid.every(r=>r.productionEligible===true&&r.timestampSemanticsVerified===true&&r.sessionVerified===true&&r.calendarVerified===true&&r.contractIdentityVerified===true);
  const extension=Math.max(...valid.map(r=>Math.abs(r.distanceFromEMA_ATR)));
  const highExtension=extension>=2.5;
  const entry=trigger.lastOHLC.close;
  const {pivot,stop,basis}=chooseStop(trigger,d,entry,model);
  const risk=stop===null?null:round(d*(entry-stop));
  const obstacles=[...new Set(valid.flatMap(r=>d===1?r.resistanceCandidates:d===-1?r.supportCandidates:[]))].filter(p=>d*(p-entry)>0).sort((a,b)=>d*(a-b));
  const microObstacle=obstacles[0]??null;
  const zone=model==='ZONES_RESEARCH'?structuralObstacle(valid,entry,d):null;
  const obstacle=model==='ZONES_RESEARCH'?(zone?.edge??null):microObstacle;
  const roomR=risk>0&&obstacle!==null?round(d*(obstacle-entry)/risk):null;
  const bar=trigger.lastOHLC;
  const range=bar.high-bar.low;
  const bodyRatio=range>0?d*(bar.close-bar.open)/range:0;
  const closePosition=range>0?(d===1?(bar.close-bar.low)/range:(bar.high-bar.close)/range):0;
  const candleQuality=d!==0&&bodyRatio>=.6&&closePosition>=.75;
  const pattern=d===1?(trigger.newBreakUp||trigger.patterns.some(p=>['BULL_RETEST_CANDIDATE','H1_CANDIDATE','H2_CANDIDATE'].includes(p))):d===-1?(trigger.newBreakDown||trigger.patterns.some(p=>['BEAR_RETEST_CANDIDATE','L1_CANDIDATE','L2_CANDIDATE'].includes(p))):false;
  const breakdown={
    alignment:aligned?25:0,
    structure:d!==0&&trigger.structureBias===d?round(trigger.structureConfidence*.2):0,
    location:d!==0&&!highExtension?(extension<=1?20:10):0,
    signalCandle:candleQuality?15:0,
    room:roomR!==null&&roomR>=2?10:0,
    directionalPattern:pattern?10:0
  };
  const score=Math.round(Object.values(breakdown).reduce((a,b)=>a+b,0));
  const blockers=[];
  if(!dataVerified)blockers.push('DATA_AND_CANDLE_CLOSURE_UNVERIFIED');
  if(!multi)blockers.push('MULTI_PERIOD_REQUIRED');
  if(!timeAligned)blockers.push('PERIOD_TIMESTAMPS_MISMATCH');
  if(!aligned)blockers.push('DIRECTION_NOT_ALIGNED');
  if(highExtension)blockers.push('HIGH_EMA_EXTENSION_CHASE_RISK');
  if(!candleQuality||!pattern)blockers.push('NO_QUALIFIED_DIRECTIONAL_SIGNAL');
  if(!(risk>0))blockers.push('NO_STRUCTURE_STOP');
  if(roomR===null||roomR<2)blockers.push('ROOM_TO_NEAREST_KNOWN_LEVEL_BELOW_2R_OR_UNKNOWN');
  if(score<80)blockers.push('QUALITY_BELOW_80');
  return {model,status:blockers.length?'BLOCKED':'RULE_CANDIDATE',direction:d===1?'LONG':d===-1?'SHORT':'NEUTRAL',mainPeriod:main.period,triggerPeriod:trigger.period,alignment:aligned?'ALIGNED':multi?'NOT_ALIGNED':'SINGLE_PERIOD',timeAligned,dataVerified,highExtension,maxExtensionATR:extension,score,scoreBreakdown:breakdown,grade:score>=90?'A+':score>=80?'A':score>=70?'B':score>=60?'C':'D',blockers,plan:risk>0?{status:'ILLUSTRATIVE_ONLY',entryReference:entry,stopReference:stop,structurePivot:pivot,stopBasis:basis,riskPoints:risk,nearestKnownObstacle:obstacle,microObstacle,structuralZone:zone,roomToObstacleR:roomR,targets:[1,2,3].map(r=>({r,price:round(entry+d*r*risk)})),note:'Hypothetical close reference, not an executable order; tick size, slippage, fees, calendar and candle closure are not verified.'}:null};
}
function selfTestOpportunity(){
  const base={status:'PROVISIONAL',direction:-1,structureBias:-1,structureConfidence:75,structure:{confirmedHigh:110,confirmedLow:90},lastOHLC:{ts:1000000,open:103,high:104,low:99,close:100},atr14:2,distanceFromEMA_ATR:-3,patterns:[],supportCandidates:[99],resistanceCandidates:[110]};
  const a=assessOpportunity([{...base,period:60},{...base,period:15}]);
  const b=assessOpportunity([{...base,period:60},{...base,period:15,direction:1}]);
  const c=assessOpportunity([{...base,period:60},{period:15,status:'FAILED'}]);
  const tests={alignedBlocked:a.alignment==='ALIGNED'&&a.status==='BLOCKED',extensionBlocked:a.blockers.includes('HIGH_EMA_EXTENSION_CHASE_RISK'),unverifiedBlocked:a.blockers.includes('DATA_AND_CANDLE_CLOSURE_UNVERIFIED'),shortTargets:a.plan?.targets[1].price===79.6,nearObstacleBlocked:a.plan?.roomToObstacleR<2,conflictBlocked:b.blockers.includes('DIRECTION_NOT_ALIGNED'),partialFailureBlocked:c.plan===null&&c.status==='BLOCKED'};
  if(Object.values(tests).some(v=>!v))throw Error('Opportunity self-test failed: '+JSON.stringify(tests));
  return tests;
}

// V1.0 research replay. Never changes the live eligibility gate.
// V2.6 contract specs reference only; historical fees are not assumed known.
const CONTRACT_SPECS={
 SH:{tick:1,multiplier:30,source:'https://policy.mofcom.gov.cn/claw/clawContent.shtml?id=101337'},
 RU:{tick:5,multiplier:10,source:'https://www.eastmoneyfutures.com/pages/service/jygz.html'},
 FU:{tick:1,multiplier:10,source:'https://www.shfe.com.cn/products/futures/energyandchemical/fu_f/standard_fu/202312/t20231205_327331.html'},
 MA:{tick:1,multiplier:10,source:'https://qh168.com.cn/article?cat_code=ContractParameters&one=y'},
 FG:{tick:1,multiplier:20,source:'https://www.czce.com.cn/cn/content_file/flfg/zcjywgz/pzxz/2026/11/dc5ca295ad8e44d9b28c44a055675142.pdf'},
 AU:{tick:.02,multiplier:1000,source:'https://www.shfe.com.cn/products/futures/metal/ferrousandpreciousmetal/'}
};
function executionSettings(symbol,q,providerSpec=null){
 const spec=providerSpec??CONTRACT_SPECS[symbol.replace(/\d+$/,'')]??null;
 const slip=q.slippageTicks??1,fees=q.fees??null;
 if(!Number.isInteger(slip)||slip<0||slip>20)throw Error('Invalid slippageTicks');
 if(fees!==null&&(!spec||typeof fees!=='object'||!['openFixed','closeFixed','openRate','closeRate'].every(k=>Number.isFinite(fees[k]??0)&&(fees[k]??0)>=0&&(fees[k]??0)<= (k.endsWith('Rate')?0.01:10000))))throw Error('Invalid fee scenario');
 return {spec,slippageTicks:slip,fees,feeMode:fees?'USER_ASSUMPTION':'HYPOTHETICAL_FIXED_R',note:'Not historical exchange or broker fees. Close-today distinction not modeled; slippage is a scenario, not a guaranteed fill.'};
}
function snapTick(price,tick,side){
 if(!tick)return price;
 return round((side>0?Math.ceil(price/tick-1e-8):Math.floor(price/tick+1e-8))*tick);
}
function executionEntry(open,stopRaw,d,execution){
 const tick=execution?.spec?.tick;
 const slip=tick*(execution?.slippageTicks??0)||0;
 return {entry:snapTick(open+d*slip,tick,d),stop:snapTick(stopRaw,tick,-d)};
}
function executionExit(exit,d,execution){
 const tick=execution?.spec?.tick;
 const limit=exit.reason.startsWith('TARGET');
 return snapTick(exit.price-(limit?0:d*(tick*(execution?.slippageTicks??0)||0)),tick,-d);
}
function feeForTrade(entry,exit,risk,execution,costR){
 const m=execution?.spec?.multiplier;
 if(!m)return {feeR:costR,feeCNY:null,netCNY:null};
 const f=execution.fees;
 const feeCNY=f?(f.openFixed??0)+(f.closeFixed??0)+m*(entry*(f.openRate??0)+exit*(f.closeRate??0)):costR*risk*m;
 return {feeR:feeCNY/(risk*m),feeCNY:round(feeCNY)};
}
function selfTestExecution(){
 const e={spec:{tick:1,multiplier:30},slippageTicks:1,fees:{openFixed:2,closeFixed:3}};
 const long=executionEntry(100,95.4,1,e),short=executionEntry(100,104.1,-1,e);
 const tests={longAdverse:long.entry===101&&long.stop===95,shortAdverse:short.entry===99&&short.stop===105,decimalTick:snapTick(100.031,.02,1)===100.04,stopSlippage:executionExit({price:95,reason:'STOP'},1,e)===94,targetNoAdverse:executionExit({price:113,reason:'TARGET'},1,e)===113,fees:feeForTrade(101,113,6,e,.1).feeCNY===5,defaultScenario:feeForTrade(101,113,6,{...e,fees:null},.1).feeCNY===18};
 if(Object.values(tests).some(v=>!v))throw Error('Execution tests failed '+JSON.stringify(tests));return tests;
}

function simulateBar(bar,d,stop,target){
  if(d*(bar.open-stop)<=0)return {price:bar.open,reason:'STOP_GAP'};
  if(d*(bar.open-target)>=0)return {price:target,reason:'TARGET_GAP_CONSERVATIVE'};
  if(d===1?bar.low<=stop:bar.high>=stop)return {price:stop,reason:'STOP'};
  if(d===1?bar.high>=target:bar.low<=target)return {price:target,reason:'TARGET'};
  return null;
}
// V2.5 fixed research strategies; do not promote them to live eligibility.
function strategyOpportunity(results,model){
 if(!['PULLBACK_RESEARCH','BREAKOUT_RESEARCH','RANGE_RESEARCH'].includes(model))return assessOpportunity(results,model);
 const valid=results.filter(r=>r.status==='PROVISIONAL').sort((a,b)=>b.period-a.period);
 const base=assessOpportunity(results,'ZONES_RESEARCH'), main=valid[0],trigger=valid.at(-1);
 if(!main||!trigger||valid.length!==results.length)return {...base,model};
 if(model!=='RANGE_RESEARCH'){
  const d=main.direction;
  const pattern=model==='BREAKOUT_RESEARCH'?(d===1?trigger.newBreakUp:d===-1?trigger.newBreakDown:false):d===1?trigger.patterns.some(x=>['H1_CANDIDATE','H2_CANDIDATE','BULL_RETEST_CANDIDATE'].includes(x)):d===-1?trigger.patterns.some(x=>['L1_CANDIDATE','L2_CANDIDATE','BEAR_RETEST_CANDIDATE'].includes(x)):false;
  const blockers=[...base.blockers];
  if(!pattern)blockers.push('STRATEGY_PATTERN_MISSING');
  return {...base,model,blockers,status:blockers.length?'BLOCKED':'RULE_CANDIDATE'};
 }
 const b=trigger.lastOHLC, box=main.priorRange, width=box?box.high-box.low:0;
 const flat=main.structureBias===0&&Math.abs(main.emaSlopeATR)<=.3&&Math.abs(main.distanceFromEMA_ATR)<=1.5;
 const position=width>0?(b.close-box.low)/width:null;
 const bullish=b.close>b.open&&b.low<=box?.low+width*.2&&position>=0&&position<=.35;
 const bearish=b.close<b.open&&b.high>=box?.high-width*.2&&position<=1&&position>=.65;
 const d=bullish?1:bearish?-1:0;
 const range=b.high-b.low;
 const candle=d!==0&&range>0&&d*(b.close-b.open)/range>=.6&&(d===1?(b.close-b.low)/range:(b.high-b.close)/range)>=.75;
 const pivot=d===1?Math.min(b.low,box.low):d===-1?Math.max(b.high,box.high):null;
 const stop=pivot===null?null:round(pivot-d*trigger.atr14*.1);
 const risk=stop===null?null:round(d*(b.close-stop));
 const obstacle=d===1?box.high:d===-1?box.low:null;
 const room=risk>0?round(d*(obstacle-b.close)/risk):null;
 const scoreBreakdown={rangeContext:flat?25:0,rangeWidth:width>=main.atr14*3?20:0,edgeRejection:d?20:0,candle:candle?15:0,room:room!==null&&room>=2?10:0,triggerDirection:trigger.direction===d&&d!==0?10:0};
 const score=Object.values(scoreBreakdown).reduce((a,b)=>a+b,0), blockers=[];
 if(!base.dataVerified)blockers.push('DATA_AND_CANDLE_CLOSURE_UNVERIFIED');
 if(valid.length<2)blockers.push('MULTI_PERIOD_REQUIRED');
 if(!base.timeAligned)blockers.push('PERIOD_TIMESTAMPS_MISMATCH');
 if(!flat||width<main.atr14*3)blockers.push('RANGE_CONTEXT_MISSING');
 if(!d||!candle||trigger.direction!==d)blockers.push('NO_QUALIFIED_DIRECTIONAL_SIGNAL');
 if(base.highExtension)blockers.push('HIGH_EMA_EXTENSION_CHASE_RISK');
 if(!(risk>0))blockers.push('NO_STRUCTURE_STOP');
 if(room===null||room<2)blockers.push('ROOM_TO_NEAREST_KNOWN_LEVEL_BELOW_2R_OR_UNKNOWN');
 if(score<80)blockers.push('QUALITY_BELOW_80');
 return {...base,model,score,scoreBreakdown,grade:score>=90?'A+':score>=80?'A':score>=70?'B':score>=60?'C':'D',direction:d===1?'LONG':d===-1?'SHORT':'NEUTRAL',alignment:'RANGE_CONTEXT',status:blockers.length?'BLOCKED':'RULE_CANDIDATE',blockers,plan:risk>0?{status:'ILLUSTRATIVE_ONLY',entryReference:b.close,stopReference:stop,structurePivot:pivot,stopBasis:'RANGE_EDGE',riskPoints:risk,nearestKnownObstacle:obstacle,roomToObstacleR:room,targets:[1,2,3].map(r=>({r,price:round(b.close+d*r*risk)}))}:null};
}
function selfTestStrategies(){
 const base={status:'PROVISIONAL',direction:-1,structureBias:-1,structureConfidence:75,structure:{confirmedHigh:110,confirmedLow:90},lastOHLC:{ts:1000000,open:103,high:104,low:99,close:100},atr14:2,emaSlopeATR:-1,distanceFromEMA_ATR:-3,patterns:['L2_CANDIDATE'],newBreakDown:false,supportCandidates:[99],resistanceCandidates:[110],zones:[],priorRange:{low:90,high:110}};
 const rows=[{...base,period:60},{...base,period:15}];
 const p=strategyOpportunity(rows,'PULLBACK_RESEARCH'),b=strategyOpportunity(rows,'BREAKOUT_RESEARCH'),r=strategyOpportunity(rows,'RANGE_RESEARCH');
 const tests={pullbackMatches:!p.blockers.includes('STRATEGY_PATTERN_MISSING'),breakoutRejects:b.blockers.includes('STRATEGY_PATTERN_MISSING'),rangeRejectsTrend:r.blockers.includes('RANGE_CONTEXT_MISSING'),allUnverified:[p,b,r].every(x=>x.blockers.includes('DATA_AND_CANDLE_CLOSURE_UNVERIFIED'))};
 if(Object.values(tests).some(v=>!v))throw Error('Strategy tests failed '+JSON.stringify(tests));return tests;
}
function researchMarkers(r,trades){
 const labels=[];
 for(const t of trades??[]){
  for(const [kind,time,price] of [['ENTRY',t.entryTime,t.entry],['EXIT',t.exitTime,t.exit]]){
   const i=r.chart.findIndex(b=>b.time===time);if(i>=0)labels.push({kind,i,price,direction:t.direction});
  }
 }
 return labels;
}

// V2.7 predeclared one-factor sensitivity experiments, no parameter selection.
function sensitivityScenarios(){
 return [
 {id:'REFERENCE',minScore:80,targetR:2,slippageTicks:1,costR:.1},
 {id:'FEE_LOW',minScore:80,targetR:2,slippageTicks:1,costR:.05},
 {id:'FEE_HIGH',minScore:80,targetR:2,slippageTicks:1,costR:.2},
 {id:'SLIPPAGE_ZERO',minScore:80,targetR:2,slippageTicks:0,costR:.1},
 {id:'SLIPPAGE_HIGH',minScore:80,targetR:2,slippageTicks:3,costR:.1},
 {id:'SCORE_75',minScore:75,targetR:2,slippageTicks:1,costR:.1},
 {id:'SCORE_85',minScore:85,targetR:2,slippageTicks:1,costR:.1},
 {id:'TARGET_3R',minScore:80,targetR:3,slippageTicks:1,costR:.1}
 ];
}
function researchGates(opp,minScore,targetR){
 const gates=opp.blockers.filter(x=>!['DATA_AND_CANDLE_CLOSURE_UNVERIFIED','QUALITY_BELOW_80','ROOM_TO_NEAREST_KNOWN_LEVEL_BELOW_2R_OR_UNKNOWN'].includes(x));
 if(!Number.isFinite(opp.score)||opp.score<minScore)gates.push('QUALITY_BELOW_THRESHOLD');
 if(!Number.isFinite(opp.plan?.roomToObstacleR)||opp.plan.roomToObstacleR<targetR)gates.push('INSUFFICIENT_ROOM_FOR_TARGET');
 return gates;
}
function sensitivityStudy(history,execution){
 if(!execution.spec)return {status:'MISSING_CONTRACT_SPEC'};
 const periods=Object.keys(history).map(Number).sort((a,b)=>b-a);
 if(periods.length<2)return {status:'INSUFFICIENT_PERIODS'};
 const rows=history[periods.at(-1)];
 if(rows.length<250)return {status:'INSUFFICIENT_HISTORY'};
 // Cache only causal per-decision snapshots; separate full and truncated history caches.
 const cutoff=rows[Math.floor(rows.length*.7)].ts;
 const train=Object.fromEntries(periods.map(p=>[p,history[p].filter(r=>r.ts<cutoff)]));
 const caches={development:new Map(),holdout:new Map()};
 const summary=r=>({evaluated:r.evaluated,signals:r.signals,trades:r.closedTrades,wins:r.wins,netR:r.totalNetR,expectancyR:r.expectancyR,maxDrawdownR:r.maxDrawdownR,winRate:r.winRate,pending:r.pending});
 const scenarios=sensitivityScenarios().map(p=>{
   const options={model:'ZONES_RESEARCH',execution:{...execution,fees:null,feeMode:'HYPOTHETICAL_FIXED_R',slippageTicks:p.slippageTicks},costR:p.costR,minScore:p.minScore,targetR:p.targetR,sensitivity:true};
   return {...p,development:summary(backtest(train,{...options,snapshotCache:caches.development})),holdout:summary(backtest(history,{...options,startTs:cutoff,snapshotCache:caches.holdout}))};
 });
 const ref=scenarios[0];
 return {status:'RESEARCH_ONLY',model:'ZONES_RESEARCH',cutoff:new Date(cutoff).toISOString(),scenarios,diagnostics:{holdoutTotalTradesAcrossScenarios:scenarios.reduce((n,s)=>n+s.holdout.trades,0),holdoutScenarioNetRange:[Math.min(...scenarios.map(s=>s.holdout.netR)),Math.max(...scenarios.map(s=>s.holdout.netR))],referenceHoldoutTrades:ref.holdout.trades,sampleSufficient:scenarios.every(s=>s.holdout.trades>=30)},note:'One-factor perturbations, not a search for optimum. Scenario trades overlap; totals are not unique trades. Scores retain their original 2R room component even for 3R scenario. No live rule changes. 30 trades is a preliminary diagnostic floor, not statistical proof.'};
}
function selfTestSensitivity(){
 const rows=sensitivityScenarios(),ref=rows[0];
 const changed=rows.slice(1).every(r=>['minScore','targetR','slippageTicks','costR'].filter(k=>r[k]!==ref[k]).length===1);
 const opp={score:79,plan:{roomToObstacleR:2.5},blockers:['DATA_AND_CANDLE_CLOSURE_UNVERIFIED','QUALITY_BELOW_80','NO_STRUCTURE_STOP']};
 const tests={referencePreserved:ref.minScore===80&&ref.targetR===2&&ref.slippageTicks===1&&ref.costR===.1,oneFactor:changed,scoreFilter:researchGates(opp,80,2).includes('QUALITY_BELOW_THRESHOLD'),scoreExperiment:!researchGates(opp,75,2).includes('QUALITY_BELOW_THRESHOLD'),threeR:researchGates(opp,75,3).includes('INSUFFICIENT_ROOM_FOR_TARGET'),hardGatePreserved:researchGates(opp,75,2).includes('NO_STRUCTURE_STOP'),unknownRoomRejected:researchGates({...opp,plan:null},75,2).includes('INSUFFICIENT_ROOM_FOR_TARGET')};
 if(Object.values(tests).some(v=>!v))throw Error('Sensitivity tests failed '+JSON.stringify(tests));return tests;
}

function backtest(history,options={}){
  const periods=Object.keys(history).map(Number).sort((a,b)=>b-a);
  if(periods.length<2)return {status:'INSUFFICIENT_PERIODS'};
  const p=periods.at(-1), rows=history[p], gap=p*60000;
  const model=options.model??'BASELINE';
  const execution=options.execution??null;
  const minScore=options.minScore??80,targetR=options.targetR??2;
  const nearMisses=[];
  const maxHold=options.mode==='SCALP_RESEARCH'?6:options.mode==='SWING_RESEARCH'?40:20, trades=[], rejects={}, scoreHistogram={}, gatePassCounts={}, exclusiveRejects={}; let maxScore=null, eligibleBeforeScore=0; let signals=0, evaluated=0, pending=0, equity=0, peak=0, maxDrawdown=0;
  const costR=options.costR??0.1; // sensitivity assumption, not broker fee estimate
  if(!Number.isFinite(costR)||costR<0||costR>1)throw Error('Invalid backtest costR');
  const reject=x=>rejects[x]=(rejects[x]??0)+1;
  let i=100;
  if(Number.isFinite(options.startTs)){const j=rows.findIndex(r=>r.ts>=options.startTs);i=j<0?rows.length:Math.max(i,j);}
  while(i<rows.length-1){
    const decision=rows[i].ts;
    // latest potentially available bar under the conservative start-label assumption.
    let snapshots=options.snapshotCache?.get(decision);
    if(!snapshots){snapshots=periods.map(period=>{
      const available=history[period].filter(r=>r.ts<=decision);
      return available.length>=100?{...analyze(available),period,status:'PROVISIONAL',researchEndLabel:true}:null;
    });options.snapshotCache?.set(decision,snapshots);}
    if(snapshots.some(x=>!x)){i++;continue;}
    evaluated++;
    const opp=strategyOpportunity(snapshots,model);
    const score=opp.score;
    if(Number.isFinite(score)){const bucket=Math.floor(score/10)*10;scoreHistogram[bucket]=(scoreHistogram[bucket]??0)+1;maxScore=maxScore===null?score:Math.max(maxScore,score);}
    const gates=options.sensitivity?researchGates(opp,minScore,targetR):opp.blockers.filter(x=>x!=='DATA_AND_CANDLE_CLOSURE_UNVERIFIED');
    if(!gates.some(g=>g!=='QUALITY_BELOW_80'))eligibleBeforeScore++;
    for(const gate of ['PERIOD_TIMESTAMPS_MISMATCH','DIRECTION_NOT_ALIGNED','HIGH_EMA_EXTENSION_CHASE_RISK','NO_QUALIFIED_DIRECTIONAL_SIGNAL','NO_STRUCTURE_STOP','ROOM_TO_NEAREST_KNOWN_LEVEL_BELOW_2R_OR_UNKNOWN','QUALITY_BELOW_80'])if(!gates.includes(gate))gatePassCounts[gate]=(gatePassCounts[gate]??0)+1;
    if(gates.length===1){exclusiveRejects[gates[0]]=(exclusiveRejects[gates[0]]??0)+1;if(nearMisses.length<20)nearMisses.push({time:rows[i].time,score:opp.score,direction:opp.direction,gate:gates[0],roomR:opp.plan?.roomToObstacleR??null,stopBasis:opp.plan?.stopBasis??null});}
    if(gates.length){for(const g of gates)reject(g);i++;continue;}
    signals++;
    // Allow a full extra trigger interval so entry cannot precede decision
    // under either start- or end-label interpretation.
    let j=i+1;while(j<rows.length&&(rows[j].startTs??rows[j].ts-gap)<decision)j++;
    if(j>=rows.length){pending++;break;}
    const d=opp.direction==='LONG'?1:-1;
    const {entry,stop}=executionEntry(rows[j].open,opp.plan.stopReference,d,execution),risk=d*(entry-stop);
    if(!(risk>0)){reject('ENTRY_GAPPED_PAST_STOP');i=j+1;continue;}
    const target=snapTick(entry+d*targetR*risk,execution?.spec?.tick,d);
    const obstacle=opp.plan.nearestKnownObstacle;
    if(obstacle===null||d*(obstacle-entry)<d*(target-entry)){reject('ENTRY_ROOM_BELOW_TARGET');i=j+1;continue;}
    let exit=null,k=j;
    for(;k<rows.length&&k<j+maxHold;k++){exit=simulateBar(rows[k],d,stop,target);if(exit)break;}
    if(!exit&&k===rows.length){pending++;break;}
    if(!exit){k--;exit={price:rows[k].close,reason:'TIME_EXIT'};}
    const fill=executionExit(exit,d,execution);
    const {feeR,feeCNY}=feeForTrade(entry,fill,risk,execution,costR);
    const grossR=d*(fill-entry)/risk,netR=grossR-feeR;
    const netCNY=execution?.spec?round(netR*risk*execution.spec.multiplier):null;
    equity+=netR;peak=Math.max(peak,equity);maxDrawdown=Math.max(maxDrawdown,peak-equity);
    trades.push({signalTime:rows[i].time,entryTime:rows[j].time,exitTime:rows[k].time,direction:opp.direction,entry,stop,target,exit:fill,reason:exit.reason,feeR:round(feeR),feeCNY,netCNY,grossR:round(grossR),netR:round(netR)});
    i=k+1;
  }
  const wins=trades.filter(t=>t.netR>0).length, losses=trades.filter(t=>t.netR<0).length;
  let losingRun=0,maxConsecutiveLosses=0;for(const t of trades){losingRun=t.netR<0?losingRun+1:0;maxConsecutiveLosses=Math.max(maxConsecutiveLosses,losingRun);}
  const grossWin=trades.reduce((s,t)=>s+Math.max(0,t.netR),0),grossLoss=trades.reduce((s,t)=>s+Math.max(0,-t.netR),0);
  return {status:'RESEARCH_ONLY',model,execution,mode:options.mode??'STANDARD',nearMisses,periods,start:rows[0]?.time,end:rows.at(-1)?.time,evaluated,signals,closedTrades:trades.length,pending,wins,losses,breakeven:trades.length-wins-losses,winRate:trades.length?round(wins/trades.length):null,expectancyR:trades.length?round(equity/trades.length):null,totalNetR:round(equity),maxDrawdownR:round(maxDrawdown),maxConsecutiveLosses,profitFactor:grossLoss?round(grossWin/grossLoss):null,costR,maxHoldBars:maxHold,rejects,scoreHistogram,maxScore,eligibleBeforeScore,gatePassCounts,exclusiveRejects,trades:trades.slice(-30),limitations:['Unverified vendor timestamp, contract identity, trading calendar and bar aggregation','Research-only end-label hypothesis; live closure assumptions and verification gate unchanged; other V0.9 gates preserved','No overlapping positions; stop first when both hit; gap stop at open plus modeled slippage; no limit-lock or liquidity model','Finite recent contract history; no out-of-sample validation; costR is a hypothetical fixed-R charge']};
}
function selfTestReplay(){
  const b={open:100,high:120,low:90,close:110};
  const tests={longSameBarStop:simulateBar(b,1,95,115)?.price===95,shortSameBarStop:simulateBar(b,-1,110,95)?.price===110,gapStop:simulateBar({...b,open:90},1,95,115)?.price===90,target:simulateBar({...b,low:99},1,95,115)?.price===115,noExit:simulateBar({open:100,high:102,low:99,close:101},1,95,115)===null,insufficient:backtest({15:[]}).status==='INSUFFICIENT_PERIODS'};
  if(Object.values(tests).some(v=>!v))throw Error('Replay self-test failed: '+JSON.stringify(tests));
  return tests;
}

// V2.0 separate evidence discovery; never feeds the price-action score.
const commodityTopics={
 SH:{query:'("caustic soda" OR chloralkali OR "sodium hydroxide")',watch:['氯碱装置开工与检修','液碱库存与区域价格','氧化铝开工及采购','电力与盐成本'],official:['https://www.czce.com.cn/','https://www.stats.gov.cn/','https://www.customs.gov.cn/']},
 RU:{query:'("natural rubber" OR "rubber production" OR "rubber tapping")',watch:['主产区天气及割胶','进口与库存','轮胎开工及出口'],official:['https://www.shfe.com.cn/','https://www.anrpc.org/','https://www.customs.gov.cn/']},
 FU:{query:'("fuel oil" OR "bunker fuel" OR "high sulfur fuel oil")',watch:['原油及燃料油库存','炼厂开工','船用燃料需求与运输'],official:['https://www.shfe.com.cn/','https://www.eia.gov/','https://www.mpa.gov.sg/']},
};
function parseNews(payload){
 if(!payload||!Array.isArray(payload.articles))throw Error('Unexpected news schema');
 const seen=new Set(),items=[];
 for(const a of payload.articles){
   if(typeof a.title!=='string'||!a.title.trim()||typeof a.url!=='string'||!/^https?:\/\//i.test(a.url))continue;
   const key=a.url.split('#')[0];if(seen.has(key))continue;seen.add(key);
   items.push({title:a.title.slice(0,350),url:key,domain:a.domain??null,indexedAt:a.seendate??null,language:a.language??null,verification:'HEADLINE_ONLY_UNVERIFIED'});
 }
 return items.slice(0,15);
}
async function fundamentalEvidence(symbol,enabled){
 if(enabled===false)return {status:'DISABLED',impact:'UNASSESSED'};
 const topic=commodityTopics[symbol.replace(/\d+$/,'')];
 if(!topic)return {status:'UNSUPPORTED_COMMODITY',impact:'UNASSESSED',items:[]};
 const base={watch:topic.watch,officialSourceDirectory:topic.official,officialDataStatus:'NOT_FETCHED',impact:'UNASSESSED',note:'News discovery only; indexedAt is not verified event/publication time. Headlines are untrusted, not confirmed facts. No automatic bullish/bearish score or inventory claims.'};
 const url='https://api.gdeltproject.org/api/v2/doc/doc?'+new URLSearchParams({query:topic.query,mode:'artlist',format:'json',maxrecords:'20',timespan:'7d',sort:'DateDesc'});
 try{
  const payload=await request(url);
  const items=parseNews(payload);
  return {...base,status:items.length?'HEADLINES_FOUND':'NO_MATCHES',source:url,items};
 }catch(e){return {...base,status:'SOURCE_UNAVAILABLE',source:url,error:e.message,items:[]};}
}
function selfTestNews(){
 const items=parseNews({articles:[{title:'test',url:'https://example.com/a',seendate:'20260101T000000Z'},{title:'duplicate',url:'https://example.com/a#x'},{title:'invalid',url:'javascript:alert(1)'}]});
 const tests={deduplicated:items.length===1,unverified:items[0]?.verification==='HEADLINE_ONLY_UNVERIFIED',empty:parseNews({articles:[]}).length===0};
 if(Object.values(tests).some(v=>!v))throw Error('News self-test failed');
 return tests;
}

// V2.4 chronological holdout: fixed rules, no parameter fitting.
function holdoutReplay(history,options={}){
 const periods=Object.keys(history).map(Number).sort((a,b)=>b-a);
 if(periods.length<2)return {status:'INSUFFICIENT_PERIODS'};
 const rows=history[periods.at(-1)];
 if(rows.length<250)return {status:'INSUFFICIENT_HISTORY'};
 const cutoff=rows[Math.floor(rows.length*.7)].ts;
 const train=Object.fromEntries(periods.map(p=>[p,history[p].filter(r=>r.ts<cutoff)]));
 const summary=r=>{const {trades,nearMisses,...rest}=r;return rest;};
 return {status:'RESEARCH_ONLY_FIXED_RULES',cutoff:new Date(cutoff).toISOString(),development:summary(backtest(train,options)),holdout:summary(backtest(history,{...options,startTs:cutoff})),note:'70/30 chronological split by trigger candles; development trades do not cross cutoff, holdout uses past warmup only. Same rules, no fitting; not independent validation of previously tuned rules.'};
}
function chartSvg(r,trades=[]){
 const bars=r.chart;
 if(!Array.isArray(bars)||!bars.length)return null;
 const W=1200,H=620,left=70,right=100,top=55,bottom=65,plotW=W-left-right,plotH=H-top-bottom;
 const prices=bars.flatMap(b=>[b.high,b.low,b.ema20].filter(Number.isFinite));
 const lo=Math.min(...prices),hi=Math.max(...prices),pad=Math.max((hi-lo)*.07,1),min=lo-pad,max=hi+pad;
 const y=p=>top+(max-p)/(max-min)*plotH,x=i=>left+(i+.5)*plotW/bars.length;
 const esc=v=>String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
 let a=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+H+'" width="'+W+'" height="'+H+'">','<rect width="100%" height="100%" fill="#101722"/>','<g font-family="sans-serif" fill="#dce5ef">','<text x="70" y="26" font-size="19">'+esc(r.symbol+' / '+r.period+'M | OHLC + EMA20')+'</text>','<text x="70" y="45" font-size="12">PROVISIONAL DATA / NOT A TRADE SIGNAL / Asia-Shanghai timestamps</text>'];
 for(let i=0;i<=5;i++){const p=min+(max-min)*i/5;a.push('<path d="M'+left+' '+y(p)+' H'+(W-right)+'" stroke="#35404c"/>','<text x="'+(W-right+9)+'" y="'+(y(p)+4)+'" font-size="12">'+p.toFixed(2)+'</text>');}
 const zones=(r.zones??[]).filter(z=>z.high>=min&&z.low<=max);
 for(const z of zones){const yt=y(Math.min(max,z.high)),yb=y(Math.max(min,z.low));a.push('<rect x="'+left+'" y="'+yt+'" width="'+plotW+'" height="'+Math.max(2,yb-yt)+'" fill="#7894aa" opacity=".12"/>');}
 bars.forEach((b,i)=>{const c=b.close>=b.open?'#24b99a':'#f36c70',w=Math.max(2,plotW/bars.length*.62);a.push('<path d="M'+x(i)+' '+y(b.high)+' V'+y(b.low)+'" stroke="'+c+'" stroke-width="1.4"/>','<rect x="'+(x(i)-w/2)+'" y="'+Math.min(y(b.open),y(b.close))+'" width="'+w+'" height="'+Math.max(1,Math.abs(y(b.open)-y(b.close)))+'" fill="'+c+'"/>');if(i===0||i===bars.length-1||i%20===0)a.push('<text x="'+x(i)+'" y="'+(H-35)+'" text-anchor="'+(i===0?'start':i===bars.length-1?'end':'middle')+'" font-size="11">'+esc(b.time.slice(5,16))+'</text>');});
 for(const m of researchMarkers(r,trades)){if(m.price<min||m.price>max)continue;const c=m.kind==='ENTRY'?'#79c9ff':'#ffcf7e';a.push('<circle cx="'+x(m.i)+'" cy="'+y(m.price)+'" r="5" fill="'+c+'" stroke="#101722"/>','<text x="'+x(m.i)+'" y="'+(y(m.price)-9)+'" fill="'+c+'" font-size="10" text-anchor="middle">'+m.kind+'</text>');}
 const emaPoints=bars.map((b,i)=>Number.isFinite(b.ema20)?x(i)+','+y(b.ema20):null).filter(Boolean);
 a.push('<polyline points="'+emaPoints.join(' ')+'" fill="none" stroke="#f3b74b" stroke-width="2"/>','<text x="70" y="'+(H-12)+'" font-size="12" fill="#f3b74b">EMA20</text>','</g></svg>');
 return a.join('\n');
}
function selfTestChart(){
 const svg=chartSvg({symbol:'SH2701',period:15,chart:[{time:'2026-01-01 10:00:00',open:100,high:103,low:98,close:102,ema20:100}],zones:[]});
 const tests={svgGenerated:svg?.startsWith('<svg'),emaLine:svg?.includes('polyline'),empty:chartSvg({chart:[]})===null,noNonfinite:!svg?.includes('NaN')};
 if(Object.values(tests).some(v=>!v))throw Error('Chart tests failed');return tests;
}

// V2.8 calendar reference, limited to 2026. No automatic production approval.
const calendarSource={SHFE:'https://www.shfe.cn/publicnotice/notice/202512/t20251217_829805.html',CZCE:'https://jrapp.jrqh.com.cn/detail/7573',sessions:'https://www.qh168.com.cn/article?article_id=39914&cat_code=TradingTips'};
const holidayRanges=[['2026-01-01','2026-01-03'],['2026-02-15','2026-02-23'],['2026-04-04','2026-04-06'],['2026-05-01','2026-05-05'],['2026-06-19','2026-06-21'],['2026-09-25','2026-09-27'],['2026-10-01','2026-10-07']];
const noNight=new Set(['2026-02-13','2026-04-03','2026-04-30','2026-06-18','2026-09-24','2026-09-30']);
const marketGroups={RU:113,FU:113,AU:113,SH:115,MA:115,FG:115};
function localDate(ts){return new Date(ts+8*3600000).toISOString().slice(0,10);}
function dateTs(day){return Date.parse(day+'T00:00:00+08:00');}
function tradingDay(day){
 if(!day.startsWith('2026-'))return null;
 const wd=new Date(day+'T00:00:00Z').getUTCDay();
 return wd!==0&&wd!==6&&!holidayRanges.some(([a,b])=>day>=a&&day<=b);
}
function expectedSlots(symbol,day,period){
 const code=symbol.replace(/\d+$/,'');
 if(!marketGroups[code]||tradingDay(day)!==true)return [];
 const blocks=[[[540,615],[630,690],[810,900]]];
 if(!noNight.has(day))blocks.push([[1260,code==='AU'?1590:1380]]);
 return blocks.flatMap(block=>{const mins=[];for(const [a,b] of block)for(let m=a+1;m<=b;m++)mins.push(m);const out=[];for(let i=0;i<mins.length;i+=period)out.push(dateTs(day)+mins[Math.min(i+period,mins.length)-1]*60000);return out;});
}
function calendarAudit(symbol,period,rows){
 const code=symbol.replace(/\d+$/,'');
 if(!marketGroups[code])return {status:'UNSUPPORTED_TEMPLATE'};
 if(!rows.length)return {status:'NO_DATA'};
 const from=Math.max(rows[0].ts,dateTs('2026-01-01')),end=Math.min(NOW,dateTs('2027-01-01')-1);
 if(from>end)return {status:'OUTSIDE_CALENDAR'};
 const expected=new Set();
 for(let day=dateTs(localDate(from))-86400000;day<=end;day+=86400000)for(const ts of expectedSlots(symbol,localDate(day),period))if(ts>=from&&ts+period*60000<=end)expected.add(ts);
 const found=new Set(rows.map(r=>r.ts));
 const missing=[...expected].filter(t=>!found.has(t));
 const unexpected=rows.filter(r=>r.ts>=from&&r.ts+period*60000<=end&&!expected.has(r.ts));
 const latest=Math.max(...expected);
 return {status:'REFERENCE_ONLY',sources:calendarSource,expectedCount:expected.size,missingCount:missing.length,unexpectedCount:unexpected.length,missingExamples:missing.slice(-5).map(t=>new Date(t+8*3600000).toISOString().slice(0,19)),unexpectedExamples:unexpected.slice(-5).map(r=>r.time),expectedLatest:Number.isFinite(latest)?new Date(latest+8*3600000).toISOString().slice(0,19):null,latestMatches:Number.isFinite(latest)&&rows.at(-1).ts===latest,note:'Regular session end-label template; not independently validated vendor aggregation, exceptional closures or listing lifecycle. Calendar years outside 2026 not covered.'};
}
function compareSources(primary,secondary){
 const map=new Map(secondary.map(r=>[r.ts,r]));
 const pairs=primary.slice(-100).filter(r=>map.has(r.ts));
 const matched=pairs.filter(r=>['open','high','low','close'].every(k=>Math.abs(r[k]-map.get(r.ts)[k])<1e-7)).length;
 const closeMatched=pairs.filter(r=>Math.abs(r.close-map.get(r.ts).close)<1e-7).length;
 return {overlap:pairs.length,matched,closeMatched,matchRate:pairs.length?round(matched/pairs.length):null,latestSameTime:primary.at(-1)?.ts===secondary.at(-1)?.ts,latestCloseMatch:primary.at(-1)?.ts===secondary.at(-1)?.ts&&Math.abs(primary.at(-1).close-secondary.at(-1).close)<1e-7};
}
async function eastmoneyCandidate(symbol,period){
 const code=symbol.replace(/\d+$/,''),market=marketGroups[code];
 if(!market)return {status:'UNSUPPORTED_MARKET'};
 const codes=market===115?[symbol,code+symbol.slice(-3)]:[symbol];
 let errors=[];
 for(const candidate of codes){
  const url='https://push2his.eastmoney.com/api/qt/stock/kline/get?'+new URLSearchParams({secid:market+'.'+candidate,klt:String(period),fqt:'0',lmt:'1023',end:'20500101',fields1:'f1,f2,f3,f4,f5,f6',fields2:'f51,f52,f53,f54,f55,f56'});
  try{
   const raw=await request(url,{Referer:'https://quote.eastmoney.com/'});
   const d=raw?.data;
   if(!d||String(d.code).toUpperCase()!==candidate||Number(d.market)!==market||!Array.isArray(d.klines))throw Error('Missing data or contract identity mismatch');
   const parsed=d.klines.map(line=>{const [t,o,c,h,l]=line.split(',');return [t.length===16?t+':00':t,o,h,l,c];});
   const n=normalize(parsed);
   const rows=n.rows.filter(r=>r.ts+period*60000<=NOW);
   if(rows.length<100)throw Error('Insufficient eligible candles: '+rows.length);
   return {status:'CANDIDATE',source:url,providerCode:d.code,providerMarket:d.market,providerName:d.name,rows};
  }catch(e){errors.push({candidate,error:e.message});}
 }
 return {status:'UNAVAILABLE',errors};
}
function selfTestReliability(){
 const friday=expectedSlots('AU2702','2026-12-11',60);
 const midnight=dateTs('2026-12-12');
 const a={ts:1,open:10,high:12,low:9,close:11};
 const tests={holiday:tradingDay('2026-10-02')===false,fridayNight:friday.includes(midnight),saturdayDay:expectedSlots('AU2702','2026-12-12',60).length===0,holidayEveNoNight:expectedSlots('RU2705','2026-09-30',60).length===4,unsupportedYear:tradingDay('2027-01-04')===null,exactCompare:compareSources([a],[a]).matched===1,closeMismatch:compareSources([a],[{...a,close:10}]).closeMatched===0};
 if(Object.values(tests).some(v=>!v))throw Error('Reliability tests failed '+JSON.stringify(tests));return tests;
}

// V2.9 source discrepancy diagnostics; never silently adjust provider data.
function diagnoseSources(primary,secondary,period){
 const map=new Map(secondary.map(r=>[r.ts,r]));
 const sample=primary.slice(-100);
 const summarize=offset=>{
  const pairs=sample.map(a=>[a,map.get(a.ts+offset*60000)]).filter(p=>p[1]);
  const matches={open:0,high:0,low:0,close:0};let exact=0,absClose=0,signedClose=0;
  for(const [a,b] of pairs){
   let all=true;for(const k of Object.keys(matches)){const equal=Math.abs(a[k]-b[k])<1e-7;if(equal)matches[k]++;else all=false;}
   if(all)exact++;
   absClose+=Math.abs(a.close-b.close);signedClose+=a.close-b.close;
  }
  return {offsetMinutes:offset,overlap:pairs.length,exact,matchRate:pairs.length?round(exact/pairs.length):null,fieldMatches:matches,meanAbsCloseDiff:pairs.length?round(absClose/pairs.length):null,meanSignedCloseDiff:pairs.length?round(signedClose/pairs.length):null};
 };
 const offsets=[...new Set([0,-period,period,-2*period,2*period,-60,60])].map(summarize);
 const zero=offsets[0];
 const scaleAnomalies=sample.filter(a=>{const b=map.get(a.ts);return b&&(b.close/a.close>10||b.close/a.close<.1);});
 const best=offsets.filter(x=>x.overlap>=30).sort((a,b)=>b.matchRate-a.matchRate||b.overlap-a.overlap||Math.abs(a.offsetMinutes)-Math.abs(b.offsetMinutes))[0]??null;
 const examples=sample.filter(a=>{const b=map.get(a.ts);return b&&['open','high','low','close'].some(k=>Math.abs(a[k]-b[k])>=1e-7);}).slice(-5).map(a=>({time:a.time,primary:a,secondary:map.get(a.ts)}));
 return {status:'DIAGNOSTIC_ONLY',offsets,zero,best,scaleAnomalyCount:scaleAnomalies.length,shiftCandidate:best&&best.offsetMinutes!==0&&best.matchRate>=.8&&best.matchRate-zero.matchRate>=.3?best.offsetMinutes:null,latest:{primary:primary.at(-1)??null,secondary:secondary.at(-1)??null},examples,note:'Offset compares secondary time = primary time + offset; diagnostic only; no timestamp or price rewriting. Different aggregation or provider errors may remain.'};
}
function reportZh(p){
 const fmt=v=>v===null||v===undefined?'—':String(v);
 const tableCell=v=>fmt(v).replace(/\|/g,'／').replace(/[\r\n]/g,' ');
 const grade={C_ONE_TICK_DIFFERENCE:'C 单跳差异，仅研究',D_AGGREGATION_CONFLICT:'D 最新聚合冲突',C_TQ_PRIMARY:'C 天勤主源，未独立验证',C_UNVERIFIED:'C 未完成独立验证',D_QUARANTINED:'D 存在隔离异常',D_CALENDAR_SUSPECT:'D 交易时段异常',D_PRIMARY_FAILED:'D 主源失败',D_SOURCE_CONFLICT:'D 最新价格冲突',D_SECONDARY_SCALE:'D 备用源价格量级异常',B_CORROBORATED_PROVISIONAL:'B 暂定交叉一致'};
 const lines=['# '+p.query.symbol+' 多周期价格行为分析','', '生成时间（北京时间）：'+new Date(Date.parse(p.generatedAt)+8*3600000).toISOString().slice(0,19).replace('T',' '),'','**仅供研究，非正式交易信号。**','', '## 行情及趋势','', '| 周期 | 状态 | 最近K线时间 | 收盘 | EMA20 | 趋势 | 强度 | 数据评级 |','|---|---|---|---:|---:|---|---:|---|'];
 for(const r of p.results){
  const q=p.reliability.find(x=>x.period===r.period);
  const status=r.status==='PROVISIONAL'?'暂定':r.status==='SUSPECT_AGGREGATION'?'聚合异常，禁止分析':r.status==='SUSPECT_CALENDAR'?'时段异常，禁止分析':r.status==='SOURCE_CONFLICT'?'价格冲突，禁止分析':r.status==='SUSPECT_COMPLETENESS'?'完整性异常，禁止分析':r.status==='FAILED'?'获取失败':'疑似过期';
  const usable=r.status==='PROVISIONAL';
  lines.push('| '+[r.period+'M',status,r.lastTime,usable?r.lastOHLC?.close:null,usable?r.ema20:null,usable?r.provisionalTrend:null,usable?r.trendStrength:null,grade[q?.grade]??q?.grade].map(tableCell).join(' | ')+' |');
 }
 lines.push('','## 综合判断','');
 const o=p.opportunity;
 const env=p.contextV4?.context;
 if(env&&env.endsWith('_WAIT'))lines.push('- 市场环境结论：等待确认（'+env+'），不得将旧方向评分视为趋势确认。');
 lines.push('- 旧版短期方向参考：'+({SHORT:'偏空',LONG:'偏多',NEUTRAL:'中性',UNKNOWN:'无法判断'}[o.direction]??'无法判断'),'- 旧版研究评分：'+fmt(o.score)+' / 100','- 正式信号：未放行（行情验证尚未完成）');
 const reasons={DATA_AND_CANDLE_CLOSURE_UNVERIFIED:'数据及收盘未独立验证',DATA_UNAVAILABLE_OR_STALE:'存在不可用或异常周期',MULTI_PERIOD_REQUIRED:'需要多个周期',PERIOD_TIMESTAMPS_MISMATCH:'周期时间暂未对齐',DIRECTION_NOT_ALIGNED:'方向不一致',HIGH_EMA_EXTENSION_CHASE_RISK:'价格过度偏离均线',NO_QUALIFIED_DIRECTIONAL_SIGNAL:'缺少合格方向信号',NO_STRUCTURE_STOP:'缺少结构止损',ROOM_TO_NEAREST_KNOWN_LEVEL_BELOW_2R_OR_UNKNOWN:'已知价格空间不足2R或未知',QUALITY_BELOW_80:'机会评分不足80'};
 for(const b of o.blockers??[])lines.push('- '+(reasons[b]??b));
 if(p.contextV4){
  const c=p.contextV4;lines.push('','## V4 市场环境及风险比较','', '- 周期职责：'+fmt(c.mainPeriod)+'M环境 / '+fmt(c.setupPeriod)+'M形态 / '+fmt(c.triggerPeriod)+'M执行；'+fmt(c.context));
  for(const r of p.results.filter(r=>r.status==='PROVISIONAL'&&r.marketState))lines.push('- '+r.period+'M：'+r.marketState.state+' / '+r.marketState.phase+'；效率 '+fmt(r.marketState.efficiency)+'；候选或观察形态 '+(r.patternResearch?.map(x=>x.type).join('、')||'无'));
  for(const a of c.stopAlternatives??[])lines.push('- '+a.basis+'：参考止损 '+fmt(a.stop)+'；每手风险 '+fmt(a.riskPerLot)+' 元；至最近障碍 '+fmt(a.roomR)+'R；仅研究，不代表可下单。');
 }
 lines.push('','## 关键位置（暂定）','');
 for(const r of p.results.filter(r=>r.status==='PROVISIONAL'))lines.push('- '+r.period+'M：支撑 '+(r.supportCandidates.join('、')||'未知')+'；压力 '+(r.resistanceCandidates.join('、')||'未知')+'；结构失效参考 '+fmt(r.invalidationReference));
 lines.push('','## 数据差异诊断','');
 for(const q of p.reliability){
  lines.push('- '+q.period+'M：'+(grade[q.grade]??q.grade)+'；缺失 '+fmt(q.calendar?.missingCount)+'，异常时段 '+fmt(q.calendar?.unexpectedCount)+'；备用源 '+fmt(q.secondary?.status)+'；OHLC匹配 '+fmt(q.cross?.matched)+'/'+fmt(q.cross?.overlap)+'。');
  if(q.diagnostic?.scaleAnomalyCount)lines.push('  - 备用源价格量级异常 '+q.diagnostic.scaleAnomalyCount+' 根，不用于可信度确认。');
  if(q.diagnostic?.shiftCandidate!==null&&q.diagnostic?.shiftCandidate!==undefined)lines.push('  - 可能存在标签偏移 '+q.diagnostic.shiftCandidate+' 分钟，仅诊断，不修正数据。');
  if(q.sourceCheck)lines.push('  - 双源差异：'+fmt(q.sourceCheck.differenceTicks)+' 跳；'+q.sourceCheck.reason);
  if(q.providerPeriod?.aggregation){const a=q.providerPeriod.aggregation;lines.push('  - 同源1M聚合：'+fmt(a.matched)+'/'+fmt(a.comparable)+'；最新 '+fmt(a.latest)+'；非独立验证。');}
  if(q.primaryError)lines.push('  - 主源错误：'+tableCell(q.primaryError));
 }
 lines.push('','## 历史研究','',p.replay.status==='DISABLED'?'快速查询未运行回测。':'原版模拟交易 '+fmt(p.replay.closedTrades)+' 笔；净收益 '+fmt(p.replay.totalNetR)+'R。样本不足以证明盈利能力。','',p.provider==='TQSDK'?'来源：天勤量化主行情；新浪仅作辅助诊断。起始时间保留，分析时间使用会话推算的结束时间；独立交易时段验证尚未完成。':'来源：新浪财经；东方财富仅作候选交叉验证。交易日历及时间戳尚非完全独立验证。');
 return lines.join('\n');
}
function selfTestReport(){
 const a=Array.from({length:40},(_,i)=>({ts:10000000+i*900000,time:'sample',open:100+i,high:102+i,low:99+i,close:101+i}));
 const b=a.map(x=>({...x,ts:x.ts+900000}));
 const d=diagnoseSources(a,b,15);
 const md=reportZh({query:{symbol:'SH2701'},generatedAt:'2026-01-01T00:00:00Z',results:[{period:15,status:'SUSPECT_CALENDAR',lastOHLC:{close:999},lastTime:'sample'}],reliability:[],opportunity:{direction:'UNKNOWN',score:null,blockers:['DATA_UNAVAILABLE_OR_STALE']},replay:{status:'DISABLED'}});
 const tests={shiftDetected:d.shiftCandidate===15,exactField:d.best?.fieldMatches.close===40,noShiftOnExact:diagnoseSources(a,a,15).shiftCandidate===null,scaleAnomaly:diagnoseSources(a,a.map(x=>({...x,close:x.close*100})),15).scaleAnomalyCount===40,suspectPriceHidden:!md.includes('999'),reportChinese:md.includes('正式信号：未放行'),quickNoReplay:md.includes('快速查询未运行回测')};
 if(Object.values(tests).some(v=>!v))throw Error('Report tests failed '+JSON.stringify(tests));return tests;
}

// V3.0 query entry and release gates.
function parseQueryText(input){
 const t=String(input).trim().toUpperCase().replace(/，|、|,/g,' ').replace(/\s+/g,' ');
 const match=t.match(/^(?:(分析|回测|验证|ANALYZE|BACKTEST|VALIDATE) )?([A-Z]{1,3}\d{4})(?: ((?:5|15|30|60)M?(?: (?:5|15|30|60)M?)*))?$/);
 if(!match)throw Error('Query format: 分析 SH2701 15M 60M / 回测 SH2701 15M 60M');
 const action=match[1]??'分析',research=['回测','验证','BACKTEST','VALIDATE'].includes(action),sensitivity=['验证','VALIDATE'].includes(action);
 return {symbol:match[2],periods:match[3]?match[3].split(' ').map(x=>Number(x.replace('M',''))):[15,60],profile:research?'RESEARCH':'QUICK',backtest:research,holdout:research,sensitivity,crossCheck:true,fundamentals:false};
}
function normalizeQuery(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Invalid query object');
 const q={...input,symbol:String(input.symbol??'').toUpperCase()};
 if(!/^[A-Z]{1,3}[0-9]{4}$/.test(q.symbol)||Number(q.symbol.slice(-2))<1||Number(q.symbol.slice(-2))>12)throw Error('Invalid domestic futures contract');
 if(!Array.isArray(q.periods)||!q.periods.length||q.periods.some(p=>![5,15,30,60].includes(p)))throw Error('Unsupported period');
 q.periods=[...new Set(q.periods)].sort((a,b)=>a-b);
 for(const key of ['backtest','holdout','sensitivity','crossCheck','fundamentals'])if(q[key]!==undefined&&typeof q[key]!=='boolean')throw Error('Invalid boolean '+key);
 q.backtest=q.backtest??(q.holdout===true||q.sensitivity===true||q.profile==='RESEARCH');
 q.crossCheck=q.crossCheck??true;
 q.profile=q.backtest?'RESEARCH':'QUICK';
 if(!q.backtest){q.holdout=false;q.sensitivity=false;}
 return q;
}
function releasePeriod({suspect,stale,cross,calendar,diagnostic}){
 if(suspect)return 'SUSPECT_CALENDAR';
 if(stale)return 'STALE_CANDIDATE';
 if(cross?.latestSameTime&&!cross.latestCloseMatch)return 'SOURCE_CONFLICT';
 if(calendar?.missingCount>0||calendar?.latestMatches===false)return 'SUSPECT_COMPLETENESS';
 return 'PROVISIONAL';
}
function releaseChecklist(results,reliability){
 const checks={allRequestedPeriodsUsable:results.length>0&&results.every(r=>r.status==='PROVISIONAL'),independentOHLC:reliability.length>0&&reliability.every(q=>q.grade==='B_CORROBORATED_PROVISIONAL'),timestampVerified:results.length>0&&results.every(r=>r.timestampSemanticsVerified===true),calendarVerified:results.length>0&&results.every(r=>r.calendarVerified===true),sessionVerified:results.length>0&&results.every(r=>r.sessionVerified===true),contractIdentityVerified:results.length>0&&results.every(r=>r.contractIdentityVerified===true),productionEligible:results.length>0&&results.every(r=>r.productionEligible===true)};
 return {release:'V4.1_RESEARCH',checks,formalSignalsEnabled:false,failedChecks:Object.keys(checks).filter(k=>!checks[k]),note:'Research release only. No automated order execution or signal approval.'};
}
function selfTestRelease(){
 const q=normalizeQuery(parseQueryText('分析 sh2701 60m 15m 15m'));
 const research=normalizeQuery(parseQueryText('验证 RU2705'));
 const rejected=fn=>{try{fn();return false;}catch{return true;}};
 const c={latestSameTime:true,latestCloseMatch:false};
 const tests={queryDedup:q.symbol==='SH2701'&&q.periods.join(',')==='15,60',quickDefault:q.backtest===false,researchDefault:research.backtest&&research.sensitivity&&research.holdout,invalidPeriod:rejected(()=>parseQueryText('分析 SH2701 7M')),invalidMonth:rejected(()=>normalizeQuery(parseQueryText('SH2713'))),noInjection:rejected(()=>parseQueryText('SH2701; echo hi')),conflictBlocked:releasePeriod({cross:c})==='SOURCE_CONFLICT',missingBlocked:releasePeriod({calendar:{missingCount:1}})==='SUSPECT_COMPLETENESS',quarantineBlocked:releasePeriod({suspect:true})==='SUSPECT_CALENDAR',staleBlocked:releasePeriod({stale:true})==='STALE_CANDIDATE',singleSourceProvisional:releasePeriod({})==='PROVISIONAL',noLiveApproval:releaseChecklist([{status:'PROVISIONAL'}],[]).formalSignalsEnabled===false};
 if(Object.values(tests).some(v=>!v))throw Error('Release tests failed '+JSON.stringify(tests));return tests;
}

import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
// V3.2: read-only TqSdk adapter. Collector output is temporary and never printed verbatim.
function collectTq(query){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'tq-market-'));
 const filename=path.join(dir,'market.json');
 try{
  const child=spawnSync(process.env.TQ_PYTHON||'python',['tq_collect.py'],{env:{...process.env,TQ_QUERY_JSON:JSON.stringify({symbol:query.symbol,periods:query.periods,backtest:query.backtest}),TQ_RESULT_PATH:filename},stdio:'ignore',timeout:180000});
  if(child.error||child.status!==0||!fs.existsSync(filename))return {stage:'COLLECTOR_FAILED',error:child.error?.code==='ETIMEDOUT'?'TIMEOUT':'COLLECTOR_EXIT'};
  const data=JSON.parse(fs.readFileSync(filename,'utf8'));
  if(data.symbol!==query.symbol)return {stage:'COLLECTOR_FAILED',error:'SYMBOL_MISMATCH'};
  return data;
 }catch{return {stage:'COLLECTOR_FAILED',error:'INVALID_COLLECTOR_RESULT'};}finally{fs.rmSync(dir,{recursive:true,force:true});}
}
function tqRows(periodData,period){
 if(periodData?.status!=='OK')throw Error(periodData?.error||'TQ_PERIOD_UNAVAILABLE');
 const rows=periodData.rows;
 if(!Array.isArray(rows)||rows.length<100||rows.length!==periodData.count)throw Error('TQ_INSUFFICIENT_HISTORY');
 for(let i=0;i<rows.length;i++){
  const r=rows[i];
  if(!Number.isSafeInteger(r.ts)||!Number.isSafeInteger(r.startTs)||r.endTs!==r.ts||r.ts<=r.startTs||r.ts>NOW||r.ts-r.startTs>period*60000||Date.parse(r.time.replace(' ','T')+'+08:00')!==r.ts||Date.parse(r.startTime.replace(' ','T')+'+08:00')!==r.startTs||![r.open,r.high,r.low,r.close].every(v=>Number.isFinite(v)&&v>0)||r.high<Math.max(r.open,r.close,r.low)||r.low>Math.min(r.open,r.close)||i>0&&(r.id!==rows[i-1].id+1||r.startTs<rows[i-1].ts))throw Error('TQ_ROW_VALIDATION_FAILED');
 }
 return rows;
}
async function sinaDiagnostic(symbol,period,primary){
 const url=BASE+'InnerFuturesNewService.getFewMinLine?symbol='+symbol+'&type='+period;
 try{
  const raw=await request(url);
  const n=normalize(raw,{quarantineFutureTail:true});
  const secondary=n.rows.filter(r=>r.ts+period*60000<=NOW);
  if(!secondary.length)return {status:'UNAVAILABLE',source:url,error:'NO_ELIGIBLE_ROWS'};
  const cross=compareSources(primary,secondary),diagnostic=diagnoseSources(primary,secondary,period);
  return {status:n.quarantined.length?'QUARANTINED':diagnostic.scaleAnomalyCount?'SCALE_ANOMALY':'CANDIDATE',source:url,quarantined:n.quarantined,cross,diagnostic};
 }catch(e){return {status:'UNAVAILABLE',source:url,error:e.message};}
}
function selfTestTq(){
 const a=Math.floor((NOW-3600000)/900000)*900000;
 const bars=Array.from({length:100},(_,i)=>{const startTs=a-(100-i)*900000,ts=startTs+900000;return {id:i,startTs,ts,endTs:ts,startTime:new Date(startTs+8*3600000).toISOString().slice(0,19).replace('T',' '),time:new Date(ts+8*3600000).toISOString().slice(0,19).replace('T',' '),open:10,high:12,low:9,close:11};});
 const input={status:'OK',count:100,rows:bars};
 const reject=p=>{try{tqRows(p,15);return false;}catch{return true;}};
 const tests={closedRows:tqRows(input,15).length===100,failedPeriod:reject({...input,status:'FAILED'}),badEnd:reject({...input,rows:[...bars.slice(0,-1),{...bars.at(-1),ts:NOW+1000}]}),badId:reject({...input,rows:[...bars.slice(0,-1),{...bars.at(-1),id:200}]}),sameCloseAlignment:alignedAvailability([{period:15,researchEndLabel:true,lastOHLC:bars.at(-1)},{period:60,researchEndLabel:true,lastOHLC:bars.at(-1)}])};
 if(Object.values(tests).some(v=>!v))throw Error('TQ adapter tests failed');return tests;
}

export {analyze};
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){

const query=normalizeQuery(process.env.MARKET_QUERY_TEXT?.trim()?parseQueryText(process.env.MARKET_QUERY_TEXT):process.argv.length>2?parseQueryText(process.argv.slice(2).join(' ')):process.env.MARKET_QUERY_JSON?JSON.parse(process.env.MARKET_QUERY_JSON):JSON.parse(fs.readFileSync('query.json','utf8')));
const symbol=query.symbol;
const releaseTests=selfTestRelease();
const provider=process.env.MARKET_PROVIDER==='SINA'?'SINA':'TQSDK';
const tqTests=selfTestTq();
const tq=provider==='TQSDK'?collectTq(query):null;
NOW=Date.now();
const v4Tests=selfTestV4();
const {periods:tqPrivatePeriods,...tqMeta}=tq??{};
const results=[];
const history={};
const reliability=[];
const reliabilityTests=selfTestReliability();
const reportTests=selfTestReport();
for(const period of [...new Set(query.periods)]){
 if(provider==='TQSDK'){
  const data=tqPrivatePeriods?.find(x=>x.period===period);
  const {rows:privateRows,...metadata}=data??{};
  try{
   if(tq.stage!=='COMPLETE'||!tq.contract)throw Error(tq.error||'TQ_COLLECTION_INCOMPLETE');
   const eligible=tqRows(data,period),report=analyze(eligible);
   const secondary=query.crossCheck?await sinaDiagnostic(symbol,period,eligible):{status:'DISABLED'};
   const {cross,diagnostic,...secondaryInfo}=secondary;
   const sourceCheck=sourceDecision(secondary,tq.contract.tick),aggregationCheck=aggregationDecision(data.aggregation);
   const status=aggregationCheck.block?'SUSPECT_AGGREGATION':sourceCheck.status;
   const grade=aggregationCheck.block?'D_AGGREGATION_CONFLICT':sourceCheck.grade;
   reliability.push({period,grade,sourceCheck,aggregationCheck,primary:'TQSDK',providerPeriod:metadata,secondary:secondaryInfo,cross,diagnostic,calendar:{status:'PROVIDER_REFERENCE',missingCount:data.missingCount,unexpectedCount:0,latestMatches:true,expectedLatest:data.latestExpectedEnd}});
   if(status==='PROVISIONAL')history[period]=eligible;
   const values=ema(eligible.map(r=>r.close));
   const chart=eligible.slice(-80).map((r,i)=>({...r,ema20:round(values[values.length-Math.min(80,eligible.length)+i])}));
   results.push({symbol,period,status,researchEndLabel:true,productionEligible:false,timestampSemanticsVerified:true,sessionVerified:false,calendarVerified:false,contractIdentityVerified:true,source:'TQSDK:'+tq.contract.code,quality:{closureRule:'Provider start plus session-derived end; last bar requires grace and matching quote; no independent session verification',...metadata},excludedRecentBars:data.excluded,...report,marketState:marketState(eligible,report),patternResearch:patternResearch(eligible,report),chart,pivots:swings(eligible.slice(-80,-1))});
  }catch(e){reliability.push({period,grade:'D_PRIMARY_FAILED',primary:'TQSDK',primaryError:e.message,providerPeriod:metadata});results.push({symbol,period,status:'FAILED',error:e.message});}
  continue;
 }
 try{
 const url=BASE+'InnerFuturesNewService.getFewMinLine?symbol='+symbol+'&type='+period;
 let raw,error;
 for(let attempt=0;attempt<3;attempt++){try{raw=await request(url);error=null;break;}catch(e){error=e;if(attempt<2)await new Promise(r=>setTimeout(r,1000*(attempt+1)));}}
 if(error)throw error;
 const {rows,duplicates,invalid,quarantined}=normalize(raw,{quarantineFutureTail:/^AU\d{4}$/.test(symbol)});
 const eligible=rows.filter(r=>r.ts+period*60000<=NOW);
 const report=analyze(eligible);
 const calendar=calendarAudit(symbol,period,eligible);
 const suspect=quarantined.length>0||calendar.unexpectedCount>0;
 const secondary=query.crossCheck===true?await eastmoneyCandidate(symbol,period):{status:'DISABLED'};
 const {rows:secondaryRows,...secondaryInfo}=secondary;
 const cross=secondaryRows?compareSources(eligible,secondaryRows):null;
 const diagnostic=secondaryRows?diagnoseSources(eligible,secondaryRows,period):null;
 reliability.push({period,calendar,secondary:secondaryInfo,cross,diagnostic,quarantined,grade:quarantined.length?'D_QUARANTINED':suspect?'D_CALENDAR_SUSPECT':cross?.latestSameTime&&!cross.latestCloseMatch?'D_SOURCE_CONFLICT':diagnostic?.scaleAnomalyCount?'D_SECONDARY_SCALE':cross&&cross.overlap>=20&&cross.matchRate===1&&cross.latestSameTime&&calendar.missingCount===0&&calendar.unexpectedCount===0?'B_CORROBORATED_PROVISIONAL':'C_UNVERIFIED'});
 const values=ema(eligible.map(r=>r.close));
 const chart=eligible.slice(-80).map((r,i)=>({...r,ema20:round(values[values.length-Math.min(80,eligible.length)+i])}));
 const pivots=swings(eligible.slice(-80,-1));
 const gaps=eligible.slice(1).filter((r,i)=>r.ts-eligible[i].ts>period*60000).length;
 const stale=report.ageHours>72;
 const status=releasePeriod({suspect,stale,cross,calendar,diagnostic});
 if(status==='PROVISIONAL')history[period]=eligible;
 results.push({symbol,period,status,productionEligible:false,timestampSemanticsVerified:false,sessionVerified:false,calendarVerified:false,contractIdentityVerified:false,source:url,quality:{duplicates,invalid,quarantined,gaps,stale,closureRule:'timestamp plus period <= query time; conservative assumption only'},excludedRecentBars:rows.length-eligible.length,...report,chart,pivots});
 }catch(e){const secondary=query.crossCheck===true?await eastmoneyCandidate(symbol,period):{status:'DISABLED'};const {rows:secondaryRows,...secondaryInfo}=secondary;reliability.push({period,grade:'D_PRIMARY_FAILED',primaryError:e.message,secondary:secondaryInfo,secondaryCount:secondaryRows?.length??0,note:'Backup diagnostic only; not substituted into research or live analysis'});results.push({symbol,period,status:'FAILED',error:e.message});}
}
const providerSpec=tq?.contract&&Number.isFinite(tq.contract.tick)&&tq.contract.tick>0&&Number.isFinite(tq.contract.multiplier)&&tq.contract.multiplier>0?{tick:tq.contract.tick,multiplier:tq.contract.multiplier}:null;
const execution=executionSettings(symbol,query,providerSpec);
if(providerSpec)execution.specSource='TQSDK_CONTRACT_METADATA';
const executionTests=selfTestExecution();
const riskBudget=query.riskBudgetCNY;
if(riskBudget!==undefined&&(!Number.isFinite(riskBudget)||riskBudget<0))throw Error('Invalid riskBudgetCNY');
const contextV4=v4Context(results,execution.spec,riskBudget);
const sensitivityTests=selfTestSensitivity();
const selfTests=selfTestOpportunity();
const opportunity=assessOpportunity(results);
const replayTests=selfTestReplay();
const replay=query.backtest===false?{status:'DISABLED'}:Object.keys(history).length!==query.periods.length?{status:'INCOMPLETE_DATA'}:backtest(history,{costR:query.costR,execution});
const zoneTests=selfTestZones();
const experimentalOpportunity=assessOpportunity(results,'ZONES_RESEARCH');
const experimentalReplay=query.backtest===false?{status:'DISABLED'}:Object.keys(history).length!==query.periods.length?{status:'INCOMPLETE_DATA'}:backtest(history,{costR:query.costR,execution,model:'ZONES_RESEARCH'});
const sensitivity=query.sensitivity===true&&query.backtest!==false?(Object.keys(history).length===query.periods.length?sensitivityStudy(history,execution):{status:'INCOMPLETE_DATA'}):{status:'DISABLED'};
const chartTests=selfTestChart();
const strategyTests=selfTestStrategies();
const strategyModels=['PULLBACK_RESEARCH','BREAKOUT_RESEARCH','RANGE_RESEARCH'];
const complete=Object.keys(history).length===query.periods.length;
const strategyMode=['SCALP_RESEARCH','SWING_RESEARCH'].includes(query.mode)?query.mode:'STANDARD';
const strategies=Object.fromEntries(strategyModels.map(model=>[model,{opportunity:strategyOpportunity(results,model),replay:query.backtest===false?{status:'DISABLED'}:!complete?{status:'INCOMPLETE_DATA'}:backtest(history,{model,mode:strategyMode,costR:query.costR,execution}),holdout:query.holdout===true&&complete?holdoutReplay(history,{model,mode:strategyMode,costR:query.costR,execution}):{status:'DISABLED'}}]));
const holdout=query.holdout===true&&complete&&query.backtest!==false?{baseline:holdoutReplay(history,{costR:query.costR,execution}),zones:holdoutReplay(history,{costR:query.costR,execution,model:'ZONES_RESEARCH'})}:{status:'DISABLED'};
fs.mkdirSync('reports',{recursive:true});
for(const r of results.filter(r=>r.status==='PROVISIONAL')){const svg=chartSvg(r,r.period===Math.min(...query.periods)?experimentalReplay.trades:[]);if(svg)fs.writeFileSync('reports/'+symbol+'-'+r.period+'M.svg',svg);}
const newsTests=selfTestNews();
const fundamentals=await fundamentalEvidence(symbol,query.fundamentals===true);
const alignmentTests=selfTestAlignment();
const aggregation=compareAggregation(history);
const sessionTests=selfTestSessions(),patternTests=selfTestPatterns(),sessions=sessionAudit(symbol,history);
console.log('MARKET_REPORT_BEGIN');
const finalReport={version:'4.1',v4Tests,contextV4,provider,providerMeta:tqMeta,tqTests,releaseTests,release:releaseChecklist(results,reliability),reportTests,reliability,reliabilityTests,sensitivity,sensitivityTests,execution,executionTests,strategies,strategyTests,query,generatedAt:new Date().toISOString(),selfTests,replayTests,newsTests,alignmentTests,sessionTests,patternTests,zoneTests,chartTests,holdout,sessions,aggregation,opportunity,replay,experimentalOpportunity,experimentalReplay,fundamentals,results};
fs.writeFileSync('reports/report.json',JSON.stringify(finalReport,null,2));
const markdown=reportZh(finalReport)+'\n\n## V4.1 验收状态\n\n研究版；正式信号未启用。未通过的独立校验：'+finalReport.release.failedChecks.join('、')+'。\n';
fs.writeFileSync('reports/report-zh.md',markdown);
if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,markdown);
console.log(JSON.stringify(finalReport,null,2));
console.log('MARKET_REPORT_END');
if(results.some(r=>r.status!=='PROVISIONAL'))process.exitCode=1;

}
