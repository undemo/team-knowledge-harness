---
id: global-ad-attribution-spec
project: 飞燕出海
role: team
rule_key: global_ad_attribution
status: approved
valid_from: 2026-11-15
valid_to: null
supersedes: []
owner: 海外投放增长-杜明哲
---
# 飞燕出海｜跨境广告投放归因口径与渠道数据校准规范

## 适用范围

适用于飞燕出海全球所有移动应用买量渠道（Meta Ads、Google App Campaigns、TikTok For Business、Apple Search Ads 及网盟 DSP）的新增安装（Install）、次日留存及 ROAS 核算，作为投放复盘、代理商返点结算与财务对账的**唯一权威归因口径**。

## 一、MMP 主归因窗口配置（AppsFlyer 统一标准）

飞燕全球站点统一以第三方移动监测平台 **AppsFlyer（MMP）** 的去重归因数据作为内部结算基准，严禁各渠道直接拿媒体自报后台（如 Meta Ads Manager）的未去重转化数申报 KPI：

| 归因类型 | 确定性匹配窗口（设备 ID / Referrer） | 概率建模匹配窗口（仅限合规许可区） | 备注与例外说明 |
| --- | --- | --- | --- |
| 点击归因（Click-Through） | **7 天** | 24 小时 | Android 优先校验 Google Play Install Referrer |
| 曝光归因（View-Through） | **24 小时** | 关闭（0 小时） | 严禁开启网盟/DSP 的 7 天超长曝光抢归因 |
| 再营销重互动（Re-engagement） | **7 天**（转化窗口 30 天） | 关闭 | 仅统计连续 14 天未打开的沉默老客回流 |

## 二、自归因媒体（SAN）差异校准与 iOS SKAN 合并规则

1. **Meta / Google / TikTok SAN 差异说明**：
   - 自归因媒体后台默认按自身“7 天点击 + 1 天曝光”独立计算转化，不感知其他渠道的最终触点（Last Touch），因此各媒体后台加总安装量通常比 AppsFlyer 去重实数虚高 **18%–32%**。
   - 对内周报、代理商服务费结算与单站 ROAS 考核一律以 **AppsFlyer 去重后数据** 为准；仅在媒体端算法优化出价（tROAS / tCPA）调优时参考媒体回传数。
2. **iOS 14.5+ 流量双轨合并口径**：
   - 对于已授权限（ATT Opt-in）的 iOS 用户，走 AppsFlyer IDFA 确定性归因；对于拒绝 ATT 的用户，统一读取 **AppsFlyer SSOT（Single Source of Truth）去重聚合报表** 合并 Apple SKAdNetwork 4.0（SKAN）回传数据，避免同一笔付费在 IDFA 与 SKAN 间重复计数。
3. **作弊流量自动剔除（Protect360）**：
   - 所有网盟与中长尾 Affiliate 渠道强制开启 AppsFlyer Protect360 反作弊校验。凡命中点击劫持（Click Flooding）、设备农场、异常 CTIT（点击至安装耗时 < 5 秒或 > 48 小时集群突刺）的安装量，**自动从代理商结算账单中 100% 扣减**，连续 2 周作弊率高于 8% 直接终止渠道合作。
