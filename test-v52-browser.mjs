import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {chromium} from 'playwright';
import {projectPublic} from './v52-report.mjs';
import {fixture} from './v52-fixture.mjs';
const actualPath=process.argv[2];
const raw=await fs.readFile(actualPath);
assert.ok(raw.length<2*1024*1024);
const actual=JSON.parse(raw);
assert.equal(actual.query?.symbol,'EG2701');assert.deepEqual(actual.query.periods,[15,60]);
assert.equal(actual.generatedAt,'2026-12-12T17:14:04.615Z');
const real=projectPublic(actual);
assert.equal(real.contexts.standard.score,42);
assert.deepEqual(real.periods.map(p=>[p.period,p.lastTime,p.aggregation.matched,p.advancedAvailable]),[[15,'2026-12-11 23:00:00',533,true],[60,'2026-12-11 23:00:00',162,true]]);
assert.equal(real.contexts.standard.risk,'封锁');
console.log('V52_ACTUAL_REPORT_COMPAT PASS source_run=49002388213 artifact=16629165346 symbol=EG2701 periods=2 score=42 no_new_collection');
const assets=new Map([['/v52-workbench.html','text/html'],['/v52-workbench.css','text/css'],...['v52-workbench-ui','v52-chart','v52-fixture','v52-workbench','v52-report'].map(n=>['/'+n+'.mjs','text/javascript'])]);
const server=http.createServer(async(req,res)=>{try{if(req.method!=='GET'||!assets.has(req.url)){res.writeHead(404);return res.end();}const data=await fs.readFile(path.join(process.cwd(),req.url.slice(1)));res.writeHead(200,{'Content-Type':assets.get(req.url)+'; charset=utf-8','Cache-Control':'no-store'});res.end(data);}catch{res.writeHead(500);res.end();}});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
const origin='http://127.0.0.1:'+server.address().port;
let browser;const summary={passed:[],failed:[],blockedExternalRequests:0,unexpectedExternalRequests:0,marketRequests:0,realDataAcceptance:false,formalSignalsEnabled:false,eligibleForPromotion:false,rawHistoryExport:false};
const check=async(name,fn)=>{try{await fn();summary.passed.push(name);console.log('V52_E2E PASS '+name);}catch(e){summary.failed.push(name);console.log('V52_E2E FAIL '+name+' '+String(e.message).split('\n')[0].slice(0,240));}};
// Poll in the Node test process, not by constructing a script in the page.
// The page's original CSP remains enforced, including its ban on unsafe-eval.
const waitUntil=async(predicate,label)=>{
 const deadline=performance.now()+5000;
 do{
  if(await predicate())return;
  await new Promise(resolve=>setTimeout(resolve,25));
 }while(performance.now()<deadline);
 throw Error('Timed out waiting for '+label);
};
const waitText=async(page,id,txt)=>waitUntil(async()=>((await page.locator('#'+id).textContent({timeout:1000}))??'').includes(txt),id+' text');

const setFile=async(page,data)=>page.locator('#report').setInputFiles({name:'test.json',mimeType:'application/json',buffer:Buffer.from(typeof data==='string'?data:JSON.stringify(data))});
const setRange=async(page,id,value)=>page.locator('#'+id).evaluate((el,v)=>{el.value=String(v);el.dispatchEvent(new Event('input',{bubbles:true}));},value);
try{
 browser=await chromium.launch({headless:true});
 for(const size of [{width:390,height:844},{width:320,height:640},{width:1280,height:800}]){
  const context=await browser.newContext({viewport:size,isMobile:size.width<500,hasTouch:size.width<500,deviceScaleFactor:1,serviceWorkers:'block'});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin===origin&&assets.has(u.pathname)&&!u.search){return route.continue();}summary.blockedExternalRequests++;if(u.origin!==origin)summary.unexpectedExternalRequests++;return route.abort();});
  await page.goto(origin+'/v52-workbench.html');
  await waitText(page,'status','合成报告');
  await check('layout_'+size.width,async()=>{const d=await page.evaluate(()=>({w:document.documentElement.clientWidth,s:document.documentElement.scrollWidth,chart:document.querySelector('#chart svg').getBoundingClientRect().width}));assert.ok(d.s<=d.w+1,'horizontal overflow');assert.ok(d.chart>200&&d.chart<=d.w);});
  await check('query_'+size.width,async()=>{await page.locator('#symbol').fill('ru2705');await page.locator('#mode').selectOption('V41_ONLY');await page.locator('#query').click();await waitText(page,'queryOut','分析 RU2705 15M 60M · V41_ONLY（未执行）');await page.locator('#symbol').fill('bad');await page.locator('#query').click();await waitText(page,'queryOut','合约或周期无效');});
  await check('chart_'+size.width,async()=>{const before=await page.locator('#chart').innerHTML();await page.locator('#period').selectOption('5');assert.notEqual(await page.locator('#chart').innerHTML(),before);await page.locator('#count').selectOption('30');await setRange(page,'offset',20);await setRange(page,'cursor',10);assert.equal(await page.locator('#cursor').getAttribute('max'),'29');assert.ok((await page.locator('#chart').innerHTML()).includes('stroke-dasharray="3 3"'));await page.locator('#ema').uncheck();assert.equal(await page.locator('#chart polyline').count(),0);await page.locator('#levels').uncheck();await page.locator('#patterns').uncheck();assert.ok(!(await page.locator('#chart').innerText()).includes('H2 示例标签'));});
  await check('actual_import_'+size.width,async()=>{await page.locator('#report').setInputFiles(actualPath);await waitText(page,'preview','EG2701');await waitText(page,'preview','研究评分 42');await waitText(page,'preview','533/533');await waitText(page,'preview','162/162');await waitText(page,'status','来源未独立认证');});
  await check('fallback_'+size.width,async()=>{const f=structuredClone(actual);f.version='4.1-research-safe';f.hybrid=null;f.integration.status='FALLBACK_V41_SAME_SNAPSHOT';await setFile(page,f);await waitText(page,'preview','FALLBACK_V41_SAME_SNAPSHOT');assert.ok(!(await page.locator('#preview').innerText()).includes('研究评分 42'));});
  await check('blocked_'+size.width,async()=>{const f=fixture();f.results[0].status='SOURCE_CONFLICT';f.results[0].grade='D_SOURCE_CONFLICT';f.hybrid.periods[0].baseline={status:'SOURCE_CONFLICT',grade:'D_SOURCE_CONFLICT'};f.hybrid.periods[0].shadowStatus='BLOCKED';await setFile(page,f);await waitText(page,'preview','封锁：SOURCE_CONFLICT / D_SOURCE_CONFLICT');const txt=await page.locator('#preview').innerText();assert.ok(!txt.split('### 15M')[1].split('### 60M')[0].includes('H2'));});
  await check('unsafe_'+size.width,async()=>{const f=fixture();f.formalSignalsEnabled=true;await setFile(page,f);await waitText(page,'status','拒绝展示');assert.equal(await page.locator('#preview').innerText(),'');await setFile(page,'{broken');await waitText(page,'status','JSON读取失败');assert.equal(await page.locator('#preview').innerText(),'');const g=fixture();g.integration.publicChartExport=true;await setFile(page,g);await waitText(page,'status','拒绝展示');assert.equal(await page.locator('#preview').innerText(),'');});
  await check('clear_'+size.width,async()=>{await page.locator('#demo').click();await waitText(page,'preview','CF2705');await page.locator('#clear').click();await waitText(page,'status','已清空');assert.equal(await page.locator('#preview').innerText(),'');});
  if(size.width===390){
   await check('clear_during_async_import',async()=>{
    await page.evaluate(()=>{const old=File.prototype.text;window.__releaseImport=null;File.prototype.text=function(){const self=this;return new Promise(resolve=>{window.__releaseImport=()=>resolve(old.call(self));});};});
    await page.locator('#report').setInputFiles(actualPath);
    await waitUntil(()=>page.evaluate(()=>typeof window.__releaseImport==='function'),'pending import release');
    await page.locator('#clear').click();await waitText(page,'status','已清空');
    await page.evaluate(()=>window.__releaseImport());
    await page.waitForTimeout(250);
    assert.equal(await page.locator('#preview').innerText(),'','cleared asynchronous import repopulated preview');
    await page.reload();await waitText(page,'status','合成报告');
   });
  }
  if(size.width===390){
   await check('new_import_supersedes_pending',async()=>{
    await page.reload();await waitText(page,'status','合成报告');
    await page.evaluate(()=>{const old=File.prototype.text;window.__reads=[];File.prototype.text=function(){const self=this;return new Promise((resolve,reject)=>window.__reads.push({resolve:()=>old.call(self).then(resolve,reject),reject:()=>reject(new Error('synthetic read failure'))}));};});
    await page.locator('#report').setInputFiles(actualPath);await waitUntil(()=>page.evaluate(()=>window.__reads.length===1),'pending read 1');
    await setFile(page,fixture());await waitUntil(()=>page.evaluate(()=>window.__reads.length===2),'pending read 2');
    await page.evaluate(()=>window.__reads[1].resolve());await waitText(page,'preview','CF2705');
    await page.evaluate(()=>window.__reads[0].resolve());await page.waitForTimeout(250);
    assert.ok((await page.locator('#preview').innerText()).includes('CF2705'));assert.ok(!(await page.locator('#preview').innerText()).includes('EG2701'));
   });
   await check('demo_supersedes_pending',async()=>{
    await page.locator('#report').setInputFiles(actualPath);await waitUntil(()=>page.evaluate(()=>window.__reads.length===3),'pending read 3');
    await page.locator('#demo').click();await waitText(page,'status','合成报告');
    await page.evaluate(()=>window.__reads[2].resolve());await page.waitForTimeout(250);
    await waitText(page,'status','合成报告');assert.ok((await page.locator('#preview').innerText()).includes('CF2705'));
   });
   await check('stale_read_error_after_clear',async()=>{
    await page.locator('#report').setInputFiles(actualPath);await waitUntil(()=>page.evaluate(()=>window.__reads.length===4),'pending read 4');
    await page.locator('#clear').click();await waitText(page,'status','已清空');
    await page.evaluate(()=>window.__reads[3].reject());await page.waitForTimeout(250);
    await waitText(page,'status','已清空');assert.equal(await page.locator('#preview').innerText(),'');
   });
   await page.reload();await waitText(page,'status','合成报告');
  }
  await check('no_page_errors_'+size.width,async()=>assert.deepEqual(errors,[]));
  await context.close();
 }
 await check('no_external_requests',async()=>assert.equal(summary.unexpectedExternalRequests,0));
}finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));console.log('V52_BROWSER_E2E '+JSON.stringify(summary));}
if(summary.failed.length)process.exitCode=1;
