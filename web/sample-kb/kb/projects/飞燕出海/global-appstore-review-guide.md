---
id: global-appstore-review-guide
project: 飞燕出海
role: team
rule_key: global_appstore_review
status: approved
valid_from: 2026-11-12
valid_to: null
supersedes: []
owner: 客户端发版PM-唐骁
---
# 飞燕出海｜App Store 与 Google Play 海外提审避坑清单

## 使用说明

飞燕出海每双周周二固定提审双端版本。2026 年 Q3 曾因违规引流外部支付及元数据漏填导致两次版本延期 5 天以上、直接影响大促开屏上线。本清单为所有海外发版前 **强制自检门禁**，未逐项打勾签字的版本禁止提交审核。

## 一、Apple App Store 高频拒审红线

1. **Guideline 3.1.1（应用内购 IAP 与外部支付导流）**：
   - 凡涉及纯数字权益（会员订阅、虚拟金币、专属头像框、解锁付费内容），**必须走 Apple IAP 支付**，严禁在 App 内通过 H5 弹窗、客服话术或“前往官网充值享 8 折”按钮引导用户跳转浏览器使用 Stripe/PayPal/本地钱包付款。
   - 实物商品（跨境电商礼盒、实体周边）允许使用外部支付通道，但严禁把实物与虚拟金币打包成组合 SKU 走外部收银台，否则必触发 3.1.1 拒审甚至账号警告。
2. **Guideline 5.1.1(v)（账号注销入口硬要求）**：
   - 凡支持创建账号的站点，必须在“设置 → 账号安全”二级菜单内提供 **一键发起账号删除（Delete Account）** 入口，且流程步骤不得多于注册步骤；不得仅留邮箱让用户发邮件人工注销。
3. **Guideline 4.3（重复应用 / 马甲包查杀）**：
   - 飞燕在不同大区（如东南亚版、拉美版）原则上采用 **单包多区动态配置**；若因合规确需独立马甲包，UI 布局、图标、代码混淆特征及审核测试账号不得高度重合，且须提前向发版 PM 报备 Apple Developer 独立主体隔离。
4. **隐私清单与追踪授权（PrivacyInfo.xcprivacy）**：
   - 每次升级第三方广告或崩溃采集 SDK，必须同步校验 `PrivacyInfo.xcprivacy` 中 Required Reason API 声明；用户拒绝 ATT 弹窗后，严禁采集 IDFA 或变相采用设备指纹做跨 App 广告追踪。

## 二、Google Play 提审与合规自检点

1. **Data Safety（数据安全表单）与实测一致**：
   - Google Play 自动化动态扫描已覆盖所有 SDK 网络外发包。任何新增埋点若收集精确位置、联系人或安装应用列表，必须在 Play Console Data Safety 表单中如实勾选“收集 / 共享 / 是否加密”，表单与抓包不一致将直接触发下架整改通知（7 天宽限期）。
2. **高危权限最小化**：
   - 严禁未经发版评审申请 `QUERY_ALL_PACKAGES`、`READ_MEDIA_IMAGES` 全盘相册权限（须全面改用 Android Photo Picker）及后台定位权限；针对仅需上传头像/反馈截图的场景，必须走系统选择器。
3. **Target API Level 与 64 位要求**：
   - 所有更新包须满足 Google Play 当年最低 Target SDK 要求（当前要求 ≥ Android 15 / API 35），并确保原生 `.so` 库完整提供 `arm64-v8a` 架构。

## 三、提审应急与灰度发版节奏

- 提审前至少预留 **48 小时审核缓冲**（欧美圣诞周 12 月 22 日至 27 日期间 Apple 审核极慢，重大功能须在 12 月 16 日前过审锁包）。
- 过审后一律先执行 **5% → 20% → 50% → 100%** 分阶段发布（Phased Release），崩溃率（Crash-Free Sessions）跌破 99.4% 或支付失败率突增 > 3% 时立即暂停推送。
