// V4.4 research-only trend lifecycle. Inputs must be causal, closed-bar snapshots.
// Phase is a description of observed evidence, not a prediction of remaining trend length.
const finite=Number.isFinite;
const side=d=>d===1?'BULL':'BEAR';
const aligned=(r,m,d)=>r.direction===d&&r.structureBias===d&&r.structureConfidence>=60&&[side(d)+'_CHANNEL','STRONG_'+side(d)].includes(m.state);
const level=(r,d)=>d===1?r.structure?.confirmedLow:r.structure?.confirmedHigh;
const validStop=(p,c,d)=>finite(p)&&d*(c-p)>0;
export class TrendLifecycle{
 constructor({tick=0}={}){
  this.tick=finite(tick)&&tick>0?tick:0;
  this.index=-1;this.lastTs=-Infinity;this.reset();
 }
 reset(){this.episode=null;this.probe=null;this.rangeRun=0;this.phase='UNCONFIRMED';this.phaseAge=0;}
 step(bar,r,m){
  if(!bar||!finite(bar.ts)||bar.ts<=this.lastTs)throw Error('UNORDERED_CLOSED_BAR');
  this.lastTs=bar.ts;this.index++;
  const priorPhase=this.phase,priorEpisode=this.episode?.id??null;
  const output=(phase,reason,dir=0)=>{
   this.phaseAge=phase===this.phase&&priorEpisode===(this.episode?.id??null)?this.phaseAge+1:1;
   this.phase=phase;
   const e=this.episode;
   return {phase,reason,direction:e?.d??0,continuationDirection:dir,episodeId:e?.id??null,episodeAge:e?this.index-e.start+1:0,phaseAge:this.phaseAge,structuralLevel:e?.stop??null,advanceATR:e?e.advance:null,drawbackATR:e?e.drawback:null,transition:priorPhase===phase&&priorEpisode===(e?.id??null)?null:{from:priorPhase,to:phase,previousEpisode:priorEpisode},observedTs:bar.ts,researchOnly:true,formalSignalsEnabled:false};
  };
  if(!finite(bar.close)||!finite(bar.high)||!finite(bar.low)||bar.high<bar.close||bar.low>bar.close||!r||!m||!finite(r.atr14)||r.atr14<=0||!finite(r.distanceFromEMA_ATR)||!finite(r.emaSlopeATR)||!finite(r.structureConfidence)||!finite(m.efficiency)||![-1,0,1].includes(r.direction)||![-1,0,1].includes(r.structureBias)){
   this.reset();return output('UNCONFIRMED','INVALID_CONTEXT');
  }
  const atr=r.atr14,buf=Math.max(this.tick,.1*atr),c=bar.close,d=r.direction;
  const candidate=d!==0&&aligned(r,m,d)&&Math.abs(r.emaSlopeATR)>=.15&&validStop(level(r,d),c,d);
  this.rangeRun=m.state==='RANGE'?this.rangeRun+1:0;
  if(!this.episode){
   if(!candidate){this.probe=null;return output(this.rangeRun>=2?'RANGE':'UNCONFIRMED',this.rangeRun>=2?'TWO_RANGE_BARS':'NO_ALIGNED_STRUCTURE');}
   if(!this.probe||this.probe.d!==d)this.probe={d,n:1,start:this.index};
   else this.probe.n++;
   if(this.probe.n<2)return output('FORMING','FIRST_ALIGNED_CLOSE');
   this.episode={id:'trend:'+this.index+':'+d,d,start:this.index,origin:c,atr,stop:level(r,d),peak:c,advance:0,drawback:0,breaks:0,extended:false};
   this.probe=null;
   return output('EARLY','TWO_ALIGNED_CLOSES',d);
  }
  const e=this.episode,b=e.d;
  // Compare close with the previous frozen structural reference before any ratchet.
  const broken=b*(c-e.stop)<-buf;
  if(broken)e.breaks++;else e.breaks=0;
  if(e.breaks>=2){
   this.episode=null;this.probe=candidate&&d===-b?{d,n:1,start:this.index}:null;
   return output('STRUCTURE_FAILED','TWO_CLOSES_BEYOND_PREVIOUS_STRUCTURE');
  }
  if(broken)return output('FAILURE_PENDING','FIRST_CLOSE_BEYOND_PREVIOUS_STRUCTURE');
  if(this.rangeRun>=3){this.episode=null;this.probe=null;return output('RANGE','THREE_RANGE_BARS_END_EPISODE');}
  // Only ratchet in the established direction on aligned confirmed structure; never widen.
  const proposed=level(r,b);
  if(aligned(r,m,b)&&validStop(proposed,c,b)&&b*(proposed-e.stop)>0)e.stop=proposed;
  if(b*(c-e.peak)>0)e.peak=c;
  e.advance=Math.max(0,b*(e.peak-e.origin)/e.atr);
  e.drawback=Math.max(0,b*(e.peak-c)/atr);
  if(b*r.distanceFromEMA_ATR>=2.5)e.extended=true;
  if(e.extended&&(e.drawback>=1||!aligned(r,m,b)))return output('EXHAUSTION_RISK','EXTENSION_THEN_LOSS_OF_MOMENTUM');
  if(m.state==='RANGE'||m.state==='TRANSITION')return output('TRANSITION','CONTEXT_NOT_TRENDING');
  if(!aligned(r,m,b)){
   if(r.structureBias===-b&&r.structureConfidence>=60)return output('REVERSAL_RISK','OPPOSITE_STRUCTURE_NOT_YET_CONFIRMED');
   return output('PULLBACK','ESTABLISHED_STRUCTURE_NOT_FAILED');
  }
  if(b*r.distanceFromEMA_ATR>=2.5)return output('EXTENDED','OVEREXTENSION_NOT_REVERSAL');
  const age=this.index-e.start+1;
  if(age>=20&&e.advance>=2)return output('MATURE','AGE_AND_ADVANCE',b);
  if(age>=5&&e.advance>=1)return output('DEVELOPING','FOLLOW_THROUGH',b);
  return output('EARLY','ESTABLISHED_BUT_YOUNG',b);
 }
}
