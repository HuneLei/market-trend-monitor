import fs from 'node:fs';
import {analyze} from './analyze.mjs';
const p=JSON.parse(fs.readFileSync(process.env.TQ_RESULT_PATH,'utf8'));
for(const c of p.cases??[]){
 for(const r of c.periods??[]){
  if(r.status!=='OK')continue;
  const rows=r.rows; delete r.rows;
  try{
   const a=analyze(rows);
   r.analysis={trend:a.provisionalTrend,strength:a.trendStrength,ema20:a.ema20,structure:a.structure,support:a.supportCandidates,resistance:a.resistanceCandidates,lastOHLC:a.lastOHLC};
  }catch(e){r.analysisError=e.name;}
 }
}
p.formalSignalsEnabled=false;p.note='Provider start labels retained; last bar excluded; no independent validation or automatic source switch.';
console.log('TQ_PROBE_BEGIN');console.log(JSON.stringify(p,null,2));console.log('TQ_PROBE_END');
if(!p.authenticated||p.stage!=='COMPLETE'||!p.cases.some(c=>c.periods.some(r=>r.status==='OK')))process.exitCode=1;
