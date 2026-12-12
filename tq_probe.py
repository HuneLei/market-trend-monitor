"""Read-only TqSdk validation; never print credentials or raw SDK exceptions."""
import json, math, os, time, re, socket, ssl
from importlib.metadata import version
from datetime import datetime, timezone, timedelta
from pathlib import Path
from tqsdk import TqApi, TqAuth

TZ=timezone(timedelta(hours=8))
CASES={"AL2705":"SHFE.al2705","AU2702":"SHFE.au2702","MA2701":"CZCE.MA701","SH2701":"CZCE.SH701"}
out={"provider":"TqSdk","stage":"AUTH","cases":[],"authenticated":False}
dest=Path(os.environ["TQ_RESULT_PATH"])
def save():
    dest.write_text(json.dumps(out,ensure_ascii=False,allow_nan=False),encoding="utf-8")
def diagnose(exc):
    msg=str(exc).lower()
    status_match=re.search(r"用户权限认证失败\s*\(\s*(\d{3})",msg)
    status=int(status_match.group(1)) if status_match else getattr(getattr(exc,"response",None),"status_code",None)
    if not isinstance(status,int) or not 100<=status<=599: status=None
    # Emit only allowlisted categories and HTTP status; never emit server body or token.
    if any(k in msg for k in ("invalid user credentials","用户名或密码错误","账号或密码错误","用户名或密码不正确","账号密码错误","invalid username or password")):
        code="INVALID_CREDENTIALS"
    elif any(k in msg for k in ("account is not fully set up","account disabled","account is disabled","email not verified","未激活","账号禁用","账户禁用","未验证邮箱")):
        code="ACCOUNT_ACTIVATION_OR_DISABLED"
    elif status==429: code="RATE_LIMIT"
    elif status is not None and status>=500: code="AUTH_SERVICE_ERROR"
    elif any(k in msg for k in ("不支持查看","不支持交易","需要购买","permission denied","insufficient_scope","权限不足","授权到期")):
        code="ENTITLEMENT_DENIED"
    elif any(k in msg for k in ("certificate verify failed","sslerror","tls","certificate")): code="TLS_ERROR"
    elif any(k in msg for k in ("name resolution","getaddrinfo","nameresolutionerror","failed to resolve")): code="DNS_ERROR"
    elif isinstance(exc,TimeoutError) or any(k in msg for k in ("timeout","timed out","超时")): code="TIMEOUT"
    elif any(k in msg for k in ("connection","连接失败","连接断开")): code="CONNECTION_ERROR"
    elif status in (401,403): code="AUTH_REJECTED_UNSPECIFIED"
    elif status==400: code="AUTH_BAD_REQUEST"
    elif "invalid_grant" in msg: code="INVALID_GRANT_UNSPECIFIED"
    elif any(k in msg for k in ("认证","登录失败","authentication","unauthorized","password","密码")): code="AUTH_OTHER"
    else: code="OTHER_ERROR"
    return {"code":code,"httpStatus":status,"exceptionClass":type(exc).__name__}
def category(exc):
    return diagnose(exc)["code"]
def secret_checks():
    u=os.environ.get("TQ_USERNAME","");p=os.environ.get("TQ_PASSWORD","")
    return {"usernamePresent":bool(u),"passwordPresent":bool(p),"usernameOuterWhitespace":u!=u.strip(),"passwordOuterWhitespace":p!=p.strip(),"usernameLooksLikePhone":bool(re.fullmatch(r"(?:\+86)?1\d{10}",u))}
def self_test():
    cases=[
      ("用户权限认证失败 (403, {'error_description':'用户名或密码错误'})","INVALID_CREDENTIALS",403),
      ("用户权限认证失败 (400, {'error_description':'Account is not fully set up'})","ACCOUNT_ACTIVATION_OR_DISABLED",400),
      ("用户权限认证失败 (403, {'error':'unknown'})","AUTH_REJECTED_UNSPECIFIED",403),
      ("用户权限认证失败 (429, {})","RATE_LIMIT",429),
      ("您的账户不支持查看行情数据，需要购买后才能使用","ENTITLEMENT_DENIED",None),
      ("certificate verify failed","TLS_ERROR",None),
      ("connection timed out","TIMEOUT",None)]
    return all((d:=diagnose(Exception(m)))["code"]==c and d["httpStatus"]==h for m,c,h in cases)
class DiagnosticAuth(TqAuth):
    def login(self):
        out["stage"]="SDK_LOGIN"
        save()
        try:
            result=super().login()
        except Exception as e:
            out["authDiagnostic"]=diagnose(e)
            save()
            raise
        out["authenticated"]=True
        out["stage"]="SDK_SESSION_SETUP"
        save()
        return result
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
    out["sdkVersion"]=version("tqsdk")
    out["diagnosticTestsPassed"]=self_test()
    out["secretChecks"]=secret_checks()
    save()
    if not out["diagnosticTestsPassed"]: raise RuntimeError("Diagnostic self-test failure")
    auth=DiagnosticAuth(os.environ["TQ_USERNAME"],os.environ["TQ_PASSWORD"])
    api=TqApi(auth=auth,disable_print=True)
    out["authenticated"]=True
    out["stage"]="MARKET_DATA"
    try:
        expiry=auth.expire_datetime
        out["entitlement"]={"expiresAt":expiry.isoformat(),"expired":expiry<datetime.now(expiry.tzinfo)}
    except Exception as e:
        out["entitlementError"]=diagnose(e)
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
    out["failedStage"]=out["stage"];out["stage"]="FAILED";out["error"]=category(e);out["diagnostic"]=diagnose(e);save()
finally:
    if api is not None:
        try: api.close()
        except Exception: pass
