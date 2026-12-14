import assert from 'node:assert/strict';import fs from 'node:fs/promises';import http from 'node:http';import {chromium} from 'playwright';
const generated=process.argv[2];if(!generated)throw Error('GENERATED_FILE_REQUIRED');
const files=new Map([['/v52-stage3.html','text/html'],['/v52-stage3.css','text/css'],['/v52-stage3-ui.mjs','text/javascript'],['/v52-stage3-chart.mjs','text/javascript'],['/v52-stage3-generated.mjs','text/javascript']]);
const server=http.createServer(async(req,res)=>{try{if(req.method!=='GET'||!files.has(req.url)){res.writeHead(404);return res.end();}const data=await fs.readFile(req.url==='/v52-stage3-generated.mjs'?generated:process.cwd()+req.url);res.writeHead(200,{'Content-Type':files.get(req.url)+'; charset=utf-8','Cache-Control':'no-store'});res.end(data);}catch{res.writeHead(500);res.end();}});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
const origin='http://127.0.0.1:'+server.address().port;let browser,passed=[],external=0;
const check=async(name,fn)=>{await fn();passed.push(name);console.log('V52_STAGE3_E2E PASS '+name);};
const range=async(page,id,v)=>page.locator('#'+id).evaluate((el,value)=>{el.value=String(value);el.dispatchEvent(new Event('input',{bubbles:true}));},v);
try{
 browser=await chromium.launch({headless:true});
 for(const width of [320,390,1280]){
  const ctx=await browser.newContext({viewport:{width,height:800},isMobile:width<500,hasTouch:width<500,serviceWorkers:'block'}),page=await ctx.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin&&files.has(u.pathname)&&!u.search)return r.continue();external++;return r.abort();});
  await page.goto(origin+'/v52-stage3.html');await page.locator('#chart svg').waitFor();
  await check('layout_'+width,async()=>{const d=await page.evaluate(()=>({w:document.documentElement.clientWidth,s:document.documentElement.scrollWidth,c:document.querySelector('#chart svg').getBoundingClientRect().width}));assert.ok(d.s<=d.w+1&&d.c>200&&d.c<=d.w);});
  await check('period_zoom_'+width,async()=>{await page.locator('#period').selectOption('15');await page.locator('#count').selectOption('40');assert.equal(await page.locator('[data-bar]').count(),40);assert.ok((await page.locator('#chart').innerText()).includes('15M'));});
  await check('history_'+width,async()=>{await range(page,'end',359);assert.equal(await page.locator('#endText').innerText(),'K359');assert.equal(await page.locator('[data-bar]').last().getAttribute('data-bar'),'359');assert.ok((await page.locator('[data-observed]').evaluateAll(es=>es.map(e=>Number(e.getAttribute('data-observed'))))).every(i=>i<=359));assert.ok((await page.locator('#context').innerText()).includes('K359'));});
  await check('cursor_'+width,async()=>{await range(page,'cursor',340);assert.ok((await page.locator('#selected').innerText()).includes('合成 K340'));assert.equal(await page.locator('[data-layer=cursor]').count(),1);});
  await check('layers_'+width,async()=>{await page.locator('#ema').uncheck();await page.locator('#levels').uncheck();await page.locator('#events').uncheck();assert.equal(await page.locator('[data-layer=ema],[data-layer=level],[data-observed],#eventList li').count(),0);await page.locator('#events').check();await page.locator('#ema').check();assert.equal(await page.locator('[data-layer=ema]').count(),1);});
  await check('safety_'+width,async()=>{assert.ok((await page.locator('header').innerText()).includes('真实图表关闭'));assert.equal(await page.locator('input[type=file]').count(),0);assert.equal(errors.length,0);});
  await ctx.close();
 }
 assert.equal(external,0);console.log('V52_STAGE3_BROWSER '+JSON.stringify({passed:passed.length,externalRequests:external,marketRequests:0,syntheticOnly:true,formalSignalsEnabled:false,realChartEnabled:false,eligibleForPromotion:false}));
}finally{await browser?.close();await new Promise(r=>server.close(r));}
