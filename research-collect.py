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
def calendar_evidence(records, expected, calendar):
    # Calendar membership is not proof of historical contract identity or historical session validity.
    lo=min(calendar) if calendar else None
    hi=max(calendar) if calendar else None
    outside=[]; inside=[]; nontrade=[]
    for r in records:
        t=r["startTs"]
        if t in expected: continue
        day=dt(t).date()
        # After-midnight trading may belong to a preceding natural-day session.
        if lo is None or day<lo or day>hi:
            outside.append(t)
        else:
            inside.append(t)
            if not calendar.get(day,False) and not calendar.get(day-timedelta(days=1),False):
                nontrade.append(t)
    return {"calendarStart":str(lo) if lo else None,"calendarEnd":str(hi) if hi else None,
            "outsideCalendar":len(outside),"insideCalendarUnexpected":len(inside),
            "insideNonTradingNaturalAndPrevious":len(nontrade),
            "oldestRecord":label(records[0]["startTs"]) if records else None,
            "newestRecord":label(records[-1]["startTs"]) if records else None,
            "outsideFirst":label(min(outside)) if outside else None,
            "outsideLast":label(max(outside)) if outside else None,
            "insideFirst":label(min(inside)) if inside else None,
            "insideLast":label(max(inside)) if inside else None,
            "identityVerified":False,"historicalSessionVerified":False}
def calendar_evidence_test():
    d=datetime(2026,12,11).date()
    x=lambda s:ms(datetime.fromisoformat(s+"+08:00"))
    a,b,c=x("2017-05-12T09:00:00"),x("2026-12-11T09:00:00"),x("2026-12-11T08:00:00")
    e=calendar_evidence([{"startTs":t} for t in sorted([a,b,c])],{b:b+60000},{d:True})
    return {"calendarOutsideSeparate":e["outsideCalendar"]==1 and e["insideCalendarUnexpected"]==1,
            "calendarNoFalseIdentity":not e["identityVerified"] and not e["historicalSessionVerified"]}
def collect(df,p,session,calendar,quote_ms,quote_price,as_of):
    records=[]
    for r in df.itertuples(index=False):
        if not math.isfinite(float(r.datetime)) or r.datetime<=0: continue
        t=int(r.datetime)//1000000
        prices=[float(getattr(r,k)) for k in ("open","high","low","close")]
        if not all(math.isfinite(v) and v>0 for v in prices) or prices[1]<max(prices) or prices[2]>min(prices): raise ValueError("OHLC_INVALID")
        records.append(dict(id=int(r.id),startTs=t,startTime=label(t),open=prices[0],high=prices[1],low=prices[2],close=prices[3]))
    now=as_of
    if len(records)<100 or any(b["startTs"]<=a["startTs"] or b["id"]!=a["id"]+1 for a,b in zip(records,records[1:])): raise ValueError("HISTORY_SEQUENCE_INVALID")
    if any(r["startTs"]>int(time.time()*1000) for r in records): raise ValueError("FUTURE_TIMESTAMP")
    records=[r for r in records if r["startTs"]<=now]
    expected={}
    for day,is_trade in calendar.items():
        if not is_trade: continue
        # Regular night exists only if next weekday is also a trading day; special arrangements remain provisional.
        expected.update(slots(day,session,p,calendar.get(next_weekday(day),False)))
    if not expected: raise ValueError("CALENDAR_EMPTY")
    if len(records)<100: raise ValueError("INSUFFICIENT_SNAPSHOT_HISTORY")
    first=records[0]["startTs"]
    unexpected=[r["startTime"] for r in records if r["startTs"] not in expected]
    if unexpected: return {"period":p,"status":"FAILED","error":"SESSION_BUCKET_MISMATCH","unexpectedCount":len(unexpected),"examples":unexpected[-5:],"calendarEvidence":calendar_evidence(records,expected,calendar)}
    closed=[]
    for i,r in enumerate(records):
        end=expected[r["startTs"]]
        if end+90000>now: continue
        if i<len(records)-1:
            # A later provider bar is evidence of completion, never use a future end.
            if end>records[i+1]["startTs"]: raise ValueError("OVERLAPPING_BAR")
            if end>now: continue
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

def aggregate_check(native,minute_rows,expected_minutes,tick):
    """Compare only full trading-minute windows; no filling or rewriting."""
    if not minute_rows or not native: return {"status":"UNAVAILABLE","comparable":0}
    minute_map={r["startTs"]:r for r in minute_rows}
    earliest=minute_rows[0]["startTs"]
    latest=minute_rows[-1]["ts"]
    counts={"comparable":0,"matched":0,"closeMatched":0,"incomplete":0,"mismatch":0}
    examples=[]
    mismatch_fields={k:0 for k in ("open","high","low","close")}
    last_status="OUTSIDE_COVERAGE"
    for bar in native:
        start,end=bar["startTs"],bar["ts"]
        if start<earliest or end>latest: continue
        expected=[t for t in range(start,end,60000) if t in expected_minutes]
        if not expected or any(t not in minute_map for t in expected):
            counts["incomplete"]+=1
            if bar is native[-1]: last_status="INCOMPLETE"
            continue
        parts=[minute_map[t] for t in expected]
        agg={"open":parts[0]["open"],"high":max(r["high"] for r in parts),"low":min(r["low"] for r in parts),"close":parts[-1]["close"]}
        same={k:abs(agg[k]-bar[k])<=max(1e-8,tick*1e-6) for k in agg}
        counts["comparable"]+=1
        counts["closeMatched"]+=int(same["close"])
        for k,v in same.items(): mismatch_fields[k]+=int(not v)
        ok=all(same.values())
        counts["matched"]+=int(ok)
        counts["mismatch"]+=int(not ok)
        if not ok and len(examples)<4: examples.append({"time":bar["time"],"fields":[k for k,v in same.items() if not v]})
        if bar is native[-1]: last_status="MATCH" if ok else "MISMATCH"
    return {"status":"CHECKED" if counts["comparable"] else "NO_COMPLETE_WINDOWS",**counts,"fieldMismatches":mismatch_fields,"firstMinute":label(earliest),"lastMinuteEnd":label(latest),"latest":last_status,"matchRate":round(counts["matched"]/counts["comparable"],4) if counts["comparable"] else None,"examples":examples,"note":"Same-provider 1M aggregation; not independent exchange verification."}

def expected_minute_slots(calendar,session):
    return {t for day,is_trade in calendar.items() if is_trade for t in slots(day,session,1,calendar.get(next_weekday(day),False))}

def aggregation_test():
    a={"startTs":0,"ts":60000,"open":10,"high":12,"low":9,"close":11}
    b={"startTs":60000,"ts":120000,"open":11,"high":13,"low":10,"close":12}
    coarse={"startTs":0,"ts":120000,"time":"test","open":10,"high":13,"low":9,"close":12}
    good=aggregate_check([coarse],[a,b],{0,60000},1)
    bad=aggregate_check([{**coarse,"close":11}],[a,b],{0,60000},1)
    missing=aggregate_check([coarse],[{**a,"ts":120000}],{0,60000},1)
    return {"aggregateExact":good["latest"]=="MATCH","aggregateWrongClose":bad["latest"]=="MISMATCH","aggregateMissingMinute":missing["latest"]=="INCOMPLETE"}

def main():
    query=json.loads(os.environ["TQ_QUERY_JSON"])
    out={"provider":"TqSdk","symbol":query["symbol"],"stage":"START","periods":[],"tests":{**test(),**aggregation_test(),**calendar_evidence_test()}}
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
        out["calendarRange"]={"start":str(min(calendar)) if calendar else None,"end":str(max(calendar)) if calendar else None,"days":len(calendar)}
        out["stage"]="DATA"
        as_of=int(time.time()*1000)
        out["snapshotAt"]=label(as_of)
        out["snapshotTs"]=as_of
        expected_minutes=expected_minute_slots(calendar,session)
        minute_rows=[]
        try:
            one=api.get_kline_serial(code,60,data_length=8000)
            qms=ms(datetime.fromisoformat(q.datetime).replace(tzinfo=TZ))
            md=collect(one,1,session,calendar,qms,float(q.last_price),as_of)
            minute_rows=md.get("rows",[]) if md.get("status")=="OK" else []
            out["minuteValidation"]={"status":md.get("status"),"error":md.get("error"),"count":len(minute_rows)}
        except Exception as e:
            out["minuteValidation"]={"status":"FAILED","error":type(e).__name__}
        for p in query["periods"]:
            try:
                df=api.get_kline_serial(code,p*60,data_length=8000)
                quote_ms=ms(datetime.fromisoformat(q.datetime).replace(tzinfo=TZ))
                out["quote"]={"time":q.datetime,"price":float(q.last_price)}
                data=collect(df,p,session,calendar,quote_ms,float(q.last_price),as_of)
                data["aggregation"]=aggregate_check(data.get("rows",[]),minute_rows,expected_minutes,float(q.price_tick))
                if data.get("status")=="OK" and data.get("missingCount",0)>0:
                    data["status"]="FAILED";data["error"]="HISTORICAL_MISSING_BARS"
                out["periods"].append(data)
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
