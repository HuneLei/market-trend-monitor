import {chartModel} from './v52-chart.mjs';
import {fixture} from './v52-fixture.mjs';
import {createWorkbench,queryText,rollbackChoice} from './v52-workbench.mjs';
const $=id=>document.getElementById(id),wb=createWorkbench();
function paint(){const count=Number($('count').value),offset=$('offset'),cursor=$('cursor');offset.max=String(160-count);offset.value=String(Math.min(Number(offset.value),160-count));cursor.max=String(count-1);cursor.value=String(Math.min(Number(cursor.value),count-1));const c=chartModel({period:Number($('period').value),count,offset:Number(offset.value),cursor:Number(cursor.value),ema:$('ema').checked,levels:$('levels').checked,patterns:$('patterns').checked});$('chart').innerHTML=c.svg;}
for(const id of ['period','count','offset','cursor','ema','levels','patterns'])$(id).addEventListener('input',paint);
$('chart').addEventListener('pointermove',e=>{const r=$('chart').getBoundingClientRect(),count=Number($('count').value);if(r.width<=0)return;$('cursor').value=String(Math.max(0,Math.min(count-1,Math.floor(((e.clientX-r.left)/r.width*720-38)/(720-38-25)*count))));paint();});
$('query').addEventListener('click',()=>{try{const p=[...document.querySelectorAll('input[name=period]:checked')].map(e=>Number(e.value));$('queryOut').textContent=queryText($('symbol').value,p)+' · '+rollbackChoice($('mode').value).requestedMode+'（未执行）';}catch{$('queryOut').textContent='合约或周期无效';}});
function show(data,label){try{const r=wb.load(data);$('preview').textContent=r.markdown;$('status').textContent=label+'；未发送网络请求。';}catch{wb.clear();$('preview').textContent='';$('status').textContent='报告不符合公开研究格式或安全门槛，拒绝展示。';}}
// Each new intent invalidates older pending reads, including rejected reads.
let importGeneration=0;
function emptyPreview(message){wb.clear();$('preview').textContent='';$('status').textContent=message;}
$('demo').addEventListener('click',()=>{++importGeneration;$('report').value='';show(fixture(),'合成报告');});
$('report').addEventListener('change',async()=>{
 const generation=++importGeneration,f=$('report').files[0];
 if(!f)return;
 emptyPreview('正在读取本地报告');
 if(f.size>2*1024*1024){emptyPreview('文件过大，拒绝导入');return;}
 try{
  const text=await f.text();
  if(generation!==importGeneration)return;
  show(JSON.parse(text),'用户本地导入，来源未独立认证');
 }catch{
  if(generation===importGeneration)emptyPreview('JSON读取失败');
 }
});
$('clear').addEventListener('click',()=>{++importGeneration;$('report').value='';emptyPreview('已清空');});
paint();show(fixture(),'合成报告');
