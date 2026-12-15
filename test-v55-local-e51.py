import importlib.util
from pathlib import Path
import json
s=importlib.util.spec_from_file_location("e51",Path(__file__).with_name("v55-local-e51.py"))
m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
M=m.MIN;P=m.P
def baseline():
    l=m.FixtureLab();s=m.Session(l);assert s.advance(l.day+62*M,P)=="BASELINE";return s,l
s,l=baseline()
try:m.Session(l)
except m.Rejected:pass
else:raise AssertionError("REUSED")
l.advance(l.day+63*M,(1,))
assert s.observe()=="UNOBSERVED_EVENT" and l.closed and not l.frames
try:m.Session(l)
except m.Rejected:pass
else:raise AssertionError("REUSED_TERMINATED")
s,l=baseline()
assert s.advance(l.day+77*M,(1,))=="DATA_PENDING"
for _ in range(3):assert s.advance(l.day+77*M,())=="DATA_PENDING"
assert s.advance(l.day+77*M,(15,))=="PENDING_TIMEOUT"
s,l=baseline()
# First delayed observation already beyond the due-time budget.
assert s.advance(l.day+80*M,(1,))=="PENDING_TIMEOUT"
s,l=baseline();s.deadline=0
assert s.observe()=="SESSION_DEADLINE" and l.closed
s,l=baseline();l.events=m.e4.MAX_EVENTS
assert s.observe()=="EVENT_LIMIT" and l.closed
# Artificial overnight 21:00-01:00, recess 01:00-01:15, resume until 03:15.
l=m.FixtureLab("night");s=m.Session(l)
assert s.advance(l.day+167*M,P)=="BASELINE" # 23:47
assert s.advance(l.day+182*M,P)=="NEW_15M" # midnight + 2 min
for n in (197,212,227):assert s.advance(l.day+n*M,(1,15))=="NEW_15M"
assert s.advance(l.day+242*M,P)=="DATA_PENDING" # no successor at 01:02
assert s.advance(l.day+244*M,P)=="PENDING_TIMEOUT"
assert l.closed and s.prefix is None and not any(s.ledger.values())
# Independent restart at 01:17; no retroactive trade/observation of recess.
l2=m.FixtureLab("night");s2=m.Session(l2)
assert s2.advance(l2.day+257*M,P)=="BASELINE"
assert s2.advance(l2.day+272*M,(1,15))=="NEW_15M"
# Terminal at 03:15 cannot be synthesized; last allowed event at 03:14.
assert m.e4.open_real_sdk(authorized=True)["marketRequests"]==0
print(json.dumps(dict(status="E51_STATE_PASS",ownership=True,unobservedEvent=True,
 pendingCompletionLimit=True,dueTimeLimit=True,monotonicDeadline=True,eventLimit=True,
 midnight=True,recessPending=True,recessTimeout=True,resumeNewBaseline=True,
 marketRequests=0,realShadowEnabled=False)))
