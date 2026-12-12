// V4.6 frozen research scoring rubric, not a calibrated probability or trading signal.
// Inputs are closed-bar snapshots from the same contract. Missing evidence is not a pass.
const fin=Number.isFinite;
const clamp=x=>Math.max(0,Math.min(1,x));
export function scoreOpportunity({base,higher,life,patterns=[],bar,verified=false,tick=0}={}){
 const d=base?.direction;
 const result=(points,blockers,extra={})=>({score:Object.values(points).reduce((a,b)=>a+b,0),points,blockers,researchEligible:blockers.length===0,formalSignalsEnabled:false,...extra});
 if(![1,-1].includes(d)||!bar||!fin(bar.ts)||!fin(bar.close)||!fin(base.atr14)||base.atr14<=0)return result({},['NO_VALID_DIRECTION_OR_BAR'],{direction:0});
 const atr=base.atr14,blocks=[],points={context:0,structure:0,lifecycle:0,location:0,signalBar:0,pattern:0,room:0};
 if(!verified)blocks.push('DATA_GATE');
 const aligned=Array.isArray(higher)&&higher.length>0&&higher.every(x=>x&&x.contract===base.contract&&fin(x.ts)&&x.ts<=bar.ts&&fin(x.period)&&x.period>0&&bar.ts-x.ts<=x.period*180000&&x.direction===d&&x.structureBias===d&&['STRONG_BULL','BULL_CHANNEL','STRONG_BEAR','BEAR_CHANNEL'].includes(x.state));
 if(aligned)points.context=20;else blocks.push('HIGHER_CONTEXT_UNCONFIRMED');
 points.structure=base.structureBias===d&&fin(base.structureConfidence)?Math.round(15*clamp(base.structureConfidence/100)):0;
 if(points.structure<9)blocks.push('STRUCTURE_UNCONFIRMED');
 if(life?.observedTs===bar.ts&&life.direction===d){
  points.lifecycle=({EARLY:10,DEVELOPING:10,MATURE:5,PULLBACK:4})[life.phase]??0;
  if(['EXTENDED','EXHAUSTION_RISK','FAILURE_PENDING','STRUCTURE_FAILED','REVERSAL_RISK','TRANSITION','RANGE'].includes(life.phase))blocks.push('LIFECYCLE_RISK');
 }
 if(!life||life.observedTs!==bar.ts||life.direction!==d)blocks.push('LIFECYCLE_UNCONFIRMED');
 const ext=base.distanceFromEMA_ATR;
 if(fin(ext)&&d*ext>=0&&Math.abs(ext)<2.5)points.location=Math.round(15*clamp(1-Math.max(0,Math.abs(ext)-.5)/2));
 else blocks.push('EXTENDED_OR_INVALID_LOCATION');
 const range=bar.high-bar.low;
 if(fin(range)&&range>0&&fin(bar.open)&&bar.high>=Math.max(bar.open,bar.close)&&bar.low<=Math.min(bar.open,bar.close)&&d*(bar.close-bar.open)>0){
  const body=Math.abs(bar.close-bar.open)/range,closePos=d===1?(bar.close-bar.low)/range:(bar.high-bar.close)/range;
  points.signalBar=Math.round(15*clamp((body+closePos)/2));
 }
 const event=patterns.some(x=>x.status==='CONFIRMED'&&x.direction===d&&x.observedTs===bar.ts);
 if(event)points.pattern=10;
 if(!event&&points.signalBar<9)blocks.push('NO_CLOSED_TRIGGER');
 const pivot=d===1?base.structure?.confirmedLow:base.structure?.confirmedHigh;
 const raw=fin(pivot)?pivot-d*Math.max(fin(tick)&&tick>0?tick:0,.1*atr):null;
 const stop=raw!==null&&tick>0?(d===1?Math.floor(raw/tick):Math.ceil(raw/tick))*tick:raw;
 const risk=fin(stop)?d*(bar.close-stop):null;
 const levels=[...(d===1?base.resistanceCandidates??[]:base.supportCandidates??[]),...((higher??[]).filter(Boolean).flatMap(x=>d===1?x.resistanceCandidates??[]:x.supportCandidates??[]))].filter(x=>fin(x)&&d*(x-bar.close)>0);
 const obstacle=levels.length?levels.reduce((a,b)=>d*(a-b)<0?a:b):null;
 const roomR=fin(risk)&&risk>0&&fin(obstacle)?d*(obstacle-bar.close)/risk:null;
 if(fin(roomR)&&roomR>=2)points.room=15;else blocks.push('ROOM_LT_2R_OR_UNKNOWN');
 if(!fin(risk)||risk<=0||!fin(pivot)||d*(bar.close-pivot)<=0)blocks.push('INVALID_STRUCTURE_STOP');
 return result(points,blocks,{direction:d,roomR,referenceStop:stop,referenceRisk:risk,trigger: event?'PATTERN':points.signalBar>=9?'BAR':'NONE',scoreIsProbability:false});
}
