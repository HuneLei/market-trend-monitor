import importlib.util
from pathlib import Path
import json
import threading
s=importlib.util.spec_from_file_location("e4",Path(__file__).with_name("v55-local-e4.py"))
m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
M=m.MIN
def check(l,minute,periods,expected):
    l.advance(l.day+minute*M,periods)
    got=l.inspect()
    assert got==expected,(minute,got,expected)
l=m.Lab()
# At 09:02 the 09:00 minute is closed; previous session 60M is more than
# 180 minutes old, and the original aggregation cannot establish it as fresh.
# Start at 10:02 for a valid baseline.
l.advance(l.day+62*M,m.P)
assert l.inspect()=="BASELINE"
old={p:l.frames[p].iloc[0].id for p in m.P}
check(l,63,(1,),"NO_NEW_15M")
assert l.frames[1].iloc[0].id>old[1] and len(l.frames[1])==8000
check(l,75,(1,15),"NO_NEW_15M")
check(l,77,(1,),"NEW_15M")
assert l.frames[15].iloc[0].id>old[15] and l.frames[60].iloc[0].id==old[60]
check(l,78,(1,),"NO_NEW_15M")
check(l,92,(1,15),"NEW_15M")
check(l,107,(1,15),"NEW_15M")
check(l,122,m.P,"NEW_15M")
assert l.frames[60].iloc[0].id>old[60]
assert all(len(l.frames[p])==m.CAP[p] for p in m.P)
def baseline():
    l=m.Lab();l.advance(l.day+62*M,m.P);assert l.inspect()=="BASELINE";return l
l=baseline()
l.advance(l.day+77*M,(1,))
assert l.inspect()=="DATA_PENDING"
l.advance(l.day+77*M,(15,))
assert l.inspect()=="NEW_15M"
l=baseline()
# edit a closed historical row outside the overlapping minute aggregation.
l.frames[15].loc[0,"close"]=100.01
assert l.inspect()=="CLOSED_REVISION_OR_ID_RESET"
l=baseline()
l.frames[60]["id"]+=5000
assert l.inspect()=="CLOSED_REVISION_OR_ID_RESET"
l=baseline()
def mutate(): l.frames[15].loc[0,"close"]=100.01
assert l.inspect(mutate)=="CAPTURE_CONFLICT"
l=baseline()
def during(): l.advance(l.day+63*M,(1,))
assert l.inspect(during)=="CAPTURE_CONFLICT"
l=baseline()
l.disconnect()
assert l.inspect()=="DISCONNECTED" and l.previous is None
l.connected=True
assert l.inspect()=="DISCONNECTED"
l=baseline();l.mapping="SIM.B0002"
assert l.inspect()=="CONTRACT_CHANGED"
l.mapping=m.bc.CODE
assert l.inspect()=="CONTRACT_CHANGED"
l=baseline()
res=[]
t=threading.Thread(target=lambda:res.append(l.inspect()));t.start();t.join()
assert res==["OWNER_CONFLICT"]
l=baseline();l.events=m.MAX_EVENTS
try: l.advance(l.clock,(1,))
except m.Blocked as exc: assert str(exc)=="EVENT_LIMIT"
else: raise AssertionError("LIMIT")
for delta,ok in [(180,True),(181,False)]:
    try: m.align({"endTs":1000*M},[{"endTs":(1000-delta)*M}]);assert ok
    except m.Blocked: assert not ok
try: m.align({"endTs":1000*M},[{"endTs":1001*M}])
except m.Blocked: pass
else: raise AssertionError("FUTURE")
out=m.open_real_sdk(authorized=True)
assert out["status"]=="BLOCKED" and out["marketRequests"]==0 and not any(out[k] for k in m.e.FLAGS)
print(json.dumps(dict(status="E4_OFFLINE_PASS",asyncSequence=True,rollingPeriods=3,
    delayedSuccessor=True,closedRevision=True,idReset=True,captureConflictCases=2,
    disconnectLatch=True,rollLatch=True,ownerConflict=True,eventLimit=True,
    alignmentCases=3,realLock=True,marketRequests=0,realShadowEnabled=False)))
