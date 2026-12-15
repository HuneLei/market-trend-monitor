import importlib.util
from pathlib import Path
import json
from unittest.mock import patch
import os
s=importlib.util.spec_from_file_location("e3",Path(__file__).with_name("v55-local-e3-session.py"))
m=importlib.util.module_from_spec(s);s.loader.exec_module(m)

cases={"normal":("SYNTHETIC_PASS","CLOSED_PREFIX_STABLE"),
       "timeout":("BLOCKED","UPDATE_TIMEOUT"),
       "intrabar":("BLOCKED","NO_NEW_CLOSED_BAR"),
       "roll":("BLOCKED","CHANGE_MISMATCH"),
       "missing":("BLOCKED","CONTRACT_MAPPING"),
       "unmapped":("BLOCKED","CONTRACT_MAPPING"),
       "expired":("BLOCKED","CONTRACT_METADATA"),
       "error":("BLOCKED","SESSION_ERROR"),
       "close_error":("BLOCKED","CLOSE_FAILED")}
for mode,expected in cases.items():
    api=m.SyntheticSession(mode)
    refs=dict(api.frames)
    out=m.run_candidate(api)
    assert (out["status"],out["reason"])==expected,(mode,out)
    assert api.closed and api.close_calls==1
    assert out["marketRequests"]==0 and not out["realShadowEnabled"]
    assert set(out)=={"status","reason","marketRequests","realShadowEnabled"}
    assert all(api.frames[p] is refs[p] for p in m.PERIODS)
    assert api.updates<=1
    if mode in ("normal","timeout","intrabar","roll","error","close_error"):
        assert api.requests==[1,15,60]
api=m.SyntheticSession()
assert m.run_candidate(api,m.CODE)["status"]=="SYNTHETIC_PASS"
api=m.SyntheticSession()
assert m.run_candidate(api,"SHFE.ru2705")["reason"]=="SYMBOL_SCOPE" and api.close_calls==1
# Real provider rejection before any method invocation.
class External:
    def __getattr__(self,k): raise AssertionError("EXTERNAL_TOUCHED")
try: m.run_candidate(External())
except m.Blocked: pass
else: raise AssertionError("EXTERNAL_ACCEPTED")
with patch.dict(os.environ,{"AUTHORIZED":"true","REAL_SHADOW_ENABLED":"true"}):
    out=m.open_real_sdk(auth=True,provider=External())
    assert out["status"]=="BLOCKED" and out["marketRequests"]==0
    assert not any(out[k] for k in m.e.FLAGS)
print(json.dumps(dict(status="E3_OFFLINE_PASS",sessionCases=len(cases)+2,externalRejected=True,
                      realLock=True,marketRequests=0,realShadowEnabled=False)))
