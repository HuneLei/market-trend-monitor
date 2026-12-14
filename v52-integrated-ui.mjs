import './v52-stage3-ui.mjs';
import {createSession} from './v52-integrated.mjs';
const $=id=>document.getElementById(id),session=createSession();let input=null,activeToken=0;
function empty(msg){$('preview').textContent='';$('status').textContent=msg;}
function show(token,data){try{const r=session.finish(token,data,$('mode').value);if(!r)return;input=data;$('preview').textContent=r.markdown;$('status').textContent='历史研究预览；来源未独立认证；'+r.view;}catch{input=null;empty('受限接口拒绝展示');}}
$('report').addEventListener('change',async()=>{const token=session.begin();activeToken=token;input=null;empty('读取历史报告');const f=$('report').files[0];if(!f||f.size>2*1024*1024){empty('报告缺失或过大');return;}try{const data=JSON.parse(await f.text());if(token!==activeToken)return;show(token,data);}catch{if(token===activeToken)empty('报告读取失败');} });
$('clear').addEventListener('click',()=>{session.clear();activeToken++;input=null;$('report').value='';empty('已清空');});
$('mode').addEventListener('change',()=>{if(!input)return;const data=input,token=session.begin();activeToken=token;show(token,data);});
