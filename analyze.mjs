const NOW = Date.now();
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

function normalize(data) {
  if (!Array.isArray(data)) throw Error('Unexpected data schema');
  const seen=new Map(); let duplicates=0,invalid=0;
  for(const r of data){
    const v=Array.isArray(r)?r:[r.d??r.datetime??r.date,r.o??r.open,r.h??r.high,r.l??r.low,r.c??r.close];
    const time=String(v[0]??'');
    const ts=/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(time)?Date.parse(time.replace(' ','T')+'+08:00'):NaN;
    const [open,high,low,close]=v.slice(1,5).map(Number);
    if(!Number.isFinite(ts)||ts>NOW||![open,high,low,close].every(x=>Number.isFinite(x)&&x>0)||high<Math.max(open,close,low)||low>Math.min(open,close)){invalid++;continue;}
    const bar={time,ts,open,high,low,close};
    if(seen.has(ts)){if(JSON.stringify(seen.get(ts))!==JSON.stringify(bar))throw Error('Conflicting duplicate candle '+time);duplicates++;}
    seen.set(ts,bar);
  }
  if(invalid)throw Error('Invalid candles: '+invalid);
  return {rows:[...seen.values()].sort((a,b)=>a.ts-b.ts),duplicates,invalid};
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

  const hh = h2 > h1;
  const hl = l2 > l1;
  const lh = h2 < h1;
  const ll = l2 < l1;

  const bullStructure = hh && hl;
  const bearStructure = lh && ll;

  // ATR buffer reduces tiny false breaks.
  const buffer = atr14 * 0.1;

  const breakUp =
    Number.isFinite(h2) &&
    last.close > h2 + buffer;

  const breakDown =
    Number.isFinite(l2) &&
    last.close < l2 - buffer;

  const newBreakUp =
    breakUp && prev.close <= h2 + buffer;

  const newBreakDown =
    breakDown && prev.close >= l2 - buffer;

  let event = 'NONE';

  if (breakUp) {
    event = bearStructure
      ? 'CHOCH_UP_CANDIDATE'
      : 'BOS_UP_CANDIDATE';
  }

  if (breakDown) {
    event = bullStructure
      ? 'CHOCH_DOWN_CANDIDATE'
      : 'BOS_DOWN_CANDIDATE';
  }

  let trend = '震荡或结构不明确';
  let direction = 0;

  if (breakDown && bullStructure) {
    trend = '上涨趋势疑似反转';
    direction = -1;

  } else if (breakUp && bearStructure) {
    trend = '下跌趋势疑似反转';
    direction = 1;

  } else if (
    breakDown && lh &&
    distance < 0 && slope < 0
  ) {
    trend = '下跌趋势';
    direction = -1;

  } else if (
    breakUp && hl &&
    distance > 0 && slope > 0
  ) {
    trend = '上涨趋势';
    direction = 1;

  } else if (bullStructure) {
    trend = distance > 0 && slope > 0
      ? '上涨趋势'
      : '上涨趋势中的回调';

    direction = 1;

  } else if (bearStructure) {
    trend = distance < 0 && slope < 0
      ? '下跌趋势'
      : '下跌趋势中的反弹';

    direction = -1;
  }

  // Heuristic score, not probability.
  const clamp = (v, max) =>
    Math.max(0, Math.min(max, v));

  let score = 0;

  if (direction !== 0) {
    const alignedStructure = direction > 0
      ? bullStructure : bearStructure;

    const alignedBreak = direction > 0
      ? breakUp : breakDown;

    score += alignedStructure ? 25 : 0;
    score += alignedBreak ? 25 : 0;

    score += clamp(
      direction * slope * 20, 20
    );

    score += clamp(
      direction * distance * 10, 20
    );

    score += clamp(
      direction *
      (last.close - last.open) /
      atr14 * 10, 10
    );
  }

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
      high: hh ? 'HH' : lh ? 'LH' : 'UNKNOWN',
      low: hl ? 'HL' : ll ? 'LL' : 'UNKNOWN',
      confirmedHigh: h2 ?? null,
      confirmedLow: l2 ?? null
    },

    structureEvent: event,
    newBreakUp,
    newBreakDown,

    provisionalTrend: trend,
    trendStrength: Math.round(score),

    supportCandidates: supports,
    resistanceCandidates: resistances,

    invalidationReference:
      direction > 0 ? l2 ?? null :
      direction < 0 ? h2 ?? null : null,

    ageHours: round((NOW - last.ts) / HOUR)
  };
}


import fs from 'node:fs';
const query=JSON.parse(fs.readFileSync('query.json','utf8'));
const symbol=String(query.symbol).toUpperCase();
if(!/^[A-Z]{1,3}[0-9]{4}$/.test(symbol)||Number(symbol.slice(-2))<1||Number(symbol.slice(-2))>12)throw Error('Invalid domestic futures contract');
if(!Array.isArray(query.periods)||!query.periods.length||query.periods.some(p=>![5,15,30,60].includes(p)))throw Error('Unsupported period');
const results=[];
for(const period of [...new Set(query.periods)]){
 try{
 const url=BASE+'InnerFuturesNewService.getFewMinLine?symbol='+symbol+'&type='+period;
 let raw,error;
 for(let attempt=0;attempt<3;attempt++){try{raw=await request(url);error=null;break;}catch(e){error=e;if(attempt<2)await new Promise(r=>setTimeout(r,1000*(attempt+1)));}}
 if(error)throw error;
 const {rows,duplicates,invalid}=normalize(raw);
 const eligible=rows.filter(r=>r.ts+period*60000<=NOW);
 const report=analyze(eligible);
 const values=ema(eligible.map(r=>r.close));
 const chart=eligible.slice(-80).map((r,i)=>({...r,ema20:round(values[values.length-Math.min(80,eligible.length)+i])}));
 const pivots=swings(eligible.slice(-80,-1));
 const gaps=eligible.slice(1).filter((r,i)=>r.ts-eligible[i].ts>period*60000).length;
 const stale=report.ageHours>72;
 results.push({symbol,period,status:stale?'STALE_CANDIDATE':'PROVISIONAL',productionEligible:false,timestampSemanticsVerified:false,sessionVerified:false,calendarVerified:false,contractIdentityVerified:false,source:url,quality:{duplicates,invalid,gaps,stale,closureRule:'timestamp plus period <= query time; conservative assumption only'},excludedRecentBars:rows.length-eligible.length,...report,chart,pivots});
 }catch(e){results.push({symbol,period,status:'FAILED',error:e.message});}
}
console.log('MARKET_REPORT_BEGIN');
console.log(JSON.stringify({version:'0.7',query,generatedAt:new Date().toISOString(),results},null,2));
console.log('MARKET_REPORT_END');
if(results.every(r=>r.status==='FAILED'))process.exitCode=1;
