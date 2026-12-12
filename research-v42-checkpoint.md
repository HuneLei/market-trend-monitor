# V4.2 research checkpoint — 2026-12-12
Status: V4.1 cross-product screening completed with failed jobs; V4.2 targeted data evidence running. No promotion; stable branch and formal signal lock unchanged.

Sources:
- First round 48940829958, summary artifact 16602577979: 32/32 reports; all 30M and 60M comparisons failed research gate.
- Second round 48958852801, summary artifact 16610079708 (downloaded report.md and summary.json, corroborated by summarize job 150585552599); 20/21 reports, AP2705 missing (collector unavailable, underlying cause unknown); PF2705 fails all six periods, latest close matches but historical OHLC mismatches. Seven contracts have 15–240M session bucket mismatches with some timestamps in 2017; calendar/identity/session causes need differentiation, not assumed.
- 14 usable unseen-product contracts' individual summary artifacts checked. 5M/15M/30M/60M/120M/240M usable counts: 14/12/12/12/11/11; historical bars 108752/50663/26246/15053/11817/6366; 72/126 usable period-contract pairs, 5 diagnostic-only, 41 blocked, 2 insufficient, 6 missing. Summed bars across timeframes overlap and are not independent.
- Second-round fixed candidates, active-sample hit / prior bar / matched V4 / coverage / conditional directional hit / 1ATR favorable-first / adverse-first / both / timeout:
  - 5M/8 STRUCTURE: 39.41/34.47/35.90/79.41/51.13%; 3410/3368/138/630; screen pass.
  - 5M/16 STRUCTURE: 43.86/36.16/38.78/78.82/51.52%; 1798/1826/70/45; screen pass.
  - 15M/4 STRUCTURE: 33.95/34.38/32.20/70.92/50.50%; 2293/2234/87/1669; fail.
  - 15M/8 STRUCTURE_EMA_AGREE: 38.01/35.63/38.01/36.07/48.99%; 702/731/27/137; fail.
  - 15M/16 STATE_GATED: 40.90/33.77/40.90/34.25/47.91%; 359/366/18/15; fail.
  - 120M/4 V4_DIRECTION: 35.39/33.78/35.39/87.35/50.80%; 738/692/13/360; screen pass, legacy itself, not improvement.
  - 240M/1 STRUCTURE_EMA_AGREE: 20.01/23.39/20.01/41.90/49.01%; 290/301/11/1262; fail.
  - 240M/4 STRUCTURE_EMA_AGREE: 35.23/33.92/35.23/41.21/46.40%; 195/185/8/69; fail.
- V4 legacy at 4 bars ahead on its active sample (different sample from candidate; don't compare directly): period | active | coverage | hit | prior bar hit | directional hit | 1ATR win/loss/both/timeout
  - 5M | 16490 | 86.71% | 32.18% | 33.81% | 48.55% | 5886/5810/259/4535
  - 15M | 7825 | 88.33% | 30.63% | 38.53% | 49.41% | 2539/2651/95/2540
  - 30M | 3989 | 87.00% | 32.54% | 36.02% | 48.87% | 1452/1457/44/1036
  - 60M | 2304 | 87.64% | 33.59% | 33.90% | 49.30% | 894/871/30/509
  - 120M | 1803 | 87.35% | 35.39% | 33.78% | 50.80% | 738/692/13/360
  - 240M | 929 | 83.77% | 36.06% | 30.57% | 48.20% | 385/374/12/158
Method: 300-bar causal window; first 30% warmup, remaining 70% holdout by product; stride equals horizon; +/-0.5 ATR neutral. Directional accuracy excludes neutral realized outcomes; 1ATR first-touch includes both and timeout separately. No labeled state ground truth, no independent exchange data, no independent future time validation, no proof of profitability. No 30M/60M locked candidate in second round; V4 baseline calculated from individual artifacts. No selection based on these results for a supposedly independent temporal test.

V4.2:
- aeb5489a04fb234a62c932d672b03982f651facf: calendar coverage diagnostic, field-wise OHLC mismatch counts, no relaxed acceptance.
- 120903d0a72c17010167079234a10641d1803e4b: read-only JS evidence probe with synthetic assertions; distinct overlap/full history/exchange/identity flags; sanitized collector error codes.
- c8728b49f056452cecfc3df17ce39b00d3188cc5: targeted 11-contract workflow (9 problem contracts, 2 controls), no raw market bars uploaded.
- Run https://github.com/HuneLei/market-trend-monitor/actions/runs/48962434754 in progress at checkpoint. Next: check synthetic and evidence jobs, diagnose failed periods and missing report; do not retry while running or start V4.3 before V4.2 audit. Do not merge or claim independent accuracy.
