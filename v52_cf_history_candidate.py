"""CF2705 60M candidate only; original collector gates run before and after strict identity isolation."""
import hashlib,json,math,os,pathlib
import tq_collect as base
import contract_history as identity

def verify(module,expected):
    data=pathlib.Path(module.__file__).read_bytes()
    if hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()!=expected:
        raise ValueError("FROZEN_BLOB_MISMATCH")

def candidate_collect(original,df,p,session,calendar,quote_ms,quote_price,as_of):
    before=original(df,p,session,calendar,quote_ms,quote_price,as_of)
    evidence={"period":p,"baselineStatus":before.get("status"),"baselineError":before.get("error"),"isolated":0,"attempted":False,"decision":"BASELINE_UNCHANGED"}
    if p!=60 or before.get("status")!="FAILED" or before.get("error")!="SESSION_BUCKET_MISMATCH":
        return before,evidence
    # Original collector already checked price validity, chronological order, full ID continuity
    # and future timestamps before returning SESSION_BUCKET_MISMATCH.
    records=[]
    positions=[]
    for i,r in enumerate(df.itertuples(index=False)):
        if not math.isfinite(float(r.datetime)) or r.datetime<=0:continue
        t=int(r.datetime)//1000000
        if t>as_of:
            evidence["decision"]="SNAPSHOT_TAIL_UNCHANGED"
            return before,evidence
        if hasattr(r,"symbol") and r.symbol!="CZCE.CF705":
            evidence["decision"]="ROW_SYMBOL_MISMATCH"
            return before,evidence
        if hasattr(r,"duration") and r.duration!=3600:
            evidence["decision"]="ROW_DURATION_MISMATCH"
            return before,evidence
        records.append({"id":int(r.id),"startTs":t})
        positions.append(i)
    try:
        lower,upper=identity.contract_window(2027,5,min(calendar))
        kept,meta=identity.isolate_history(records,lower,upper)
    except (ValueError,TypeError,OverflowError):
        evidence["decision"]="IDENTITY_WINDOW_REJECTED"
        return before,evidence
    removed=meta["excludedPrefix"]
    evidence.update({"observed":len(records),"retained":len(kept),"windowLower":base.label(lower),"windowUpperExclusive":base.label(upper),"listingDateVerified":False})
    # No generic deletion of bad rows: only contiguous out-of-window prefix from
    # precisely the demonstrated older delivery-code month. Every other anomaly stays blocked.
    if not removed or removed!=before.get("unexpectedCount") or len(kept)<400 or any(base.dt(r["startTs"]).strftime("%Y-%m")!="2017-05" for r in records[:removed]):
        evidence["decision"]="PREFIX_NOT_FULLY_EXPLAINED"
        return before,evidence
    if any(r["startTs"]>=lower for r in records[:removed]) or records[removed:]!=kept:
        evidence["decision"]="NON_PREFIX_ISOLATION_DENIED"
        return before,evidence
    evidence.update({"attempted":True,"isolated":removed,"excludedMonth":"2017-05","firstRetained":base.label(kept[0]["startTs"]),"lastRetainedStart":base.label(kept[-1]["startTs"])})
    # Same data object, same quote/calendar/as-of, no extra network request and no rewritten values.
    after=original(df.iloc[positions[removed:]].copy(),p,session,calendar,quote_ms,quote_price,as_of)
    evidence["candidateStatus"]=after.get("status")
    evidence["candidateError"]=after.get("error")
    if after.get("status")!="OK" or after.get("missingCount")!=0 or after.get("recentMissingCount")!=0 or after.get("count",0)<400:
        evidence["decision"]="ORIGINAL_GATES_REJECTED"
        return before,evidence
    evidence["decision"]="PREFIX_ISOLATED_ORIGINAL_COLLECTOR_PASSED"
    return after,evidence

def main():
    if os.environ.get("GITHUB_ACTIONS")!="true" or os.environ.get("AUDIT_SYMBOL")!="CF2705":
        raise SystemExit("CANDIDATE_CI_ONLY")
    verify(base,"ac7c922e21de74f6c7701adc5c1db114c931a55f")
    verify(identity,"4b2a17a32b54d946a4d75f583c1dbcbb81c5c022")
    q=json.loads(os.environ["TQ_QUERY_JSON"])
    if q.get("symbol")!="CF2705" or q.get("periods")!=[5,15,30,60] or q.get("backtest") is not False:
        raise SystemExit("CANDIDATE_QUERY_REJECTED")
    original=base.collect
    evidence=[]
    def wrapped(df,p,session,calendar,quote_ms,quote_price,as_of):
        result,rec=candidate_collect(original,df,p,session,calendar,quote_ms,quote_price,as_of)
        evidence.append(rec)
        return result
    base.collect=wrapped
    try:
        base.main()
        file=pathlib.Path(os.environ["TQ_RESULT_PATH"])
        report=json.loads(file.read_text(encoding="utf8"))
        if report.get("contract",{}).get("code")!="CZCE.CF705" or report["contract"].get("deliveryYear")!=2027 or report["contract"].get("deliveryMonth")!=5:
            raise ValueError("CONTRACT_IDENTITY_REJECTED")
        report["v52CandidateEvidence"]=evidence
        file.write_text(json.dumps(report,ensure_ascii=False,allow_nan=False),encoding="utf8")
    finally:
        base.collect=original
if __name__=="__main__":main()
