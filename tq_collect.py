"""TqSdk read-only collector: dynamic contract directory, provider session/calendar, conservative closure."""
import json, math, os, re, sys, time
from datetime import datetime, timedelta, timezone
from importlib.metadata import version
from pathlib import Path
from tqsdk import TqApi,TqAuth

TZ=timezone(timedelta(hours=8))
EXCHANGES={"SHFE","INE","DCE","CZCE","CFFEX","GFEX"}
def ms(dt): return int(dt.timestamp()*1000)
def dt(t): return datetime.fromtimestamp(t/1000,TZ)
def label(t): return dt(t).strftime("%Y-%m-%d %H:%M:%S")
def minute(s):
    h,m,sec=map(int,s.split(":"))
    if sec or not 0<=m<60 or not 0<=h<=30: raise ValueError("SESSION_FORMAT")
    return h*60+m
def next_weekday(d):
    d+=timedelta(days=1)
    while d.weekday()>=5: d+=timedelta(days=1)
    return d
def slots(day,session,period,night=True):
    base=ms(datetime.combine(day,datetime.min.time(),TZ))
    buckets={}
    for key in ("day","night"):
        if key=="night" and not night: continue
        for a,b in session[key]:
            a,b=minute(a),minute(b)
            if b<=a: raise ValueError("SESSION_ORDER")
            for k in range(a//period*period,b,period):
                if max(a,k)<min(b,k+period):
                    start=base+k*60000
                    end=base+min(b,k+period)*60000
                    buckets[start]=max(buckets.get(start,0),end)
    return buckets
def match_codes(directory,symbol):
    product,ym=re.fullmatch(r"([A-Z]{1,3})(\d{4})",symbol).groups()
    results=[]
    for code in directory:
        ex,contract=code.split(".",1)
        if ex not in EXCHANGES: continue
        suffix=ym[1:] if ex=="CZCE" else ym
        if contract.upper()==product+suffix: results.append(code)
    return results
def test():
    fri=datetime(2026,12,11).date()
    session={"day":[["09:00:00","10:15:00"],["10:30:00","11:30:00"],["13:30:00","15:00:00"]],"night":[["21:00:00","25:00:00"]]}
    s=slots(fri,session,60)
    x=lambda t:ms(datetime.fromisoformat(t+"+08:00"))
    return {"alMidnight":s[x("2026-12-12T00:00:00")]==x("2026-12-12T01:00:00"),"dayPartial":s[x("2026-12-11T11:00:00")]==x("2026-12-11T11:30:00"),"noNight":x("2026-12-12T00:00:00") not in slots(fri,session,60,False),"fridayMonday":next_weekday(fri).weekday()==0,"czceMapping":match_codes(["CZCE.MA701","SHFE.ma2701"],"MA2701")==["CZCE.MA701","SHFE.ma2701"],"exchangeMapping":match_codes(["SHFE.al2705","SHFE.al2704"],"AL2705")==["SHFE.al2705"]}
def collect(df,p,session,calendar,quote_ms,quote_price):
    records=[]
    for r in df.itertuples(index=False):
        if not math.isfinite(float(r.datetime)) or r.datetime<=0: continue
        t=int(r.datetime)//1000000
        prices=[float(getattr(r,k)) for k in ("open","high","low","close")]
        if not all(math.isfinite(v) and v>0 for v in prices) or prices[1]<max(prices) or prices[2]>min(prices): raise ValueError("OHLC_INVALID")
        records.append(dict(id=int(r.id),startTs=t,startTime=label(t),open=prices[0],high=prices[1],low=prices[2],close=prices[3]))
    now=int(time.time()*1000)
    if len(records)<100 or any(b["startTs"]<=a["startTs"] or b["id"]!=a["id"]+1 for a,b in zip(records,records[1:])): raise ValueError("HISTORY_SEQUENCE_INVALID")
    if any(r["startTs"]>now for r in records): raise ValueError("FUTURE_TIMESTAMP")
    expected={}
    for day,is_trade in calendar.items():
        if not is_trade: continue
        # Regular night exists only if next weekday is also a trading day; special arrangements remain provisional.
        expected.update(slots(day,session,p,calendar.get(next_weekday(day),False)))
    if not expected: raise ValueError("CALENDAR_EMPTY")
    first=records[0]["startTs"]
    unexpected=[r["startTime"] for r in records if r["startTs"] not in expected]
    if unexpected: return {"period":p,"status":"FAILED","error":"SESSION_BUCKET_MISMATCH","unexpectedCount":len(unexpected),"examples":unexpected[-5:]}
    closed=[]
    for i,r in enumerate(records):
        end=expected[r["startTs"]]
        if i<len(records)-1:
            # A later provider bar is evidence of completion, never use a future end.
            if end>records[i+1]["startTs"] or end>now: raise ValueError("OVERLAPPING_BAR")
        else:
            # Last bar requires elapsed session-derived end, a 90s grace, and quote consistency.
            if now<end+90000 or not (r["startTs"]<=quote_ms<=end and abs(quote_price-r["close"])<1e-7): continue
        closed.append({**r,"ts":end,"time":label(end),"endTs":end})
    if len(closed)<100: raise ValueError("INSUFFICIENT_CLOSED_HISTORY")
    expected_closed={k:v for k,v in expected.items() if k>=first and v+90000<=now}
    latest=max(expected_closed.values(),default=0)
    missing=sorted(set(expected_closed)-{r["startTs"] for r in closed})
    # Missing recent bars must not silently masquerade as a current signal. Sparse older history is disclosed.
    recent_missing=[k for k in missing if k>=closed[-1]["startTs"]-7*86400000]
    return {"period":p,"status":"OK" if closed[-1]["ts"]==latest and not recent_missing else "FAILED","error":None if closed[-1]["ts"]==latest and not recent_missing else "RECENT_COMPLETENESS_UNVERIFIED","count":len(closed),"excluded":len(records)-len(closed),"lastStart":closed[-1]["startTime"],"lastEnd":closed[-1]["time"],"latestExpectedEnd":label(latest) if latest else None,"missingCount":len(missing),"recentMissingCount":len(recent_missing),"missingExamples":[label(k) for k in missing[-5:]],"lastProviderIncluded":len(closed)==len(records),"rows":closed}

def main():
    query=json.loads(os.environ["TQ_QUERY_JSON"])
    out={"provider":"TqSdk","symbol":query["symbol"],"stage":"START","periods":[],"tests":test()}
    api=None
    try:
        if not all(out["tests"].values()): raise ValueError("SELF_TEST_FAILED")
        if not os.environ.get("TQ_USERNAME") or not os.environ.get("TQ_PASSWORD"): raise ValueError("MISSING_SECRETS")
        out["stage"]="AUTH"
        api=TqApi(auth=TqAuth(os.environ["TQ_USERNAME"],os.environ["TQ_PASSWORD"]),disable_print=True)
        out["sdkVersion"]=version("tqsdk")
        out["stage"]="CONTRACT"
        directory=api.query_quotes(ins_class="FUTURE",expired=False)
        candidates=match_codes(directory,query["symbol"])
        verified=[]
        for code in candidates:
            q=api.get_quote(code)
            year=2000+int(query["symbol"][-4:-2]);month=int(query["symbol"][-2:])
            if q.instrument_id==code and q.ins_class=="FUTURE" and not q.expired and q.delivery_year==year and q.delivery_month==month: verified.append((code,q))
        if len(verified)!=1: raise ValueError("CONTRACT_NOT_UNIQUE_OR_NOT_LISTED")
        code,q=verified[0]
        session={k:[list(x) for x in getattr(q.trading_time,k)] for k in ("day","night")}
        out["contract"]={"code":code,"exchange":q.exchange_id,"deliveryYear":q.delivery_year,"deliveryMonth":q.delivery_month,"tick":float(q.price_tick),"multiplier":int(q.volume_multiple),"session":session}
        out["stage"]="CALENDAR"
        today=datetime.now(TZ).date()
        cal=api.get_trading_calendar(today-timedelta(days=730),today+timedelta(days=10))
        calendar={r.date.date():bool(r.trading) for r in cal.itertuples(index=False)}
        out["stage"]="DATA"
        for p in query["periods"]:
            try:
                df=api.get_kline_serial(code,p*60,data_length=1024)
                quote_ms=ms(datetime.fromisoformat(q.datetime).replace(tzinfo=TZ))
                out["quote"]={"time":q.datetime,"price":float(q.last_price)}
                out["periods"].append(collect(df,p,session,calendar,quote_ms,float(q.last_price)))
            except Exception as e:
                err=str(e) if isinstance(e,ValueError) and re.fullmatch(r"[A-Z_]+",str(e)) else type(e).__name__
                out["periods"].append({"period":p,"status":"FAILED","error":err})
        out["stage"]="COMPLETE"
    except Exception as e:
        out["error"]=str(e) if isinstance(e,ValueError) and re.fullmatch(r"[A-Z_]+",str(e)) else type(e).__name__
    finally:
        Path(os.environ["TQ_RESULT_PATH"]).write_text(json.dumps(out,ensure_ascii=False,allow_nan=False),encoding="utf8")
        if api:
            try: api.close()
            except Exception: pass
if __name__=="__main__": main()
