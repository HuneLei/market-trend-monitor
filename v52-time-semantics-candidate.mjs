// V5.2 Stage2 isolated time-semantics candidate. No market access, release or timestamp rewriting.
import {compileSlots} from './v52-quality.mjs';
export const SCOPE=Object.freeze(['SH2701','AU2702']);
export const SAFETY=Object.freeze({diagnosticOnly:true,releaseChanged:false,formalSignalsEnabled:false,eligibleForPromotion:false,rawHistoryExport:false,independentExchangeVerified:false,calendarVerified:false,sessionVerified:false});
const MIN=60000,GRACE=90000,fields=['open','high','low','close'];
const minute=x=>Number.isSafeInteger(x)&&x%MIN===0;
const finite=x=>Number.isFinite(x);
const validOHLC=b=>fields.every(k=>finite(b?.[k])&&b[k]>0)&&b.high>=Math.max(b.open,b.close,b.low)&&b.low<=Math.min(b.open,b.close);
const eq=(a,b,k)=>Math.abs(a[k]-b[k])<1e-7;
const label=x=>minute(x)?new Date(x+8*3600000).toISOString().slice(0,19).replace('T',' '):null;
const same=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
const sortedMinutes=x=>Array.isArray(x)&&x.length>0&&x.every((m,i)=>minute(m)&&(i===0||m>x[i-1]));
const makeWindow=(minutes,tradingDate,bucketStart=minutes[0])=>({bucketStart,start:minutes[0],end:minutes.at(-1)+MIN,tradingDate,minutes});
const chunks=(a,p)=>Array.from({length:Math.ceil(a.length/p)},(_,i)=>a.slice(i*p,(i+1)*p));
export function windowHypotheses(sessions,period){
 if(![15,30,60].includes(period))throw Error('UNSUPPORTED_PERIOD');
 // Existing clock-floor semantics are reused without change. Other models are hypotheses only.
 const slots=compileSlots(sessions,period);
 const clock=[...slots.values()].map(s=>makeWindow(s.minutes,s.tradingDate,s.start));
 const segment=[],dates=new Map();
 for(const s of sessions){
  const m=Array.from({length:(s.end-s.start)/MIN},(_,i)=>s.start+i*MIN);
  for(const part of chunks(m,period))segment.push(makeWindow(part,s.tradingDate));
  if(!dates.has(s.tradingDate))dates.set(s.tradingDate,[]);
  dates.get(s.tradingDate).push(...m);
 }
 const continuous=[...dates.entries()].flatMap(([d,m])=>chunks(m,period).map(part=>makeWindow(part,d)));
 return {CLOCK_FLOOR:clock,SEGMENT_ANCHOR:segment,TRADING_MINUTE_CONTINUOUS:continuous};
}
export function compareIntervals(a,b){
 if(!sortedMinutes(a)||!sortedMinutes(b))return {sameInterval:false,reason:'INVALID_OR_UNKNOWN_COVERAGE',primaryMinutes:0,secondaryMinutes:0,intersection:0};
 const set=new Set(a),intersection=b.filter(m=>set.has(m)).length;
 return {sameInterval:same(a,b),reason:same(a,b)?null:'DIFFERENT_TRADING_MINUTES',primaryMinutes:a.length,secondaryMinutes:b.length,intersection};
}
export function diagnoseWindows({sessions,period,primaryStart,primaryEnd,secondaryLabel}){
 const models=windowHypotheses(sessions,period),p=models.CLOCK_FLOOR.find(w=>w.bucketStart===primaryStart&&w.end===primaryEnd);
 if(!p||!minute(secondaryLabel))return {status:'PRIMARY_WINDOW_OR_LABEL_UNKNOWN',hypotheses:[],...SAFETY};
 return {status:'HYPOTHESES_ONLY',hypotheses:Object.entries(models).map(([model,windows])=>{
  const hit=windows.filter(w=>w.end===secondaryLabel);
  return {model,endLabelCandidates:hit.length,coverage:hit.length===1?compareIntervals(p.minutes,hit[0].minutes):null};
 }),sourceIntervalVerified:false,...SAFETY};
}
export function diagnoseLabels(primary,secondary,period,asOf){
 if(![15,30,60].includes(period)||!Number.isSafeInteger(asOf)||!Array.isArray(primary)||!Array.isArray(secondary)||!primary.length||!secondary.length)throw Error('INVALID_LABEL_INPUT');
 const check=(rows,isPrimary)=>rows.every((r,i)=>validOHLC(r)&&minute(r.ts)&&(!i||r.ts>rows[i-1].ts)&&(!isPrimary||minute(r.startTs)&&r.startTs<r.ts&&r.ts<=asOf&&r.ts-r.startTs<=period*MIN));
 if(!check(primary,true)||!check(secondary,false))throw Error('INVALID_LABEL_SEQUENCE');
 const map=new Map(secondary.filter(r=>r.ts<=asOf).map(r=>[r.ts,r])),sample=primary.slice(-100);
 const stats=k=>{const pairs=sample.map(r=>[r,map.get(r[k])]).filter(x=>x[1]);return {overlap:pairs.length,exact:pairs.filter(([a,b])=>fields.every(k=>eq(a,b,k))).length,close:pairs.filter(([a,b])=>eq(a,b,'close')).length};};
 const last=primary.at(-1).ts,legacy=secondary.filter(r=>r.ts+period*MIN<=asOf);
 return {endLabelEvidence:stats('ts'),startLabelEvidence:stats('startTs'),primaryLast:label(last),secondaryLastBeforeFilter:label(secondary.at(-1).ts),legacyLast:label(legacy.at(-1)?.ts),sameLabelPresent:map.has(last),legacyExcludedSameLabel:map.has(last)&&!legacy.some(r=>r.ts===last),futureLabels:secondary.filter(r=>r.ts>asOf).length,sourceIntervalVerified:false,...SAFETY};
}
const blocked=reason=>({status:'BLOCKED',reason,sourceIntervalVerified:false,realDataAcceptance:false,...SAFETY});
const strictPrimary=g=>g?.collectorStatus==='OK'&&g?.sourceStatus==='PROVISIONAL'&&['C_TQ_PRIMARY','C_ONE_TICK_DIFFERENCE','B_CORROBORATED_PROVISIONAL'].includes(g?.grade)&&g?.identityVerified===true&&g?.closed===true&&Number.isSafeInteger(g.count)&&g.count>=400&&g.missing===0&&g.recentMissing===0&&g.aggregation?.latest==='MATCH'&&Number.isSafeInteger(g.aggregation.comparable)&&g.aggregation.comparable>=10&&g.aggregation.matched===g.aggregation.comparable&&g.aggregation.mismatch===0&&g.aggregation.incomplete===0;
// The only positive path is explicitly synthetic. No real provider interval or identity proof
// is currently certified. A later version must independently review a trusted evidence adapter.
export function evaluateCandidate({symbol,period,mode,primary,secondary,sessions,sessionVersion,primaryGate,source,proof,asOf}={}){
 if(symbol==='I2705')return blocked('I2705_EXISTING_HOLD');
 if(!SCOPE.includes(symbol)||![30,60].includes(period))return blocked('OUTSIDE_CANDIDATE_SCOPE');
 if(!strictPrimary(primaryGate))return blocked('ORIGINAL_GATE_BLOCKED');
 if(!validOHLC(primary)||!validOHLC(secondary)||!minute(primary.startTs)||!minute(primary.ts)||primary.ts<=primary.startTs||primary.ts-primary.startTs>period*MIN||!minute(secondary.ts))return blocked('INVALID_CANDLE');
 if(!Number.isSafeInteger(asOf)||!Number.isSafeInteger(primaryGate.observedAt)||!Number.isSafeInteger(source?.observedAt)||primaryGate.observedAt>asOf||source.observedAt>asOf||primaryGate.observedAt<primary.ts+GRACE||source.observedAt<secondary.ts+GRACE||primary.ts+GRACE>asOf||secondary.ts+GRACE>asOf||primaryGate.latestExpectedEnd!==primary.ts)return blocked('CLOSURE_OR_FRESHNESS_UNVERIFIED');
 if(source?.status!=='CANDIDATE'||source.quarantined!==0||source.scaleAnomaly!==false)return blocked('SECONDARY_ORIGINAL_STATUS_UNVERIFIED');
 if(secondary.ts!==primary.ts)return blocked('END_LABEL_NOT_EQUAL');
 if(mode!=='SYNTHETIC_FIXTURE'||proof?.kind!=='SYNTHETIC_FIXTURE')return blocked('REAL_SOURCE_INTERVAL_UNVERIFIED');
 if(proof.symbol!==symbol||proof.period!==period||proof.end!==secondary.ts||proof.labelSemantics!=='END'||proof.identityVerified!==true||proof.complete!==true||proof.sessionVersion!==sessionVersion||typeof sessionVersion!=='string'||!sessionVersion)return blocked('FIXTURE_PROOF_INVALID');
 let w;try{w=windowHypotheses(sessions,period).CLOCK_FLOOR.find(x=>x.bucketStart===primary.startTs&&x.end===primary.ts);}catch{return blocked('INVALID_SESSION_REFERENCE');}
 if(!w||proof.tradingDate!==w.tradingDate)return blocked('REFERENCE_WINDOW_UNVERIFIED');
 const coverage=compareIntervals(w.minutes,proof.minutes);
 if(!coverage.sameInterval)return {...blocked('DIFFERENT_TRADING_INTERVAL'),coverage};
 const matches=Object.fromEntries(fields.map(k=>[k,eq(primary,secondary,k)]));
 if(!matches.close)return {...blocked('SAME_INTERVAL_CLOSE_CONFLICT'),coverage,fieldMatches:matches};
 if(!Object.values(matches).every(Boolean))return {...blocked('SAME_INTERVAL_OHLC_CONFLICT'),coverage,fieldMatches:matches};
 return {status:'SYNTHETIC_SAME_INTERVAL_MATCH',reason:null,coverage,fieldMatches:matches,sourceIntervalVerified:false,fixtureCoverageMatched:true,realDataAcceptance:false,...SAFETY};
}
