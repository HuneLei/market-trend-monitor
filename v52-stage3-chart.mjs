// V5.2 stage3 presentation only. Input is generated synthetic fixture, never a public report.
const fields=['open','high','low','close'],types=new Set(['H1','H2','L1','L2','BULL_WEDGE','BEAR_WEDGE','BULL_BREAKOUT','BEAR_BREAKOUT','BULL_RETEST','BEAR_RETEST','BULL_FAILED_BREAKOUT','BEAR_FAILED_BREAKOUT']);
const statuses={CANDIDATE:'候选',CONFIRMED:'算法确认',INVALIDATED:'失效'},colors={CANDIDATE:'#d97706',CONFIRMED:'#2563eb',INVALIDATED:'#64748b'};
const states=new Set(['RANGE','TRANSITION','STRONG_BULL','STRONG_BEAR','BULL_CHANNEL','BEAR_CHANNEL','BULL_PULLBACK','BEAR_PULLBACK']);
const rel=new Set(['HH','HL','LH','LL','EH','EL','UNKNOWN']);
const finite=x=>Number.isFinite(x),fmt=x=>finite(x)?x.toFixed(4):'—';
export function viewModel(data,{period=60,end=479,count=80,cursor=null,events=true,levels=true,ema=true}={}){
 if(data?.version!=='V5.2-stage3-synthetic-v1'||data.source!=='SYNTHETIC_ONLY'||['formalSignalsEnabled','realChartEnabled','publicHistoryExport','eligibleForPromotion'].some(k=>data[k]!==false))throw Error('SYNTHETIC_GATE');
 if(![5,15,30,60].includes(period)||![40,80,120].includes(count)||!Number.isInteger(end)||end<99||end>479)throw Error('VIEWPORT_GATE');
 const p=data.periods?.find(x=>x.period===period),all=p?.bars,snapshots=p?.snapshots;
 if(!Array.isArray(all)||all.length!==480||!Array.isArray(snapshots)||snapshots.length!==381||all.some((b,i)=>b.index!==i||!Number.isSafeInteger(b.ts)||b.ts!==Date.UTC(2000,0,1)+(i+1)*period*60000||fields.some(k=>!finite(b[k])||b[k]<=0)||b.high<Math.max(b.open,b.close,b.low)||b.low>Math.min(b.open,b.close)))throw Error('FIXTURE_GATE');
 if(snapshots.some((s,i)=>s.index!==i+99||!finite(s.ema20)||!finite(s.atr14)||s.atr14<=0||!states.has(s.state)||![-1,0,1].includes(s.direction)||!rel.has(s.structure?.high)||!rel.has(s.structure?.low)||!Array.isArray(s.supports)||!Array.isArray(s.resistances)||[...s.supports,...s.resistances].some(x=>!finite(x)||x<=0)||!Array.isArray(s.events)||s.events.some(e=>!types.has(e.type)||!Object.hasOwn(statuses,e.status)||![-1,1].includes(e.direction)||e.observedIndex!==s.index||e.observedTs!==all[s.index].ts||!Number.isInteger(e.originIndex)||e.originIndex<0||e.originIndex>e.observedIndex)))throw Error('SNAPSHOT_GATE');
 const start=Math.max(0,end-count+1),bars=all.slice(start,end+1),known=snapshots.filter(s=>s.index<=end),last=known.at(-1);
 const sm=new Map(known.map(s=>[s.index,s])),visibleEvents=events?known.filter(s=>s.index>=start).flatMap(s=>s.events):[];
 const selected=Number.isInteger(cursor)&&cursor>=start&&cursor<=end?cursor:end;
 return {source:'SYNTHETIC_ONLY',period,start,end,count:bars.length,bars:bars.map(b=>({...b,ema:ema?sm.get(b.index)?.ema20??null:null})),events:visibleEvents,levels:levels?[...last.supports.map(price=>({price,kind:'S'})),...last.resistances.map(price=>({price,kind:'R'}))]:[],context:{state:last.state,direction:last.direction,structure:last.structure,ema20:last.ema20,atr14:last.atr14},selected,selectedBar:all[selected],selectedContext:sm.get(selected)??null,formalSignalsEnabled:false,realChartEnabled:false};
}
export function renderSynthetic(data,opts){
 const m=viewModel(data,opts),W=760,H=360,L=42,R=74,T=35,B=42,w=W-L-R,h=H-T-B;
 const values=m.bars.flatMap(b=>[b.low,b.high,b.ema??b.close]),lo=Math.min(...values),hi=Math.max(...values),pad=Math.max((hi-lo)*.12,.1),min=lo-pad,max=hi+pad;
 const x=i=>L+(i-m.start+.5)*w/m.count,y=v=>T+(max-v)/(max-min)*h,bw=Math.max(1,w/m.count*.62);
 const o=['<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="合成行情 原算法形态演示 非真实行情" viewBox="0 0 760 360"><rect width="760" height="360" fill="#101722"/><g font-family="system-ui,sans-serif" font-size="11" fill="#dbe5ef">','<text x="12" y="19" fill="#fbbf24">合成行情 · '+m.period+'M · 非真实行情</text>'];
 for(let i=0;i<=4;i++){const v=min+(max-min)*i/4;o.push('<line x1="'+L+'" x2="'+(W-R)+'" y1="'+y(v)+'" y2="'+y(v)+'" stroke="#334155"/><text x="'+(W-R+4)+'" y="'+(y(v)+4)+'">'+fmt(v)+'</text>');}
 for(const l of m.levels.filter(l=>l.price>=min&&l.price<=max))o.push('<line data-layer="level" x1="'+L+'" x2="'+(W-R)+'" y1="'+y(l.price)+'" y2="'+y(l.price)+'" stroke="'+(l.kind==='S'?'#22c55e':'#ef4444')+'" stroke-dasharray="4 4"/>');
 for(const b of m.bars){const c=b.close>=b.open?'#ef6666':'#32b989';o.push('<g data-bar="'+b.index+'"><title>合成 K'+b.index+' O '+fmt(b.open)+' H '+fmt(b.high)+' L '+fmt(b.low)+' C '+fmt(b.close)+'</title><line x1="'+x(b.index)+'" x2="'+x(b.index)+'" y1="'+y(b.high)+'" y2="'+y(b.low)+'" stroke="'+c+'"/><rect x="'+(x(b.index)-bw/2)+'" y="'+y(Math.max(b.open,b.close))+'" width="'+bw+'" height="'+Math.max(1,Math.abs(y(b.open)-y(b.close)))+'" fill="'+c+'"/></g>');}
 const points=m.bars.filter(b=>finite(b.ema)).map(b=>x(b.index)+','+y(b.ema));if(points.length>1)o.push('<polyline data-layer="ema" points="'+points.join(' ')+'" fill="none" stroke="#eab308" stroke-width="1.5"/>');
 const groups=new Map();for(const e of m.events){if(!groups.has(e.observedIndex))groups.set(e.observedIndex,[]);groups.get(e.observedIndex).push(e);}
 for(const [i,es] of groups){const b=m.bars[i-m.start],cy=Math.max(T+8,y(b.high)-10),color=colors[es.at(-1).status];o.push('<g data-observed="'+i+'"><title>'+es.map(e=>e.type+' '+statuses[e.status]+' K'+e.observedIndex).join('；')+'</title><circle cx="'+x(i)+'" cy="'+cy+'" r="5" fill="'+color+'"/><text x="'+x(i)+'" y="'+(cy+3)+'" text-anchor="middle" fill="#ffffff" font-size="8">'+es.length+'</text></g>');}
 o.push('<line data-layer="cursor" x1="'+x(m.selected)+'" x2="'+x(m.selected)+'" y1="'+T+'" y2="'+(H-B)+'" stroke="#94a3b8" stroke-dasharray="3 3"/>','<line x1="'+L+'" x2="'+(W-R)+'" y1="'+y(m.selectedBar.close)+'" y2="'+y(m.selectedBar.close)+'" stroke="#94a3b8" stroke-dasharray="3 3"/>');
 for(const i of [...new Set([m.start,Math.floor((m.start+m.end)/2),m.end])])o.push('<text x="'+x(i)+'" y="'+(H-17)+'" text-anchor="'+(i===m.start?'start':i===m.end?'end':'middle')+'">K'+i+'</text>');
 return {svg:o.join('')+'</g></svg>',model:m};
}
export function eventText(m){return m.events.map(e=>'K'+e.observedIndex+' · '+e.type+' · '+statuses[e.status]+'（起源 K'+e.originIndex+'）');}
