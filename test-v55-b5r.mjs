import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {fixture} from './v55-b5r-fixture.mjs';
import {prepareSynthetic,metadata,cutoff} from './v55-b5r-native.mjs';
import {journal,genesis} from './v55-b5r-journal.mjs';
import {mapTrace,validateDerived,report} from './v55-b5r-output.mjs';
import {hash,age,ns,visible,LOCK,realEntry} from './v55-b5r-contract.mjs';
import {compile} from './v55-b5r-calendar.mjs';
import {recordSynthetic} from './v55-b5r-session.mjs';
const f=fixture(),prep=x=>prepareSynthetic(x,f.pin,f.calendar),base=prep(f.baseline),next=prep(f.next),a=metadata(base,null),b=metadata(next,a);
const tmp=mkdtempSync(join(tmpdir(),'b5r-')),key=randomBytes(32);let negative=0;
const deny=fn=>{assert.throws(fn);negative++};
try{
 const path=join(tmp,'journal');let j=journal(path,key),r=j.transition(genesis,()=>a);assert.equal(r.sealed,false);const h1=r.head,old=readFileSync(path);j.close();
 j=journal(path,key);assert.equal(j.read(h1).state.batch,1);r=j.transition(h1,old=>metadata(next,old));assert.equal(r.sealed,false);const h2=r.head,now=readFileSync(path);
 const stats=cutoff(next,r.state);for(const p of [15,60])validateDerived(mapTrace(stats[p].trace));
 assert.equal(report({status:'B5R_PREPARATION_PASS',cutoffs:1,gates:2,mapped:2,...LOCK}).status,'B5R_PREPARATION_PASS');
 deny(()=>cutoff(base,a));deny(()=>j.read(h1));
 writeFileSync(path,old);deny(()=>j.read(h2));writeFileSync(path,now);
 deny(()=>journal(path,randomBytes(32)).read(h2));
 writeFileSync(path,Buffer.concat([now,Buffer.from('partial')]));deny(()=>j.read(h2));writeFileSync(path,now);
 writeFileSync(path+'.lock','held');deny(()=>j.read(h2));rmSync(path+'.lock');
 r=j.transition(h2,old=>metadata(next,old));assert.equal(r.sealed,true);negative++;deny(()=>j.transition(r.head,()=>b));j.close();
 const p2=join(tmp,'revision'),k=journal(p2,key);let q=k.transition(genesis,()=>a);const revised=structuredClone(next);revised.rows[15][5].high+=1;q=k.transition(q.head,old=>metadata(revised,old));assert.equal(q.sealed,true);negative++;k.close();
 const p3=join(tmp,'disconnect'),d=journal(p3,key);let e=d.transition(genesis,()=>a);e=d.seal(e.head);deny(()=>d.transition(e.head,()=>b));d.close();
 for(const mutate of [x=>x.source.contract='DCE.eg2701',x=>x.source.sdkDigest='c'.repeat(64),x=>x.source.calendarDigest='c'.repeat(64),x=>x.after++,x=>x.quote=x.observed+1,x=>x.quote=x.observed-10001,x=>x.frames[15][1].id++,x=>x.frames[60].pop(),x=>x.frames[1][0].ns='123']){const z=structuredClone(f.next);mutate(z);deny(()=>prep(z))}
 for(const mutate of [x=>x.witness[15].count--,x=>x.secondary[60].observedAt=x.observed+1,x=>x.secondary[15].close+=1]){const z=structuredClone(next);mutate(z);deny(()=>cutoff(z,b))}
 deny(()=>metadata({...next,batch:4},a));deny(()=>metadata({...next,observed:a.observed},a));
 deny(()=>age(10001,0));age(10000,0);age(0,0);deny(()=>visible(100000,100000,100000,189999));assert.equal(visible(100000,100000,100000,190000),190000);assert.equal(visible(100000,100000,200000,200000),200000);deny(()=>visible(100000,100000,200000,199999));
 deny(()=>ns('946684800000000001'));
 const c=structuredClone(f.calendar);c.days[1].state='NO_NIGHT';deny(()=>compile(c,hash(c)));deny(()=>compile(f.calendar,'c'.repeat(64)));
 // A new batch containing the same closed 15M bar is NOT a new research cutoff.
 const p4=join(tmp,'cutoff'),cutJournal=journal(p4,key);let h=recordSynthetic(cutJournal,genesis,f.baseline,f.pin,f.calendar);assert.equal(h.report,null);
 h=recordSynthetic(cutJournal,h.head,f.next,f.pin,f.calendar);assert.equal(h.sealed,false);assert.equal(h.report.status,'B5R_PREPARATION_PASS');assert.equal(cutJournal.read(h.head).state.lastAdmitted,stats[15].trace.ts);cutJournal.close();
 const q2=journal(p4,key),again=structuredClone(f.next);again.batch=3;again.before=3;again.after=3;again.observed+=1000;again.quote+=1000;
 for(const p of [1,15,60]){for(const row of again.frames[p])row.batch=3;again.witness[p].batch=3;again.secondary[p].batch=3;again.secondary[p].observedAt=again.observed}
 h=recordSynthetic(q2,h.head,again,f.pin,f.calendar);assert.equal(h.sealed,true);assert.equal(h.report,null);negative++;
 deny(()=>recordSynthetic(q2,h.head,again,f.pin,f.calendar));q2.close();
 const sample={state:'STRONG_BULL',direction:1,events:[{type:'H2',status:'CONFIRMED',level:123},{type:'BEAR_WEDGE',status:'CANDIDATE'}]};
 assert.deepEqual(mapTrace(sample),{marketEnvironment:'STRONG_BULL',direction:'UP',patterns:[{type:'H2',status:'CONFIRMED'},{type:'BEAR_WEDGE',status:'CANDIDATE'}],researchScore:null,riskPassed:null});
 deny(()=>mapTrace({...sample,events:[{type:'UNKNOWN',status:'CANDIDATE'}]}));deny(()=>validateDerived({...mapTrace(sample),researchScore:80}));deny(()=>validateDerived({...mapTrace(sample),price:123}));
 assert.equal(realEntry().reason,'REAL_ENTRY_NOT_IMPLEMENTED');
 console.log(JSON.stringify({status:'B5R_OFFLINE_PASS',negative,prospectiveCutoffs:1,originalGates:2,causalAudits:2,mapped:2,persistentCheckpoint:true,duplicateCutoffSealed:true,realShadowEnabled:false}));
}finally{key.fill(0);rmSync(tmp,{recursive:true,force:true})}
