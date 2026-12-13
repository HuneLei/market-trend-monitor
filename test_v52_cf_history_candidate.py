import unittest
from datetime import date,datetime
import pandas as pd
import tq_collect as base
import contract_history as identity
from v52_cf_history_candidate import candidate_collect,verify
class Tests(unittest.TestCase):
    def test_frozen(self):
        verify(base,"ac7c922e21de74f6c7701adc5c1db114c931a55f")
        verify(identity,"4b2a17a32b54d946a4d75f583c1dbcbb81c5c022")
    def test_prefix(self):
        ts=lambda s:base.ms(datetime.fromisoformat(s+"+08:00"))
        old=ts("2017-05-15T09:00:00");start=ts("2026-10-01T09:00:00")
        df=pd.DataFrame([{"datetime":t*1000000,"id":i,"symbol":"CZCE.CF705","duration":3600,"close":100+i} for i,t in enumerate([old]+[start+i*3600000 for i in range(400)])])
        cal={date(2025,1,1):True}
        calls=[]
        def fake(frame,*args):
            calls.append(frame.copy())
            if len(frame)==401:return {"status":"FAILED","error":"SESSION_BUCKET_MISMATCH","unexpectedCount":1}
            return {"status":"OK","count":len(frame),"missingCount":0,"recentMissingCount":0}
        args=(60,{},cal,0,0,start+401*3600000)
        result,e=candidate_collect(fake,df,*args)
        self.assertEqual(result["status"],"OK");self.assertEqual(e["isolated"],1)
        self.assertTrue(calls[-1].equals(df.iloc[1:]));self.assertEqual(len(df),401)
        # Wrong decade month, wrong row symbol, an in-window additional anomaly,
        # and failed revalidation all retain the original failure.
        for bad in [df.assign(datetime=[ts("2017-04-15T09:00:00")*1000000]+df.datetime.tolist()[1:]),df.assign(symbol="OTHER")]:
            self.assertEqual(candidate_collect(fake,bad,*args)[0]["status"],"FAILED")
        def two(frame,*args):return {"status":"FAILED","error":"SESSION_BUCKET_MISMATCH","unexpectedCount":2}
        self.assertEqual(candidate_collect(two,df,*args)[0]["status"],"FAILED")
        def reject(frame,*args):
            return fake(frame,*args) if len(frame)==401 else {"status":"FAILED","error":"RECENT_COMPLETENESS_UNVERIFIED"}
        self.assertEqual(candidate_collect(reject,df,*args)[0]["status"],"FAILED")
        self.assertEqual(candidate_collect(fake,df,15,*args[1:])[1]["attempted"],False)
if __name__=="__main__":unittest.main()
