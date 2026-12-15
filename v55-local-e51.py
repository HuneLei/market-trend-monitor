"""Synthetic-only final integration candidate; no SDK, network, credentials or real input."""
import importlib.util
from pathlib import Path
import json
import sys
import pandas as pd
import threading
import time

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
        require(type(lab) is FixtureLab and not lab.bound and lab.events==0,"SESSION_OWNERSHIP")
        lab.bound=True
        self.lab=lab
        self.deadline=time.monotonic()+120
        self.expected_event=0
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
        self.lab.closed=True
        self.lab.frames={}
        return reason
    def observe(self,hook=None):
        if self.terminal:return self.terminal
        self.prefix=None
        try:
            l=self.lab
            require(time.monotonic()<=self.deadline,"SESSION_DEADLINE")
            require(l.events<e4.MAX_EVENTS,"EVENT_LIMIT")
            require(l.events==self.expected_event,"UNOBSERVED_EVENT")
            require(self.last_clock is None or l.clock>=self.last_clock,"CLOCK_REGRESSION")
            frames=l.capture(hook)
            require(l.events>=self.last_event,"EVENT_REGRESSION")
            new_event=l.events!=self.last_event
            self.last_event=l.events
            self.last_clock=l.clock
            rows={}
            pending=False
            due=[]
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
                    due.append(l.expected[p][want[len(eligible)]]+90000)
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
                if self.pending_since is None:self.pending_since=min(due)
                else:self.pending_since=min(self.pending_since,min(due))
                if new_event:self.pending_events+=1
                require(l.clock-self.pending_since<=120000 and self.pending_events<=4,"PENDING_TIMEOUT")
                return "DATA_PENDING"
            for p in (15,60):bc.aggregation(rows[p],rows[1],l.expected[1],.01)
            if self.pending_since is not None:
                require(l.clock-self.pending_since<=120000 and self.pending_events+int(new_event)<=4,"PENDING_TIMEOUT")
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
        try:
            require(self.lab.events==self.expected_event,"UNOBSERVED_EVENT")
            self.lab.advance(clock,periods)
            self.expected_event+=1
        except (Rejected,e4.Blocked):return self.stop("EVENT_OR_SESSION_BLOCKED")
        return self.observe()

class FixtureLab:
    """Test-only clock/frames, no provider construction or real data."""
    def __init__(self,kind="day",packets=None,night_index=269):
        require(kind in ("day","night","direction"),"FIXTURE_SCOPE")
        require(type(night_index) is int and night_index in (268,269),"FIXTURE_DAY_SCOPE")
        self.kind=kind
        self.bound=False
        self.closed=False
        self.owner=threading.get_ident()
        self.events=0
        self.generation=0
        self.connected=True
        self.mapping=bc.CODE
        self.capturing=False
        self.packets=packets
        if kind=="direction":
            require(type(packets) is list and len(packets)==3,"PACKET_SCOPE")
            first=packets[0]
            self.expected={p:bc.slots(first["sessions"],p) for p in P}
            self.clock=first["asOf"]-1
            self.frames={}
        else:
            if kind=="day":
                self.full,self.expected,self.day=e4.fixture()
            else:
                start=bc.START+21*60*MIN
                sessions=[]
                for i in range(270):
                    t=start+i*86400000
                    sessions.extend([[t,t+240*MIN],[t+255*MIN,t+375*MIN]])
                self.expected={p:bc.slots(sessions,p) for p in P}
                self.day=start+night_index*86400000
                self.full={}
                for p in P:
                    ts=list(self.expected[p])
                    self.full[p]=pd.DataFrame(dict(datetime=[t*1000000 for t in ts],id=list(range(len(ts))),symbol=bc.CODE,duration=p*60,open=100.,high=100.01,low=99.99,close=100.))
            self.clock=self.day+2*MIN
            self.frames={p:self.window(p,self.clock) for p in P}
    def window(self,p,clock):
        return self.full[p].loc[self.full[p].datetime<=clock*1000000].tail(e4.CAP[p]).reset_index(drop=True).copy(deep=True)
    def check(self):
        require(not self.closed and self.connected and self.mapping==bc.CODE,"SESSION_IDENTITY")
        require(threading.get_ident()==self.owner and not self.capturing,"OWNER_OR_CAPTURE")
    def advance(self,clock,periods):
        self.check()
        require(self.events<e4.MAX_EVENTS and clock>=self.clock and set(periods)<=set(P),"EVENT_SCOPE")
        if self.kind=="direction":
            require(self.events<3 and set(periods)==set(P),"PACKET_SCOPE")
            raw=self.packets[self.events]
            require(set(raw)=={"source","code","asOf","tick","originalGate","sessions","frames"}
                and raw["source"]=="SYNTHETIC_FIXED" and raw["code"]==bc.CODE
                and raw["tick"]==.01 and raw["originalGate"]=={"15":"PROVISIONAL","60":"PROVISIONAL"}
                and raw["asOf"]==clock and set(raw["frames"])=={"1","15","60"},"PACKET_SCOPE")
            require(all(bc.slots(raw["sessions"],p)==self.expected[p] for p in P),"CALENDAR_CHANGED")
            for p in P:
                f=pd.DataFrame(raw["frames"][str(p)])
                require(set(f.columns)==set(d.COLS),"FRAME_SCHEMA")
                f["datetime"]=f["datetime"].map(lambda v:bc.ns(v)*1000000)
                self.frames[p]=f
        else:
            require(clock<=self.day+(380 if self.kind=="night" else 239)*MIN,"CLOCK_SCOPE")
            for p in periods:self.frames[p]=self.window(p,clock)
        self.clock=clock
        self.events+=1
        self.generation+=1
    def capture(self,hook=None):
        self.check()
        self.capturing=True
        try:
            g=self.generation;clock=self.clock
            out={p:f.copy(deep=True) for p,f in self.frames.items()}
            if hook:hook()
            require(g==self.generation and clock==self.clock and self.connected and self.mapping==bc.CODE,"CAPTURE_CONFLICT")
            require(all(out[p].equals(self.frames[p]) for p in P),"CAPTURE_CONFLICT")
            require(all(0<len(out[p])<=e4.CAP[p] for p in P),"CAPACITY_GATE")
            return out
        finally:self.capturing=False

def direction_bridge(packets):
    # Test-only bounded IPC; source identity/year/schema validated by frozen BC.
    # No arbitrary real symbol, date, SDK object or network is accepted.
    l=FixtureLab("direction",packets)
    s=Session(l)
    out=[]
    for i,raw in enumerate(packets):
        got=s.advance(raw["asOf"],P)
        require(got==("BASELINE" if i==0 else "NEW_15M"),"DIRECTION_EVENT_"+str(i)+"_"+got)
        if i:
            rows=s.prefix
            minute=d.synthetic_snapshot(l.frames[1],1,l.expected[1],l.clock)
            ag={p:bc.aggregation(rows[p],minute,l.expected[1],.01) for p in (15,60)}
            out.append({"periods":rows,"aggregation":ag})
    return out

if __name__=="__main__":
    if sys.argv[1:]!=["--synthetic-test-ipc"]:sys.exit(2)
    try:
        raw=sys.stdin.buffer.read(16*1024*1024+1)
        require(len(raw)<=16*1024*1024,"INPUT_SIZE")
        print(json.dumps(direction_bridge(json.loads(raw)),allow_nan=False,separators=(",",":")))
    except Rejected as ex:
        # Fixed codes only, no payloads.
        import re
        reason=str(ex)
        print(json.dumps({"status":"BLOCKED","reason":reason if re.fullmatch(r"[A-Z0-9_]+",reason) else "REJECTED"}))
        sys.exit(2)
    except Exception:
        print('{"status":"BLOCKED","reason":"SYNTHETIC_IPC_ERROR"}')
        sys.exit(2)
