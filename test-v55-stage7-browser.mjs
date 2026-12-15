import assert from 'node:assert/strict';import fs from 'node:fs/promises';import http from 'node:http';import {chromium} from 'playwright';
const [generated,actualFile]=process.argv.slice(2),names=['v55-stage7.html','v55-stage7.css','v55-stage7-ui.mjs','v55-stage7-model.mjs','v55-stage7-generated.mjs','v52-integrated.mjs','v52-report.mjs'];
const server=http.createServer(async(req,res)=>{try{const n=req.url.slice(1);if(req.method!=='GET'||!names.includes(n)){res.writeHead(404);return res.end();}res.writeHead(200,{'Content-Type':n.endsWith('.html')?'text/html; charset=utf-8':n.endsWith('.css')?'text/css':'text/javascript','Cache-Control':'no-store'});res.end(await fs.readFile(n==='v55-stage7-generated.mjs'?generated:n));}catch{res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;let browser,passed=0,external=0;
const wait=async(p,id,s)=>{await p.locator('#'+id).filter({hasText:s}).waitFor();};
try{browser=await chromium.launch({headless:true});for(const width of [320,390,1280]){
 const ctx=await browser.newContext({viewport:{width,height:850},isMobile:width<500,hasTouch:width<500,serviceWorkers:'block'}),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin&&names.includes(u.pathname.slice(1))&&!u.search)return r.continue();external++;return r.abort();});
 await p.goto(origin+'/v55-stage7.html');await p.locator('#chart svg').waitFor();await wait(p,'report','88/100');assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));passed++;
 assert.equal(await p.locator('#chart [data-layer=ledger]').count(),0);await wait(p,'book','当前无已观察成交');passed++;
 await p.locator('#ema').uncheck();assert.equal(await p.locator('#chart [data-layer=ema]').count(),0);await p.locator('#ema').check();assert.equal(await p.locator('#chart [data-layer=ema]').count(),1);passed++;
 await p.locator('#period').selectOption('60');assert.ok((await p.locator('#chart').innerHTML()).includes('60M'));await p.locator('#period').selectOption('15');passed++;
 await p.locator('#replay').click();await wait(p,'book','模拟平仓');await wait(p,'report','268.00');assert.equal(await p.locator('#chart [data-layer=ledger]').count(),2);passed++;
 await p.locator('#cost').selectOption('STRESS_ASSUMPTION');await wait(p,'report','271.20');passed++;
 await p.locator('#risk').uncheck();assert.equal(await p.locator('#chart [data-layer=risk]').count(),0);await p.locator('#risk').check();assert.ok(await p.locator('#chart [data-layer=risk]').count()>0);passed++;
 await p.locator('#decision').click();await wait(p,'book','当前无已观察成交');assert.ok(!(await p.locator('#report').innerText()).includes('271.20'));passed++;
 await p.locator('#scenario').selectOption('ASYMMETRIC:RETEST_NEAR_OBSTACLE_CONTROL:1');await wait(p,'report','68/100');await p.locator('#replay').click();await wait(p,'book','当前无已观察成交');passed++;
 await p.locator('#scenario').selectOption('ASYMMETRIC:RETEST_POST_CONFIRMATION_ADVERSE_CONTROL:1');await wait(p,'report','执行拒绝');await wait(p,'book','当前无已观察成交');passed++;
 const old=await p.locator('#chart').innerHTML();await p.locator('#historyTab').click();await p.locator('#file').setInputFiles(actualFile);await wait(p,'historyReport','EG2701');assert.equal(await p.locator('#synthetic').isVisible(),false);assert.equal(await p.locator('#chart').innerHTML(),old);passed++;
 await p.locator('#historicalMode').selectOption('V41_ONLY');await wait(p,'historyStatus','V41_ONLY');passed++;
 const bad=JSON.parse(await fs.readFile(actualFile,'utf8'));bad.integration.publicChartExport=true;await p.locator('#file').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bad))});await wait(p,'historyStatus','拒绝展示');assert.equal(await p.locator('#historyReport').textContent(),'');passed++;
 await p.locator('#clear').click();await wait(p,'historyStatus','已清空');await p.locator('#syntheticTab').click();assert.equal(await p.locator('#chart').innerHTML(),old);assert.equal(errors.length,0);passed++;
 console.log('V55_STAGE7_BROWSER PASS '+width+' 14/14');await ctx.close();
 }assert.equal(external,0);console.log('V55_STAGE7_BROWSER_RESULT '+JSON.stringify({passed,externalRequests:external,marketRequests:0,realChartEnabled:false,formalSignalsEnabled:false,eligibleForPromotion:false}));
}finally{await browser?.close();await new Promise(r=>server.close(r));}
