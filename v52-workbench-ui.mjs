import {chartModel} from './v52-chart.mjs';
import {fixture} from './v52-fixture.mjs';
import {createWorkbench,queryText,rollbackChoice} from './v52-workbench.mjs';
const $=id=>document.getElementById(id),wb=createWorkbench();
function paint(){const count=Number($('count').value),offset=$('offset'),cursor=$('cursor');offset.max=String(160-count);offset.value=String(Math.min(Number(offset.value),160-count));cursor.max=String(count-1);cursor.value=String(Math.min(Number(cursor.value),count-1));const c=chartModel({period:Number($('period').value),count,offset:Number(offset.value),cursor:Number(cursor.value),ema:$('ema').checked,levels:$('levels').checked,patterns:$('patterns').checked});$('chart').innerHTML=c.svg;}
for(const id of ['period','count','offset','cursor','ema','levels','patterns'])$(id).addEventListener('input',paint);
$('chart').addEventListener('pointermove',e=>{const r=$('chart').getBoundingClientRect(),count=Number($('count').value);if(r.width<=0)return;$('cursor').value=String(Math.max(0,Math.min(count-1,Math.floor(((e.clientX-r.left)/r.width*720-38)/(720-38-25)*count))));paint();});
$('query').addEventListener('click',()=>{try{const p=[...document.querySelectorAll('input[name=period]:checked')].map(e=>Number(e.value));$('queryOut').textContent=queryText($('symbol').value,p)+' · '+rollbackChoice($('mode').value).requestedMode+'（未执行）';}catch{$('queryOut').textContent='合约或周期无效';}});
function show(data,label){try{const r=wb.load(data);$('preview').textContent=r.markdown;$('status').textContent=label+'；未发送网络请求。';}catch{wb.clear();$('preview').textContent='';$('status').textContent='报告不符合公开研究格式或安全门槛，拒绝展示。';}}
$('demo').addEventListener('click',()=>show(fixture(),'合成报告'));
$('report').addEventListener('change',async()=>{const f=$('report').files[0];if(!f)return;if(f.size>2*1024*1024){wb.clear();$('preview').textContent='';$('status').textContent='文件过大，拒绝导入';return;}try{show(JSON.parse(await f.text()),'用户本地导入，来源未独立认证');}catch{wb.clear();$('preview').textContent='';$('status').textContent='JSON读取失败';}});
$('clear').addEventListener('click',()=>{wb.clear();$('report').value='';$('preview').textContent='';$('status').textContent='已清空';});paint();show(fixture(),'合成报告');
