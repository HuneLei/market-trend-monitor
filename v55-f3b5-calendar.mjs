// Explicit synthetic session calendar. Never infer an actual exchange calendar.
import {M,check,integer} from './v55-f3b5-contract.mjs';
export function calendar(sessions){
 check(Array.isArray(sessions)&&sessions.length>0,'CALENDAR');
 const maps={1:[],15:[],60:[]};
 let prev=0;
 for(const s of sessions){
  check(s&&integer(s.start)&&integer(s.end)&&s.start>=prev&&s.end>s.start&&s.start%M===0&&s.end%M===0&&s.end-s.start<=24*60*M,'CALENDAR');
  prev=s.end;
  for(const p of [1,15,60])for(let t=s.start;t<s.end;t+=p*M)maps[p].push({startTs:t,endTs:Math.min(t+p*M,s.end)});
 }
 return maps;
}
