// V5.2 Stage3: deterministic, synthetic-only input to the frozen research engine.
// No data provider, files with market history, credentials, network or external inputs.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {causalSeries} from './price-action-v51-shadow.mjs';
const PERIODS=[5,15,30,60],N=480;
const fields=['open','high','low','close'];
export function syntheticBars(period){
 if(!PERIODS.includes(period))throw Error('INVALID_PERIOD');
 let close=100;
 return Array.from({length:N},(_,i)=>{
  const open=close,regime=Math.floor(i/80)%6,drift=[.15,.02,-.18,.23,-.04,-.13][regime],wave=Math.sin(i*.73+period*.1)*.65+Math.sin(i*.18)*.43;
  close=Math.round((open+drift+wave+(i%53===0?1.6:i%47===0?-1.5:0))*10000)/10000;
  const ts=Date.UTC(2000,0,1)+(i+1)*period*60000;
  return {id:i,ts,endTs:ts,startTs:ts-period*60000,time:new Date(ts+28800000).toISOString().slice(0,19).replace('T',' '),open,high:Math.max(open,close)+.2+(i%5)*.03,low:Math.min(open,close)-.2-(i%3)*.03,close};
 });
}
export function projectSynthetic(rows,period){
 const snapshots=causalSeries(rows,period,'SYNTHETIC',.01);
 return snapshots.map(s=>({index:s.lastOHLC.id,ema20:s.ema20,atr14:s.atr14,state:s.state,direction:s.direction,structure:{high:s.structure.high,low:s.structure.low},supports:s.supportCandidates,resistances:s.resistanceCandidates,events:s.events.map(e=>({type:e.type,status:e.status,direction:e.direction,observedIndex:e.observedIndex,observedTs:e.observedTs,originIndex:e.originIndex}))}));
}
export function generate(){
 return {version:'V5.2-stage3-synthetic-v1',source:'SYNTHETIC_ONLY',formalSignalsEnabled:false,realChartEnabled:false,publicHistoryExport:false,eligibleForPromotion:false,periods:PERIODS.map(period=>{
  const rows=syntheticBars(period),snapshots=projectSynthetic(rows,period);
  return {period,bars:rows.map(r=>({index:r.id,ts:r.ts,...Object.fromEntries(fields.map(k=>[k,r[k]]))})),snapshots};
 })};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const file=process.argv[2];if(!file||!path.isAbsolute(file)||path.basename(file)!=='v52-stage3-generated.mjs')throw Error('EXPLICIT_GENERATED_PATH_REQUIRED');
 fs.writeFileSync(file,'export const fixture='+JSON.stringify(generate())+';\n',{flag:'wx',mode:0o600});
 console.log('V52_STAGE3_GENERATED synthetic-only fixture; no market requests');
}
