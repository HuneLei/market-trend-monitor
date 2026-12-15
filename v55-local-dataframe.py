"""Actual pandas compatibility laboratory, fixed synthetic identity only.
No real data provider is accepted and no raw rows leave this process.
"""
import importlib.util
from pathlib import Path
from numbers import Integral, Real
import math
import pandas as pd

spec = importlib.util.spec_from_file_location("bc", Path(__file__).with_name("v55-local-serial.py"))
bc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bc)
COLS = ("datetime","id","symbol","duration","open","high","low","close")
OPTIONAL = ("volume","open_oi","close_oi")
def require(ok, reason):
    if not ok:
        raise bc.Rejected(reason)

def exact_small(v):
    # Some SDK frames store sequence ids as float64; only exact safe integers.
    require(not isinstance(v,bool) and isinstance(v,Real) and
            math.isfinite(v) and abs(v) < 2**53 and int(v)==v, "INTEGER_FIELD")
    return int(v)

def synthetic_snapshot(frame, period, expected, asof):
    require(type(frame) is pd.DataFrame and frame.columns.is_unique, "FRAME_SCHEMA")
    require(set(COLS)<=set(frame.columns)<=set(COLS+OPTIONAL), "FRAME_SCHEMA")
    require(period in bc.LIMITS and 0<len(frame)<=bc.LIMITS[period], "WINDOW_SIZE")
    require(pd.api.types.is_integer_dtype(frame["datetime"].dtype), "TIME_PRECISION")
    copy = frame.loc[:,list(COLS)].copy(deep=True)
    rows = []
    for row in copy.itertuples(index=False):
        require(isinstance(row.datetime,Integral) and not isinstance(row.datetime,bool),
                "TIME_PRECISION")
        rows.append(dict(datetime=int(row.datetime),id=exact_small(row.id),
                         duration=exact_small(row.duration),symbol=row.symbol,
                         **{k:getattr(row,k) for k in bc.FIELDS}))
    # B/C checks synthetic symbol, date, tick, coverage, successor and warmup.
    return bc.normalize(bc.MockFrame(rows),period,expected,asof,.01)

def fixture():
    # Fixed year-2000 artificial sessions; not real market data.
    start=bc.START+9*60*bc.MIN
    sessions=[[start+i*86400000,start+i*86400000+240*bc.MIN] for i in range(102)]
    expected={p:bc.slots(sessions,p) for p in bc.LIMITS}
    asof=sessions[-1][0]+181*bc.MIN+90000
    frames={}
    for p,n in bc.LIMITS.items():
        times=[t for t in expected[p] if t<=asof][-n:]
        frames[p]=pd.DataFrame([dict(datetime=t*1000000,id=float(i),symbol=bc.CODE,
                    duration=float(p*60),open=100.,high=100.01,low=99.99,close=100.,
                    volume=1,open_oi=1,close_oi=1) for i,t in enumerate(times)])
    return frames,expected,asof
