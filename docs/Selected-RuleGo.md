# 六份 RuleGo 规则同步

每 24 小时检查一次，计划北京时间每天 08:00，由统一任务依次运行；实际 GitHub 调度可能延迟。
每份文件独立下载和校验，失败时只保留该文件的上一版。
Proxy.list 只保留 RuleGo Proxy 上游中未被仓库 Intelligence.list 收录的有效规则，按规则类型、值和选项查重。Intelligence 独立读取完整的 RuleGo Proxy 上游。X.list 从仓库 Intelligence.list 提取 xAI 段，其余四份规则原样同步。

| 本仓库文件 | 规则来源（外部路径来自 ConnersHua/RuleGo master） |
|---|---|
| Ruleset/PayPal.list | Surge/Ruleset/Extra/PayPal.list |
| Ruleset/Proxy+.list | Surge/Ruleset/Proxy+.list |
| Ruleset/Proxy.list | Surge/Ruleset/Proxy.list |
| Ruleset/Telegram.list | Surge/Ruleset/Extra/Telegram.list |
| Ruleset/WeChat.list | Surge/Ruleset/Extra/WeChat.list |
| Ruleset/X.list | 本仓库 Ruleset/Intelligence.list 的 # xAI 段 |

X.list 包含 xAI 主规则及 X (Twitter) 子分组，顺序随 Intelligence.list 更新。PayPal 的 USER-AGENT 和 Proxy+ 的 GEOIP 规则也保留。
运行日志记录每个文件的规则数量及 SHA-256，仅内容变化时提交。
不修改 AI、Apple、Direct、Google、T-Mobile 或已有流媒体规则。

所有现有个人仓库订阅地址保持不变，沿用各规则原有的 Surge 策略组。
Surge 按自身规则集刷新设置拉取仓库新版。
不要直接编辑这些生成文件，后续同步会恢复为上游内容。
Actions → Update upstream rules and modules → Run workflow 可手动执行。
公开仓库长期无活动导致 GitHub 停用定时任务时，需在 Actions 中重新启用。

> 更新时间统一说明：所有定时检查由 `Daily updates at 08 China time` 在北京时间每天 08:00（UTC 当天 00:00）启动，按顺序运行；统一原样同步流程保留手动和配置变更触发，不再单独设定 cron。具体开始时间可能受 GitHub 调度延迟影响。
