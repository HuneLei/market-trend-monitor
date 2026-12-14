import assert from 'node:assert/strict';import fs from 'node:fs/promises';import http from 'node:http';import {chromium} from 'playwright';
const [generated,actualFile]=process.argv.slice(2);const actual=JSON.parse(await fs.readFile(actualFile,'utf8'));
const names=['v52-integrated.html','v52-integrated.css','v52-stage3.css','v52-integrated-ui.mjs','v52-integrated.mjs','v52-report.mjs','v52-stage3-ui.mjs','v52-stage3-chart.mjs','v52-stage3-generated.mjs'];
const server=http.createServer(async(req,res)=>{try{const n=req.url.slice(1);if(req.method!=='GET'||!names.includes(n)){res.writeHead(404);return res.end();}const b=await fs.readFile(n==='v52-stage3-generated.mjs'?generated:n);res.writeHead(200,{'Content-Type':n.endsWith('.html')?'text/html; charset=utf-8':n.endsWith('.css')?'text/css':'text/javascript','Cache-Control':'no-store'});res.end(b);}catch{res.writeHead(500);res.end();}});
await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r);});
const origin='http://127.0.0.1:'+server.address().port;let browser,passed=0,external=0;
const wait=async(p,id,s)=>{const deadline=performance.now()+5000;do{if((await p.locator('#'+id).textContent()).includes(s))return;await new Promise(r=>setTimeout(r,25));}while(performance.now()<deadline);throw Error('WAIT_'+id);};
const file=(p,d)=>p.locator('#report').setInputFiles({name:'report.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(d))});
try{browser=await chromium.launch({headless:true});for(const width of [320,390,1280]){
 const ctx=await browser.newContext({viewport:{width,height:800},isMobile:width<500,hasTouch:width<500,serviceWorkers:'block'}),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin&&names.includes(u.pathname.slice(1))&&!u.search)return r.continue();external++;return r.abort();});
 await p.goto(origin+'/v52-integrated.html');await p.locator('#chart svg').waitFor();const old=await p.locator('#chart').innerHTML();
 const d=await p.evaluate(()=>({w:document.documentElement.clientWidth,s:document.documentElement.scrollWidth}));assert.ok(d.s<=d.w+1);passed++;
 await p.locator('#report').setInputFiles(actualFile);await wait(p,'preview','EG2701');await wait(p,'preview','研究评分 42');assert.equal(await p.locator('#chart').innerHTML(),old);passed++;
 await p.locator('#mode').selectOption('V41_ONLY');await wait(p,'status','V41_ONLY');assert.ok(!(await p.locator('#preview').innerText()).includes('研究评分 42'));passed++;
 await p.locator('#mode').selectOption('HYBRID');await wait(p,'preview','研究评分 42');passed++;
 const f=structuredClone(actual);f.query.symbol='I2705';f.hybrid.symbol='I2705';for(const b of f.results)b.symbol='I2705';await file(p,f);await wait(p,'preview','I2705_EXISTING_HOLD');assert.ok(!(await p.locator('#preview').innerText()).includes('研究评分 42'));passed++;
 const bad=structuredClone(actual);bad.integration.publicChartExport=true;await file(p,bad);await wait(p,'status','拒绝展示');assert.equal(await p.locator('#preview').innerText(),'');passed++;
 await p.locator('#clear').click();await wait(p,'status','已清空');assert.equal(await p.locator('#preview').innerText(),'');assert.equal(await p.locator('#chart').innerHTML(),old);assert.equal(errors.length,0);passed++;
 console.log('V52_STAGE6_BROWSER PASS '+width+' 7/7');await ctx.close();
 }assert.equal(external,0);console.log('V52_STAGE6_BROWSER_RESULT '+JSON.stringify({passed,externalRequests:external,marketRequests:0,realChartEnabled:false,formalSignalsEnabled:false,eligibleForPromotion:false}));
}finally{await browser?.close();await new Promise(r=>server.close(r));}
