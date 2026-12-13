"""Isolated CF2705 60M evidence collection; never changes the frozen release gate."""
import collections, hashlib, json, math, os, pathlib, subprocess, sys, tempfile, time
from datetime import timedelta, datetime
import tq_collect as base

VERSION="V5.2-cf60-session-evidence"
BASE_BLOB="ac7c922e21de74f6c7701adc5c1db114c931a55f"
SYMBOL="CF2705"
def verify_base():
    content=pathlib.Path(base.__file__).read_bytes()
    if hashlib.sha1(b"blob "+str(len(content)).encode()+b"\0"+content).hexdigest()!=BASE_BLOB:
        raise ValueError("FROZEN_COLLECTOR_MISMATCH")

def segment_slots(day,session,p,night):
    """Hypothesis only: anchor each segment at its own start, not clock-hour floor."""
    start=base.ms(datetime.combine(day,datetime.min.time(),base.TZ))
    out=set()
    for key in ("day","night"):
        if key=="night" and not night: continue
        for a,b in session[key]:
            a,b=base.minute(a),base.minute(b)
            out.update(start+k*60000 for k in range(a,b,p))
    return out

def count_map(xs):
    return dict(sorted(collections.Counter(xs).items()))

def inspect(starts,p,session,calendar,minute_starts,minute_ok):
    expected=set()
    all_nights=set()
    all_dates=set()
    segment=set()
    for day,is_trade in calendar.items():
        all_dates.update(base.slots(day,session,p,True))
        if not is_trade: continue
        night=calendar.get(base.next_weekday(day),False)
        expected.update(base.slots(day,session,p,night))
        all_nights.update(base.slots(day,session,p,True))
        segment.update(segment_slots(day,session,p,night))
    bad=[t for t in starts if t not in expected]
    def cal_state(t):
        d=base.dt(t).date()
        if d not in calendar:return "OUTSIDE_CALENDAR"
        if not calendar[d]:return "NONTRADING_NATURAL_DATE"
        if not calendar.get(base.next_weekday(d),False):return "TRADING_NEXT_WEEKDAY_CLOSED"
        return "TRADING_NEXT_WEEKDAY_OPEN"
    def partition(t):
        if t in all_nights:return "NIGHT_SUPPRESSION_HYPOTHESIS"
        if t in segment:return "SEGMENT_ANCHOR_HYPOTHESIS"
        if t in all_dates:return "CALENDAR_DATE_HYPOTHESIS"
        return "OUTSIDE_ALL_TESTED_GRID_HYPOTHESES"
    window=sorted(minute_starts)
    covered=[t for t in bad if minute_ok and window and window[0]<=t<=window[-1]]
    return {
        "observedStarts":len(starts),"unexpectedCount":len(bad),
        "distinctNaturalDates":len({base.dt(t).date() for t in bad}),
        "monthCounts":count_map(base.dt(t).strftime("%Y-%m") for t in bad),
        "localClockCounts":count_map(base.dt(t).strftime("%H:%M:%S") for t in bad),
        "weekdayCounts":count_map(str(base.dt(t).weekday()) for t in bad),
        "calendarClasses":count_map(cal_state(t) for t in bad),
        "exclusiveHypotheses":count_map(partition(t) for t in bad),
        "hypothesisCoverage":{
            "allowNightsOnAllProviderTradingDates":sum(t in all_nights for t in bad),
            "anchorEachSegmentOnProviderTradingDates":sum(t in segment for t in bad),
            "ignoreProviderCalendarDateFilter":sum(t in all_dates for t in bad)
        },
        "minuteCoverage":{
            "validatedMinuteAvailable":bool(minute_ok),
            "insideObservedMinuteRange":len(covered),
            "exactMinuteStartPresent":sum(t in minute_starts for t in covered),
            "outsideOrUnavailable":len(bad)-len(covered)
        },
        "sessionMinutes":{k:[[base.minute(a),base.minute(b)] for a,b in session[k]] for k in ("day","night")}
    }

KNOWN_ERRORS={"SESSION_BUCKET_MISMATCH","RECENT_COMPLETENESS_UNVERIFIED","HISTORY_SEQUENCE_INVALID","OHLC_INVALID","FUTURE_TIMESTAMP","INSUFFICIENT_CLOSED_HISTORY","INSUFFICIENT_SNAPSHOT_HISTORY","OVERLAPPING_BAR","CALENDAR_EMPTY","MISSING_SECRETS","CONTRACT_NOT_UNIQUE_OR_NOT_LISTED","SELF_TEST_FAILED","ValueError","TypeError","KeyError","TimeoutError","TqTimeoutError","ConnectionError","RuntimeError","OSError","AttributeError","IndexError","SESSION_ORDER","SESSION_FORMAT"}
def err(v):
    return None if v is None else v if isinstance(v,str) and v in KNOWN_ERRORS else "UNCLASSIFIED_ERROR"

def child(out_path):
    verify_base()
    report={"version":VERSION,"symbol":SYMBOL,"period":60,"mode":"DIAGNOSTIC_ONLY","formalSignalsEnabled":False,"eligibleForPromotion":False,"independentExchangeVerified":False,"rawHistoryExport":False}
    original=base.collect
    minute_starts=set()
    minute_ok=False
    evidence=None
    calls=[]
    def wrapped(df,p,session,calendar,quote_ms,quote_price,as_of):
        nonlocal minute_ok,evidence
        calls.append(p)
        result=original(df,p,session,calendar,quote_ms,quote_price,as_of)
        if p==1 and result.get("status")=="OK":
            minute_ok=True
            minute_starts.update(r["startTs"] for r in result.get("rows",[]))
        if p==60 and result.get("error")=="SESSION_BUCKET_MISMATCH":
            starts=[]
            for r in df.itertuples(index=False):
                if not math.isfinite(float(r.datetime)) or r.datetime<=0:continue
                t=int(r.datetime)//1000000
                if t<=as_of:starts.append(t)
            evidence=inspect(starts,p,session,calendar,minute_starts,minute_ok)
            if evidence["unexpectedCount"]!=result.get("unexpectedCount"):
                raise ValueError("DIAGNOSTIC_COUNT_MISMATCH")
        return result
    with tempfile.TemporaryDirectory(prefix="v52-cf-private-") as private:
        raw=pathlib.Path(private)/"market.json"
        os.environ["TQ_QUERY_JSON"]=json.dumps({"symbol":SYMBOL,"periods":[60],"backtest":False})
        os.environ["TQ_RESULT_PATH"]=str(raw)
        base.collect=wrapped
        try:
            base.main()
            r=json.loads(raw.read_text(encoding="utf8"))
            p=next((x for x in r.get("periods",[]) if x.get("period")==60),{})
            report.update({
                "collectorStage":r.get("stage") if r.get("stage") in {"START","AUTH","CONTRACT","CALENDAR","DATA","COMPLETE"} else "UNKNOWN",
                "collectorError":err(r.get("error")),
                "contractVerified":r.get("contract",{}).get("code","").upper()=="CZCE.CF705",
                "snapshotAt":r.get("snapshotAt") if isinstance(r.get("snapshotAt"),str) and len(r["snapshotAt"])==19 else None,
                "minuteValidation":r.get("minuteValidation",{}).get("status") if r.get("minuteValidation",{}).get("status") in {"OK","FAILED"} else None,
                "periodStatus":p.get("status") if p.get("status") in {"OK","FAILED"} else None,
                "periodError":err(p.get("error")),
                "unexpectedCount":p.get("unexpectedCount") if isinstance(p.get("unexpectedCount"),int) else None,
                "collectCalls":calls,
                "evidence":evidence
            })
        finally:
            base.collect=original
    # If a failure happens before the wrapper or the evidence is incomplete, expose it, never call it an acceptance.
    report["complete"]=bool(report.get("collectorStage")=="COMPLETE" and report.get("contractVerified") and calls==[1,60] and report.get("periodStatus") in {"OK","FAILED"} and (report.get("periodError")!="SESSION_BUCKET_MISMATCH" or (evidence is not None and report["unexpectedCount"]==evidence["unexpectedCount"])))
    pathlib.Path(out_path).write_text(json.dumps(report,ensure_ascii=False),encoding="utf8")
    return 0 if report["complete"] else 1

def main():
    if len(sys.argv)==3 and sys.argv[1]=="--child":
        return child(sys.argv[2])
    if os.environ.get("GITHUB_ACTIONS")!="true":raise SystemExit("CI_ONLY")
    start=time.monotonic()
    with tempfile.TemporaryDirectory(prefix="v52-cf-report-") as tmp:
        out=pathlib.Path(tmp)/"report.json"
        try:
            p=subprocess.run([sys.executable,__file__,"--child",str(out)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=180)
            if out.exists():
                report=json.loads(out.read_text(encoding="utf8"))
                if report.get("version")!=VERSION or report.get("symbol")!=SYMBOL or report.get("rawHistoryExport") is not False or report.get("formalSignalsEnabled") is not False or report.get("eligibleForPromotion") is not False:raise ValueError("REPORT_GATE")
                rc=0 if p.returncode==0 and report.get("complete") is True else 1
            else:
                report={"version":VERSION,"symbol":SYMBOL,"complete":False,"reason":"COLLECTOR_CHILD_FAILED","formalSignalsEnabled":False,"rawHistoryExport":False,"eligibleForPromotion":False};rc=1
        except (subprocess.TimeoutExpired,ValueError,OSError):
            report={"version":VERSION,"symbol":SYMBOL,"complete":False,"reason":"DIAGNOSTIC_PROCESS_FAILED","formalSignalsEnabled":False,"rawHistoryExport":False,"eligibleForPromotion":False};rc=1
    report["elapsedMs"]=round((time.monotonic()-start)*1000)
    folder=pathlib.Path("v52-cf-session-results");folder.mkdir(exist_ok=True)
    (folder/"report.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf8")
    print("V52_CF_SESSION_BEGIN");print(json.dumps(report,ensure_ascii=False));print("V52_CF_SESSION_END")
    return rc
if __name__=="__main__":raise SystemExit(main())
