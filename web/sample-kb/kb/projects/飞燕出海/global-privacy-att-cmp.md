---
id: global-privacy-att-cmp
project: 飞燕出海
role: team
rule_key: global_privacy_att_cmp
status: approved
valid_from: 2026-10-18
valid_to: null
supersedes: []
owner: 增长合规产品-钟致远
---
# 飞燕出海｜欧美隐私弹窗（iOS ATT 与欧盟 CMP）交互及合规规范

## 适用范围

适用于飞燕出海面向美国、欧盟（EU/EEA）、英国及瑞士市场发布的 iOS / Android 客户端与 Web 落地页。本规范为增长埋点、广告变现 SDK 与客户端冷启动流程的强制合规基准。

## 一、iOS ATT（App Tracking Transparency）弹窗规范

1. **前置说明页（Pre-Prompt）触发时机**：
   - 严禁在用户首次打开 App 的开屏首帧直接弹出 iOS 系统级 ATT 授权框（会导致同意率跌至 20% 以下）。
   - 正确时机：在用户完成新手引导、首次进入主信息流或点击第一个内容卡片后，先展示轻量自定义预热弹窗（Pre-Prompt），用 L1 母语简明解释“开启后仅用于减少无关广告并推荐本地优惠”；用户点击“继续（Continue）”后再立即呼起系统 ATT 弹窗。
2. **禁止诱导与暗黑模式（Dark Patterns）**：
   - Pre-Prompt 严禁提供“同意追踪即送 5 美元优惠券”或“拒绝则无法进入 App”等强迫/利诱设计，违者将直接违反 App Store Review Guideline 5.1.2 并导致账号封禁。
   - Pre-Prompt 按钮文案须保持中立（如“继续”），不得将系统弹窗按钮伪装为“同意领福利”。
3. **拒绝后的静默降级**：
   - 若用户点击系统弹窗“要求 App 不跟踪（Ask App Not to Track）”，客户端必须将 IDFA 置零并关闭所有广告 SDK 的用户级标识符回传，全面切入 **Apple SKAdNetwork 4.0（SKAN 4.0）** 聚合归因，转化值（Conversion Value）窗口严格遵循 0–2 天 / 3–7 天 / 8–35 天三段回传配置。

## 二、欧盟 & 英国 CMP（Consent Management Platform）规范

1. **认证框架与先授权后加载原则**：
   - 欧盟及英国站点全量接入经 **IAB Europe TCF v2.2** 及 Google 认证的 CMP 组件（当前统一使用 OneTrust / Usercentrics 托管配置）。
   - 在用户完成 CMP 选择并生成有效 `TCString` 之前，客户端与 Web 端 **严禁提前初始化非必要营销、广告再营销（Meta Pixel / TikTok Pixel / Google Ads）及个性化分析 SDK**，仅允许加载维持基础登录、防刷风控与崩溃上报的 Strictly Necessary 模块。
2. **第一屏等权按钮硬红线（法国 CNIL / 德国监管要求）**：
   - CMP 首层弹窗必须并列呈现 **“全部接受（Accept All）”**、**“全部拒绝（Reject All）”** 与 **“自定义管理（Manage Preferences）”** 三个选项。
   - “全部拒绝”与“全部接受”必须位于同一视觉层级、采用同等字号与清晰可辨的对比度，严禁把拒绝入口藏在二级折叠菜单或置灰弱化。
3. **随时撤回与美国州法补充**：
   - App“设置 → 隐私偏好”与 Web 页脚必须常驻“隐私设置 / Your Privacy Choices”入口，允许用户随时撤回授权；针对美国加州（CCPA/CPRA）等适用州，需同步响应浏览器 `Global Privacy Control (GPC)` 信号，自动执行“不出售或共享个人信息（Do Not Sell or Share）”。
