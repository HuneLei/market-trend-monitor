import data from './v55-stage7-generated.mjs';
import {project,renderChart,reportZh,labels} from './v55-stage7-model.mjs';
import {createSession} from './v52-integrated.mjs';
const $=id=>document.getElementById(id);
for(const s of data.scenarios){const o=document.createElement('option');o.value=s.id;o.textContent=labels[s.profile]+' / '+(s.d===1?'多':'空');$('scenario').append(o);}
function render(){
 try{
 const m=project(data,{id:$('scenario').value,period:Number($('period').value),end:Number($('end').value),count:Number($('count').value),mode:$('mode').value,cost:$('cost').value,layers:Object.fromEntries(['ema','levels','events','risk','ledger'].map(k=>[k,$(k).checked]))});
 $('endValue').textContent=m.end;$('chart').innerHTML=renderChart(m);$('report').textContent=reportZh(m);
 $('ohlc').textContent='可见末根 K'+m.last.index+'：O '+m.last.open+' H '+m.last.high+' L '+m.last.low+' C '+m.last.close;
 $('eventList').textContent=m.bars.flatMap(b=>b.events.map(e=>'K'+b.index+' '+e.type+' '+({CANDIDATE:'候选',CONFIRMED:'确认',INVALIDATED:'失效'}[e.status]))).join(' · ')||'可见区间无显示事件';
 $('book').replaceChildren();for(const q of m.ledger){const p=document.createElement('p');p.className='ledger';p.textContent=q.kind==='ENTRY'?'K'+q.index+' 模拟入场 '+q.qty+'手 @ '+(q.entryTicks/100).toFixed(2)+'；初始1R ¥'+(q.initialRCents/100).toFixed(2):'K'+q.index+' 模拟平仓 @ '+(q.exitTicks/100).toFixed(2)+'；净R '+q.netR.toFixed(3);$('book').append(p);}
 if(!m.ledger.length)$('book').textContent='当前无已观察成交';
 }catch{ $('chart').replaceChildren();$('report').textContent='合成数据校验失败，拒绝展示';$('book').replaceChildren();$('eventList').textContent='';$('ohlc').textContent=''; }
}
for(const id of ['scenario','period','count','mode','cost','end','ema','levels','events','risk','ledger'])$(id).addEventListener('input',render);
$('decision').onclick=()=>{$('end').value=2013;render();};$('replay').onclick=()=>{$('end').value=2025;render();};
const session=createSession();let token=0,input=null;
function clear(msg){$('historyReport').textContent='';$('historyStatus').textContent=msg;}
function show(n,x){try{const r=session.finish(n,x,$('historicalMode').value);if(!r)return;input=x;$('historyReport').textContent=r.markdown;$('historyStatus').textContent='受限历史预览 · '+r.view;}catch{input=null;clear('拒绝展示');}}
$('file').onchange=async()=>{const n=session.begin();token=n;input=null;clear('读取中');const f=$('file').files[0];if(!f||f.size>2*1024*1024){clear('文件缺失或过大');return;}try{const x=JSON.parse(await f.text());if(n===token)show(n,x);}catch{if(n===token)clear('拒绝展示');}};
$('clear').onclick=()=>{session.clear();token++;input=null;$('file').value='';clear('已清空');};
$('historicalMode').onchange=()=>{if(input){const x=input;token=session.begin();show(token,x);}};
$('syntheticTab').onclick=()=>{$('synthetic').hidden=false;$('history').hidden=true;};
$('historyTab').onclick=()=>{$('synthetic').hidden=true;$('history').hidden=false;};
render();
