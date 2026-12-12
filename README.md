# Market Trend Monitor V3.0（研究版）

按需查询国内期货合约，基于 Price Action、EMA20 与 ATR 分析市场结构、趋势和风险。JavaScript / Node.js 22，无额外 AI API，不自动交易、不创建定时任务。

## 使用方法

GitHub Actions → V3.0 On-demand Price Action → Run workflow → query，输入：

- 分析 SH2701 15M 60M
- 分析 RU2705 5M 15M 60M
- 回测 SH2701 15M 60M
- 验证 SH2701 15M 60M

本地 Node.js 22：

```sh
node analyze.mjs SH2701 15 60
node analyze.mjs 回测 SH2701 15M 60M
node analyze.mjs 验证 SH2701 15M 60M
```

支持 5/15/30/60 分钟。未指定周期默认 15/60M；必须使用明确合约代码，不自动识别主力，国际现货黄金 XAUUSD 不支持。直接输入优先于 MARKET_QUERY_JSON 与 query.json；空输入沿用 query.json。快速模式默认不回测，研究模式包含时间顺序留出样本，验证模式加入八种参数敏感度场景。

## 输出

- reports/report-zh.md：中文研究报告，Actions Summary 同步显示。
- reports/report.json：完整结构化记录、数据可靠性和验收检查。
- reports/<symbol>-<period>M.svg：仅可用周期的最近80根真实K线与EMA20。

Actions 附件保留14天。异常周期不出正常趋势图，不纳入回测；价格量级异常的备用源不被采信。最新同时间价格冲突、已识别的交易时段或完整性异常、过期行情均封锁对应周期。跨源异常不代表已证明哪一个来源正确。

## 研究与限制

- 新浪分钟接口为主，东方财富仅作候选诊断；不自动替换。历史价格差异尚未解决。
- 交易日历模板仅覆盖2026年六个品种，实际节假日、特殊交易时段和数据商聚合仍需独立核验。
- 所有正式交易信号固定关闭；不提供自动下单。通过内置测试不代表策略具有盈利能力。
- 回测采用收盘时间戳研究假设、2R目标、固定规则与成本情景；不等同实际成交。真实历史费用、涨跌停和流动性尚未建模。
- 六品种研究工作流只在手动运行或修改工作流时触发，不是定时监控。
