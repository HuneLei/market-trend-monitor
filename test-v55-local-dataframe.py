"""D tests use real pandas, but only synthetic in-memory fixtures."""
import importlib.util
from pathlib import Path
import json
import os
import subprocess
import sys
from unittest.mock import patch

def load(name,file):
    s=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file))
    m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
d=load("d","v55-local-dataframe.py")
p=load("p","v55-local-preflight.py")
frames,expected,asof=d.fixture()
counts={}
rows={}
for period,frame in frames.items():
    old=frame.copy(deep=True)
    rows[period]=d.synthetic_snapshot(frame,period,expected[period],asof)
    assert old.equals(frame)
    counts[period]=len(rows[period])
for period in (15,60):
    d.bc.aggregation(rows[period],rows[1],expected[1],.01)
# Snapshot detached from updates; upstream is unchanged by adapter.
prior=rows[15][-1]["close"]
frames[15].loc[frames[15].index[-2],"close"]=100.01
assert rows[15][-1]["close"]==prior
frames,expected,asof=d.fixture()
f=frames[15]
def reject(frame):
    try: d.synthetic_snapshot(frame,15,expected[15],asof)
    except d.bc.Rejected: return
    raise AssertionError("NEGATIVE_ACCEPTED")
cases=[
 f.drop(columns=["symbol"]),f.assign(symbol="SHFE.ru2705"),
 f.assign(datetime=f.datetime.astype(float)),f.assign(datetime=f.datetime.astype(str)),
 f.assign(datetime=f.datetime+1),f.assign(id=f.id+0.5),
 f.assign(duration=3600),f.assign(high=float("nan")),f.assign(low=101.),
 f.assign(open=100.001),f.iloc[::-1],f.drop(index=f.index[5]),
 f.iloc[-399:],f.assign(datetime=0),f.assign(open1=100.),
 f.rename(columns={"close":"open"}),f.iloc[:-1],
]
for case in cases: reject(case)
for environment in ({},{"GITHUB_ACTIONS":"false"},{"CI":""},{"CODESPACES":"true"},
                    {"AUTHORIZED":"true","REAL_SHADOW_ENABLED":"true"}):
    with patch.dict(os.environ,environment,clear=True):
        report=p.preflight()
        assert report["status"]=="BLOCKED" and report["marketRequests"]==0
        assert not any(report[k] for k in report if k.endswith("Enabled") or k.endswith("Export"))
        assert not report["eligibleForPromotion"]
        assert report["environment"]==("CLOUD_MARKER_PRESENT" if set(environment)&set(p.CLOUD_MARKERS) else "LOCALITY_UNVERIFIED")
proc=subprocess.run([sys.executable,str(Path(__file__).with_name("v55-local-preflight.py")),"--preflight"],capture_output=True,text=True)
assert proc.returncode==2 and json.loads(proc.stdout)["status"]=="BLOCKED" and not proc.stderr
proc=subprocess.run([sys.executable,str(Path(__file__).with_name("v55-local-preflight.py")),"--preflight","--live"],capture_output=True,text=True)
assert proc.returncode==2 and not proc.stdout
print(json.dumps(dict(status="D_OFFLINE_DATAFRAME_PASS",counts=counts,negative=len(cases),aggregation=2,
                      snapshotIsolation=True,preflightCases=5,cliCases=2,marketRequests=0,realShadowEnabled=False)))
