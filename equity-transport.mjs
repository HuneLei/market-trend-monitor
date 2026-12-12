// Equity V1.1: bounded transport retries. No credentials, no raw response logging.
const RETRY_HTTP=new Set([408,429,500,502,503,504]);
const NETWORK=new Set(['ECONNRESET','ECONNREFUSED','EPIPE','EAI_AGAIN','ENETUNREACH','EHOSTUNREACH','ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT','UND_ERR_SOCKET']);
const safeCode=x=>typeof x==='string'&&/^[A-Z0-9_]{1,60}$/.test(x)?x:null;
function fault(code,retry=false,extra={}){return Object.assign(new Error(code),{code,retry,...extra});}
function transportError(e){
 if(e?.code&&typeof e.retry==='boolean')return e;
 const cause=safeCode(e?.cause?.code??e?.code);
 if(e?.name==='TimeoutError'||e?.name==='AbortError')return fault('TIMEOUT',true,{cause});
 if(NETWORK.has(cause))return fault('NETWORK_ERROR',true,{cause});
 if(cause)return fault('NETWORK_OR_TLS_ERROR',false,{cause});
 return fault('FETCH_ERROR',e?.name==='TypeError');
}
function retryAfter(value,now){
 if(!value)return null;
 if(/^\d+$/.test(value))return Number(value)*1000;
 const t=Date.parse(value);return Number.isFinite(t)?Math.max(0,t-now):null;
}
async function readBounded(res,limit){
 const size=Number(res.headers.get('content-length'));
 if(size>limit){await res.body?.cancel().catch(()=>{});throw fault('RESPONSE_TOO_LARGE');}
 if(!res.body)throw fault('EMPTY_RESPONSE');
 const reader=res.body.getReader(),parts=[];let n=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>limit){await reader.cancel().catch(()=>{});throw fault('RESPONSE_TOO_LARGE');}parts.push(value);}}
 finally{reader.releaseLock();}
 const buf=new Uint8Array(n);let at=0;for(const p of parts){buf.set(p,at);at+=p.byteLength;}
 try{return JSON.parse(new TextDecoder().decode(buf));}catch{throw fault('INVALID_JSON');}
}
export async function requestEquityJson(urls,{fetcher=globalThis.fetch,clock=()=>performance.now(),wallClock=Date.now,sleep=ms=>new Promise(r=>setTimeout(r,ms)),maxAttempts=3,timeoutMs=7000,budgetMs=26000,maxBytes=2000000}={}){
 if(!Array.isArray(urls)||!urls.length||!Number.isInteger(maxAttempts)||maxAttempts<1||maxAttempts>3||!(timeoutMs>0)||!(budgetMs>0)||!(maxBytes>0))throw Error('INVALID_TRANSPORT_CONFIG');
 const endpoints=urls.map(u=>new URL(u));
 if(endpoints.some(u=>u.protocol!=='https:'||u.username||u.password))throw Error('INVALID_ENDPOINT');
 const attempts=[],started=clock();let last=fault('BUDGET_EXHAUSTED');
 for(let i=0;i<maxAttempts;i++){
  const left=budgetMs-(clock()-started);if(left<1)break;
  const u=endpoints[Math.min(i,endpoints.length-1)],t=clock();
  try{
   const res=await fetcher(u.href,{signal:AbortSignal.timeout(Math.max(1,Math.floor(Math.min(timeoutMs,left)))),redirect:'error',headers:{'User-Agent':'Mozilla/5.0','Accept':'application/json, text/plain, */*'}});
   if(!res.ok){const status=res.status,after=retryAfter(res.headers.get('retry-after'),wallClock());await res.body?.cancel().catch(()=>{});throw fault('HTTP_'+status,RETRY_HTTP.has(status),{httpStatus:status,retryAfterMs:after});}
   const json=await readBounded(res,maxBytes);
   attempts.push({host:u.hostname,status:'OK',elapsedMs:Math.round(clock()-t)});
   return {json,transport:{attempts,elapsedMs:Math.round(clock()-started),recovered:attempts.length>1}};
  }catch(e){
   last=transportError(e);
   attempts.push({host:u.hostname,status:'FAILED',error:last.code,cause:last.cause??null,httpStatus:last.httpStatus??null,retryAfterMs:last.retryAfterMs??null,elapsedMs:Math.round(clock()-t)});
   if(!last.retry||i+1>=maxAttempts)break;
   // Honor provider Retry-After; never rotate hosts to bypass a denial or rate limit.
   if(last.httpStatus===429&&endpoints.length>1)break;
   const delay=Math.max(last.httpStatus===429?2000:500*2**i,last.retryAfterMs??0);
   if(delay>=budgetMs-(clock()-started))break;
   await sleep(delay);
  }
 }
 throw Object.assign(new Error(last.code),{transport:{attempts,elapsedMs:Math.round(clock()-started),recovered:false}});
}
