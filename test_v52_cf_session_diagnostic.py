import datetime, unittest
import tq_collect as base
from v52_cf_session_diagnostic import inspect,verify_base
class Evidence(unittest.TestCase):
    def test_frozen(self):
        verify_base()
    def test_hypotheses(self):
        # Synthetic calendar deliberately suppresses Friday night before a closed Monday.
        fri=datetime.date(2026,12,11);mon=datetime.date(2026,12,14);tue=datetime.date(2026,12,15)
        cal={fri:True,mon:False,tue:True}
        session={"day":[["09:00:00","10:15:00"],["10:30:00","11:30:00"],["13:30:00","15:00:00"]],"night":[["21:00:00","23:00:00"]]}
        ms=lambda x:base.ms(datetime.datetime.fromisoformat(x+"+08:00"))
        starts=[ms("2026-12-11T09:00:00"),ms("2026-12-11T10:30:00"),ms("2026-12-11T21:00:00"),ms("2026-12-14T09:00:00"),ms("2026-12-15T07:19:00")]
        r=inspect(starts,60,session,cal,set(starts[:3]),True)
        self.assertEqual(r["unexpectedCount"],4)
        self.assertEqual(r["hypothesisCoverage"],{"allowNightsOnAllProviderTradingDates":1,"anchorEachSegmentOnProviderTradingDates":1,"ignoreProviderCalendarDateFilter":2})
        self.assertEqual(sum(r["exclusiveHypotheses"].values()),4)
        self.assertEqual(r["minuteCoverage"]["insideObservedMinuteRange"],2)
        self.assertEqual(r["minuteCoverage"]["exactMinuteStartPresent"],2)
        self.assertEqual(r["distinctNaturalDates"],3)
        self.assertNotIn("rows",r)
        self.assertEqual(inspect(starts,60,session,cal,set(),False)["minuteCoverage"]["outsideOrUnavailable"],4)
if __name__=="__main__":unittest.main()
