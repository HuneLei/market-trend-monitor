import {registerHooks} from 'node:module';
const root=new URL('./',import.meta.url);
const allowed=new Set(['v55-b5e-worker.mjs','v55-b5e-contract.mjs','v55-b5e-admission.mjs','v55-b5e-output.mjs','v55-f3b-deny.mjs','analyze.mjs','price-action-v4.mjs','price-action-v43.mjs','price-action-v44.mjs','price-action-v45.mjs','price-action-v51-shadow.mjs','price-action-v51-wide.mjs'].map(p=>new URL(p,root).href));
const deny=new Set(['price-action-v46.mjs','price-action-v47.mjs'].map(p=>new URL(p,root).href));
const builtins=new Set(['node:url','node:path','node:os','node:crypto','node:util']);
registerHooks({resolve(specifier,context,next){const r=next(specifier,context);if(deny.has(r.url)||['node:fs','node:child_process'].includes(r.url))return {url:new URL('v55-f3b-deny.mjs',root).href,shortCircuit:true};if(r.url===new URL('v55-f3b-probe.mjs',root).href&&!context.parentURL)return r;if(allowed.has(r.url)||builtins.has(r.url))return r;throw Error('MODULE_DENIED')}});
