# Market Trend Monitor V3.2（研究版）

天勤 TqSdk 作为默认主行情源，新浪仅用于辅助诊断。JavaScript / Node.js 22 分析引擎，Python 3.11 / TqSdk 3.10.6 只读采集；无 AI API、无自动下单、无定时查询。

## 使用方式

GitHub Actions → V3.2 On-demand Price Action → Run workflow → query：

- 分析 AL2705 15M 60M
- 分析 AU2702 5M 15M 30M 60M
- 回测 SH2701 15M 60M
- 验证 MA2701 15M 60M

支持 5/15/30/60 分钟，默认15/60M。通过天勤在市期货目录匹配六个国内期货交易所的明确合约，核对交割年月，拒绝不唯一、未上市和已退市合约。郑商所三位代码自动转换。不自动识别主力或支持国际现货黄金 XAUUSD。自然语言指令优先于 MARKET_QUERY_JSON 与 query.json。

本地：安装 Node.js 22、Python 3.11 并执行 `python -m pip install tqsdk==3.10.6`；在安全环境变量中配置 TQ_USERNAME、TQ_PASSWORD，再执行 `node analyze.mjs AL2705 15 60`。不要将密钥写入源代码、命令行、日志。GitHub Actions 使用 repository secrets，无需提交账户资料。

## 行情与时间定义

- 保留天勤原始起始时间 startTs/startTime；按照合约交易时段及供应商交易日历的规则推算 endTs，分析和回测使用 endTs。
- 跨午夜保留自然日；夜盘跨假期按下一工作日是否交易作保守推算。交易日历与时段规则仍待独立验证。
- 最后一根 K 线需经过结束时间与90秒缓冲，且报价时间和收盘价相符；此前 K 线必须有后续序列及无重叠证据。未确认则不纳入。
- 无法核对合约、异常时段、序列断裂、近期缺失及最近收盘价格冲突均封锁对应周期。低流动性合约可能因无成交而被保守拒绝。
- 新浪仅诊断，未来时间戳或量级异常时不采信，不自动替代天勤；不同 K 线聚合方式可能导致差异。
- 研究回测使用会话推算的收盘时间与因果顺序、合约元数据及成本假设；不模拟涨跌停流动性、真实手续费等。
- 本地可显式设 MARKET_PROVIDER=SINA 使用旧数据源诊断；不是自动降级。

## 输出

- reports/report-zh.md：中文研究报告及 Actions Summary。
- reports/report.json：结构化分析、数据可靠性、合约及交易时段元数据。
- reports/<symbol>-<period>M.svg：仅正常周期最近80根K线、EMA20。

快速查询默认不回测；回测模式包含时间顺序留出样本，验证模式加入参数敏感度场景。报告附件保留14天。七品种研究工作流仅手动或修改工作流时运行，非定时任务。正式交易信号固定关闭，单次成功不代表长期稳定性或策略盈利能力。
