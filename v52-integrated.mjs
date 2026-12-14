// V5.2 isolated restricted report integration. No collection, raw chart or production change.
import {projectPublic,reportZh} from './v52-report.mjs';
export const COHORT=Object.freeze(['RU2705','SH2701','EG2701','AU2702','BR2702','M2705','NI2702','I2705','CF2705','SP2705','SA2705','Y2705']);
const grades=new Set(['C_TQ_PRIMARY','C_ONE_TICK_DIFFERENCE','B_CORROBORATED_PROVISIONAL']);
const states=new Set(['RANGE','TRANSITION','STRONG_BULL','STRONG_BEAR','BULL_CHANNEL','BEAR_CHANNEL','BULL_PULLBACK','BEAR_PULLBACK']);
const statuses=new Set(['PROVISIONAL','FAILED','SOURCE_CONFLICT','SUSPECT_AGGREGATION','SUSPECT_CALENDAR','SUSPECT_COMPLETENESS','STALE']);
const relations=new Set(['HH','HL','LH','LL','EH','EL','UNKNOWN']);
const flags=Object.freeze({formalSignalsEnabled:false,eligibleForPromotion:false,publicHistoryExport:false,publicChartExport:false,realChartEnabled:false,dailyEntryChanged:false,independentExchangeVerified:false,sourceAuthenticated:false,marketRequests:0});
const gate=(v,msg)=>{if(!v)throw Error(msg);};
const positive=n=>Number.isSafeInteger(n)&&n>=0;
const time=s=>{if(typeof s!=='string'||!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(s))return NaN;const t=Date.parse(s.replace(' ','T')+'+08:00');return Number.isFinite(t)&&new Date(t+28800000).toISOString().slice(0,19).replace('T',' ')===s?t:NaN;};
const agg=a=>a?.latest==='MATCH'&&positive(a.comparable)&&a.comparable>=10&&a.matched===a.comparable;
const blockContext=()=>({status:'BLOCKED',reason:'必要周期或证据未通过受限接口'});
const strictAdvanced=(a,b)=>a?.shadowStatus==='OK'&&a.causality?.passed===true&&a.causality.prefixPass===true&&a.causality.chronological===true&&a.causality.duplicateConfirmations===0&&positive(a.causality.comparedSnapshots)&&a.causality.comparedSnapshots>0&&positive(a.causality.fullSnapshots)&&a.causality.fullSnapshots===b.candleCount-99&&a.causality.comparedSnapshots<=a.causality.fullSnapshots&&a.evidence?.primary==='TQSDK'&&a.evidence.grade===b.grade&&a.evidence.missingCount===0&&agg(a.evidence.aggregation)&&a.evidence.aggregation.mismatch===0&&a.evidence.aggregation.incomplete===0&&a.evidence.aggregation.comparable===b.aggregation?.comparable&&a.baseline.count===b.candleCount&&a.baseline.lastTime===b.lastTime&&a.advanced?.historyCount===b.candleCount&&a.advanced.snapshotCount===a.causality.fullSnapshots&&states.has(a.advanced.state)&&[-1,0,1].includes(a.advanced.direction);
export function integrate(input,{mode='HYBRID'}={}){
 gate(['HYBRID','V41_ONLY'].includes(mode),'MODE_GATE');
 gate(input&&['5.1-hybrid-research','4.1-research-safe'].includes(input.version)&&input.baselineVersion==='4.1'&&input.provider==='TQSDK'&&input.query?.backtest===false&&input.query?.profile==='QUICK'&&input.release?.release==='RESEARCH_ONLY'&&input.release.formalSignalsEnabled===false&&input.formalSignalsEnabled===false&&input.eligibleForPromotion===false,'VERSION_OR_RELEASE_GATE');
 const symbol=input.query.symbol,ps=input.query.periods,h=input.hybrid,i=input.integration,generated=Date.parse(input.generatedAt);
 gate(COHORT.includes(symbol)&&Array.isArray(ps)&&ps.length>0&&new Set(ps).size===ps.length&&ps.every(p=>[5,15,30,60].includes(p))&&Array.isArray(input.results)&&input.results.length===ps.length&&Number.isFinite(generated),'IDENTITY_OR_SNAPSHOT_GATE');
 gate(i?.sameSnapshot===true&&i.collectorInvocations===1&&i.publicHistoryExport===false&&i.publicChartExport===false&&i.formalSignalsEnabled===false&&['HYBRID','V41_ONLY'].includes(i.requestedMode),'INTEGRATION_GATE');
 if(input.version==='5.1-hybrid-research'){
  gate(i.requestedMode==='HYBRID'&&i.status==='RESEARCH_ONLY'&&h?.version==='V5.1-wide-shadow'&&h.symbol===symbol&&h.formalSignalsEnabled===false&&h.eligibleForPromotion===false&&h.chartPolicy?.publicExport===false&&h.chartPolicy.status==='DISABLED_PUBLIC_EXPORT'&&Array.isArray(h.periods)&&h.periods.length===ps.length,'HYBRID_GATE');
  gate(ps.every(p=>h.periods.filter(a=>a.period===p).length===1),'HYBRID_IDENTITY_GATE');
  for(const k of ['allPeriods','standard15M60M']){const c=h.contextComparisons?.[k];if(c){gate(c.formalSignalsEnabled===false,'CONTEXT_GATE');if(c.score)gate(c.score.formalSignalsEnabled===false&&c.score.scoreIsProbability===false,'SCORE_GATE');if(c.riskScenarios)gate(Array.isArray(c.riskScenarios)&&c.riskScenarios.every(x=>x.formalSignalsEnabled===false),'RISK_GATE');}}
 }else gate(h==null&&['FALLBACK_V41_SAME_SNAPSHOT','DISABLED_BY_ROLLBACK','UNAVAILABLE'].includes(i.status),'FALLBACK_GATE');
 const reasons=new Map(),safeResults=[],safePeriods=[];
 for(const p of ps){
  const matches=input.results.filter(b=>b.period===p&&b.symbol===symbol);gate(matches.length===1,'PERIOD_IDENTITY_GATE');
  const b=matches[0],a=h?.periods.find(a=>a.period===p);
  gate(b.formalSignalsEnabled===false&&b.productionEligible===false&&statuses.has(b.status),'PERIOD_FLAG_GATE');
  if(a)gate(a.formalSignalsEnabled===false&&a.baseline?.status===b.status&&a.baseline?.grade===b.grade,'ADVANCED_IDENTITY_GATE');
  let why=null;
  if(symbol==='I2705')why='I2705_EXISTING_HOLD';
  else if(symbol==='CF2705'&&p===60)why='CF2705_CANDIDATE_NOT_AUTHORIZED_IN_PREVIEW';
  else if(b.status!=='PROVISIONAL')why='ORIGINAL_DATA_BLOCKED';
  else if(!grades.has(b.grade)||!positive(b.candleCount)||b.candleCount<400||!agg(b.aggregation)||!Number.isFinite(time(b.lastTime))||time(b.lastTime)+90000>generated||!states.has(b.marketState?.state)||![-1,0,1].includes(b.direction))why='STRICT_BASE_EVIDENCE_GATE';
  else if(a&&!strictAdvanced(a,b))why='ADVANCED_EVIDENCE_GATE';
  if(why){
   reasons.set(p,why);
   const blocked={symbol,period:p,status:'FAILED',grade:'D_PRIMARY_FAILED',formalSignalsEnabled:false,productionEligible:false};
   safeResults.push(blocked);if(a)safePeriods.push({period:p,baseline:{status:blocked.status,grade:blocked.grade},shadowStatus:'BLOCKED',formalSignalsEnabled:false});
  }else{safeResults.push(b);if(a)safePeriods.push(a);}
 }
 // Reuse the frozen public projection; never change the source report or rerun its engine.
 const baselineView=mode==='V41_ONLY'||!h;
 const sanitized={...input,results:safeResults,version:baselineView?'4.1-research-safe':input.version,integration:{...i,status:baselineView&&h?'DISABLED_BY_ROLLBACK':i.status},hybrid:baselineView?null:{...h,periods:safePeriods}};
 const m=projectPublic(sanitized);
 for(const p of m.periods){
  if(reasons.has(p.period)){p.reason=reasons.get(p.period);continue;}
  const b=safeResults.find(x=>x.period===p.period);
  p.structure={high:relations.has(b.structure?.high)?b.structure.high:'UNKNOWN',low:relations.has(b.structure?.low)?b.structure.low:'UNKNOWN'};
 }
 // Context from the old engine is historical only. Local display policy cannot release risk.
 for(const k of ['all','standard']){
  const req=k==='standard'?[15,60]:ps;
  if(req.length<2||req.some(p=>!m.periods.find(x=>x.period===p)?.advancedAvailable))m.contexts[k]=blockContext();
  else if(m.contexts[k].status==='RESEARCH_ONLY')m.contexts[k].risk='封锁';
 }
 const markdown=reportZh(m)+'\n\n## 受限集成说明\n历史报告生成时间（UTC）：'+new Date(generated).toISOString()+'；导入来源未独立认证，不是实时行情。'+(baselineView?'仅基础视图，不重新采集或运行算法。':'高级研究为既有报告结果。')+'\n'+m.periods.map(p=>p.baseAvailable?p.period+'M 结构 '+p.structure.high+'/'+p.structure.low:p.period+'M 受限原因 '+p.reason).join('\n')+'\n合成图表与本合约真实行情无关；真实图表未授权；风险一律封锁。';
 return {version:'V5.2-restricted-preview',originalVersion:input.version,view:baselineView?'V41_ONLY':'HYBRID',generatedAt:new Date(generated).toISOString(),historicalOnly:true,model:m,markdown,...flags};
}
export function createSession(){
 let state=null,generation=0;
 return {begin(){state=null;return ++generation;},clear(){state=null;generation++;},finish(token,data,mode){if(token!==generation)return null;try{state=integrate(data,{mode});return structuredClone(state);}catch(e){state=null;throw e;}},current(){return state?structuredClone(state):null;},stats(){return {...flags};}};
}
