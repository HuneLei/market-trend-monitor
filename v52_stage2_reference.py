"""One-off Stage2 read-only calendar/session evidence from frozen collector, no extra requests."""
import json,os,hashlib
from datetime import date,timedelta
from pathlib import Path
import tq_collect as base
SYMBOLS={"SH2701":"CZCE.SH701","I2705":"DCE.i2705","AU2702":"SHFE.au2702"}
START=date(2026,1,1)
END=date(2026,12,14)
HOLIDAYS=[("2026-01-01","2026-01-03"),("2026-02-15","2026-02-23"),("2026-04-04","2026-04-06"),("2026-05-01","2026-05-05"),("2026-06-19","2026-06-21"),("2026-09-25","2026-09-27"),("2026-10-01","2026-10-07")]
NO_NIGHT={date.fromisoformat(s) for s in ["2025-12-31","2026-02-13","2026-04-03","2026-04-30","2026-06-18","2026-09-24","2026-09-30"]}
def trading(d):
    return d.weekday()<5 and not any(date.fromisoformat(a)<=d<=date.fromisoformat(b) for a,b in HOLIDAYS)
def days(a,b):
    return [a+timedelta(days=i) for i in range((b-a).days+1)]
def ref_minutes(symbol,day):
    day_ranges=[(540,615),(630,690),(810,900)]
    night_ranges=[(1260,1590 if symbol=="AU2702" else 1380)]
    active=day_ranges+(night_ranges if day not in NO_NIGHT else []) if trading(day) else []
    t=base.ms(base.datetime.combine(day,base.datetime.min.time(),base.TZ))
    return {t+m*60000 for a,b in active for m in range(a,b)}
def reference(symbol,calendar,session,report):
    dates=days(START,END)
    missing=[str(d) for d in dates if d not in calendar]
    mismatch=[str(d) for d in dates if d in calendar and bool(calendar[d])!=trading(d)]
    ranges=[(540,615),(630,690),(810,900)]
    night=[(1260,1590 if symbol=="AU2702" else 1380)]
    def mins(rs):return {m for a,b in rs for m in range(a,b)}
    daymatch=mins([(base.minute(a),base.minute(b)) for a,b in session["day"]])==mins(ranges)
    nightmatch=mins([(base.minute(a),base.minute(b)) for a,b in session["night"]])==mins(night)
    expected=set()
    for d in dates:expected.update(ref_minutes(symbol,d))
    audited=[]
    for d in report.get("periods",[]):
        p=d["period"];buckets={}
        for m in expected:
            k=m//(p*60000)*(p*60000);buckets[k]=max(buckets.get(k,0),m+60000)
        observed=[r for r in d.get("rows",[]) if START<=base.dt(r["startTs"]).date()<=END and r["ts"]<=base.ms(base.datetime(2026,12,14,15,tzinfo=base.TZ))]
        off=[r for r in observed if buckets.get(r["startTs"])!=r["ts"]]
        expected_seen={k for k,e in buckets.items() if observed and observed[0]["startTs"]<=k and e<=observed[-1]["ts"]}
        absent=expected_seen-{r["startTs"] for r in observed}
        audited.append({"period":p,"observed":len(observed),"outsideOrWrongEnd":len(off),"missingReferenceBuckets":len(absent),"first":observed[0]["startTime"] if observed else None,"last":observed[-1]["time"] if observed else None})
    special=[{"date":str(d),"providerTrading":calendar.get(d),"referenceTrading":trading(d),"providerNightSlots":len({k for k in base.slots(d,session,1,calendar.get(base.next_weekday(d),False)) if k>=base.ms(base.datetime.combine(d,base.datetime.min.time(),base.TZ))+1260*60000}) if calendar.get(d) else 0,"referenceNightMinutes":len({m for m in ref_minutes(symbol,d) if m>=base.ms(base.datetime.combine(d,base.datetime.min.time(),base.TZ))+1260*60000})} for d in [date(2026,2,13),date(2026,4,3),date(2026,4,30),date(2026,6,18),date(2026,9,24),date(2026,9,30),date(2026,10,8),date(2026,12,11),date(2026,12,12),date(2026,12,14)]]
    return {"scopeStart":str(START),"scopeEnd":str(END),"calendarDays":len(dates),"referenceTradingDays":sum(trading(d) for d in dates),"calendarMissing":missing,"calendarMismatch":mismatch,"daySessionMatch":daymatch,"nightSessionMatch":nightmatch,"specialDates":special,"observedBuckets":audited,"calendarVerified":False,"sessionVerified":False,"independentExchangeVerified":False}
def main():
    q=json.loads(os.environ["TQ_QUERY_JSON"]);s=q.get("symbol")
    if os.environ.get("GITHUB_ACTIONS")!="true" or os.environ.get("GITHUB_RUN_ATTEMPT")!="1" or s not in SYMBOLS or q.get("periods")!=[15,30,60] or q.get("backtest") is not False or os.environ.get("AUDIT_SYMBOL")!=s:raise SystemExit("STAGE2_SCOPE")
    b=Path(base.__file__).read_bytes()
    if hashlib.sha1(b"blob "+str(len(b)).encode()+b"\0"+b).hexdigest()!="ac7c922e21de74f6c7701adc5c1db114c931a55f":raise SystemExit("FROZEN_COLLECTOR")
    original=base.collect;capture={}
    def wrapped(df,p,session,calendar,quote_ms,quote_price,as_of):
        capture["session"]=session;capture["calendar"]=calendar
        return original(df,p,session,calendar,quote_ms,quote_price,as_of)
    base.collect=wrapped
    try:
        base.main()
        f=Path(os.environ["TQ_RESULT_PATH"]);r=json.loads(f.read_text(encoding="utf8"))
        if r.get("stage")=="COMPLETE" and r.get("contract",{}).get("code","").lower()==SYMBOLS[s].lower() and capture:
            r["v52Stage2Reference"]=reference(s,capture["calendar"],capture["session"],r)
        f.write_text(json.dumps(r,ensure_ascii=False,allow_nan=False),encoding="utf8")
    finally:base.collect=original
if __name__=="__main__":main()
