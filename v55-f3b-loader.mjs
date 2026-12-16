// Node synchronous resolution hook. The exact frozen scorer/risk modules
// are redirected to a static deny module before evaluation in the worker.
import {registerHooks} from 'node:module';
import {verifyRelease,verifyBytes} from './v55-f3b-integrity.mjs';
verifyRelease();
const root=new URL('./',import.meta.url);
const allowed=new Set(['v55-f3b-worker.mjs','v55-f3b-policy.mjs','v55-f3b-admission.mjs','v55-f3b-deny.mjs','analyze.mjs','price-action-v4.mjs','price-action-v43.mjs','price-action-v44.mjs','price-action-v45.mjs','price-action-v51-shadow.mjs','price-action-v51-wide.mjs'].map(p=>new URL(p,root).href));
const denied=new Set(['price-action-v46.mjs','price-action-v47.mjs'].map(p=>new URL(p,root).href));
const builtinRedirect=new Set(['node:fs','node:child_process']);
const builtins=new Set(['node:url','node:path','node:os']);
registerHooks({resolve(specifier,context,next){
 const r=next(specifier,context);
 if(denied.has(r.url)||builtinRedirect.has(r.url))return {url:new URL('v55-f3b-deny.mjs',root).href,shortCircuit:true};
 if(r.url===new URL('v55-f3b-probe.mjs',root).href&&!context.parentURL)return r;
 if(allowed.has(r.url)||builtins.has(r.url))return r;
 throw Error('MODULE_DENIED');
},load(url,context,next){
 const r=next(url,context);
 if(url.startsWith('file:'))verifyBytes(url,r.source);
 return r;
}});
