"""Offline SDK-shaped lifecycle candidate, fixed synthetic data only."""
import importlib.util
from pathlib import Path
import time
import math

def load(name,file):
    s=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file))
    m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
e=load("e","v55-local-e.py")
s=load("s","v55-local-e-snapshot.py")
d=s.d
PERIODS=(1,15,60)
MAIN="SIM.MAIN"
CODE=d.bc.CODE
LIMITS={1:8000,15:1024,60:1024}
class Blocked(Exception): pass
def require(ok,reason):
    if not ok: raise Blocked(reason)

class SyntheticSession:
    """In-place DataFrame updates; no external provider or real symbol."""
    def __init__(self,mode="normal"):
        self.full,self.expected,self.final=d.fixture()
        self.asof=self.final-60*60000
        self.frames={p:f.loc[f.datetime<=self.asof*1000000].copy(deep=True) for p,f in self.full.items()}
        self.mode=mode
        self.requests=[]
        self.closed=False
        self.close_calls=0
        self.updates=0
        self.changed={}
    def query_quotes(self,*,ins_class,expired):
        require(ins_class=="FUTURE" and expired is False,"DIRECTORY_SCOPE")
        return [CODE] if self.mode!="missing" else []
    def get_quote(self,symbol):
        require(symbol in (MAIN,CODE),"SYMBOL_SCOPE")
        if symbol==MAIN:
            return {"underlying_symbol":CODE if self.mode!="unmapped" else ""}
        return {"instrument_id":CODE,"ins_class":"FUTURE","expired":self.mode=="expired",
                "price_tick":.01,"volume_multiple":10}
    def get_kline_serial(self,symbol,duration_seconds,data_length):
        p=duration_seconds//60
        require(not self.closed and symbol==CODE and p in PERIODS and duration_seconds==p*60
                and data_length==LIMITS[p],"REQUEST_SCOPE")
        self.requests.append(p)
        return self.frames[p]
    def wait_update(self,*,deadline):
        require(not self.closed and isinstance(deadline,(int,float)) and deadline>time.time(),"DEADLINE")
        self.updates+=1
        if self.mode=="error": raise RuntimeError("synthetic sensitive exception")
        if self.mode=="timeout" or self.updates>1: return False
        self.asof=self.final
        for p,f in self.frames.items():
            before=int(f.iloc[-1].datetime)
            if self.mode=="intrabar":
                f.loc[f.index[-1],"close"]=100.01
            else:
                for i,row in self.full[p].loc[self.full[p].datetime>before].iterrows():
                    f.loc[i]=row
            self.changed[p]=int(f.iloc[-1].datetime)!=before
        if self.mode=="roll": self.changed[60]=False
        return True
    def is_changing(self,row,field):
        require(field=="datetime","CHANGE_FIELD")
        return self.changed[int(row.duration)//60]
    def close(self):
        self.close_calls+=1
        self.closed=True
        if self.mode=="close_error": raise RuntimeError("synthetic sensitive close")

def resolve(api,symbol):
    require(symbol in (MAIN,CODE),"SYMBOL_SCOPE")
    actual=api.get_quote(MAIN)["underlying_symbol"] if symbol==MAIN else symbol
    require(actual==CODE and actual in api.query_quotes(ins_class="FUTURE",expired=False),"CONTRACT_MAPPING")
    q=api.get_quote(actual)
    require(q["instrument_id"]==actual and q["ins_class"]=="FUTURE" and q["expired"] is False
            and q["price_tick"]==.01 and q["volume_multiple"]==10,"CONTRACT_METADATA")
    return actual

def snapshot(api,refs):
    # No wait_update within capture; synchronous owner only. Real SDK
    # event-loop and thread guarantees remain unverified.
    before={p:int(f.iloc[-1].datetime) for p,f in refs.items()}
    copies={p:f.copy(deep=True) for p,f in refs.items()}
    require(before=={p:int(f.iloc[-1].datetime) for p,f in refs.items()},"CAPTURE_CONFLICT")
    rows={p:d.synthetic_snapshot(copies[p],p,api.expected[p],api.asof) for p in PERIODS}
    for p in (15,60): d.bc.aggregation(rows[p],rows[1],api.expected[1],.01)
    return rows

def run_candidate(api,symbol=MAIN):
    # No caller-provided real provider ever accepted.
    require(type(api) is SyntheticSession,"EXTERNAL_PROVIDER_DISABLED")
    status="BLOCKED"
    reason="SESSION_ERROR"
    try:
        actual=resolve(api,symbol)
        refs={p:api.get_kline_serial(actual,p*60,LIMITS[p]) for p in PERIODS}
        before=snapshot(api,refs)
        tail={p:int(f.iloc[-1].datetime) for p,f in refs.items()}
        # Absolute wall-clock deadline, bounded one-shot; no sleep or retry.
        if not api.wait_update(deadline=time.time()+5):
            reason="UPDATE_TIMEOUT"
        else:
            changed={p:api.is_changing(f.iloc[-1],"datetime") for p,f in refs.items()}
            actual_change={p:int(f.iloc[-1].datetime)>tail[p] for p,f in refs.items()}
            require(changed==actual_change,"CHANGE_MISMATCH")
            if not any(changed.values()):
                reason="NO_NEW_CLOSED_BAR"
            else:
                require(all(changed.values()),"CROSS_PERIOD_UPDATE_PENDING")
                after=snapshot(api,refs)
                s.compare(before,after)
                require(all(after[p][-1]["startTs"]>before[p][-1]["startTs"] for p in PERIODS),"NO_CLOSED_ADVANCE")
                status="SYNTHETIC_PASS";reason="CLOSED_PREFIX_STABLE"
    except Blocked as exc:
        reason=str(exc) if str(exc) in ("SYMBOL_SCOPE","CONTRACT_MAPPING","CONTRACT_METADATA","CHANGE_MISMATCH","CROSS_PERIOD_UPDATE_PENDING","CAPTURE_CONFLICT","NO_CLOSED_ADVANCE") else "SESSION_ERROR"
    except (d.bc.Rejected,s.Rejected):
        reason="DATA_GATE_BLOCKED"
    except Exception:
        reason="SESSION_ERROR"
    finally:
        try: api.close()
        except Exception: status="BLOCKED";reason="CLOSE_FAILED"
    return {"status":status,"reason":reason,"marketRequests":0,"realShadowEnabled":False}

def open_real_sdk(*args,**kwargs):
    return e.open_real_sdk()
