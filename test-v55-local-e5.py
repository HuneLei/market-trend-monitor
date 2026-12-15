import importlib.util
from pathlib import Path
import json
s=importlib.util.spec_from_file_location("e5",Path(__file__).with_name("v55-local-e5.py"))
m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
M=m.MIN
P=m.P
def baseline():
    s=m.Session();assert s.advance(s.lab.day+62*M,P)=="BASELINE";return s
for sec,want in [(89,"NO_NEW_15M"),(90,"NEW_15M"),(91,"NEW_15M")]:
    s=baseline();assert s.advance(s.lab.day+75*M+sec*1000,(1,15))==want
    assert s.observe()=="NO_NEW_15M"
s=baseline()
assert s.advance(s.lab.day+77*M,(1,))=="DATA_PENDING"
assert s.advance(s.lab.day+77*M,(15,))=="NEW_15M"
s=baseline()
assert s.advance(s.lab.day+77*M,(1,))=="DATA_PENDING"
# Newly closed minute (not present at baseline) is immutable even during pending.
f=s.lab.frames[1]
# Select by independently verified close evidence, not positional guess.
target=s.lab.day+74*M
assert s.lab.expected[1][target]+90000<=s.lab.clock
assert target in s.ledger[1]
idx=f.index[f.datetime==target*1000000]
assert len(idx)==1
f.loc[idx,"close"]=100.01
got=s.observe()
assert got=="CLOSED_REVISION",got
# A still-unconfirmed minute may change without being treated as a closed revision.
s=baseline()
assert s.advance(s.lab.day+77*M,(1,))=="DATA_PENDING"
target=s.lab.day+75*M
assert s.lab.expected[1][target]+90000>s.lab.clock and target not in s.ledger[1]
f=s.lab.frames[1];f.loc[f.datetime==target*1000000,"close"]=100.01
assert s.observe()=="DATA_PENDING"
s=baseline()
assert s.advance(s.lab.day+77*M,(1,))=="DATA_PENDING"
assert s.advance(s.lab.day+80*M,(1,))=="PENDING_TIMEOUT"
s=baseline()
assert s.advance(s.lab.day+92*M,(1,15))=="EVENT_GAP"
assert s.observe()=="EVENT_GAP" and s.prefix is None
s=baseline()
s.lab.events=m.e4.MAX_EVENTS
assert s.observe()=="EVENT_LIMIT" and s.prefix is None
s=baseline();s.lab.disconnect()
assert s.observe()=="DATA_OR_SESSION_BLOCKED" and not any(s.ledger.values())
assert baseline().terminal is None
s=baseline();s.lab.mapping="SIM.B0002"
assert s.observe()=="DATA_OR_SESSION_BLOCKED" and not any(s.ledger.values())
s=baseline()
# Confirmed aggregate error in a new closed 15M (not in baseline ledger).
s.lab.advance(s.lab.day+77*M,(1,15))
s.lab.frames[15].loc[s.lab.frames[15].index[-2],"high"]=100.02
assert s.observe()=="AGGREGATION_MISMATCH"
# Explicit artificial recess and cross-midnight sessions; frozen slot semantics.
t=m.bc.START+9*60*M
slots=m.bc.slots([[t,t+75*M],[t+90*M,t+150*M]],60)
assert slots[t+60*M]==t+120*M and slots[t+120*M]==t+150*M
n=m.bc.START+21*60*M
slots=m.bc.slots([[n,n+240*M]],60)
assert slots[m.bc.START+24*60*M]==m.bc.START+25*60*M
# No successor at recess/terminal even after grace must not be accepted.
s=baseline();s.lab.advance(s.lab.day+77*M,(1,))
assert s.observe()=="DATA_PENDING"
out=m.e4.open_real_sdk(authorized=True)
assert out["status"]=="BLOCKED" and out["marketRequests"]==0
print(json.dumps(dict(status="E5_STATE_PASS",graceCases=3,pendingRecovery=True,
 pendingRevision=True,pendingTimeout=True,eventGap=True,eventLimit=True,
 disconnect=True,roll=True,aggregateMismatch=True,sessionSlotCases=2,
 realLock=True,marketRequests=0,realShadowEnabled=False)))
