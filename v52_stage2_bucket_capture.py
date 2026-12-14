"""Read-only one-off: retain original collector and privately capture its already fetched 1M rows."""
import os,json,hashlib
from pathlib import Path
from datetime import date,timedelta
import tq_collect as base
import v52_stage2_reference as ref
SYMBOLS={"SH2701":"CZCE.SH701","AU2702":"SHFE.au2702"}
DAYS=[date(2026,12,d) for d in (8,9,10,11,14)]
PREV=[date(2026,12,d) for d in (7,8,9,10,11)]
def sessions_for(symbol,session,calendar):
    day=[(540,615),(630,690),(810,900)]
    night=[(1260,1590 if symbol=="AU2702" else 1380)]
    def minutes(rs):return {m for a,b in rs for m in range(a,b)}
    if minutes([(base.minute(a),base.minute(b)) for a,b in session["day"]])!=minutes(day) or minutes([(base.minute(a),base.minute(b)) for a,b in session["night"]])!=minutes(night):raise ValueError("SESSION_REFERENCE_MISMATCH")
    def ms(d,m):return base.ms(base.datetime.combine(d,base.datetime.min.time(),base.TZ))+m*60000
    out=[]
    for td,prev in zip(DAYS,PREV):
        if not calendar.get(td) or not calendar.get(prev) or not ref.trading(td) or not ref.trading(prev) or prev in ref.NO_NIGHT or base.next_weekday(prev)!=td:raise ValueError("CALENDAR_REFERENCE_MISMATCH")
        for d,ranges in [(prev,night),(td,day)]:
            for a,b in ranges:out.append({"start":ms(d,a),"end":ms(d,b),"tradingDate":str(td)})
    return out
def main():
    q=json.loads(os.environ["TQ_QUERY_JSON"]);s=q.get("symbol")
    if os.environ.get("GITHUB_ACTIONS")!="true" or os.environ.get("GITHUB_RUN_ATTEMPT")!="1" or s not in SYMBOLS or q.get("periods")!=[30,60] or q.get("backtest") is not False or os.environ.get("AUDIT_SYMBOL")!=s:raise SystemExit("BUCKET_SCOPE")
    b=Path(base.__file__).read_bytes()
    if hashlib.sha1(b"blob "+str(len(b)).encode()+b"\0"+b).hexdigest()!="ac7c922e21de74f6c7701adc5c1db114c931a55f":raise SystemExit("FROZEN_COLLECTOR")
    original=base.collect;capture={}
    def wrapped(df,p,session,calendar,quote_ms,quote_price,as_of):
        r=original(df,p,session,calendar,quote_ms,quote_price,as_of)
        if p==1:
            capture["minute"]=r
            capture["sessions"]=sessions_for(s,session,calendar)
        return r
    base.collect=wrapped
    try:
        base.main()
        f=Path(os.environ["TQ_RESULT_PATH"]);r=json.loads(f.read_text(encoding="utf8"))
        if r.get("stage")=="COMPLETE" and r.get("contract",{}).get("code","").lower()==SYMBOLS[s].lower() and capture.get("minute",{}).get("status")=="OK" and capture.get("sessions"):
            # This is the original 0700 temporary collector directory, removed by collectTq.
            r["v52PrivateBucketEvidence"]=capture
        f.write_text(json.dumps(r,ensure_ascii=False,allow_nan=False),encoding="utf8")
    finally:base.collect=original
if __name__=="__main__":main()
