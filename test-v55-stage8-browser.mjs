import assert from 'node:assert/strict';import fs from 'node:fs/promises';import path from 'node:path';import {pathToFileURL} from 'node:url';import {chromium} from 'playwright';
const [dir,actualFile]=process.argv.slice(2);const url=pathToFileURL(path.resolve(dir,'index.html')).href;let browser,passed=0,external=0;
const wait=async(p,id,s)=>p.locator('#'+id).filter({hasText:s}).waitFor();
try{browser=await chromium.launch({headless:true});for(const width of [320,390,1280]){
 const ctx=await browser.newContext({viewport:{width,height:850},isMobile:width<500,hasTouch:width<500,serviceWorkers:'block'}),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(/^https?:/i.test(r.url()))external++;});await p.route(/^https?:\/\//,r=>r.abort());
 await p.goto(url);await p.locator('#chart svg').waitFor();await wait(p,'report','88/100');assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));passed++;
 await wait(p,'book','当前无已观察成交');assert.equal(await p.locator('#chart [data-layer=ledger]').count(),0);passed++;
 for(const [id,layer] of [['ema','ema'],['levels','level'],['events','event']]){await p.locator('#'+id).uncheck();assert.equal(await p.locator('#chart [data-layer='+layer+']').count(),0);await p.locator('#'+id).check();}passed++;
 await p.locator('#period').selectOption('60');assert.ok((await p.locator('#chart').innerHTML()).includes('60M'));await p.locator('#period').selectOption('15');passed++;
 await p.locator('#replay').click();await wait(p,'report','268.00');assert.equal(await p.locator('#chart [data-layer=ledger]').count(),2);passed++;
 await p.locator('#cost').selectOption('STRESS_ASSUMPTION');await wait(p,'report','271.20');passed++;
 await p.locator('#ledger').uncheck();assert.equal(await p.locator('#chart [data-layer=ledger]').count(),0);await p.locator('#ledger').check();await p.locator('#risk').uncheck();assert.equal(await p.locator('#chart [data-layer=risk]').count(),0);await p.locator('#risk').check();passed++;
 await p.locator('#decision').click();await wait(p,'book','当前无已观察成交');assert.ok(!(await p.locator('#report').innerText()).includes('271.20'));passed++;
 await p.locator('#scenario').selectOption('ASYMMETRIC:RETEST_NEAR_OBSTACLE_CONTROL:1');await wait(p,'report','68/100');passed++;
 await p.locator('#scenario').selectOption('ASYMMETRIC:RETEST_POST_CONFIRMATION_ADVERSE_CONTROL:1');await p.locator('#replay').click();await wait(p,'report','执行拒绝');await wait(p,'book','当前无已观察成交');passed++;
 await p.locator('#historyTab').click();if(actualFile){await p.locator('#file').setInputFiles(actualFile);await wait(p,'historyReport','EG2701');await p.locator('#historicalMode').selectOption('V51_SOURCE');await wait(p,'historyStatus','V51_SOURCE');await p.locator('#historicalMode').selectOption('V41_ONLY');await wait(p,'historyStatus','V41_ONLY');passed++;
 const bad=JSON.parse(await fs.readFile(actualFile,'utf8'));bad.integration.publicChartExport=true;await p.locator('#file').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bad))});await wait(p,'historyStatus','拒绝展示');assert.equal(await p.locator('#historyReport').textContent(),'');passed++;}
 await p.locator('#clear').click();await wait(p,'historyStatus','已清空');await p.locator('#syntheticTab').click();await p.locator('#chart svg').waitFor();assert.equal(errors.length,0);passed++;
 await ctx.close();console.log('V55_STAGE8_FILE_BROWSER '+width+' passed');
 }assert.equal(external,0);console.log('V55_STAGE8_BROWSER_RESULT '+JSON.stringify({passed,externalRequests:external,marketRequests:0,platform:process.platform,actualHistoricalImport:!!actualFile}));
}finally{await browser?.close();}
