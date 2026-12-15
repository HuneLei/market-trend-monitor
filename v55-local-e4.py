"""Offline synthetic event-state laboratory. No SDK, network or real data input."""
import importlib.util
from pathlib import Path
import threading
import pandas as pd

def load(name,file):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
d=load("d","v55-local-dataframe.py")
e=load("e","v55-local-e.py")
bc=d.bc
P=(1,15,60)
MIN=60000
CAP={1:8000,15:1024,60:1024}
MAX_EVENTS=32
class Blocked(Exception): pass
def require(ok,reason):
    if not ok: raise Blocked(reason)

def fixture():
    # Independent artificial 4-hour daily sessions, sufficient for all full windows.
    start=bc.START+9*60*MIN
    sessions=[[start+i*86400000,start+i*86400000+240*MIN] for i in range(270)]
    expected={p:bc.slots(sessions,p) for p in P}
    day=sessions[-1][0]
    frames={}
    for p in P:
        times=list(expected[p])
        frames[p]=pd.DataFrame(dict(datetime=[t*1000000 for t in times],
            id=list(range(len(times))),symbol=bc.CODE,duration=p*60,
            open=100.,high=100.01,low=99.99,close=100.,volume=1,open_oi=1,close_oi=1))
    return frames,expected,day

def align(base,higher):
    eligible=[r for r in higher if r["endTs"]<=base["endTs"]]
    require(bool(eligible),"HIGHER_MISSING")
    h=eligible[-1]
    require(0<=base["endTs"]-h["endTs"]<=180*MIN,"HIGHER_STALE")
    return h

class Lab:
    def __init__(self):
        self.full,self.expected,self.day=fixture()
        self.owner=threading.get_ident()
        self.clock=self.day+2*MIN
        self.frames={p:self.window(p,self.clock) for p in P}
        self.mapping=bc.CODE
        self.connected=True
        self.generation=0
        self.events=0
        self.latched=None
        self.previous=None
        self.last=None
        self.capturing=False
    def window(self,p,clock):
        return self.full[p].loc[self.full[p].datetime<=clock*1000000].tail(CAP[p]).reset_index(drop=True).copy(deep=True)
    def check(self):
        require(threading.get_ident()==self.owner,"OWNER_CONFLICT")
        require(self.latched is None,self.latched)
        require(self.connected,"DISCONNECTED")
        require(self.mapping==bc.CODE,"CONTRACT_CHANGED")
    def advance(self,clock,periods):
        self.check()
        require(not self.capturing,"CAPTURE_CONFLICT")
        require(self.events<MAX_EVENTS,"EVENT_LIMIT")
        require(self.clock<=clock<=self.day+239*MIN,"CLOCK_GATE")
        require(set(periods)<=set(P),"PERIOD_SCOPE")
        self.clock=clock
        self.events+=1
        for p in periods:
            self.frames[p]=self.window(p,clock)
        self.generation+=1
    def disconnect(self):
        self.connected=False
        self.previous=None
        self.last=None
        self.latched="DISCONNECTED"
    def capture(self,hook=None):
        self.check()
        require(not self.capturing,"CAPTURE_CONFLICT")
        self.capturing=True
        try:
            g=self.generation
            clock=self.clock
            first={p:f.copy(deep=True) for p,f in self.frames.items()}
            if hook: hook()
            require(g==self.generation and clock==self.clock and self.connected and self.mapping==bc.CODE,
                    "CAPTURE_CONFLICT")
            require(all(first[p].equals(self.frames[p]) for p in P),"CAPTURE_CONFLICT")
            require(all(len(first[p])==CAP[p] for p in P),"CAPACITY_GATE")
            return first
        finally:
            self.capturing=False
    def inspect(self,hook=None):
        try:
            frames=self.capture(hook)
            # All periods must pass the frozen D/BC gates at the same observation clock.
            rows={p:d.synthetic_snapshot(frames[p],p,self.expected[p],self.clock) for p in P}
            for p in (15,60):
                bc.aggregation(rows[p],rows[1],self.expected[1],.01)
            h=align(rows[15][-1],rows[60])
            if self.previous is not None:
                for p in P:
                    a={r["startTs"]:r for r in self.previous[p]}
                    b={r["startTs"]:r for r in rows[p]}
                    overlap=set(a)&set(b)
                    require(len(overlap)>=(600 if p==1 else 400),"OVERLAP_GATE")
                    require(all(a[k]==b[k] for k in overlap),"CLOSED_REVISION_OR_ID_RESET")
                    require(max(b)>=max(a),"CLOCK_REGRESSION")
            current=rows[15][-1]["endTs"]
            # baseline does not count as a new event
            reason="BASELINE" if self.last is None else ("NEW_15M" if current>self.last else "NO_NEW_15M")
            self.previous=rows
            self.last=current
            return reason
        except bc.Rejected:
            # Delayed successor or 1M aggregation may resolve on a subsequent event.
            # Other invalid data is latched, never silently repaired.
            import sys
            why=str(sys.exc_info()[1])
            if why in ("CLOSED_COVERAGE_OR_TERMINAL_BAR","AGGREGATION_GATE"):
                return "DATA_PENDING"
            self.latched="DATA_GATE_BLOCKED"
            return self.latched
        except Blocked as ex:
            self.latched=str(ex)
            return self.latched
        except Exception:
            self.latched="INTERNAL_BLOCKED"
            return self.latched

def open_real_sdk(*args,**kwargs):
    return e.open_real_sdk()
