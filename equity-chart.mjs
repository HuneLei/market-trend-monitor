// Equity V1.5 private offline charts. No public chart or OHLC export.
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes} from 'node:crypto';
import {cacheConfig} from './equity-cache.mjs';
const providers=['TENCENT','EASTMONEY','SINA'],fields=['open','high','low','close'];
const periods=[5,15,30,60,'D'];
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const stamp=t=>new Date(t+8*3600000).toISOString().slice(0,16).replace('T',' ');
const fmt=x=>Number(x).toFixed(4).replace(/0+$/,'').replace(/\.$/,'');
export function chartConfig(root,env=process.env){
 if(env.CI||env.GITHUB_ACTIONS)return {status:'DISABLED_CI'};
 const allowed=(env.EQUITY_CHART_LICENSED_PROVIDERS??'').split(',').map(x=>x.trim()).filter(Boolean);
 if(env.EQUITY_CHART_LICENSE_CONFIRMED!=='1'||!allowed.length||allowed.some(x=>!providers.includes(x)))return {status:'DISABLED_LICENSE_UNCONFIRMED'};
 const c=cacheConfig(root,{...env,EQUITY_CACHE_LICENSE_CONFIRMED:'1',EQUITY_PRIVATE_CACHE_DIR:env.EQUITY_PRIVATE_CHART_DIR});
 return c.status==='ENABLED'?{...c,allowed}:c;
}
export function ema20Aligned(rows){
 if(!Array.isArray(rows)||rows.length<20)throw Error('CHART_INSUFFICIENT_EMA_HISTORY');
 const out=Array(19).fill(null),k=2/21;
 let v=rows.slice(0,20).reduce((s,r)=>s+r.close,0)/20;out.push(v);
 for(const r of rows.slice(20)){v=r.close*k+v*(1-k);out.push(v);}
 return out;
}
export function prepareChart({symbol,result,rows,now,limit=80}){
 if(!/^(SH|SZ)\d{6}$/.test(symbol)||!periods.includes(result?.period)||!Number.isInteger(limit)||limit<20||limit>160)throw Error('CHART_QUERY_INVALID');
 if(result.status!=='PROVISIONAL'||!['DUAL_SOURCE_CORROBORATED','TRIPLE_SOURCE_CORROBORATED'].includes(result.grade)||result.sourceGate?.status!=='PROVISIONAL'||!providers.includes(result.source))throw Error('CHART_DATA_GATE');
 if(!Array.isArray(rows)||rows.length<100||rows.length!==result.candleCount||!Number.isFinite(now)||rows.some((r,i)=>!Number.isSafeInteger(r.ts)||r.ts+120000>now||(i&&r.ts<=rows[i-1].ts)||!fields.every(k=>Number.isFinite(r[k])&&r[k]>0)||r.high<Math.max(r.open,r.close)||r.low>Math.min(r.open,r.close)))throw Error('CHART_INVALID_SERIES');
 const last=rows.at(-1);
 if(now-last.ts>4*86400000||last.ts!==result.lastOHLC?.ts||!fields.every(k=>last[k]===result.lastOHLC[k]))throw Error('CHART_SNAPSHOT_MISMATCH');
 const ema=ema20Aligned(rows);
 if(!Number.isFinite(result.ema20)||Math.abs(Number(ema.at(-1).toFixed(4))-result.ema20)>1e-8)throw Error('CHART_EMA_MISMATCH');
 const levels=[...['supportCandidates','resistanceCandidates'].flatMap((k,i)=>(result[k]??[]).filter(v=>Number.isFinite(v)&&v>0&&(i?v>last.close:v<last.close)).slice(0,3).map(v=>({kind:i?'R':'S',price:v})))];
 return {symbol,period:result.period,source:result.source,grade:result.grade,marketState:result.marketState?.state??'UNKNOWN',structure:result.structure??{},levels,lastTime:stamp(last.ts),ema20:result.ema20,bars:rows.slice(-limit).map((r,i)=>({ts:r.ts,open:r.open,high:r.high,low:r.low,close:r.close,ema:ema[Math.max(0,rows.length-limit)+i]})),researchOnly:true};
}
export function renderChart(c){
 const W=920,H=460,L=56,R=92,T=64,B=50,pw=W-L-R,ph=H-T-B;
 const vals=c.bars.flatMap(b=>[b.low,b.high,b.ema].filter(Number.isFinite)),lo=Math.min(...vals),hi=Math.max(...vals),pad=Math.max((hi-lo)*.08,hi*.002,.0001),min=lo-pad,max=hi+pad;
 const y=p=>T+(max-p)/(max-min)*ph,x=i=>L+(i+.5)*pw/c.bars.length,bw=Math.max(1,pw/c.bars.length*.62);
 const out=['<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="'+esc(c.symbol+' '+c.period+' candlestick')+'" viewBox="0 0 '+W+' '+H+'">','<rect width="920" height="460" rx="10" fill="#101722"/>','<g font-family="Arial,sans-serif" fill="#dbe5ef">','<text x="20" y="24" font-size="17">'+esc(c.symbol+' / '+(c.period==='D'?'D':c.period+'M')+' | '+c.source+' | '+c.marketState)+'</text>','<text x="20" y="45" font-size="11">'+esc(c.grade+' · UNADJUSTED · '+c.lastTime+' CST · RESEARCH ONLY')+'</text>'];
 for(let i=0;i<=5;i++){const p=min+(max-min)*i/5;out.push('<path d="M'+L+' '+y(p)+' H'+(W-R)+'" stroke="#35404c"/>','<text x="'+(W-R+7)+'" y="'+(y(p)+4)+'" font-size="11">'+fmt(p)+'</text>');}
 for(const level of c.levels.filter(a=>a.price>=min&&a.price<=max)){const color=level.kind==='S'?'#71c99c':'#f4a1a1';out.push('<path d="M'+L+' '+y(level.price)+' H'+(W-R)+'" stroke="'+color+'" stroke-dasharray="5 5" opacity=".65"><title>'+level.kind+' '+fmt(level.price)+'</title></path>');}
 for(let i=0;i<c.bars.length;i++){const b=c.bars[i],color=b.close>=b.open?'#ef6666':'#32b989';out.push('<g><title>'+esc(stamp(b.ts)+' O '+fmt(b.open)+' H '+fmt(b.high)+' L '+fmt(b.low)+' C '+fmt(b.close))+'</title><line x1="'+x(i)+'" x2="'+x(i)+'" y1="'+y(b.high)+'" y2="'+y(b.low)+'" stroke="'+color+'"/><rect x="'+(x(i)-bw/2)+'" y="'+y(Math.max(b.open,b.close))+'" width="'+bw+'" height="'+Math.max(1,Math.abs(y(b.open)-y(b.close)))+'" fill="'+color+'"/></g>');}
 const pts=c.bars.map((b,i)=>Number.isFinite(b.ema)?x(i)+','+y(b.ema):null).filter(Boolean);
 out.push('<polyline points="'+pts.join(' ')+'" fill="none" stroke="#f8c36b" stroke-width="2"/>');
 for(const i of [...new Set([0,Math.floor((c.bars.length-1)/2),c.bars.length-1])])out.push('<text x="'+x(i)+'" y="'+(H-24)+'" font-size="10" text-anchor="'+(i===0?'start':i===c.bars.length-1?'end':'middle')+'">'+esc(stamp(c.bars[i].ts))+'</text>');
 out.push('<text x="20" y="'+(H-7)+'" font-size="11">EMA20 = '+fmt(c.ema20)+' | Red up / Green down | Dashed: current S/R candidates</text>','</g></svg>');
 return out.join('');
}
export function writePrivateCharts(config,{symbol,results,series,now}){
 const records=results.map(r=>({period:r.period,status:'NOT_RENDERED'}));
 if(config.status!=='ENABLED')return {status:config.status,records:records.map(x=>({...x,status:config.status})),publicExport:false};
 const panels=[];let count=0;
 for(let i=0;i<results.length;i++){
  const r=results[i],rec=records[i];
  if(r.status!=='PROVISIONAL'||!['DUAL_SOURCE_CORROBORATED','TRIPLE_SOURCE_CORROBORATED'].includes(r.grade)){rec.status='BLOCKED_DATA_GATE';continue;}
  if(!config.allowed.includes(r.source)){rec.status='BLOCKED_PROVIDER_LICENSE';continue;}
  try{const selected=series.get(r.period)?.find(s=>s.provider===r.source&&s.status==='OK');const c=prepareChart({symbol,result:r,rows:selected?.rows,now});const svg=renderChart(c);panels.push('<section>'+svg+'<p>'+esc('结构：'+(c.structure.high??'—')+' / '+(c.structure.low??'—')+'；当前支撑/压力候选：'+c.levels.map(l=>l.kind+' '+fmt(l.price)).join(' · '))+'</p></section>');rec.status='PREPARED';rec.count=c.bars.length;count++;}
  catch{rec.status='BLOCKED_CHART_VALIDATION';}
 }
 if(!count)return {status:'NO_ELIGIBLE_CHARTS',records,publicExport:false};
 try{
  const st=fs.lstatSync(config.dir);
  if(!st.isDirectory()||st.isSymbolicLink()||(st.mode&0o077)!==0||st.uid!==process.getuid()||fs.realpathSync(config.dir)!==config.dir)throw Error('CHART_PRIVATE_DIR_CHANGED');
  const file=path.join(config.dir,symbol+'-'+now+'-'+randomBytes(6).toString('hex')+'.html');
  const statusRows=records.map(r=>'<li>'+esc(r.period+' : '+r.status)+'</li>').join('');
  const html='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;; style-src &apos;unsafe-inline&apos;"><title>'+esc(symbol)+' Private chart</title><style>body{margin:12px;background:#101722;color:#dbe5ef;font:14px system-ui}section{margin:16px 0;border-bottom:1px solid #35404c}svg{width:100%;height:auto;display:block}p{line-height:1.5}</style><h1>'+esc(symbol)+' 私人多周期图表</h1><p>仅研究 · 不复权 · 北京时间 · 95%窗口一致不表示逐根独立认证。不得未经授权转发。</p>'+panels.join('')+'<ul>'+statusRows+'</ul></html>';
  fs.writeFileSync(file,html,{flag:'wx',mode:0o600});
  return {status:'PRIVATE_LOCAL_WRITTEN',records:records.map(r=>r.status==='PREPARED'?{...r,status:'PRIVATE_LOCAL_WRITTEN'}:r),publicExport:false,chartCount:count};
 }catch{return {status:'PRIVATE_WRITE_BLOCKED',records:records.map(r=>r.status==='PREPARED'?{...r,status:'PRIVATE_WRITE_BLOCKED'}:r),publicExport:false};}
}
