---
id: spark-ios-skan-attribution-prd
project: 星火增长
role: team
rule_key: spark_ios_skan_mapping
status: approved
valid_from: 2026-10-12
valid_to: null
supersedes: []
owner: 渠道投放与归因组-赵铭
---
# 星火增长｜iOS SKAdNetwork 4.0 转化值映射与回传归因方案 PRD

## 1. 背景与接入目标

目前星火增长 iOS 端 ATT（App Tracking Transparency）授权率仅维持在 **27.4%**，超过七成 iOS 付费买量用户无法获取 IDFA。为保障巨量引擎、腾讯广告、Apple Search Ads 等核心渠道的 oCPA 模型出价准确度，本方案全面升级至 Apple **SKAdNetwork（SKAN）4.0** 协议，统一规范 3 次回传窗口与 64 档精细转化值（Fine Conversion Value）映射编码。

## 2. 三次 Postback 窗口策略设计

| 回传序号 | 观测窗口期 | 随机延迟回传 | 回传携带值类型 | 核心业务建模用途 |
| --- | --- | --- | --- | --- |
| **Postback 1** | 激活后 `0 – 48 小时` | 24 – 48 小时 | Fine Value（0–63）或 Coarse Value（low/medium/high） | 核心优化目标：次留 + 首单转化 + 早期深度活跃 |
| **Postback 2** | 激活后 `第 3 – 7 天` | 24 – 144 小时 | 仅 Coarse Value（low/medium/high） | 校验 7 日留存与复购质量 |
| **Postback 3** | 激活后 `第 8 – 35 天` | 24 – 144 小时 | 仅 Coarse Value（low/medium/high） | 评估 30 日 LTV 达标与高价值老客沉淀 |

- **锁定窗口（LockWindow）策略**：为了加快信息流媒体模型冷启动，当用户在激活后 **24 小时内** 已达成最高价值档位（完成实付 ≥ 29 元首单且次日活跃）时，客户端调用 `updatePostbackConversionValue` 主动触发 `lockWindow = true`，将 Postback 1 回传提前 24 小时送达媒体。

## 3. Postback 1 精细值（0–63）位图编码规范

客户端将 6-bit（0–63）精细转化值划分为 **“关键转化事件阶梯 + 首单实付金额区间”** 组合编码，仅允许单调递增更新：

- `0`：仅激活打开 App，未完成注册；
- `1 – 15`：完成注册未下单，按 48 小时内累计有效浏览时长与完成新手任务数分级（`1–5` 轻度浏览、`6–10` 完成次日启动、`11–15` 完成次留且参与签到/领券）；
- `16 – 47`：48 小时内完成首单支付，按订单实付净额每 5 元一档向上映射（覆盖 5 元至 160 元区间）；
- `48 – 63`：48 小时内完成 **≥ 2 笔订单** 或单笔实付 **> 160 元** 的高价值新客（叠加是否开启通知权限标志位）。

## 4. 低人群匿名度（Crowd Anonymity）应对与防作弊

1. **Coarse Value 兜底映射**：当单条广告计划日安装量不足导致 Apple 判定匿名度处于 Tier 1（仅回传 Coarse 值）时，统一映射为 `low = 仅注册`、`medium = 次留或首单 < 20 元`、`high = 首单 ≥ 20 元或 7 日复购`。
2. **投放结构约束**：iOS 买量投放同学须将单条计划日预算集中在 **≥ 3,000 元** 或确保单计划日激活 ≥ **80 个**，避免过度拆分零散计划导致落入 Tier 0（无转化值回传）造成模型黑盒空跑。
3. **服务端验签**：所有 SKAN Postback 回传必须先经服务端验证 Apple ECDSA 数字签名，校验失败或重复 `transaction-id` 一律丢弃不入归因表。
