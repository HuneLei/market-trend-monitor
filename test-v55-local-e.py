import copy
import importlib.util
import json
import os
import subprocess
import sys
from pathlib import Path
from unittest.mock import patch
def load(name,file):
    s=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file))
    m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
e=load("e","v55-local-e.py")
s=load("s","v55-local-e-snapshot.py")
api=s.SyntheticReadOnly()
a=s.capture(api)
api.wait_update()
b=s.capture(api)
assert s.compare(a,b) and api.requests==[1,15,60]*2
assert a==b
neg=0
def reject(fn):
    global neg
    try: fn()
    except (s.Rejected,s.d.bc.Rejected): neg+=1;return
    raise AssertionError("NEGATIVE_ACCEPTED")
for args in [("SHFE.ru2705",60,8000),(s.d.bc.CODE,300,8000),(s.d.bc.CODE,60,10000),(s.d.bc.CODE,3600,8000)]:
    reject(lambda:api.get_kline_serial(*args))
reject(lambda:s.capture(object()))
changed=copy.deepcopy(b);changed[15][-1]["close"]+=.01
reject(lambda:s.compare(a,changed))
changed=copy.deepcopy(b);changed[60]=changed[60][-399:]
reject(lambda:s.compare(a,changed))
# Simulate a generation change during capture, even if values appear valid.
original=api.get_kline_serial
def interrupted(*args):
    f=original(*args);api.generation+=1;return f
api.get_kline_serial=interrupted
reject(lambda:s.capture(api))
# Strict output schema rejects raw fields and secret-like arbitrary values.
v=e.report()
assert json.loads(e.safe_output(v))==v
bad=[]
for k in ("rows","password","symbol","tradePlan","price","token"):
    bad.append({**v,k:"SENSITIVE_SENTINEL"})
bad.extend([{**v,"reason":"SENSITIVE_SENTINEL"},{**v,"marketRequests":True},
            {**v,"realShadowEnabled":True},{**v,"evidence":{**v["evidence"],"ACCOUNT_ENTITLEMENT":"APPROVED"}},
            {**v,"environment":{**v["environment"],"path":"SENSITIVE_SENTINEL"}},
            {**v,"environment":{**v["environment"],"localityVerified":True}}])
for x in bad:
    out=e.safe_output(x);assert json.loads(out)["reason"]=="INVALID_OUTPUT" and "SENSITIVE_SENTINEL" not in out
for env in ({},{"CI":""},{"GITHUB_ACTIONS":"false"},{"AUTHORIZED":"true","REAL_SHADOW_ENABLED":"true"}):
    with patch.dict(os.environ,env,clear=True):
        assert all(x=="UNVERIFIED" for x in e.evidence_check({"approved":True}).values())
        v=e.open_real_sdk(auth=True,provider=lambda: (_ for _ in ()).throw(AssertionError("CALLED")))
        assert v["marketRequests"]==0 and not any(v[k] for k in e.FLAGS)
        assert v["environment"]["cloudMarker"]==bool(set(env)&set(e.CLOUD))
p=subprocess.run([sys.executable,"-B",str(Path(__file__).with_name("v55-local-e.py")),"--preflight"],capture_output=True,text=True)
assert p.returncode==2 and json.loads(p.stdout)["status"]=="BLOCKED" and not p.stderr
print(json.dumps(dict(status="E_OFFLINE_PASS",snapshotPeriods=3,syntheticRequests=6,
                      updateChecks=1,negative=neg,outputNegative=len(bad),preflightCases=4,
                      cliCases=1,marketRequests=0,realShadowEnabled=False)))
