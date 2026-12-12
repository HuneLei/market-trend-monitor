"""Read-only TqSdk validation; never print credentials or raw SDK exceptions."""
import json, math, os, time
from datetime import datetime, timezone, timedelta
from pathlib import Path
from tqsdk import TqApi, TqAuth

TZ=timezone(timedelta(hours=8))
CASES={"AL2705":"SHFE.al2705","AU2702":"SHFE.au2702","MA2701":"CZCE.MA701","SH2701":"CZCE.SH701"}
out={"provider":"TqSdk","stage":"AUTH","cases":[],"authenticated":False}
dest=Path(os.environ["TQ_RESULT_PATH"])
def save():
    dest.write_text(json.dumps(out,ensure_ascii=False,allow_nan=False),encoding="utf-8")
def category(exc):
    message=str(exc).lower()
    if any(k in message for k in ("password","authentication","unauthorized","密码","认证","登录失败")): return "AUTH_OR_PERMISSION"
    if any(k in message for k in ("timeout","timed out","超时","connection","连接")): return "NETWORK_OR_TIMEOUT"
    if any(k in message for k in ("权限","permission","授权")): return "PERMISSION"
    return type(exc).__name__
def local(ns):
    return datetime.fromtimestamp(ns/1e9,TZ).strftime("%Y-%m-%d %H:%M:%S")
def collect(df,p):
    records=[]
    placeholders=0
    for r in df.itertuples(index=False):
        if not math.isfinite(float(r.datetime)) or r.datetime<=0:
            placeholders+=1
            continue
        ns=int(r.datetime)
        prices=[float(getattr(r,k)) for k in ("open","high","low","close")]
        if not all(math.isfinite(v) and v>0 for v in prices) or prices[1]<max(prices) or prices[2]>min(prices):
            raise ValueError("OHLC validation")
        records.append(dict(id=int(r.id),ts=ns//1000000,time=local(ns),open=prices[0],high=prices[1],low=prices[2],close=prices[3]))
    if len(records)<101: raise ValueError("Insufficient history")
    if any(b["ts"]<=a["ts"] or b["id"]!=a["id"]+1 for a,b in zip(records,records[1:])): raise ValueError("Nonconsecutive ID or timestamp")
    now=int(time.time()*1000)
    if any(r["ts"]>now for r in records): raise ValueError("Future timestamp")
    # Exclude the last provider bar, even on weekends. Start labels are preserved.
    # Also require the nominal duration to have elapsed, a conservative extra filter.
    closed=[r for r in records[:-1] if r["ts"]+p*60000<=now]
    if len(closed)<100: raise ValueError("Insufficient closed history")
    return {"status":"OK","period":p,"count":len(closed),"placeholders":placeholders,"excluded":len(records)-len(closed),"firstStart":closed[0]["time"],"lastStart":closed[-1]["time"],"lastClose":closed[-1]["close"],"latestProviderStart":records[-1]["time"],"latestProviderClose":records[-1]["close"],"rows":closed}
api=None
try:
    if not os.environ.get("TQ_USERNAME") or not os.environ.get("TQ_PASSWORD"):
        out["stage"]="MISSING_SECRETS";save();raise SystemExit(2)
    api=TqApi(auth=TqAuth(os.environ["TQ_USERNAME"],os.environ["TQ_PASSWORD"]),disable_print=True)
    out["authenticated"]=True
    out["stage"]="MARKET_DATA"
    save()
    for symbol,code in CASES.items():
        case={"symbol":symbol,"providerSymbol":code,"periods":[]}
        out["cases"].append(case)
        try:
            q=api.get_quote(code)
            case["quote"]={"symbol":str(q.instrument_id),"exchange":str(q.exchange_id),"datetime":str(q.datetime),"price":float(q.last_price) if math.isfinite(float(q.last_price)) else None}
        except Exception as e:
            case["quoteError"]=category(e)
        for p in ([5,15,30,60] if symbol=="SH2701" else [15,60]):
            try:
                df=api.get_kline_serial(code,p*60,data_length=1024)
                case["periods"].append(collect(df,p))
            except Exception as e:
                case["periods"].append({"period":p,"status":"FAILED","error":category(e)})
            save()
    out["stage"]="COMPLETE"
    save()
except Exception as e:
    out["stage"]="FAILED";out["error"]=category(e);save()
finally:
    if api is not None:
        try: api.close()
        except Exception: pass
