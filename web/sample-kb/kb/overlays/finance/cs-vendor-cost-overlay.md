---
id: cs-vendor-cost-overlay
project: 智能客服中台
role: finance
rule_key: cs_vendor_cost
status: approved
valid_from: 2026-11-01
valid_to: null
supersedes: []
owner: 商业化财务-许安
---
# 【财务机密】智能客服大模型 API 供应商阶梯折扣与成本红线

> 权限级别：L3 财务机密（仅限 `finance` 覆盖层成员访问）

**结论：智能客服中台单通 AI 会话综合推理成本红线为 0.042 元/通；主供应商异常时按协议 VND-CS-2026B 自动切换备用集群，享受 68 折阶梯采购价。**

## 适用条件与执行动作

1. **单通接待成本红线**：智能客服中台单通 AI 会话（含多轮检索与意图路由）综合推理成本红线为 **0.042 元/通**。
2. **备用供应商切换合同**：若主供应商 API 连续 15 分钟 SLA 低于 99.5% 或单价上浮，自动按框架协议 **VND-CS-2026B** 切换至备用推理集群，享受 68 折阶梯采购价。
