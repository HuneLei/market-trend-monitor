import assert from 'node:assert/strict';
import {PatternMachine} from './price-action-v43.mjs';
const bull={atr14:2,structureBias:1,structureConfidence:90,state:'BULL_CHANNEL'};
const bear={atr14:2,structureBias:-1,structureConfidence:90,state:'BEAR_CHANNEL'};
const neutral={atr14:2,structureBias:0,structureConfidence:0,state:'RANGE'};
const bar=(a,i)=>({open:a[0],high:a[1],low:a[2],close:a[3],ts:(i+1)*60000});
const mirror=a=>[200-a[0],200-a[2],200-a[1],200-a[3]];
function replay(bars,ctx=neutral){const m=new PatternMachine({tick:.01});return bars.flatMap((a,i)=>m.step(bar(a,i),ctx));}
const has=(e,t,s)=>e.some(x=>x.type===t&&x.status===s);
const pulls=[[100,110,99,106],[104,104,97,98],[98,106,98,105],[102,103,95,96],[96,106,96,104]];
const up=replay(pulls,bull),dn=replay(pulls.map(mirror),bear);
const flat=Array.from({length:20},()=>[101,102,100,101]);
const breakout=[...flat,[101,105,101,104],[104,104.1,101.9,103],[103,106,102.5,105.5]];
const retest=replay(breakout);
const failed=replay([...flat,[101,105,101,104],[104,104,100,101]]);
const oppositeBreak=replay(breakout.map(mirror));
const wedgePrices=[108,106,104,106,108,105,101,104,106,103,99,102,104,105,108];
const wedgeBars=wedgePrices.map(x=>[x-.1,x+.4,x-.4,x+.1]);
const wedge=replay(wedgeBars);
const tests={
 h1Candidate:has(up,'H1','CANDIDATE'),h1Confirmed:has(up,'H1','CONFIRMED'),h1Failed:has(up,'H1','INVALIDATED'),
 h2Confirmed:has(up,'H2','CONFIRMED'),l1Confirmed:has(dn,'L1','CONFIRMED'),l2Confirmed:has(dn,'L2','CONFIRMED'),
 noH2WithoutFirstFailure:!has(replay(pulls.slice(0,3),bull),'H2','CONFIRMED'),
 noPullbackInRange:!replay(pulls).some(x=>/^H[12]$/.test(x.type)),
 noUnclosedTrigger:!has(replay(pulls.slice(0,2),bull),'H1','CONFIRMED'),
 breakCandidate:has(retest,'BULL_BREAKOUT','CANDIDATE'),breakFollowThrough:has(retest,'BULL_BREAKOUT','CONFIRMED'),
 retestCandidate:has(retest,'BULL_RETEST','CANDIDATE'),retestConfirmed:has(retest,'BULL_RETEST','CONFIRMED'),
 bearishRetest:has(oppositeBreak,'BEAR_RETEST','CONFIRMED'),
 failedBreak:has(failed,'BULL_FAILED_BREAKOUT','CONFIRMED'),noRetestOnFailure:!has(failed,'BULL_RETEST','CONFIRMED'),
 wedgeCandidate:has(wedge,'BULL_WEDGE','CANDIDATE'),wedgeConfirmed:has(wedge,'BULL_WEDGE','CONFIRMED'),
 pivotDelay:wedge.filter(x=>x.pivotIndices).every(x=>x.observedIndex>=x.pivotIndices.at(-1)+2),
 prefixInvariant:JSON.stringify(retest.filter(x=>x.observedIndex<22))===JSON.stringify(replay(breakout.slice(0,22))),
 uniqueConfirmations:new Set(retest.filter(x=>x.status==='CONFIRMED').map(x=>x.id+':'+x.type)).size===retest.filter(x=>x.status==='CONFIRMED').length,
 orderedBarsRejected:(()=>{const m=new PatternMachine();m.step(bar(pulls[0],0));try{m.step(bar(pulls[1],0));return false;}catch{return true;}})()
};
console.log('V43_TESTS',JSON.stringify(tests));
assert.ok(Object.values(tests).every(Boolean),JSON.stringify(tests));
