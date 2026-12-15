import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';import {plan} from './v55-stage8-route.mjs';
let passed=0;const ok=b=>{assert.ok(b);passed++;};
const r=plan({mode:'V55_RESEARCH'});ok(r.display==='SYNTHETIC_REPLAY_ONLY'&&r.query===null&&!r.maySubmit&&r.end===2013);
for(const x of [{symbol:'RU2705'},{market:'FUTURES'},{analysis:'BACKTEST'},{periods:[15,60]},{profile:'REAL'},{end:2041},{direction:0},{cost:'REAL'},{realChartEnabled:true},{mode:'V55_LIVE'}]){assert.throws(()=>plan({mode:'V55_RESEARCH',...x}));passed++;}
for(const mode of ['V52','V51','V41']){
 const q=plan({mode,symbol:'RU2705'});ok(q.query.engine===(mode==='V41'?'V41_ONLY':'HYBRID')&&!q.maySubmit&&!q.realChartEnabled&&!q.automaticFallback);
 ok(plan({mode,symbol:'I2705'}).query===null);ok(plan({mode,symbol:'CF2705',periods:[60]}).query===null);ok(JSON.stringify(plan({mode,symbol:'CF2705'}).query.periods)==='[15]');
}
ok(plan({symbol:'RU2705',analysis:'BACKTEST'}).display==='V51_EXISTING');ok(plan({market:'EQUITY',symbol:'SH600000'}).queryFile==='equity-query.json');ok(plan({market:'INDEX',symbol:'SH000001'}).queryFile==='equity-query.json');
const dir=process.argv[2],m=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8'));ok(m.release==='V5.5 Research'&&!m.formalSignalsEnabled&&!m.realHistoryEnabled);
ok(JSON.stringify(fs.readdirSync(dir).sort())===JSON.stringify(['README-zh.txt','Start-Windows.cmd','index.html','manifest.json'].sort()));
for(const [n,v] of Object.entries(m.files)){const b=fs.readFileSync(path.join(dir,n));ok(b.length===v.bytes&&createHash('sha256').update(b).digest('hex')===v.sha256);}
const html=fs.readFileSync(path.join(dir,'index.html'),'utf8');ok(html.includes("connect-src 'none'")&&!/<script[^>]+src=|<link[^>]+href=/i.test(html));for(const k of ['script','style']){const s=new RegExp('<'+k+'>([\\s\\S]*?)</'+k+'>').exec(html)[1];ok(html.includes("'sha256-"+createHash('sha256').update(s).digest('base64')+"'"));}
console.log('V55_STAGE8_PROGRAM '+JSON.stringify({passed,marketRequests:0,formalSignalsEnabled:false}));
