// V4.3 experimental Price Action pattern state machine. No trade signals.
// All events are known only at the close of the current bar. Pivots need two right bars.
const flip=d=>d===1?'BULL':'BEAR';
const tag=(d,n)=>(d===1?'H':'L')+n;
const directional=(b,d)=>d*(b.close-b.open)>0;
const edge=(b,d)=>d===1?b.high:b.low;
const opposite=(b,d)=>d===1?b.low:b.high;
const beyond=(x,y,d,buffer=0)=>d*(x-y)>buffer;
const more=(a,b,d)=>d*(a-b)>0?a:b;
const finite=x=>Number.isFinite(x);
export class PatternMachine{
 constructor({tick=0}={}){
  this.tick=finite(tick)&&tick>0?tick:0;
  this.bars=[];this.index=-1;this.lastTs=-Infinity;
  this.pull=null;this.breakouts={1:null,'-1':null};this.wedges={1:null,'-1':null};this.pivots=[];
 }
 step(bar,prior={}){
  if(!['open','high','low','close','ts'].every(k=>finite(bar[k]))||bar.high<Math.max(bar.open,bar.close)||bar.low>Math.min(bar.open,bar.close)||bar.ts<=this.lastTs)throw Error('INVALID_OR_UNORDERED_CLOSED_BAR');
  this.lastTs=bar.ts;const i=++this.index,prev=this.bars.at(-1),out=[];
  const emit=(type,status,d,ref,extra={})=>out.push({type,status,direction:d,id:ref.id,observedIndex:i,observedTs:bar.ts,originIndex:ref.start,level:ref.level??null,...extra});
  const atr=prior.atr14;
  const valid=finite(atr)&&atr>0;
  const buf=valid?Math.max(this.tick*.5,.1*atr):0;
  if(prev&&valid){
   // H/L attempts: a countertrend leg, first closed-bar attempt, failure, second attempt.
   const bias=prior.structureBias??0;
   const context=prior.state??'UNKNOWN';
   const trendContext=(d)=>bias===d&&prior.structureConfidence>=60&&[flip(d)+'_CHANNEL','STRONG_'+flip(d),flip(d)+'_PULLBACK'].includes(context);
   let p=this.pull;
   if(p){
    const d=p.d;
    if(i-p.start>30||bias===-d||beyond(bar.close,p.anchor,d,buf)){
     if(p.phase!=='FIRST_TRIGGERED')emit(tag(d,p.phase==='WAIT_SECOND'?2:1),'INVALIDATED',d,p,{reason:i-p.start>30?'EXPIRED':bias===-d?'CONTEXT_REVERSED':'PRIOR_TREND_EXTREME_RETAKEN'});this.pull=null;
    }else if(p.phase==='FIRST_TRIGGERED'){
     if(beyond(p.failLevel,bar.close,d,buf)){
      emit(tag(d,1),'INVALIDATED',d,p,{reason:'FIRST_ATTEMPT_FAILED'});p.phase='WAIT_SECOND';p.level=edge(bar,d);p.leg=i;p.extreme=opposite(bar,d);
      emit(tag(d,2),'CANDIDATE',d,p,{reason:'FIRST_ATTEMPT_FAILED',invalidation:p.extreme});
     }
    }else{
     p.extreme=more(p.extreme,opposite(bar,d),-d);
     // Trigger requires a directional close beyond previous candle's extreme; no intrabar guessing.
     if(i-p.leg>=1&&directional(bar,d)&&beyond(bar.close,edge(prev,d),d,buf)){
      const n=p.phase==='WAIT_SECOND'?2:1;
      p.level=edge(prev,d);p.failLevel=p.extreme;p.attempts=n;
      emit(tag(d,n),'CONFIRMED',d,p,{reason:'CLOSED_BAR_ATTEMPT',invalidation:p.failLevel});
      if(n===2)this.pull=null;else p.phase='FIRST_TRIGGERED';
     }
    }
   }else if((bias===1||bias===-1)&&trendContext(bias)&&beyond(prev.close,bar.close,bias)&&beyond(opposite(prev,bias),opposite(bar,bias),bias)){
    const d=bias;
    p={id:'pull:'+i+':'+d,start:i,leg:i,d,anchor:edge(prev,d),extreme:opposite(bar,d),level:edge(bar,d),phase:'WAIT_FIRST',attempts:0};
    this.pull=p;emit(tag(d,1),'CANDIDATE',d,p,{reason:'COUNTERTREND_LEG',invalidation:p.extreme});
   }
   // Range break and retest, frozen level; no updating the threshold with future bars.
   const history=this.bars.slice(-20);
   for(const d of [1,-1]){
    let b=this.breakouts[d];
    if(b){
     if(beyond(b.level,bar.close,d,buf)){
      emit(flip(d)+'_BREAKOUT','INVALIDATED',d,b,{reason:'CLOSE_BACK_INSIDE'});
      emit(flip(d)+'_FAILED_BREAKOUT','CONFIRMED',-d,b,{reason:'CLOSE_BACK_INSIDE',invalidation:b.extreme});
      if(b.retest)emit(flip(d)+'_RETEST','INVALIDATED',d,b,{reason:'LEVEL_FAILED'});
      this.breakouts[d]=null;
     }else if(i-b.start>12){
      if(!b.confirmed)emit(flip(d)+'_BREAKOUT','INVALIDATED',d,b,{reason:'EXPIRED'});
      if(b.retest)emit(flip(d)+'_RETEST','INVALIDATED',d,b,{reason:'EXPIRED'});
      this.breakouts[d]=null;
     }else{
      if(!b.confirmed&&directional(bar,d)&&beyond(bar.close,b.breakClose,d,.25*b.atr)){
       b.confirmed=true;emit(flip(d)+'_BREAKOUT','CONFIRMED',d,b,{reason:'FOLLOW_THROUGH',invalidation:b.level});
      }
      if(b.retest&&i>b.retest.index&&directional(bar,d)&&beyond(bar.close,b.retest.trigger,d,buf)){
       emit(flip(d)+'_RETEST','CONFIRMED',d,b,{reason:'RETEST_FOLLOW_THROUGH',invalidation:b.retest.stop});this.breakouts[d]=null;
      }else if(!b.retest&&beyond(bar.close,b.level,d)&&d*(opposite(bar,d)-b.level)<=.15*b.atr){
       b.retest={index:i,trigger:edge(bar,d),stop:opposite(bar,d)};
       emit(flip(d)+'_RETEST','CANDIDATE',d,b,{reason:'LEVEL_REVISITED',trigger:b.retest.trigger,invalidation:b.retest.stop});
      }else if(b.retest&&beyond(b.retest.stop,bar.close,d,buf)){
       emit(flip(d)+'_RETEST','INVALIDATED',d,b,{reason:'RETEST_STOP_FAILED'});b.retest=null;
      }
      b.extreme=more(b.extreme,edge(bar,d),d);
     }
    }else if(history.length===20){
     const level=history.reduce((x,y)=>more(x,edge(y,d),d),edge(history[0],d));
     if(directional(bar,d)&&beyond(bar.close,level,d,buf)&&!beyond(prev.close,level,d,buf)){
      b={id:'break:'+i+':'+d,start:i,d,level,atr,breakClose:bar.close,extreme:edge(bar,d),confirmed:false,retest:null};
      this.breakouts[d]=b;emit(flip(d)+'_BREAKOUT','CANDIDATE',d,b,{reason:'20_BAR_RANGE_CLOSE_BREAK',invalidation:level});
     }
    }
   }
   // Existing wedge candidates may confirm or expire before new pivots are processed.
   for(const d of [1,-1]){
    const w=this.wedges[d];if(!w)continue;
    if(i-w.start>12||beyond(w.stop,bar.close,d,buf)){
     emit(flip(d)+'_WEDGE','INVALIDATED',d,w,{reason:i-w.start>12?'EXPIRED':'THIRD_PUSH_FAILED'});this.wedges[d]=null;
    }else if(directional(bar,d)&&beyond(bar.close,w.level,d,buf)){
     emit(flip(d)+'_WEDGE','CONFIRMED',d,w,{reason:'INTERVENING_SWING_BREAK',invalidation:w.stop});this.wedges[d]=null;
    }
   }
  }
  this.bars.push({...bar});
  if(this.bars.length>=5){
   const z=this.bars.slice(-5),mid=z[2],idx=i-2;
   // Strict pivot and outside-bar ambiguity rejection.
   const high=z.every((x,j)=>j===2||mid.high>x.high);
   const low=z.every((x,j)=>j===2||mid.low<x.low);
   if(high!==low){
    const side=high?1:-1,price=high?mid.high:mid.low;
    this.pivots.push({side,price,idx,confirmedIndex:i});
    this.pivots=this.pivots.filter(x=>i-x.idx<=80);
    if(valid){
     const d=-side,ps=this.pivots.filter(x=>x.side===side).slice(-3);
     if(ps.length===3&&!this.wedges[d]){
      const [a,b,c]=ps,one=side*(b.price-a.price),two=side*(c.price-b.price);
      const between=(x,y)=>this.pivots.filter(p=>p.side===d&&p.idx>x.idx&&p.idx<y.idx);
      const ab=between(a,b),bc=between(b,c);
      // Three separate pushes with contraction heuristic, not geometric textbook certification.
      if(c.idx-a.idx<=50&&ab.length&&bc.length&&one>=.15*atr&&two>=.15*atr&&two<=one*1.25){
       const level=bc.reduce((x,y)=>more(x,y.price,d),bc[0].price);
       if(!beyond(bar.close,level,d,buf)){
        const w={id:'wedge:'+c.idx+':'+d,start:i,d,level,stop:c.price};
        this.wedges[d]=w;emit(flip(d)+'_WEDGE','CANDIDATE',d,w,{reason:'THREE_CONFIRMED_PUSHES',pivotIndices:ps.map(x=>x.idx),invalidation:w.stop});
       }
      }
     }
    }
   }
  }
  if(this.bars.length>100)this.bars.shift();
  return out;
 }
}
