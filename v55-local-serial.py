"""Offline SDK-shaped adapter. No TqSdk import, network, credentials, disk
storage or real provider enablement. Only an internal fixed synthetic test
transport; no authorization flag can turn this into a live collector."""
import json, sys, math
from numbers import Integral, Real
from copy import deepcopy

MIN=60000
LIMITS={1:8000,15:1024,60:1024}
CODE="SIM.A0001"
FIELDS=("open","high","low","close")
START=946684800000
END=978307200000
class Rejected(Exception): pass
def require(ok, reason):
    if not ok: raise Rejected(reason)
def integer(v): return isinstance(v,Integral) and not isinstance(v,bool)
def finite(v): return isinstance(v,Real) and not isinstance(v,bool) and math.isfinite(v)
def ns(v):
    # Never convert nanoseconds to float. JSON synthetic transport uses decimal strings.
    if isinstance(v,str):
        require(v.isascii() and v.isdecimal() and len(v)<=19,"TIME_PRECISION")
        v=int(v)
    require(integer(v) and v%1000000==0,"TIME_PRECISION")
    return int(v)//1000000

class MockFrame:
    def __init__(self, rows): self._rows=rows
    def itertuples(self,index=False):
        require(index is False,"FRAME_INTERFACE")
        from types import SimpleNamespace
        return iter(SimpleNamespace(**r) for r in self._rows)
class MockApi:
    def __init__(self,frames): self._frames=frames; self.calls=[]
    def get_kline_serial(self,symbol,duration_seconds,data_length):
        p=duration_seconds//60
        require(symbol==CODE and p in LIMITS and duration_seconds==p*60 and data_length==LIMITS[p],"REQUEST_SCOPE")
        self.calls.append((p,data_length))
        return MockFrame(self._frames[str(p)])
def slots(sessions,p):
    # Explicit independent synthetic session intervals. Match the frozen
    # collector's clock bucket origin, including short bars and recesses.
    out={}
    for start,end in sessions:
        require(integer(start) and integer(end) and START<=start<end<END and start%MIN==end%MIN==0,"SESSION_GATE")
        for k in range(start//(p*MIN)*(p*MIN),end,p*MIN):
            if max(start,k)<min(end,k+p*MIN):
                out[k]=max(out.get(k,0),min(end,k+p*MIN))
    return out
def normalize(df,p,expected,asof,tick):
    rows=[]
    for r in df.itertuples(index=False):
        t=ns(r.datetime)
        require(integer(r.id) and r.id>=0 and START<=t<END,"ROW_ID_OR_TIME")
        require(r.symbol==CODE and integer(r.duration) and r.duration==p*60,"ROW_IDENTITY")
        require(t<=asof and t in expected,"SESSION_OR_FUTURE")
        values={k:getattr(r,k) for k in FIELDS}
        require(all(finite(v) and v>0 and abs(v/tick-round(v/tick))<1e-6 for v in values.values()),"OHLC_OR_TICK")
        require(values["high"]>=max(values.values()) and values["low"]<=min(values.values()),"OHLC_ORDER")
        if rows: require(t>=rows[-1]["endTs"] and r.id==rows[-1]["id"]+1,"SEQUENCE")
        rows.append(dict(id=int(r.id),startTs=t,endTs=expected[t],ts=expected[t],**values))
    require(0<len(rows)<=LIMITS[p],"WINDOW_SIZE")
    # Conservative: successor is mandatory even if session end has elapsed.
    # No inferred last close or quote fallback; no sorting/filling missing data.
    closed=[r for i,r in enumerate(rows) if i+1<len(rows) and r["endTs"]+90000<=asof]
    want=[k for k,v in sorted(expected.items()) if k>=rows[0]["startTs"] and v+90000<=asof]
    require([r["startTs"] for r in closed]==want,"CLOSED_COVERAGE_OR_TERMINAL_BAR")
    require(len(closed)>=(400 if p!=1 else 600),"WARMUP")
    return closed
def aggregation(native,minute,expected_min,tick):
    lookup={r["startTs"]:r for r in minute}
    earliest=minute[0]["startTs"];latest=minute[-1]["endTs"]
    count=matched=mismatch=incomplete=0;last="OUTSIDE_COVERAGE"
    for b in native:
        if b["startTs"]<earliest or b["endTs"]>latest: continue
        times=[t for t in range(b["startTs"],b["endTs"],MIN) if t in expected_min]
        if not times or any(t not in lookup for t in times):
            incomplete+=1
            if b is native[-1]: last="INCOMPLETE"
            continue
        part=[lookup[t] for t in times]
        agg=dict(open=part[0]["open"],close=part[-1]["close"],high=max(x["high"] for x in part),low=min(x["low"] for x in part))
        same=all(abs(agg[k]-b[k])<=max(1e-8,tick*1e-6) for k in FIELDS)
        count+=1;matched+=int(same);mismatch+=int(not same)
        if b is native[-1]: last="MATCH" if same else "MISMATCH"
    require(count>=10 and count==matched and mismatch==incomplete==0 and last=="MATCH","AGGREGATION_GATE")
    return dict(comparable=count,matched=matched,mismatch=mismatch,incomplete=incomplete,latest=last)
def _adapt(f):
    require(type(f) is dict and set(f)=={"source","code","asOf","sessions","frames","tick","originalGate"} and f["source"]=="SYNTHETIC_FIXED" and f["code"]==CODE,"SYNTHETIC_SCOPE")
    require(integer(f["asOf"]) and START<=f["asOf"]<END and f["tick"]==.01,"CLOCK_SPEC")
    require(f["originalGate"]=={"15":"PROVISIONAL","60":"PROVISIONAL"},"ORIGINAL_GATE")
    sessions=f["sessions"]
    require(isinstance(sessions,list) and len(sessions)<=400 and all(isinstance(s,list) and len(s)==2 for s in sessions),"SESSION_GATE")
    require(all(a[1]<=b[0] for a,b in zip(sessions,sessions[1:])),"SESSION_ORDER")
    require(set(f["frames"])=={"1","15","60"},"PERIOD_SCOPE")
    api=MockApi(f["frames"]); rows={}
    expected={p:slots(sessions,p) for p in LIMITS}
    # Mock frames are immutable snapshot copies; no SDK wait_update or real
    # provider handle is accepted by this entrypoint.
    for p,n in LIMITS.items():
        rows[p]=normalize(api.get_kline_serial(CODE,p*60,data_length=n),p,expected[p],f["asOf"],f["tick"])
    ag={p:aggregation(rows[p],rows[1],expected[1],f["tick"]) for p in (15,60)}
    return {"periods":{p:rows[p] for p in (15,60)},"aggregation":ag,"mockRequests":len(api.calls),"minuteCount":len(rows[1])}
def reject(f):
    try: _adapt(f)
    except Rejected as e: return str(e)
    except (KeyError,TypeError,ValueError,AttributeError,OverflowError): return "MALFORMED_INPUT"
    raise AssertionError("UNEXPECTED_PASS")
def _test(f):
    r=_adapt(f)
    mutations=[
        ("provider",lambda z:z.update(source="TQSDK")),
        ("code",lambda z:z.update(code="SHFE.ru2705")),
        ("flag",lambda z:z.update(authorized=True)),
        ("tick",lambda z:z.update(tick=0)),
        ("oldHold",lambda z:z["originalGate"].update({"60":"FAILED"})),
        ("future",lambda z:z["frames"]["15"][-1].update(datetime=str((z["asOf"]+MIN)*1000000))),
        ("floatNs",lambda z:z["frames"]["15"][0].update(datetime=float(z["frames"]["15"][0]["datetime"]))),
        ("fractionNs",lambda z:z["frames"]["15"][0].update(datetime=str(int(z["frames"]["15"][0]["datetime"])+1))),
        ("duplicateId",lambda z:z["frames"]["15"][1].update(id=z["frames"]["15"][0]["id"])),
        ("duplicateTime",lambda z:z["frames"]["15"][1].update(datetime=z["frames"]["15"][0]["datetime"])),
        ("wrongSymbol",lambda z:z["frames"]["60"][0].update(symbol="SHFE.ru2705")),
        ("wrongDuration",lambda z:z["frames"]["60"][0].update(duration=900)),
        ("missingBar",lambda z:z["frames"]["15"].pop(5)),
        ("missingMinute",lambda z:z["frames"]["1"].pop(-100)),
        ("terminal",lambda z:z["frames"]["15"].pop()),
        ("shortWarmup",lambda z:z["frames"].update({"60":z["frames"]["60"][-399:]})),
        ("badOHLC",lambda z:z["frames"]["15"][0].update(high=0)),
        ("offTick",lambda z:z["frames"]["15"][0].update(high=z["frames"]["15"][0]["high"]+.001)),
        ("aggregateMismatch",lambda z:z["frames"]["15"][-2].update(high=z["frames"]["15"][-2]["high"]+.01)),
        ("calendarMissing",lambda z:z["sessions"].pop(next(i for i,(a,b) in enumerate(z["sessions"]) if a<=ns(z["frames"]["15"][-2]["datetime"])<b))),
        ("calendarOverlap",lambda z:z["sessions"].insert(1,z["sessions"][0])),
        ("unknownField",lambda z:z.update(api="real"))
    ]
    neg={}
    for name,mut in mutations:
        z=deepcopy(f);mut(z)
        try: neg[name]=reject(z)
        except AssertionError: raise Rejected("NEGATIVE_"+name)
    # Recess and shortened bucket semantics, independent of the signal fixture.
    t=START+9*60*MIN
    b=slots([[t,t+75*MIN],[t+90*MIN,t+150*MIN]],60)
    require(b[t]==t+60*MIN and b[t+60*MIN]==t+120*MIN and b[t+120*MIN]==t+150*MIN,"PARTIAL_BUCKET_TEST")
    n=START+21*60*MIN
    b=slots([[n,n+240*MIN]],60)
    require(b[START+24*60*MIN]==START+25*60*MIN,"MIDNIGHT_TEST")
    return {**r,"negative":neg,"sessionTests":2}
if __name__=="__main__":
    # Private synthetic-only IPC to the Node offline harness. No files, account
    # or real input. Output rows stay inside the test process's captured pipe.
    try:
        raw=sys.stdin.buffer.read(12*1024*1024+1)
        require(len(raw)<=12*1024*1024,"INPUT_SIZE")
        f=json.loads(raw);out=_test(f)
        sys.stdout.write(json.dumps(out,allow_nan=False,separators=(",",":")))
    except (Rejected,AssertionError,ValueError,TypeError,KeyError,AttributeError,OverflowError) as e:
        # Emit only static implementation reason codes, never payloads.
        import re
        reason=str(e) if isinstance(e,Rejected) and re.fullmatch(r"[A-Z_]+|NEGATIVE_[A-Za-z]+",str(e)) else "SYNTHETIC_ADAPTER_REJECTED"
        sys.stdout.write(json.dumps({"status":"BLOCKED","reason":reason}))
        sys.exit(2)
