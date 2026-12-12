"""V4.2 conservative research bounds; not an exchange listing-date assertion."""
from datetime import datetime, timezone, timedelta
import math
TZ=timezone(timedelta(hours=8))
def contract_window(year,month,calendar_start):
    if not isinstance(year,int) or not 1<=month<=12:
        raise ValueError("INVALID_DELIVERY_MONTH")
    lower=max(datetime(year-2,month,1,tzinfo=TZ),datetime.combine(calendar_start,datetime.min.time(),TZ))
    # A research bound, not proof of listing. Current contracts only.
    upper=datetime(year+int(month==12),month%12+1,1,tzinfo=TZ)
    return int(lower.timestamp()*1000),int(upper.timestamp()*1000)
def isolate_history(records,lower,upper):
    if not records: raise ValueError("EMPTY_HISTORY")
    if any(b["startTs"]<=a["startTs"] for a,b in zip(records,records[1:])):
        raise ValueError("HISTORY_TIME_ORDER_INVALID")
    if any(r["startTs"]>=upper for r in records):
        raise ValueError("POST_DELIVERY_HISTORY")
    kept=[r for r in records if r["startTs"]>=lower]
    removed=len(records)-len(kept)
    if not kept: raise ValueError("NO_HISTORY_IN_CONTRACT_WINDOW")
    if any(b["id"]!=a["id"]+1 for a,b in zip(kept,kept[1:])):
        raise ValueError("HISTORY_SEQUENCE_INVALID")
    return kept,{"excludedPrefix":removed,"firstRetainedTs":kept[0]["startTs"],"lastRetainedTs":kept[-1]["startTs"],"lowerTs":lower,"upperTsExclusive":upper,"listingDateVerified":False,"policy":"Conservative maximum 24-month pre-delivery research window, clipped to known calendar; historical identity remains provisional"}
def test_window():
    from datetime import date
    lo,hi=contract_window(2027,5,date(2024,12,12))
    t=lambda y,m,d:int(datetime(y,m,d,tzinfo=TZ).timestamp()*1000)
    def fails(rows,err):
        try: isolate_history(rows,lo,hi);return False
        except ValueError as e:return str(e)==err
    old={"id":9,"startTs":t(2017,5,15)}
    a={"id":100,"startTs":t(2026,5,15)}
    b={"id":101,"startTs":t(2026,5,18)}
    kept,meta=isolate_history([old,a,b],lo,hi)
    return {"decadePrefixExcluded":kept==[a,b] and meta["excludedPrefix"]==1,"oldOnlyBlocked":fails([old],"NO_HISTORY_IN_CONTRACT_WINDOW"),"inWindowGapBlocked":fails([a,{**b,"id":103}],"HISTORY_SEQUENCE_INVALID"),"nonMonotonicBlocked":fails([a,old,b],"HISTORY_TIME_ORDER_INVALID"),"postDeliveryBlocked":fails([a,{"id":101,"startTs":hi}],"POST_DELIVERY_HISTORY"),"calendarClipped":contract_window(2027,5,date(2026,1,1))[0]==t(2026,1,1)}
if __name__=="__main__":
    results=test_window()
    print(results)
    if not all(results.values()): raise SystemExit(1)
