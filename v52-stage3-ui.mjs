import {fixture} from './v52-stage3-generated.mjs';
import {renderSynthetic,eventText} from './v52-stage3-chart.mjs';
const $=id=>document.getElementById(id);
let lastModel=null;
function paint(){
 const end=Number($('end').value),count=Number($('count').value),start=Math.max(0,end-count+1),cursor=$('cursor');
 cursor.min=String(start);cursor.max=String(end);cursor.value=String(Math.max(start,Math.min(end,Number(cursor.value))));
 const {svg,model:m}=renderSynthetic(fixture,{period:Number($('period').value),end,count,cursor:Number(cursor.value),events:$('events').checked,levels:$('levels').checked,ema:$('ema').checked});
 lastModel=m;$('chart').innerHTML=svg;$('endText').textContent='K'+m.end;
 $('context').textContent='截止 K'+m.end+' · '+m.context.state+' · 结构 '+m.context.structure.high+'/'+m.context.structure.low+' · EMA20 '+m.context.ema20+' · ATR14 '+m.context.atr14;
 const b=m.selectedBar,c=m.selectedContext;$('selected').textContent='合成 K'+m.selected+' · O/H/L/C '+[b.open,b.high,b.low,b.close].map(x=>x.toFixed(4)).join(' / ')+' · 光标处EMA20 '+(c?.ema20??'未计算')+' · ATR14 '+(c?.atr14??'未计算');
 const rows=eventText(m);$('eventCount').textContent=rows.length+' 个可见算法事件（合成）；'+($('events').checked?'未出现的形态不补造':'形态图层已关闭');
 $('eventList').replaceChildren(...rows.map(s=>{const li=document.createElement('li');li.textContent=s;return li;}));
}
for(const id of ['period','count','end','cursor','ema','levels','events'])$(id).addEventListener('input',()=>{if(id==='end'||id==='period')$('cursor').value=$('end').value;paint();});
$('chart').addEventListener('pointermove',e=>{if(!lastModel)return;const r=$('chart').getBoundingClientRect();if(r.width<=0)return;const m=lastModel;const idx=m.start+Math.floor(((e.clientX-r.left)/r.width*760-42)/(760-42-74)*m.count);$('cursor').value=String(Math.max(m.start,Math.min(m.end,idx)));paint();});
paint();
