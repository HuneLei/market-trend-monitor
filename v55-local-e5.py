"""Synthetic-only final integration candidate; no SDK, network, credentials or real input."""
import importlib.util
from pathlib import Path
import json
import sys
import pandas as pd

def load(name,file):
    s=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file))
    m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
e4=load("e4","v55-local-e4.py")
d=e4.d
bc=d.bc
P=e4.P
MIN=e4.MIN
class Rejected(Exception): pass
def require(ok,reason):
    if not ok: raise Rejected(reason)

class Session:
    """Owns an artificial event sequence. Pending observations retain evidence.
    A gap of multiple newly eligible 15M bars is rejected, not replayed."""
    def __init__(self,lab=None):
        require(lab is None or type(lab) is e4.Lab,"PROVIDER_SCOPE")
        self.lab=lab or e4.Lab()
        self.ledger={p:{} for p in P}
        self.last=None
        self.terminal=None
        self.pending_since=None
        self.pending_events=0
        self.last_clock=None
        self.last_event=-1
        self.prefix=None
    def stop(self,reason):
        self.terminal=reason
        self.prefix=None
        self.ledger={p:{} for p in P}
        self.last=None
        return reason
    def observe(self,hook=None):
        if self.terminal:return self.terminal
        self.prefix=None
        try:
            l=self.lab
            require(l.events<e4.MAX_EVENTS,"EVENT_LIMIT")
            require(self.last_clock is None or l.clock>=self.last_clock,"CLOCK_REGRESSION")
            frames=l.capture(hook)
            require(l.events>=self.last_event,"EVENT_REGRESSION")
            new_event=l.events!=self.last_event
            self.last_event=l.events
            self.last_clock=l.clock
            rows={}
            pending=False
            for p in P:
                f=frames[p]
                # Validate all rows via the frozen normalizer. A delayed tail can
                # be checked at an earlier cut only to retain immutable evidence,
                # never to authorize research at the current clock.
                times=[bc.ns(v) for v in f.datetime]
                require(all(t in l.expected[p] and t<=l.clock for t in times),"TIME_GATE")
                require(times==sorted(set(times)),"TIME_SEQUENCE")
                want=[k for k,v in sorted(l.expected[p].items()) if k>=times[0] and v+90000<=l.clock]
                eligible=[k for k in times[:-1] if l.expected[p][k]+90000<=l.clock]
                require(eligible==want[:len(eligible)],"INTERNAL_GAP")
                delayed=eligible!=want
                cut=l.clock
                if delayed:
                    require(len(eligible)>0,"EMPTY_CLOSED")
                    cut=min(cut,l.expected[p][want[len(eligible)]]+89999)
                    pending=True
                # All raw rows must still be present at this cut; if the cut
                # precedes a row start, fail conservatively.
                closed=d.synthetic_snapshot(f,p,l.expected[p],cut)
                ledger=self.ledger[p]
                overlap=set(ledger)&{r["startTs"] for r in closed}
                if ledger:
                    require(len(overlap)>=(600 if p==1 else 400),"OVERLAP_GATE")
                for r in closed:
                    k=r["startTs"]
                    v=tuple(r[q] for q in ("id","startTs","endTs","open","high","low","close"))
                    require(k not in ledger or ledger[k]==v,"CLOSED_REVISION")
                    ledger[k]=v
                rows[p]=closed
            # Detect confirmed overlap mismatch even when a different period is late.
            minute={r["startTs"]:r for r in rows[1]}
            for p in (15,60):
                for b in rows[p]:
                    if b["startTs"]<rows[1][0]["startTs"] or b["endTs"]>rows[1][-1]["endTs"]:continue
                    keys=[t for t in range(b["startTs"],b["endTs"],MIN) if t in l.expected[1]]
                    require(keys and all(t in minute for t in keys),"AGGREGATION_INCOMPLETE")
                    part=[minute[t] for t in keys]
                    a=dict(open=part[0]["open"],close=part[-1]["close"],high=max(x["high"] for x in part),low=min(x["low"] for x in part))
                    require(all(abs(a[k]-b[k])<=1e-8 for k in bc.FIELDS),"AGGREGATION_MISMATCH")
            if pending:
                if self.pending_since is None:self.pending_since=l.clock
                if new_event:self.pending_events+=1
                require(l.clock-self.pending_since<=120000 and self.pending_events<=4,"PENDING_TIMEOUT")
                return "DATA_PENDING"
            for p in (15,60):bc.aggregation(rows[p],rows[1],l.expected[1],.01)
            if self.pending_since is not None:
                require(l.clock-self.pending_since<=120000,"PENDING_TIMEOUT")
            self.pending_since=None
            self.pending_events=0
            latest=rows[15][-1]["endTs"]
            higher=e4.align(rows[15][-1],rows[60])
            if self.last is None:
                self.last=latest
                return "BASELINE"
            require(latest>=self.last,"CLOCK_REGRESSION")
            if latest==self.last:return "NO_NEW_15M"
            require(sum(self.last<v<=latest for v in l.expected[15].values())==1,"EVENT_GAP")
            self.last=latest
            self.prefix={15:rows[15],60:[r for r in rows[60] if r["endTs"]<=latest]}
            require(len(self.prefix[60])>=400 and self.prefix[60][-1]==higher,"HIGHER_GATE")
            return "NEW_15M"
        except Rejected as ex:return self.stop(str(ex))
        except (bc.Rejected,e4.Blocked):return self.stop("DATA_OR_SESSION_BLOCKED")
        except Exception:return self.stop("INTERNAL_BLOCKED")
    def advance(self,clock,periods):
        if self.terminal:return self.terminal
        try:self.lab.advance(clock,periods)
        except e4.Blocked:return self.stop("EVENT_OR_SESSION_BLOCKED")
        return self.observe()

def bridge():
    # Internal test IPC only: fixed fixture built here, no stdin or arguments.
    # E5 event-prefix rows are consumed by the frozen scoring test harness.
    s=Session()
    require(s.advance(s.lab.day+62*MIN,P)=="BASELINE","BASELINE")
    require(s.advance(s.lab.day+77*MIN,(1,15))=="NEW_15M","EVENT")
    rows=s.prefix
    ag={p:bc.aggregation(rows[p],d.synthetic_snapshot(s.lab.frames[1],1,s.lab.expected[1],s.lab.clock),s.lab.expected[1],.01) for p in (15,60)}
    return {"periods":rows,"aggregation":ag}

if __name__=="__main__":
    if sys.argv[1:]!=["--synthetic-test-ipc"]:sys.exit(2)
    try:print(json.dumps(bridge(),allow_nan=False,separators=(",",":")))
    except Exception:sys.exit(2)
