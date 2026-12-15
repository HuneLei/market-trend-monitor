"""Fixed synthetic SDK-shaped update harness; no external provider injection.
Tests the read-only request contract and stable closed-prefix comparison.
"""
import importlib.util
from pathlib import Path
import pandas as pd

s=importlib.util.spec_from_file_location("d",Path(__file__).with_name("v55-local-dataframe.py"))
d=importlib.util.module_from_spec(s);s.loader.exec_module(d)
PERIODS=(1,15,60)
class Rejected(Exception): pass
def require(ok,reason):
    if not ok: raise Rejected(reason)

class SyntheticReadOnly:
    def __init__(self):
        self.frames,self.expected,self.asof=d.fixture()
        self.requests=[]
        self.generation=0
    def get_kline_serial(self,symbol,duration_seconds,data_length):
        p=duration_seconds//60
        require(symbol==d.bc.CODE and p in PERIODS and duration_seconds==p*60
                and data_length==d.bc.LIMITS[p],"REQUEST_SCOPE")
        self.requests.append(p)
        return self.frames[p]
    def wait_update(self):
        # Simulate only an open terminal bar update; no network.
        for f in self.frames.values():
            f.loc[f.index[-1],"close"]=100.01
        self.generation+=1
        return True

def capture(api):
    require(type(api) is SyntheticReadOnly,"EXTERNAL_PROVIDER_DISABLED")
    g=api.generation
    frames={p:api.get_kline_serial(d.bc.CODE,p*60,d.bc.LIMITS[p]).copy(deep=True) for p in PERIODS}
    require(g==api.generation,"UPDATE_DURING_CAPTURE")
    rows={p:d.synthetic_snapshot(frames[p],p,api.expected[p],api.asof) for p in PERIODS}
    for p in (15,60): d.bc.aggregation(rows[p],rows[1],api.expected[1],.01)
    return rows

def compare(before,after):
    # Stable closed overlap only; never compare or emit unfinished candles.
    for p in PERIODS:
        a={r["startTs"]:r for r in before[p]}
        b={r["startTs"]:r for r in after[p]}
        common=set(a)&set(b)
        require(len(common)>=(400 if p!=1 else 600),"OVERLAP")
        require(all(a[k]==b[k] for k in common),"CLOSED_REVISION")
        require(max(b)>=max(a),"CLOCK_REGRESSION")
    return True
