// Strict candidate decoder guard and precision evidence. No production gate changes.
const K=['open','high','low','close'],EPS=1e-5;
function validPrice(x){
 return (typeof x==='number'||(typeof x==='string'&&/^\d+(?:\.\d+)?$/.test(x)))&&Number.isFinite(Number(x))&&Number(x)>0;
}
export function inspectDecodedRows(raw){
 if(!Array.isArray(raw)||!raw.length)throw Error('STRICT_EMPTY_ROWS');
 const profiles={};let invalid=0;
 for(const r of raw){
  if(!Array.isArray(r)||r.length!==5||typeof r[0]!=='string'||!r[0]||!r.slice(1).every(validPrice)){invalid++;continue;}
  for(const x of r.slice(1)){
   // Numeric JSON tokens have lost trailing zeros: distinguish observed strings from numeric representation.
   const s=String(x),m=s.match(/^\d+(?:\.(\d+))?$/);
   const label=(typeof x==='string'?'STRING':'NUMBER')+':'+(m?(m[1]?.length??0):'OTHER');
   profiles[label]=(profiles[label]??0)+1;
  }
 }
 return {rows:raw.length,invalid,profiles,passed:invalid===0};
}
export function strictDecodedRows(raw){
 const check=inspectDecodedRows(raw);
 if(!check.passed)throw Error('STRICT_INVALID_DECODED_ROW');
 return raw; // No conversion, rounding, filtering or mutation.
}
const equal=(a,b)=>Math.abs(a-b)<=EPS;
const grid=(x,d)=>Math.abs(x*10**d-Math.round(x*10**d))<=1e-5;
function transform(x,d,mode){const s=10**d;return (mode==='ROUND'?Math.round(x*s+1e-8):Math.floor(x*s+1e-8))/s;}
export function precisionEvidence(a,b){
 const map=new Map(b.map(x=>[x.ts,x]));
 const hypotheses=[2,3,4].flatMap(d=>['ROUND','TRUNCATE'].flatMap(mode=>['A_TO_B','B_TO_A'].map(direction=>({digits:d,mode,direction,eligible:0,matched:0,mismatchesExplained:0,latestMatched:null}))));
 let overlap=0,exact=0,withinCent=0;
 const aLast=a.at(-1),bLast=b.at(-1);
 for(const x of a){
  const y=map.get(x.ts);if(!y)continue;
  overlap++;const same=K.every(k=>equal(x[k],y[k]));exact+=+same;
  withinCent+=+K.every(k=>Math.abs(x[k]-y[k])<=.01+EPS);
  for(const h of hypotheses){
   const [src,dst]=h.direction==='A_TO_B'?[x,y]:[y,x];
   // Only count an actual lower-precision destination grid; never infer permission to change it.
   const eligible=K.every(k=>grid(dst[k],h.digits));
   const matched=eligible&&K.every(k=>equal(transform(src[k],h.digits,h.mode),dst[k]));
   h.eligible+=+eligible;h.matched+=+matched;h.mismatchesExplained+=+(!same&&matched);
   if(x.ts===aLast.ts&&y.ts===bLast.ts)h.latestMatched=matched;
  }
 }
 return {overlap,exact,withinCent,hypotheses,diagnosticOnly:true,priceMutation:false,officialPrecisionVerified:false};
}
const safe=x=>typeof x==='string'&&/^[A-Z0-9_]{1,80}$/.test(x)?x:null;
export function transportEvidence(t){
 return {elapsedMs:Number.isFinite(t?.elapsedMs)?t.elapsedMs:null,attempts:(t?.attempts??[]).map(a=>({status:safe(a.status),error:safe(a.error),cause:safe(a.cause),httpStatus:Number.isInteger(a.httpStatus)?a.httpStatus:null,elapsedMs:Number.isFinite(a.elapsedMs)?a.elapsedMs:null}))};
}
