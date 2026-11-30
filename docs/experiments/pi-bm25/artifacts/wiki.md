# Knowledge index

- [Design Token Overhauls for Dense Data UIs](#topic-0)
- [Admin audit tamper-evidence & WORM escrow](#topic-1)
- [GPU pool incidents: capacity, provisioning, and orphaned sockets](#topic-2)
- [Optimization Suggestions beta (batching + caching)](#topic-3)
- [First-Run Experience & UI Component Accessibility](#topic-4)
- [Cloud marketplace listings (AWS/Azure/GCP): SKUs, KMS/BYOK, trials, intake](#topic-5)
- [Streaming Disconnects, Client Aborts & SLO Accounting](#topic-6)
- [API Request Semantics and SLI/SLO Measurement](#topic-7)
- [Metric card abbreviation & gestureless controls](#topic-8)
- [Governance Lattice: Access, Change, Data, Procurement, Vendors, Travel](#topic-9)
- [Quickstart template telemetry headers (gateway allowlist)](#topic-10)
- [Tamper-Evident Audit Artifacts and Provenance: Key Projects](#topic-11)
- [Access, handoff, and remediation operations](#topic-12)
- [Internal Projects Synthesis (D22, D36, D38, D62, D106, D119)](#topic-13)
- [Interactive Color Tokens & Kappa Elevation, Quickstart Templates, Ephemeral GPU Attach, SIT/QoS Signer, CABO, Control-Plane VPC Exposure](#topic-14)
- [Office Culture Events and Plant-Related Slack Threads](#topic-15)
- [Cross-linked notes: prefetch leases, GPU warm-pool handoff, Dedicated burst/ratcheting, Arkadia beta](#topic-16)
- [Redwood Internal Playbooks & Standards (Index)](#topic-17)
- [Cross-Linked Incident & Procurement Notes (ArgoCD, Helm, Beta Launch, Catalog QnA, Fic Chatter)](#topic-18)
- [Office Plant, Muffin & Package Notes (and Unrelated Engineering Threads)](#topic-19)

<a id="topic-0"></a>
## Design Token Overhauls for Dense Data UIs

Multiple parallel efforts aim to revise design tokens (color, typography, spacing, radius, elevation) for dense data interfaces. They share goals like WCAG AA contrast, compact scales, and migration safety, but propose different token sets and scopes, with several inconsistencies and unrelated projects noted below.

## Shared goals

- **Accessibility**: WCAG AA for 12–14px primary content; AAA for high-priority labels where feasible [D20](#doc-20). Preserve AA body and AA/AAA for interactive labels [D0](#doc-0). AA-verified primary interactive states [D46](#doc-46). AA or better for text and interactive controls in all rendered states [D50](#doc-50). AA contrast verified for primary interactive states (source truncated) [D46](#doc-46).
- **Compact typography & spacing**: Micro type steps (11/16, 12/18) for table cells and dense charts [D20](#doc-20); compact type scale (body-compact, label-compact, caption-compact) with line-height/tracking deltas [D0](#doc-0); compressed typography with body-sm capped at 12/14 for dense tables [D46](#doc-46); compact vs comfortable table typography [D56](#doc-56); 4px baseline scaled 1.5x for compact mode with integer pixel values [D51](#doc-51).
- **Elevation simplification**: Five subtle shadows → three semantic elevations (surface, raised, overlay) with CSS variables [D20](#doc-20); micro-elevation presets with subtler shadows and overlay tints [D46](#doc-46); micro-elevation ramp (3-step penumbra) [D0](#doc-0); stacked micro-elevation tokens (elevation-0..4) that compose to avoid double-shadowing [D51](#doc-51); per-component elevation choreography + shadow ramps [D56](#doc-56); micro-elevation steps tuned for dense analytics surfaces [D51](#doc-51).

## Token proposals (inconsistent values)

- **Surface slab tokens**: 6 tokens (slab-0..slab-5) with color + elevation deltas [D0](#doc-0).
- **Radius scales**: Proportional r-slab-1..r-slab-4 as fractions of base spacing [D0](#doc-0); collapse from eight to three steps (sharp, rounded, pill) [D20](#doc-20); compact grid 2px, 4px, 6px, 8px with 1px reserved for micro-pill borders [D46](#doc-46); radius.delta tokens (small, base, flush) with interpolation curves [D51](#doc-51); responsive radius tokens with interpolation [D56](#doc-56); small/medium/large spacing/radius vars [D56](#doc-56).
- **Shadow/elevation**: Three semantic elevations [D20](#doc-20); micro-elevation presets [D46](#doc-46); 3-step micro-elevation/penumbra ramp [D0](#doc-0); elevation-0..4 composing tokens [D51](#doc-51); shadow choreography for buttons, table rows/headers, chart layers [D56](#doc-56).
- **Color/contrast anchors**: Neutral-600 → neutral-700 for primary body at 14px light mode [D20](#doc-20); neutral-compact-100..900 rebalanced for small surfaces [D46](#doc-46); semantic tokens (interactive-accent, surface-muted, chart-grid-ink) [D56](#doc-56); contextual surface layers (background, card, overlay, inset) with micro-elevation steps [D51](#doc-51); chart accent ramps for small geometry with ≥3:1 contrast vs background at 2px [D51](#doc-51).

## Migration & rollout

- CSS var aliases + per-component delta map for opt-in/pin-to-legacy [D0](#doc-0); canary + opt-out [D0](#doc-0).
- Alias tokens (legacy.*) kept for 3 releases with telemetry to detect visual regressions [D51](#doc-51).
- Migration guide and deprecation timeline [D46](#doc-46); migration mapping and codemods for component teams [D46](#doc-46); migration old→new table + visual diff checklist [D56](#doc-56).

## Unrelated projects and notable differences

- **Chordal theme** [D50](#doc-50) is a separate enterprise-brand adaptation layer: adaptive weighting of accent luminance/opacity by brand vibrancy, density, and elevation. It introduces a precomputed token profile per brand and automated visual regression tests, with fallback rules for unsupported brands. It is not referenced by the other token revisions and has its own acceptance criteria (e.g., accent-foreground, table-zebra) [D50](#doc-50).
- **Inconsistent radius rules**: Proportional fractions of spacing [D0](#doc-0) vs. 3-step collapse [D20](#doc-20) vs. 2/4/6/8px fixed grid [D46](#doc-46) vs. delta interpolation [D51](#doc-51) vs. responsive interpolation [D56](#doc-56).
- **Inconsistent typography caps**: body-sm at 12/14 [D46](#doc-46) vs. micro steps 11/16 and 12/18 [D20](#doc-20) vs. compact scale with unspecified values [D0](#doc-0).
- **Inconsistent elevation models**: 3 semantic elevations [D20](#doc-20) vs. 3-step micro-ramp [D0](#doc-0) vs. 0–4 composing tokens [D51](#doc-51) vs. per-component choreography [D56](#doc-56) vs. presets with overlay tints [D46](#doc-46).
- **Dependencies**: D56 is a Linear ticket whose implementation is dependent on ENG-2218; D50 notes a truncated last update with no final release target; D20's export description is truncated.

## Acceptance criteria (samples)

- Published token spec with swatches, alpha, elevation offsets, CSS var names; Figma redlines for tables, row actions, bulk toolbar, compact buttons; migration adapter with aliases and customer toggle [D0](#doc-0).
- Confluence token spec updated; Figma library published; dev tokens exported [D20](#doc-20).
- Spritemap merged to tokens repo; three pilot components (Table row, Compact Button, Mini-select) visually matched; WCAG AA verified; migration mapping and codemods [D46](#doc-46).
- Documented semantic tokens; elevation choreography w/ CSS box-shadow for 3 density modes; responsive radius tokens + 3 code samples; migration table + visual diff checklist; WCAG AA verified; design review + ≥1 eng PR per component category [D56](#doc-56).
- Token spec with contextual surface examples; Figma tokens v1; CSS/JS export validated in staging app; compact spacing/radius verified on Button, DataTable, charts; micro-elevation 0–4 validated with a11y contrast and perf smoke tests [D51](#doc-51).
- Chordal theme: weighting algorithm + mapping table; Figma mocks for light/dark/compact with ≥8-column table states; CSS/JSON bundle; Console patch; visual regression tests; engineering sign-off; accessibility audit [D50](#doc-50).

<a id="topic-1"></a>
## Admin audit tamper-evidence & WORM escrow

## Admin audit tamper-evidence & WORM escrow

Several related-but-distinct projects aim to make admin actions, access events, and config changes tamper-evident, residency-aware, and retention-controlled, with verifiable proofs for auditors.

**Common approach (not a single project):** append-only/sealed bundles, per-region or per-tenant WORM storage, Merkle roots over canonicalized events, and signed roots (KMS/HSM) as anchors [D1](#doc-1)[D5](#doc-5)[D67](#doc-67)[D95](#doc-95)[D30](#doc-30). Verification is via signed manifests and proof endpoints [D1](#doc-1)[D92](#doc-92)[D67](#doc-67)[D30](#doc-30).

**Key design points and inconsistencies:**

- **Write/commit model differs across sources.** One project uses a synchronous proof commit as default, but perf testing (+3.8% p95 at peak 12k rps) led to async proof commit by default with a sync toggle for high-assurance [D1](#doc-1). Other projects describe daily or bundle-closure Merkle roots/signing [D92](#doc-92)[D95](#doc-95)[D67](#doc-67), and one describes short-lived KMS-signed batch attestations every 5m/10k events [D5](#doc-5). Treat commit cadence as project-specific, not universal.

- **Signing backend differs.** KMS first with HSM in a later iteration and KMS key rotation support [D1](#doc-1); HSM-signed daily roots per region [D92](#doc-92); vendor-agnostic HSM adapter (AWS CloudHSM vs Azure Key Vault HSM) chosen to support Private [D67](#doc-67); HSM-backed key for timestamp signatures at bundle closure [D95](#doc-95).

- **WORM/sink differs.** S3 Object Lock (Redwood-hosted) or customer-managed WORM/on-prem connector [D5](#doc-5); S3-compatible WORM for Hosted/Dedicated and on-prem vault adapter with HSM stamping for Private [D67](#doc-67); S3 Object Lock Compliance mode in region-specific buckets and on-prem WORM appliance for Private [D30](#doc-30); object-lock/GOVERNANCE semantics or equivalent ledger [D92](#doc-92).

- **Residency handling has a known defect in one project.** Audit Orbit found missing tenant residency in 2.3% of events and added a normalization rule [D67](#doc-67); other sources require canonical residency/tenant metadata pre-write [D67](#doc-67)[D95](#doc-95)[D30](#doc-30) or region routing with fallback/failover and audit trail [D30](#doc-30).

- **Retention/legal hold.** Retention controller marks legal-hold and records signed delete-requests in audit trail [D1](#doc-1); per-region/per-event-type rules with logged enforcement actions [D92](#doc-92); immutable retention index with soft-delete markers triggering legal-hold bypass [D67](#doc-67); early deletion prevented unless approved legal-hold/escrow release procedure [D95](#doc-95); lifecycle manifests with secure purge marking [D30](#doc-30).

- **Exports/console differ.** Evidence packages as signed manifest + download URL and `verify_manifest` [D92](#doc-92); P7M-compatible bundles and read-only proof streaming [D67](#doc-67); automated verifiable bundle + human-readable report [D95](#doc-95); auditor endpoint validating authenticity and retention status [D30](#doc-30). Console integration in D5 is truncated and should not be relied on.

**Performance targets:** initial write-path impact <5% at 99th percentile [D1](#doc-1); escrow write error rate <0.1% and verification latency <30s for anchor operations in canary rollout [D95](#doc-95); D67 targets 5M events/day per region [D67](#doc-67); D5 aims to avoid noticeable control-plane latency [D5](#doc-5).

**Caveat:** These sources describe overlapping but separate efforts (e.g., D1 pipeline, D92 Chronicle, D5 beacon, D67 Audit Orbit, D95 escrow, D30 custody envelopes). Do not merge their acceptance criteria or decisions as if they were one system.

<a id="topic-2"></a>
## GPU pool incidents: capacity, provisioning, and orphaned sockets

# GPU pool incident index

This page collects cross-linked notes on GPU serving/provisioning incidents and capacity investigations. Incident scopes differ by region, pool type, and rule set — do not generalize mitigations across entries without checking scope.

## Capacity saturation and spot churn

- **eu-west1 spot GPU pool thrashing (10:16–10:24):** ~15% of inference pods restarted in 8m, `/v1/generate` tail latency up 3–5x; mix of `instance-preempted` and NIC flapping. Root cause: spot churn plus intermittent NIC resets triggering eviction handler, mass reconnects, and KV cache invalidation (regen storm). Preemptible nodes fell 28 (from 35); `kv_prefix_miss_rate` spiked to 0.38 at 10:18 [D2](#doc-2).
- **us-west-gpu-prod saturation (P1):** pool at 100% node utilization, autoscaler maxed at maxNodes=12; queue growth ~23 reqs/min, queue length ~1.2k, 503 throttles from router; generation API p95 120ms → 1.2s with customer timeouts. Autoscaler aborted with "reached max node count" (min=3, max=12) [D78](#doc-78).
- Note: eu-west1 and us-west are unrelated events; eu-west1 mitigation used spot autoscaler pause and dedicated pool expansion, while us-west used a manual `maxNodes` bump (12→20) plus toleration patch for Pending pods [D2](#doc-2)[D78](#doc-78).

## Provisioning and keystore/firewall failures

- **eu-west-3 (2026-03-22):** firewall deny spike; GPU nodes stuck at 'decrypting keystore' with `kms:Decrypt` access denied; warm-pool 0/12 and autoscaler spinning. Two coinciding changes: KMS ACL restricting cross-account decrypt for ephemeral keys, and tighter egress default-deny in eu-west-3 where the SIEM allowlist didn't bind to new subnet tags. Mitigation: short-lived egress allow for `siem-keystore-export`, TTL 20m (`chg-20260322-0815`); 6/12 warmpool nodes passed decrypt, ~5% failed join rate. KMS policy relax to be reverted only after new IAM role bindings confirmed [D97](#doc-97).
- **ap-southeast-1 warm pool (2026-03-24):** ~15% of nodes fail with KMS/HSM errors — `kms:Decrypt` AccessDenied on the shared-services key and HSM-proxy handshake timeouts. hsm-proxy via PrivateLink to a shared-services ENI; endpoint policy denies cross-account use without explicit principal in the KMS key policy; fallback to NAT blocked by firewall [D27](#doc-27).
- **Inconsistency / unrelated rule sets:** eu-west-3 and ap-southeast-1 are separate incidents with different fixes. eu-west-3 used a temporary egress allow [D97](#doc-97); ap-southeast-1 options are (1) add `gpu-node-role` principal to the KMS key policy, (2) short-lived delegated KMS grant attached to provisioning token (Leah's preference, retired after 10m with EncryptionContextSubset purpose=node-provisioning), or (3) temporary NAT egress allowlist max 30m with logging — compliance prefers grant or key policy, NAT only with logging and ≤30m TTL [D27](#doc-27). Do not apply the eu-west-3 egress-allow pattern to ap-southeast-1 as a default.

## Drain deadlock and scheduling

- **compact-eu-gpu drain deadlock (eu-west1):** nodes node-gpu-3b/3c; new batch jobs Pending while old pods stuck Terminating. Taint `dedicated=gpu:NoSchedule` + strict nodeAffinity + gang scheduling (`podGroup.minAvailable=3`, current=1) created circular wait; `trainer-xyz` requested 2 GPU, 0 available; evictor-bot drained node-gpu-3b (autoscaler scale-down), 7 pods targeted, 3 Terminating after 5m [D82](#doc-82).
- Candidate mitigations differ in invasiveness: lower `PodGroup.minAvailable` for preemptible gang jobs or allow soft-affinity fallback; switch taint to `PreferNoSchedule` during scale-down then back; reduce descheduler forced-orphan-eviction timeout from 300s to 60s. Long-term: scheduler tweak for partial backfill [D82](#doc-82).

## Orphaned GPU sockets

- Definition: `orphaned_sockets = total_gpus - active_vms - reserved_for_preserved - expected idle buffer`. Flag threshold: orphaned_sockets ≥ 2 AND avg_util_pct < 5% for 3 consecutive 02:00 UTC samples [D15](#doc-15).
- 7-day snapshot highlights: spot pools show the largest orphaned pockets — 2025-11-15 us-west-2-cluster-C / spot-small: 96 GPUs, 61 active, 8.9% util, 19 orphaned (terminated VM tail); 2025-11-18: 59 active, 7.4%, 21 orphaned post-eviction churn. eu-west-1-cluster-A / preemptible-medium shows persistent small pockets (4, 6, 7 orphaned on 12–14 and 17 Nov) [D15](#doc-15).
- Hypothesis (not confirmed across all pools): rapid VM termination/eviction leaves GPU device mappings unreclaimed; runtime-agent doesn't reattach while drivers still report sockets. Dedicated pools can be clean (2025-11-14 us-east-1-cluster-B: 128 GPUs, 122 active, 74.5%, 0 orphaned) [D15](#doc-15).

## Cross-cutting notes

- Cost impact appears in at least two incidents: eu-west1 estimated +~40% token cost for affected endpoints while KV warms, with +4 dedicated GPUs in eu-west1 covering throughput at a few hundred $/hr [D2](#doc-2); eu-west-3 estimated +18% token cost if warmpool stays 0 for >30m [D97](#doc-97). These estimates are per-incident, not a shared model.
- Cloud quota is a recurring caveat: us-west has prior GPU quota alerts, and a quota increase takes ~30–90 mins; temporary option is moving low-priority inference to preemptible or another region [D78](#doc-78).

<a id="topic-3"></a>
## Optimization Suggestions beta (batching + caching)

## What it is

Console > Optimize > Suggestions is a gated private beta that recommends **only batching and caching** changes, with conservative, **estimated** savings and clear risk labeling. It is **not** a quantization UI, has **no auto-apply**, and makes **no contractual savings promises** [D43](#doc-43)[D45](#doc-45)[D117](#doc-117). Positioning: "find the highest-impact batching and caching improvements, with conservative savings estimates and clear risk labeling" [D43](#doc-43).

## Why it matters / target users

Aims to keep latency/reliability trust while making cost optimization actionable [D45](#doc-45). Target users: platform/ML engineers responsible for inference cost and latency SLOs, and teams with meaningful representative traffic [D43](#doc-43).

## Scope

**In scope:** Console list/table with filters and sorting; details drawer with assumptions and staleness indicator; `/optimize/suggestions` API with stable IDs, pagination, sorting; v0 estimation pipeline for cost + latency deltas; risk scoring model v0 with copy tooltips; RBAC enforcement and audit logging; telemetry/dashboards for UI funnel and API health [D43](#doc-43).

The list view shows metrics ($/day, %, p50/p95 latency deltas), Low/Medium/High risk labels, "Why we recommend this" explanations with guardrails, and deep links to batching/caching config pages [D43](#doc-43)[D117](#doc-117). Estimates use aggregated telemetry (request rate, token counts, cache metrics, sequence length distribution) plus model pricing, with recomputation cadence and "stale as of" caveats [D117](#doc-117).

**Out of scope:** quantization recommendation UI, "Apply automatically" flows, contractual savings guarantees, cross-project/org rollups beyond current scoping [D43](#doc-43).

## Beta limitations and disclaimers

- Estimates are directional and depend on recent telemetry and model pricing [D43](#doc-43); they may be wrong, with conservative confidence bands, and are telemetry-readiness dependent [D117](#doc-117).
- Suggestions may be stale if telemetry or compute jobs are delayed [D43](#doc-43); degraded estimator pipeline shows last-good data marked stale with a banner, and beyond max staleness shows a "temporarily unavailable" empty state [D45](#doc-45).
- Risk reflects expected performance/reliability variance from batching/caching changes — **not** quality or security [D43](#doc-43)[D117](#doc-117); per support draft disclaimers, risk is not a security risk [D19](#doc-19).
- Savings/latency may differ from invoiced usage due to time windows, discounts/commits, rounding, and workload changes [D19](#doc-19).
- No customer-specific savings commitments or ROI guarantees [D19](#doc-19).

## Rollout and gating

Flag `console.optimize_suggestions_beta` is a per-org allowlist, default OFF, with no percentage rollout initially; owners are Product (Marissa) and SRE (Sean) for emergency rollback, and flag changes are logged with org_id, actor, timestamp, reason (external enables require a ticket/reference) [D45](#doc-45). Secondary gating requires telemetry present, compute job freshness within threshold, and RBAC `optimize:suggestions:read`; UX must show deterministic empty states with "why" + setup CTA, never silent failure [D45](#doc-45). Kill switch: `optimize_suggestions_global_off` (backend + UI) [D45](#doc-45).

Rollout is safety-first: dogfood → low-risk accounts, conservative defaults with "estimated" language, and event instrumentation (impression/expand/dismiss/apply-click + suggested_config_view) as a release gate [D45](#doc-45). Stage 0 internal dogfood targets Redwood internal orgs plus 2–3 partner engineers validating copy/flows [D45](#doc-45).

**Hard gates for target accounts:** on Console v2026.03 preview channel OR willing to enable the feature flag; Optimize Suggestions RBAC path identified (Org admin / Project admin / Optimize viewer); no pre-approval of UI copy beyond the standard beta disclaimer [D3](#doc-3).

## Target account selection

Selection prioritizes telemetry-mature accounts spanning segments, latency profiles, and deployment modes [D3](#doc-3). Scoring rubric (0–3/0–2 scales): telemetry readiness (request rate, token counts, p50/p95 latency, cache metrics, route/model tags, stable 7–14 days), cost sensitivity (active spend optimization, internal targets, meaningful $/day), operational maturity/risk tolerance (SLOs/alerts, rollout controls, willingness for controlled experiments), and comms/feedback loop (named tech POC + cadence, feedback within 1–2 weeks) [D3](#doc-3).

Proposed Cohort 1 (8–10 orgs): Northstar Support, Arkadia Finance (Dedicated; wants guardrails/auditability), HelioCRM, BrightDesk, VectorForge, CedarLabs, Orion Retail, LatticeWorks; excluded are very low-traffic accounts and those missing cost attribution [D64](#doc-64). Data readiness gates: ≥7 days request telemetry for target project/route; cost attribution present; cache metrics present; no telemetry lag/backfill in last 48h; at least one org admin with Optimize + Console access [D64](#doc-64). Open question: whether gates are too strict for week-6 beta (could loosen to 72h but noisy estimates) [D64](#doc-64).

Outreach routing: PLG/self-serve → Miguel Santos (CS) + Marissa Cole (PM); sales-led/enterprise → account owner (Sales) + CS, PM for technical trust-building [D3](#doc-3). Statuses: Not contacted, Intro sent, Discovery scheduled, Awaiting security review, Awaiting telemetry validation, Enabled, Active, Paused [D3](#doc-3).

## Safety and support

Suggestions are not auto-applied; customers opt in, use rollout controls, and apply safely via deep links to batching/caching config, canary rollout, SLO monitoring, and rollback criteria [D43](#doc-43)[D117](#doc-117). Support readiness work (owner Dev Patel) covers one-page summary, standard disclaimers, known issues/failure modes, triage decision tree for estimate mismatch/empty state/RBAC access/latency regression, escalation paths, response macros, and a 30-min Support + CS training session; it does not change the estimator, risk thresholds, or UI copy [D19](#doc-19). Troubleshooting docs cover empty states, billing mismatch, and permissions [D117](#doc-117).

Note on inconsistency: the selection criteria in [D3](#doc-3) and data readiness gates in [D64](#doc-64) overlap but differ in specifics (e.g., 7–14-day stability vs ≥7 days, and the 72h loosening option); treat them as candidate rules under review, not a single settled policy [D3](#doc-3)[D64](#doc-64).

**Related links:** ENG-19358, ENG-19419, PM-842, PM-873, PM-857, SUP-48271, SUP-48315 [D64](#doc-64)[D117](#doc-117).

<a id="topic-4"></a>
## First-Run Experience & UI Component Accessibility

# First-Run Experience & UI Component Accessibility

This index groups related reviews across first-run onboarding, compact latency cards, autoscale labeling, mini-dashboards, and eval-run accordions. Items are linked only where the source notes connect them; unrelated projects are kept separate and inconsistent rules are flagged.

## First-run sample tiles and starter workspace picker

- **Sample Tiles (D11)** and **Starter Workspace Picker (D12)** both address first-run onboarding but are distinct design efforts with overlapping a11y concerns. D11 chooses expanded desktop cards / compact small widths, with a default expanded first-run plus an inline "More examples" compact grid [D11](#doc-11). D12 proposes an inline modal picker under the header with templates (API sandbox, Chat demo, Embeddings lab, Empty workspace) [D12](#doc-12).
- Sample tiles need explicit `aria-label`s, a real button CTA, CTA-first tab order, and Enter/Space preview activation [D11](#doc-11). Picker cards need `role="option"` within `role="listbox"`, `aria-selected`, default focus without auto-trap, and a polite live prompt [D12](#doc-12).
- Pickers and tiles both contain contrast issues on small labels: D11 pill labels fail at 12px, requiring ≥13px semibold or adjusted background [D11](#doc-11); D12 card labels at 3.0:1 need raising to 4.5:1 plus a 3px focus ring [D12](#doc-12).
- Perf: D11 lazy-loads screenshots after first interaction with SVG placeholders and low-res-to-high-res swap [D11](#doc-11). D12 adds behavior rules: selecting Empty workspace hides the inline "Try sample projects" CTA; sample templates show an "Import demo data" toggle [D12](#doc-12).
- Copy differs: D11 CTAs are "Try a sample" (small) / "Try a sample project" (desktop) [D11](#doc-11); D12 confirm is "Create & open" when import toggle on, else "Create workspace" [D12](#doc-12). Keep these per-surface rather than merging.
- Telemetry in D12: `starter_picker_shown`, `starter_picker_selected`, `starter_picker_confirm`, `starter_picker_dismiss`, under flag `starter_picker_v2` [D12](#doc-12). Note: D12's final message is truncated [D12](#doc-12).

## Compact latency card (D4)

- Layout anchors on p95, with a throughput sparkline and a tiny "Sampling" badge in the top-right opening an inline popover [D4](#doc-4). Badge must read the mode (e.g., "Sampling: Adaptive") with a tooltip explaining rendering reduction [D4](#doc-4).
- Throughput label includes the unit "Throughput (RPS)"; narrow widths collapse to an icon, mobile prioritizes p95 and hides estimated cost [D4](#doc-4).
- Accessibility: focusable badge with `aria-expanded` + `aria-controls`; popover role `menu` or `dialog` consistently; visible focus; sr-only sampling explanation [D4](#doc-4). Keyboard: `t` toggles time picker; arrows move by smallest preset delta, Shift+arrows by day/week; popover focus moves to first control [D4](#doc-4).
- Contrast fail on badge microcopy `#8c8c8c` — use AA color or bold weight [D4](#doc-4). Cost copy: "Estimated rendering cost for sampled traces only; not billed." [D4](#doc-4)

## Autoscale control row (D101)

- Problem: users miss that "Capacity max" may be burst-only; copy must distinguish guaranteed vs ephemeral capacity [D101](#doc-101).
- Proposals: cole's stacked "Guaranteed: 2 GPUs" / "Max (with burst): 6 GPUs"; viv's dashed outline + keyboard-focusable tooltip and narrow-screen collapse to "2 guaranteed • 6 max (burst)"; harry's tiny "burst" chip with Enter/Space popover (no focus trap, returns focus to chip) as less noisy than dashed backgrounds; mei's rule not to rely on color/dashes alone, with explicit text and `aria-describedby`; rina's "Max (may burst)" plus microcopy "Guaranteed = always available. Max = peak capacity if spare GPUs exist."; cole's popover cost line "~20%" increase [D101](#doc-101). Include "How burst works" policy link with `rel="noopener noreferrer"` [D101](#doc-101).

## Mini-dashboard widgets (D112)

- Scope: compact widgets in Cost Explorer and Rollouts, aiming for keyboard-first navigation, RTL mirroring, and adaptive contrast token validation [D112](#doc-112).
- Acceptance: keyboard reachable (Tab to card, arrows between controls, Enter/Space activate); concise SR role/name/state with live regions; RTL mirror + focus order; WCAG 2.1 AA contrast (4.5:1 text, 3:1 graphics); locale-aware number/currency without clipping; handoff doc; sign-off from Accessibility lead and Localization PM [D112](#doc-112).
- Review feedback: Mateo (2026-03-01) — truncation rules for long currency names; Priya (2026-03-04) — add roving tabindex on widget toolbar; Elena (2026-03-07) — shorten live-region copy; Ravi (2026-03-10) — CSS token mapping feasible but needs fallback token for legacy themes and explicit token names [D112](#doc-112). Decision by PM Leah Martinez (2026-03-11): prioritize RTL focus drift fix for 2026.03; postpone color-token cosmetic adjustments [D112](#doc-112).

## Eval runs accordion (D113)

- Separate from first-run work: Sol proposes accordion instead of full cards to cut vertical noise at 200+ tests [D113](#doc-113).
- Each test row is a `<button aria-expanded>` toggling a `role="region"` with `aria-labelledby` (linear reading order); confirmation sheet traps focus, Esc dismisses, `aria-describedby` summary notes auditability [D113](#doc-113). WAI-ARIA keyboard: Up/Down headers, Right expand, Left collapse, Home/End [D113](#doc-113).
- UI: Ben's compact dense row variant via header switch, default accessible-expanded; modal shows condensed provenance with lazy-load and polite `aria-live` ("Loaded 20 of 120 provenance entries"); Xiang avoids color-only badges with two-letter status (OK/FL) + numeric score; minimal server shape `{id, approvers[], notes[]}` paginated [D113](#doc-113).
- Copy: single-row "Approve", bulk "Approve selected"; confirmation lists "Selected items (n)" with provenance [D113](#doc-113). Build `builds/ui-components/accordion-v2` deployed to staging 2024-11-02T09:12:00Z [D113](#doc-113).

## Inconsistencies & cautions

- Popover focus rules differ: D4 moves focus to first control; D101 avoids trapping and returns focus to the chip. Apply per component rather than a global rule [D4](#doc-4)[D101](#doc-101).
- Contrast thresholds are stated variously: 4.5:1 text / 3:1 graphics in D112, 4.5:1 for D12 picker cards, and an AA-or-bold fix for D4 badge microcopy [D4](#doc-4)[D12](#doc-12)[D112](#doc-112).
- Roles differ: D12 uses listbox/option for selection; D4 allows menu or dialog for the sampling popover [D4](#doc-4)[D12](#doc-12).

<a id="topic-5"></a>
## Cloud marketplace listings (AWS/Azure/GCP): SKUs, KMS/BYOK, trials, intake

# Cloud marketplace listings (AWS/Azure/GCP): SKUs, KMS/BYOK, trials, intake

This index covers Redwood's multi-cloud marketplace listing work: SKU/pricing mapping, KMS/BYOK options, trial rules, listing intake assets, and related procurement responses. Note that the source notes contain **inconsistent SKU naming schemes and partly overlapping scopes across separate tracks** — treat them as distinct in-progress efforts rather than a single canonical set.

## SKUs and bundle mapping

An early pricing-bundle draft proposed a compact SKU mapping matrix across hosted API, dedicated capacity, and private on-prem license, with two bundle flavors (developer-trial, enterprise-commit); its canonical SKUs were `redwood-hosted-credits-100k`, `redwood-hosted-credits-500k`, `redwood-dedicated-1gpus-month`, and `redwood-private-license-annual`, with round-number credit bundles (100k, 500k, 2M) [D6](#doc-6). Because marketplace meters may not support per-token microbilling, that draft suggested monthly packages or token-credit units, and mapping Dedicated to time-block SKUs (vGPU-month equivalents) [D6](#doc-6).

Separately, a Private offering sync proposed `redwood-inference-hosted`, `redwood-inference-dedicated`, and `redwood-inference-private` [D75](#doc-75), while a three-cloud intake used `RedwoodInference.Standard` (hosted API) and `RedwoodInference.Dedicated` (reserved capacity) with hourly list, monthly commit tiers, and a 30-day token-limited trial [D76](#doc-76). A later Slack thread proposed `redwood-private-core` and `redwood-private-scale` for Private [D68](#doc-68). **These four naming sets are not reconciled in the notes** — reconcile before publishing.

## KMS / BYOK

An approved short KMS line: "Customer-managed keys supported in Dedicated and Private deployments. Hosted API uses Redwood-managed encryption keys by default," with a retention line noting minimal telemetry and no PII export [D76](#doc-76). Elsewhere the KMS split is stated as Hosted/Dedicated using Redwood-managed KMS and Private using BYOK [D75](#doc-75) — **this conflicts with the D76 line, which extends customer-managed keys to Dedicated**. BYOK was later decided to be a first-class marketplace option for Private, defaulting to Redwood-managed key unless the customer selects BYOK at provisioning [D59](#doc-59)[D68](#doc-68); `rdw-managed` was to be enforced only for marketplace trials [D59](#doc-59).

Per-cloud BYOK ops details: GCP requires the customer to grant `roles/cloudkms.cryptoKeyEncrypterDecrypter` to Redwood's marketplace service account [D68](#doc-68); Azure recommends a Key Vault access policy allowing `wrapKey`/`unwrapKey` to the publisher service principal [D68](#doc-68); AWS requires a key policy permitting the Redwood marketplace role [D75](#doc-75). Legal flagged that BYOK adds warranty/notice complexity (key compromise) and needs a responsibility matrix [D59](#doc-59)[D68](#doc-68). The sample manifest fields include `kms_support [rdw-managed, customer-byok]` [D68](#doc-68).

## Trials

Trial rules also vary by source: hosted = 14 days, dedicated = 30 days limited throughput, private = no free trial (sales-assisted eval) [D75](#doc-75); a 30-day token-limited entitlement generally [D76](#doc-76); GCP 30 credits ≈ 100k tokens with Azure trial via CSP/MPN sales-assisted flow [D68](#doc-68).

## Listing intake and assets

Intake emphasizes AWS AMIs + GCP images (x86 + arm64, naming `redwood-inference-ami-ubuntu22-<region>-<arch>-2026-03`), cloud-init writing `/etc/marketplace-validation`, and publisher IDs (AWS account 123456789012, GCP project `redwood-marketplace-prod`, Azure publisher `redwood-csp-sub` pending confirmation) [D76](#doc-76). Brand assets go to `https://storage.redwood.com/marketplace/branding/` under `private-offering/` (1024x1024 PNG, 1600x600 JPG hero, README with 150-char description + 3 bullets) [D75](#doc-75). Metering differs: AWS metered per-token usage; GCP/Azure credit-based SKUs for trial [D75](#doc-75). Open items include EULA final, logo release, ARM builds, trial quotas/support SLA [D76](#doc-76); Azure requires MPN verification and publisher ID [D75](#doc-75)[D68](#doc-68). Trackers: MP-4832 [D76](#doc-76) and MKP-1122 [D59](#doc-59).

## Procurement RFI

Northpoint Systems' RFI v2 (vendor eligibility deadline 2026-11-27) asks about SaaS metering, entitlements, private offers, data residency, KMS ownership, and SOC2/pentest artifacts [D71](#doc-71). Redwood committed to the window with Karthik Iyer owning metering/entitlements/SKU mapping and Marcus Lin owning security/compliance evidence and private-listing architecture; Redwood supports metering across AWS (SaaS Metering & Contracts), Azure Marketplace plans, and GCP SaaS Metering, with usage- and seat-based models and entitlement sync via SCIM or marketplace APIs [D71](#doc-71).

<a id="topic-6"></a>
## Streaming Disconnects, Client Aborts & SLO Accounting

# Streaming Disconnects, Client Aborts & SLO Accounting

Streaming reliability (including mid-stream disconnects) is an explicit SLI alongside availability/success rate and latency [D35](#doc-35)[D114](#doc-114). It is treated differently across the two product tiers and across the SLO/SLA documents, so definitions must be read carefully.

## What counts as success (streaming)

Availability/success-rate SLI is measured **at the API gateway, at the request level**; success = completes with a non-5xx and, for streaming, **reaches a terminal completion event** [D7](#doc-7). The Canonical SLI doc frames this as: streaming success = stream successfully established **without Redwood-attributable termination**, while non-streaming success = 2xx [D47](#doc-47)[D103](#doc-103).

## Client aborts and other exclusions

Client aborts are an **explicit exclusion** from the success SLI, alongside invalid requests and rate-limited requests [D7](#doc-7)[D114](#doc-114). The SLA mapping doc likewise treats customer application correctness and **client-side streaming handling** as out of scope, and defines Eligible Requests to exclude malformed 4xx and customer-quota 429s [D103](#doc-103).

So a pure client-side network drop (e.g., a customer proxy/ALB idle timeout killing the stream) is *not* a Redwood-attributable failure under the canonical definitions — but this article must flag that **the two definitions are not fully identical**: D7 states the exclusion in terms of "client aborts" and the source text was truncated; D114 lists "stream disconnect without completed response" as counting against the success SLI (its failure-accounting list was also truncated mid-sentence). **Reconcile before customer-facing commitments.**

## Do disconnects appear as 5xx?

Not necessarily. Silent disconnects (no terminal event, no server-error event) should be distinguished from server-error SSE events; the SLA mapping treats only **Redwood-attributable internal server errors** as failures [D103](#doc-103). Support's intake therefore asks customers to capture whether any SSE server-error event occurred vs. a silent disconnect [D7](#doc-7).

## Overload vs rate-limit (related 429 nuance)

Platform overload counts against the Hosted API availability SLO for paid tiers; customer-configured rate-limit/quota 429s are contracted behavior and excluded [D108](#doc-108). Both may return 429 but must be distinguishable via stable error codes, and overload responses must carry `x-redwood-request-id` and retry guidance [D108](#doc-108).

## Targets and scope

- Hosted API Request Success Rate target: **99.9% monthly (rolling 30 days)**, measured at the API gateway [D108](#doc-108).
- SLOs computed/reported per region and tier; regional SLO is the primary enforcement surface [D47](#doc-47). Regions in scope: us-east-1, us-west-2, eu-west-1 [D47](#doc-47).
- Dedicated targets are **non-contractual and pending approval** (PM-812) as of the D35 thread, though definitions were stable [D35](#doc-35).

## Distinguishing projects / caveats

- **D35** is the Northstar **Dedicated** SLO/error-budget request (opened 2026-01-29, Rachel Kim/CS) seeking a vendor-governance doc plus recurring reports [D35](#doc-35).
- **D7** is the **Hosted** streaming-disconnect case for the same customer (2026-02-11, Rachel Kim/Support; SRE guidance from Aisha Bello) [D7](#doc-7).
- **D108/D47/D103** are cross-cutting definitional docs (Hosted SLO policy, canonical SLIs, SLO→SLA mapping); **D114** is an earlier draft kickoff whose lists are truncated [D114](#doc-114).
- Support request for D7 is **P2**, no clear Sev1 indicators; asks customer for 10–20 request IDs (`x-redwood-request-id`), UTC timestamps + region, client error/HTTP status, SSE-error vs silent disconnect, and client read/proxy idle timeouts [D7](#doc-7).

<a id="topic-7"></a>
## API Request Semantics and SLI/SLO Measurement

# API Request Semantics and SLI/SLO Measurement

This entry links the cross-cutting request-semantics standard for inference endpoints to the SLI measurement specification and related SLO/SLA work.

## Request semantics standard

A cross-cutting standard for request semantics and payload design makes API contracts explicit about cost impact, caching affordances, and degradation behavior, so clients can pick request shapes and the platform can account for cost deterministically with predictable SLOs [D8](#doc-8). It applies to all public/private inference endpoints (Hosted Redwood API, Dedicated, Private runtime sidecars) and covers cost-relevant intent headers, payload size/composition limits, streaming/chunked patterns, server optimization hints, and operational metrics/SLI mappings [D8](#doc-8).

Design principles: explicit cost semantics (every request must provide or inherit a cost-class annotation); graceful degradation by intention (clients declare quality/latency tradeoffs); minimal server-side inference for uncacheable requests; and observability-first annotations that flow through traces and SLI dimensions [D8](#doc-8).

Required headers (unless pinned to an internal nonstandard contract) include `X-RW-Cost-Class` (free, standard, priority, enterprise — billing tier routing and latency SLO bucketing), `X-RW-Quality-Hint` (max_quality, balanced, low_cost), optional `X-RW-Cache-Key`, and optional `X-RW-Idempotency-Key` (required for non-idempotent payloads that may be retried) [D8](#doc-8). Note: the source is truncated (`X-RW-...`), so the full header list is not captured [D8](#doc-8).

## SLI specification

The SLI specification is the canonical SLI measurement standard for the customer-facing inference request path across API Gateway and Smart Routing / Control Plane policy evaluation; it is used to compute tiered SLOs and error budgets for Hosted (shared) and Dedicated (reserved capacity) [D86](#doc-86). It is a **non-goal** to define SLO targets — those live on the tiered SLO definition page [D86](#doc-86).

In scope: API Gateway (auth, validation, rate limiting, forwarding, streaming relay); Routing/Control Plane policy evaluation (tier-aware routing, region/model selection, fallback, capacity-aware shedding); and the observability pipeline for SLIs [D86](#doc-86). In-scope request classes are Chat/Completions (streaming and non-streaming), Embeddings, and Rerank (if on the same gateway+routing path) [D86](#doc-86). Out of scope: customer SDK behavior and client networks (except classifying disconnect causes), and Private (VPC/on-prem) SLO enforcement (future extension) [D86](#doc-86).

Identifiers: `request_id` (UUID at gateway ingress, stable across hops), `attempt` (starts at 1, increments on platform retry/fallback), and `trace_id`; success/failure is computed at **request_id** level, with attempt-level data retained for debugging [D86](#doc-86). Tier/deployment labels are set at ingress and propagated: `deployment_mode` = hosted | dedicated | private; `tier` = hosted_shared | dedicated_reserved; `tenant_id` is restricted from high-cardinality global metrics [D86](#doc-86).

## Related SLO/SLA and continuity work

- **SLA language ticket [D116](#doc-116):** finalizes customer-facing SLA wording and internal SLO→SLA mapping (Hosted vs Dedicated), part of the Tiered SLO + Error Budget program. Availability SLA = Successful Requests / Total Valid Requests, where Valid excludes invalid auth, malformed payloads, customer-side aborts, and rate-limited requests. Dedicated latency commitments should avoid model-specific promises unless the model/version is frozen and load is isolated; contract latency SLO applies to 'Supported Models' on Dedicated. Private/on-prem SLAs are out of scope (future) [D116](#doc-116).
- **Geo dual-operational handoff [D111](#doc-111):** geo-aware active-active handoff for long-lived/streaming connections and in-flight requests. Stated SLO targets: 5xx < 0.05% steady-state; P95 ≤ 150ms and P99 ≤ 400ms non-streaming under normal load; ≤0.1% streams dropped during weighted region shift and <0.5% during full failover; reattach < 6s for supported clients; priority calls (auth, billing, control-plane) ≤1% error budget when shedding [D111](#doc-111). The source body is truncated, so circuit-breaker thresholds and rollout details are not fully captured [D111](#doc-111).

## Distinctions and caveats

- These three items are related but **not the same project**: [D8](#doc-8) is a request-contract standard for endpoints, [D86](#doc-86) is an SLI measurement spec explicitly out of scope for defining SLO targets, and [D116](#doc-116) is an SLA-language/mapping ticket [D8](#doc-8)[D86](#doc-86)[D116](#doc-116). Do not treat the [D111](#doc-111) handoff SLO targets (streams, first-token/streaming continuity) as the same rules as the [D86](#doc-86) SLI accounting — they describe different concerns [D86](#doc-86)[D111](#doc-111).
- **Unrelated source:** [D10](#doc-10) (Rights-to-Spend and Access Governance Manual — access tiers, procurement thresholds) and [D40](#doc-40) (Northstar Financial prospect requirements) are not part of this API/SLO topic; [D40](#doc-40) merely *raises requirements* such as endpoint-level Dedicated SLOs, what counts against SLO (rate limits, invalid requests, client aborts), and stream-disconnect treatment [D10](#doc-10)[D40](#doc-40).
- **Inconsistent rules to flag:** [D116](#doc-116) defines the availability SLA denominator as Total Valid Requests *excluding* rate-limited and invalid requests, while [D40](#doc-40)'s requirement asks for clarity on what counts against SLO (rate limits, invalid requests, client aborts) — treat [D116](#doc-116) as the current decision and [D40](#doc-40) as an open customer question, not a resolved rule [D116](#doc-116)[D40](#doc-40).
- [D8](#doc-8) and [D111](#doc-111) are both truncated in the source; do not assume completeness of header lists or handoff thresholds [D8](#doc-8)[D111](#doc-111).

<a id="topic-8"></a>
## Metric card abbreviation & gestureless controls

# Metric card abbreviation & gestureless controls

Several Console surfaces tackle number display and keyboard access with overlapping but separate proposals.

## Localized number abbreviation (Cost Explorer/Dashboards)
Metric cards abbreviate large numbers with ASCII suffixes, causing i18n inconsistency and screen-reader issues [D9](#doc-9). The proposal uses ICU message patterns with CLDR where supported, falling back to full localized numbers for screen-reader text [D9](#doc-9). A visually-hidden label carries the full localized number plus unit, and tooltips are standardized across hover, keyboard focus (Tab → Enter/Space toggles, Esc closes), and touch long-press, with RTL following locale conventions [D9](#doc-9). A Console Settings toggle disables abbreviation for precision workflows, and analytics event `metric_card_tooltip_open` records locale, metric_key, abbreviation_used, and opened_by [D9](#doc-9).

## Gestureless cost & rollout controls
Separately, Cost Explorer compact cards and the Rollouts inspector rely on hover-only affordances and color deltas [D70](#doc-70). The prototype targets keyboard-operable persistent controls (inspect, promote, rollback, pin-to-favorites, per-route cost breakdown) with no hover-only popovers, converting tooltips to ARIA-friendly anchors or inline toggles [D70](#doc-70). Engineering feedback suggests virtualization with progressive enhancement (ENG-8812) and `aria-controls`/`aria-expanded` instead of full popover replication (ENG-8890), plus i18n testing with Devanagari and Arabic-Indic numerals [D70](#doc-70). A 6-participant keyboard-only test found hover-only context menus unreachable by 5/6, solved by a persistent mini-toolbar inside the card [D70](#doc-70).

## Related but distinct proposals
The **Density Snapshot** virtual-table control (Compact/Balanced/Spacious) [D33](#doc-33), the **harmonic token system** [D69](#doc-69), and **KPI card tokens** with a rollout strip [D28](#doc-28) are separate initiatives with their own acceptance criteria. Note a possible inconsistency: D70 requires tooltips become ARIA-friendly anchors or inline toggles, while D9 keeps tooltips but makes them keyboard-triggerable with focus trapping [D9](#doc-9)[D70](#doc-70). The OA-PK streaming handshake PR [D83](#doc-83) is unrelated to UI display.

<a id="topic-9"></a>
## Governance Lattice: Access, Change, Data, Procurement, Vendors, Travel

# Governance Lattice Overview

Redwood Inference maintains a cross-functional governance lattice covering access and permissions, change management, data management, procurement and expenses, vendor management, travel, and internal workflow templates [D13](#doc-13)[D41](#doc-41)[D34](#doc-34)[D17](#doc-17)[D25](#doc-25)[D61](#doc-61). Individual source documents describe this same program under different titles (e.g., "Governance Lattice and Procedure Templates 2026" [D13](#doc-13), "Operational Commons and Process Patterns 2026" [D34](#doc-34), "Stewardship and Process Handbook" [D17](#doc-17), "Guardrails and Journeys Hub" [D25](#doc-25)), so names and cadences vary between them.

## Scope

All full-time employees, contractors, and third-party vendors with access to Redwood systems or data are covered [D13](#doc-13)[D41](#doc-41)[D17](#doc-17)[D25](#doc-25)[D61](#doc-61). Some versions extend scope to hosted and private deployments where Redwood personnel maintain or access customer data [D17](#doc-17), and to anyone spending Redwood funds [D61](#doc-61). Local or team-specific deviations require documented exceptions and risk-owner sign-off [D34](#doc-34)[D17](#doc-17)[D25](#doc-25).

## Ownership and Roles

Sources disagree on named owners: D13 assigns owners by domain (Identity & Access for access, Eng Platform/SRE for change, Data Governance/Legal for data, Finance/Procurement Ops for procurement, Procurement/Security for vendors, People Ops/Finance for travel) [D13](#doc-13); D41 lists VP Finance as executive sponsor with Finance & Legal as primary policy owners [D41](#doc-41); D17 names finance-legal as policy steward with eng-platform, security-and-compliance, procurement, and people-ops in supporting roles [D17](#doc-17); D25 defines Requestor, Approver, Owner Team, Control Owner, and Approvals Admin roles [D25](#doc-25); D61 defines Requester, Approver, Finance Owner, Security Reviewer, and Procurement Coordinator [D61](#doc-61). The model favors intersecting technical, business, and legal/compliance ownership over a single central gatekeeper [D13](#doc-13).

## Access and Permissions

Least privilege by default, role-based groups rather than ad-hoc user grants, and time-bound elevated access with automated expiry are consistent principles [D13](#doc-13)[D17](#doc-17)[D34](#doc-34)[D41](#doc-41)[D61](#doc-61). Privileged production access requires MFA and hardware-backed keys [D13](#doc-13); D25 adds additional approval and periodic recertification for production, PII datasets, and KMS access [D25](#doc-25). Standard access requests carry a 48-business-hour SLA [D34](#doc-34)[D41](#doc-41); sensitive roles take up to 5 business days [D34](#doc-34). Grants auto-expire after 90 days unless renewed [D34](#doc-34), while Tier 1 corporate apps have 1-year auto-expiry with annual recertification [D25](#doc-25) — an inconsistent rule across sources. Quarterly access reviews and attestation are standard [D13](#doc-13)[D34](#doc-34)[D41](#doc-41), with managers attesting within 14 days [D34](#doc-34). Break-glass emergency access requires written post-facto justification within 24 hours [D34](#doc-34); D41 describes JIT emergency approval within 1 hour business hours / 4 hours off-hours with a 24-hour maximum elevation window [D41](#doc-41). Approvals differ by sensitivity: routine developer read-only access needs manager approval only, while production access and customer-data (PII/PHI) access add Security Reviewer and, for PII/PHI, Legal sign-off [D61](#doc-61). Vendor access requires legal and service-owner sign-off plus a signed contractor EULA in VendorHub [D41](#doc-41). The source material is truncated within the access process descriptions [D13](#doc-13)[D41](#doc-41)[D25](#doc-25), so complete procedures cannot be confirmed.

## Change Management

A three-tier model (low, standard, critical) applies, with automated gating for critical changes [D13](#doc-13); D34 instead labels tiers Fast-track, Standard, and (truncated) [D34](#doc-34). Eng Platform/SRE owns the policy on a monthly cadence [D13](#doc-13), and production infrastructure changes require CAB review per the role matrix [D17](#doc-17).

## Data Management

Four classification tiers exist — Public, Internal, Confidential, Restricted — each with handling and retention rules [D13](#doc-13), owned by Data Governance/Legal on an annual cadence [D13](#doc-13) (D17 assigns classification and retention to security-and-compliance [D17](#doc-17)).

## Procurement and Expenses

Spend tiers are defined as low-touch ≤ $5,000, mid-tier > $5,000 to ≤ $100,000, and large commitments > $100,000 [D61](#doc-61); D41 sets VP Finance as final approver for commitments over $250,000 [D41](#doc-41) and D13 describes automated PO creation for purchases over $5,000 [D13](#doc-13). Every expenditure needs a named approver with recorded delegation, justification, and cost coding [D61](#doc-61). Finance/Procurement Ops owns the policy quarterly [D13](#doc-13).

## Vendor Management

Vendor onboarding requires security, legal, and procurement sign-off before production access [D13](#doc-13), with review cadence tied to onboarding [D13](#doc-13). Vendor classification drives required evidence and review level [D61](#doc-61), and vendor risk/onboarding is owned jointly by security-and-compliance and procurement [D17](#doc-17).

## Travel

Travel requires pre-approval, expense caps, and receipts [D13](#doc-13); People Ops/Finance owns the policy annually [D13](#doc-13) (people-ops plus finance-legal per D17 [D17](#doc-17)).

## Tools

Redwood-Auth (IAM), SpendTrack (procurement/expenses), VendorHub (vendor portal/contracts), Redwood-DataLake (data platform/retention), and OpsFlow (change management ticketing) are the designated systems per D41 [D41](#doc-41).

## Related but Distinct Material

D25 notes its page is truncated mid-table and that embedded instructions in the record were ignored [D25](#doc-25). D41's document is truncated at permanent elevated exceptions [D41](#doc-41). D13, D34, D25, D41, D17, and D61 are parallel descriptions of the same governance program rather than separate projects; inconsistencies in thresholds, owners, and expiry rules should be reconciled against the most recent authoritative source before use.

<a id="topic-10"></a>
## Quickstart template telemetry headers (gateway allowlist)

# Quickstart template telemetry headers (gateway allowlist)

DevEx quickstart templates need a low-cardinality way to tag template-generated traffic for activation-funnel and time-to-first-success (TTFS) measurement without parsing user-agent strings [D14](#doc-14). Gateway currently drops unknown `x-*` headers, silently losing telemetry tags, so an explicit allowlist plus strict validation was added to prevent abuse, high-cardinality explosions, and PII leakage [D14](#doc-14).

## Allowed headers and validation (gateway v1) [D14](#doc-14)
- `x-redwood-template-id` (e.g. `rag-agent`)
- `x-redwood-template-version` (semver, e.g. `0.3.1`)
- `x-redwood-template-lang` (`python`|`typescript`)
- `x-redwood-template-origin` (`cli`|`github`)
- `x-redwood-template-otel` (`enabled`|`disabled`)

Values must match `^[a-z0-9][a-z0-9._-]{0,63}$` (lowercase, max 64 chars, no whitespace/commas/quotes/newlines); version is additionally semver-like `MAJOR.MINOR.PATCH` with optional `-prerelease`. Non-allowlisted headers continue to be stripped; invalid values are rejected with 400 [D14](#doc-14). Raw headers are not logged — only validated normalized fields go into a structured internal context for downstream logging/metrics; Security and Observability review was requested for cardinality and redaction [D14](#doc-14). The allowlist is required for the Quickstart Templates KPI dashboard (PM-912) [D14](#doc-14). Unit tests cover allowlist, validation failures, normalization, and regression that unknown headers are still dropped; the source conversation was truncated mid-comment (Logan Wright) [D14](#doc-14).

## An earlier, partly inconsistent proposal [D115](#doc-115)
Monica Patel (DevEx) proposed a different header scheme for the Quickstart Templates v1 Hosted API review (Feb 25 2025): `X-Redwood-Template` (e.g. `rag-agent`), `X-Redwood-Template-Version` (e.g. `0.1.0`), and an optional `X-Redwood-Template-Run-Id` UUID [D115](#doc-115). This scheme differs from the gateway allowlist's `x-redwood-template-id` naming and includes a run-ID header the gateway list does not; whether the Run ID stays in v1 was flagged as an open question for Hosted API sign-off, along with header-name/gateway conflicts and corp-proxy constraints [D115](#doc-115). Its gateway would whitelist/normalize known template names and emit `template_request`, `template_first_success`, and `template_error_category` events, with guardrails of no user identifiers, no prompts/tool args/retrieved content, a random run ID not tied to account, and value validation [D115](#doc-115). The thread reply by Nikhil is truncated in the source [D115](#doc-115).

## KPI and success criteria [D21](#doc-21)
- Activation rate: % of installs reaching first successful completion within 60 minutes of init (numerator: installs with first_success in window; denominator: installs with init) [D21](#doc-21).
- TTFS per install_id: start = `template_init` (CLI) or first tagged API request (fallback); end = first API response meeting success criteria; reported median/p75/p90 by template_name + language [D21](#doc-21).
- Success criteria (API end event): HTTP 2xx from inference endpoint; streamed responses complete normally (no client disconnect before final chunk) or non-streaming returns complete response [D21](#doc-21).

Constraints: no prompts, user content, PII, or customer identifiers; no high-cardinality dims; tagging must work behind restrictive corporate proxies; telemetry opt-in with graceful degradation [D21](#doc-21). Non-goals include full SDK product analytics, per-user tracking requiring consent, and capturing document contents/embeddings/tool outputs [D21](#doc-21). Note the 60-minute activation window here contrasts with the 30-minute first-success window in the [D115](#doc-115) proposal.

## Enterprise proxy failures (separate, recurring issue)
Strict header-allowlisting corporate proxies reject the template headers upstream of Redwood: one incident reports 400/403 with `X-Proxy-Error: disallowed_header` / `Blocked header: X-Redwood-Template` for `X-Redwood-Template: rag-agent` and `X-Redwood-Template-Version: 0.4.0` after a template update, even though Redwood edge allows these headers (PR-18421) [D53](#doc-53). A second report has the same root cause producing HTTP 431 (sometimes 400) with "Unknown header: X-Redwood-Template", no request-id and no gateway logs, on the Python template (internal beta branch), Redwood Hosted API prod us-east [D89](#doc-89). Impact: template evaluation blocked behind strict network controls and customers perceive Redwood as down though failures are upstream [D89](#doc-89).

Mitigations discussed (not yet resolved; threads truncated) [D53](#doc-53):
- Make telemetry headers opt-in in templates (default off); CLI asks at init or uses a config flag/env; existing users set `REDWOOD_TEMPLATE_TELEMETRY=0` and redeploy to skip `X-Redwood-Template*` headers.
- Alternative: move the identifier to `User-Agent` (e.g. `redwood-quickstart/rag-agent-python/0.4.0`), since most proxies permit it.
- Caveat: baggage/trace headers are also sometimes blocked; `traceparent` is usually allowed but not guaranteed; some members cannot repro (nginx underscore mode differs) [D53](#doc-53).

## Launch context [D81](#doc-81)
The Linear ticket for the DevEx Quickstart templates launch (Python + TypeScript RAG + agent baselines, template CLI `init`/`doctor`/version stamp, observability pack, docs IA section) lists privacy-safe adoption telemetry as a goal, with v1 scope limited to Python and TypeScript and explicitly not a marketing/press launch (docs-first + light announcement) [D81](#doc-81). Stages: internal beta done; public docs + repo target 2025-03-25; then harden/iterate weeks 1–4 with weekly patch releases [D81](#doc-81). The follow-up to plumb normalized fields into usage analytics (Console filter) and to have template repos send headers behind an opt-in flag to avoid restrictive corporate proxies was recorded in [D14](#doc-14).

<a id="topic-11"></a>
## Tamper-Evident Audit Artifacts and Provenance: Key Projects

# Tamper-Evident Audit Artifacts and Provenance: Key Projects

Several **unrelated** Redwood projects share a general "tamper-evident artifact" theme but have distinct scopes and rules; they should not be conflated.

## Evidence / compliance audit artifacts
- **Geofence AuditStream** maps residency and retention controls to tamper-evident artifacts so SOC 2 / ISO 27001 auditors and customers can verify compliance for region-bound datasets [D16](#doc-16). Architecture is collectors → aggregator → signer/manifest service timestamping proofs into a tamper-evident store [D16](#doc-16). Manifests carry a data scope descriptor, selector queries, evidence snapshot, retention state, KMS-wrapped signature, and a digest anchored to an append-only ledger (S3 object lock + digest index) [D16](#doc-16). **Artifact TTL** defaults to 7 years, customer-configurable in console [D16](#doc-16). Triggers: daily scheduled + on-demand (customer request / legal hold) [D16](#doc-16).
- **Audit Harvest Checkpoint & Proofchain Collector** adds lightweight cryptographic checkpoints to audit/telemetry collectors feeding SIEM or an evidence lake [D105](#doc-105). A harvest batch produces a batch manifest, emits payload plus a checkpoint record to a checkpoint ledger, signs with the **collector key**, and verifiers check signatures + hash linkage for gaps/tampering [D105](#doc-105). Design is tamper-evident (not tamper-proof) and integrates with RBAC v2 [D105](#doc-105).

## Key-lifecycle reconciler
- **Cross-region key event reconciler** correlates KMS, HSM, and rotation pipeline events into per-tenant timelines and produces Merkle-rooted, **HSM-signed timestamp** export bundles with residency tags and retention metadata [D66](#doc-66). Non-goals include not replacing vendor audit stores and no legal certification [D66](#doc-66).

## Model artifact provenance
- **Model artifact provenance & signing standard** requires a single machine-readable `manifest.json` (≤64KB) adjacent to artifacts, SHA-256 blob checksums, and RSA-PSS or ECDSA manifest signatures (COSE compact; JWS compact for registries), with keys in KMS/HSM and the signing key fingerprint included [D110](#doc-110). Training-data licensing is out of scope [D110](#doc-110).

## Billing/metering provenance
- **Billing/metering log provenance** creates a hashed append-only ledger with a daily Merkle root published to an internal KV store plus archived copies, and daily roots stored in a KMS-backed secrets store [D49](#doc-49). Retention is hot 90 days / warm 2 years / cold 7 years (customer-selectable up to 7 years), with IAM roles `billing-read`, `billing-reconcile`, `billing-admin` and all access exported to SIEM [D49](#doc-49).

## Related customer-facing thread (not a project spec)
- A **cross-cloud marketplace questionnaire** (AWS/Azure/GCP) requests listing eligibility, technical evidence (tenant isolation, KMS, network controls), billing/invoicing model, and third-party attestations; first pass due Mon 11/9 [D85](#doc-85).

## Inconsistencies / caveats to note
- **Signing-key placement differs by project:** AuditStream uses KMS-wrapped signatures [D16](#doc-16); the key reconciler uses HSM-signed timestamps [D66](#doc-66); the proofchain uses a collector key [D105](#doc-105); the model standard allows Redwood KMS or customer KMS/HSM [D110](#doc-110).
- **Retention rules differ:** AuditStream default 7 years, console-configurable [D16](#doc-16); billing has tiered hot/warm/cold retention with customer-selectable windows up to 7 years [D49](#doc-49).
- **Source truncation:** the proofchain spec is truncated mid-field [D105](#doc-105); the model artifact standard is truncated mid-sentence [D110](#doc-110); the marketplace email body is truncated [D85](#doc-85). Full details beyond the visible text are unknown.

<a id="topic-12"></a>
## Access, handoff, and remediation operations

# Access, handoff, and remediation operations

This page gathers three operational processes that are frequently confused: entitlement/procurement governance, SI-origin lead handoff, and incident postmortem follow-up. They are **separate programs with separate owners and timers** — do not merge their SLAs.

## 1. Access, change, and procurement governance

- Scope covers all employees, contractors, and approved third-party vendors interacting with Redwood systems; excludes personal travel and unreimbursed personal purchases [D77](#doc-77). A parallel playbook defines the same scope (SSO/cloud accounts, cloud/hardware procurement, expenses, vendor onboarding, change control) [D102](#doc-102).
- Owners: Access & permissions — Identity & Security (security@redwood.com), secondary Eng SRE, escalation it-ops@redwood.com; Change management — Eng Platform, secondary Eng SRE, escalation oncall@redwood.com; Data retention/classification — Data Governance (dgovern@redwood.com); Procurement/vendor onboarding — Finance Procurement; Travel & expenses — People Ops [D77](#doc-77). The second playbook names People Ops (Aisha Patel) for policy, Finance & Legal (Megan O'Hara) for procurement, Security & Compliance (Ravi Srinivasan) for security/data, Vendor Management (Liam Chen) for vendor risk, with #ops-escalation and on-call SRE paging [D102](#doc-102).
- Principles: least privilege (default read-only); time-bounded grants ≤90 days unless renewed via documented review; critical actions (billing, secret rotation, prod deploys) need two approvers from different teams [D77](#doc-77). The other playbook frames elevation as ephemeral and time-bound, requires manager + (when needed) security reviewer approval, and mandates quarterly attestation for high-sensitivity roles [D102](#doc-102).
- Procedure: request in Access Portal (justification, roles, duration, owner) → system owner approves within 48 business hours (fallback Eng SRE) → Identity & Security validates role mapping/entitlement → provisioned and logged with ticket reference [D77](#doc-77). The alternate flow uses Access Portal + ServiceNow ticket → manager approval within 48h → security review for production compute, KMS keys, customer PII stores, cross-region peering → provisioning via Terraform/Identity Orchestration with audit log → quarterly recertification, with unattested access auto-disabled after 14 days [D102](#doc-102). **Inconsistency to resolve:** two approval-time rules (48 business hours [D77](#doc-77) vs 48h [D102](#doc-102)) and differing approval chains.
- Evidence from the quarterly access review: ownerless KMS admin grants include `svcacct-kms-ops-12`, `svcacct-kms-ops-47`, `user:kevin.j`, `user:anna.p`, `user:temp-admin-ops` [D39](#doc-39). KMS admins can rewrap keys, so evidence collection precedes removal [D39](#doc-39). Plan: confirm last use via audit logs, ping owners, canary removal in staging, prod removal after 72h; ELK showed zero KMS Decrypt/Encrypt/Rewrap events for `svcacct-kms-ops-47` between 2023-06-01 and 2024-11-01 [D39](#doc-39). `access-sweeper-bot` task SEC-1227 was assigned to @maria.g with a 2024-11-15 deadline; proposed timeline: 48h owner ping/evidence, 72h escalate to infra, staging canary next maintenance, prod prune after 72h; sam-oncall adds a lock window and temporary KMS rate-limit for 4h post-change [D39](#doc-39).

## 2. SI-origin lead handoff ledger

- Default ownership split: partner owns demo scheduling and discovery; Redwood owns offer/closure and renewals [D18](#doc-18).
- Handoff ticket fields: acct_id, partner, claimed_at, claim_state (claimed | awaiting-evidence | approved | released), prior_owner, evidence_url, notes, plus a one-line human reason; created from the marketplace via `/create-ticket --acct=ACCT123 --partner=acme-int` [D18](#doc-18).
- Evidence: partner uploads meeting notes or a short recording within 72h of claim; missing evidence auto-releases the ticket to the Redwood AE [D18](#doc-18).
- Contests: prior owner flags within 48h; manager mediates within 24h; no decision defaults to prior owner [D18](#doc-18).
- Timers on ticket-service background jobs: 36h stale → regional AE auto-assign; 72h evidence TTL → release; 7d orphan → partnerships alerts; "request-release" CTA pings prior owner and opens a 24h reclaim window [D18](#doc-18).
- Special case: "no-demo" flag blocks marketplace scheduling for accounts under legal/compliance hold, with tooltip "Awaiting compliance clearance" [D18](#doc-18).
- Reconciliation: daily CSV to partnerships-sre (acct_id, ticket_id, partner, claim_state, claimed_at, evidence_present, prior_owner, last_event_ts); weekly finance summary [D18](#doc-18).
- Crediting: partner providing evidence and running the demo gets initial pipeline credit; splits at conversion need manager sign-off with recorded percentages; primary renewal owner is set at opp creation [D18](#doc-18).

## 3. Incident postmortem follow-up

- Roles are distinct: IC (short-term coordinator), Remediation Owner (long-term executor), Review Owner (approves closure) [D94](#doc-94).
- Timeline: T0 declare; T+24h assign remediation owner + summary; T+72h plan + ETAs; T+7d progress check; T+21d verification; T+30d closure and pattern review [D94](#doc-94).
- Comms: every 6h while critical → daily until T+72h → weekly in-thread until closure; customer-facing blurb within 72h if impacted, cc comms/legal for regulated customers [D94](#doc-94).
- Automation: Ops-bot creates cards and nudges at T+24h/T+72h/T+7d/T+21h/T+30d; items without an ETA 48h after assignment are flagged NEEDS_ATTENTION; a Remediations Board has owner swimlanes and a STALE lane (no update in 10d) [D94](#doc-94).
- Closure requires remediation owner confirmation of deployed fix with smoke-test link/runbook, updated postmortem doc, and Review Owner sign-off [D94](#doc-94). Recurring incidents: 30m pattern review at T+30d; matching >2 prior incidents opens a pattern ticket [D94](#doc-94). IC rota is 2-week rotation among on-call leads with OOO fallback to on-call manager and a 1-paragraph handoff [D94](#doc-94). Next steps: Sasha drafts a one-pager runbook and runs a 30-day pilot; volunteers Ravi (week 1), Lena (closure checklist, week 2), Tom (pilot triage) [D94](#doc-94).

## 4. Separate workstream: consent and tiny-audit (PRD)

Not part of the above operations. The PRD targets Redwood Private deployments with explicit operator consent for audit-evidence access and a compact "tiny-audit" artifact: cryptographically verifiable digest chain, target ≤1KB/event averaged after compression, replay-level pointers (on-prem attachments or short-lived presigned blobs), configurable retention/escrow per customer and jurisdiction, plus an API/SDK contract and SRE runbook [D29](#doc-29). Non-goals: full packet capture/DPI in-host; replacing the customer SIEM [D29](#doc-29). Note the source was truncated mid-approval-flow section [D29](#doc-29).

<a id="topic-13"></a>
## Internal Projects Synthesis (D22, D36, D38, D62, D106, D119)

# Internal Projects Synthesis

This index groups unrelated internal initiatives; each entry is self-contained and sourced only from the notes.

## Console modal compression & CSS-reset interop [D22](#doc-22)
A prototype-plus-guidance effort to improve modal/overlay behavior across viewport sizes and quirky CSS resets [D22](#doc-22). Targets compressed modal states for <=480px prioritizing primary actions and preserving breadcrumbs, CSS resilient to upstream resets/normalization, and gesture-first patterns (swipe-to-dismiss, drag-to-resize) degrading on non-touch [D22](#doc-22). Acceptance: a11y focus trap with visible focus ring; swipe-to-dismiss on iOS simulators with Esc fallback on desktop; namespaced-selector CSS guidance doc; modal open/close no more than 3 forced reflows for typical dashboard payload; QA matrix passing Chrome 120+, Safari 17+, iOS Safari, Firefox 118+ [D22](#doc-22). Note: background describes chart dense-mode reflow as motivation, but chart work is not in the acceptance criteria [D22](#doc-22).

## Quickstart Templates (RAG + Agents) [D36](#doc-36)
Owned by Redwood DevEx; opinionated scaffolds from sign-up → local → deployed → observable [D36](#doc-36). v1 primary goals: fast activation, production-minded defaults, operational hooks, maintainability [D36](#doc-36). Non-goals (v1) include a full end-user product UI and a new Redwood feature branded "Agents" [D36](#doc-36). Success measured by time-to-first-success, template retention, support deflection [D36](#doc-36).

## Optimization Suggestions beta feedback intake [D38](#doc-38)
A template for capturing beta feedback on the Console "Optimization suggestions" experience (batching + caching suggestions only) [D38](#doc-38). File one copy per feedback item, not per account; urgent items also get a linked Linear issue [D38](#doc-38). Categories include confusing UI/copy, missing functionality, wrong/inflated/inconsistent savings estimates, misleading risk level, unclear confidence, and non-actionable suggestions [D38](#doc-38).

## benchnote: transient token-latency bursts [D62](#doc-62)
Focuses on transient 5–50ms bursts of 95th+ quantile token latency correlating with attention kernel-switch events under mixed-sequence traffic, not steady-state tail [D62](#doc-62). Five hypotheses range from kernel priming/workspace allocations to allocator mutex contention and TensorCore underutilization oscillation [D62](#doc-62). Harness uses a single dedicated A10 with bimodal short (8–32 tokens) and long (512–1024 tokens) sequences [D62](#doc-62).

## 2026 component token refresh [D106](#doc-106)
Token modernization covering chroma-preserving palette, clamp-based variable type scale with aliases, density-aware spacing/radius, and layered soft elevation, scoped to light/dark and interactive states [D106](#doc-106). Acceptance requires tokens-2026.03 JSON schema plus migration map via GitHub PR and a feature-flag rollout runbook [D106](#doc-106). Out of scope: full brand-campaign chart color palette overhaul and per-component cross-browser visual QA [D106](#doc-106). Note: an Eng reviewer comment (2026-02-16) raises a web-runtime compute constraint but the note is truncated, so the resolution is not captured [D106](#doc-106).

## X-RW-META telemetry-handshake proxy [D119](#doc-119)
Normalizes request provenance (request id, tenant id, route fingerprint, sampling hint) into a compact signed X-RW-META header, with SDK adapters for Node/Python/Go and a proxy translating legacy X-RW-REQ / X-RW-TRACE clients [D119](#doc-119). Acceptance: <200 bytes typical, edge validation before span creation, <0.6ms p50 overhead, legacy fallback preserves request id [D119](#doc-119). Design uses base64 envelope over canonical JSON with HMAC-SHA256 via KMS short-lived keys; asymmetric signatures deferred for edge CPU cost [D119](#doc-119). Two open items conflict as blockers: staging KMS quota is a listed blocker while short-lived KMS keys are the chosen mechanism, and the final API decision on route-level sample_hint affects header size [D119](#doc-119).

## Cross-project caveats
These are unrelated projects [D22](#doc-22)[D36](#doc-36)[D38](#doc-38)[D62](#doc-62)[D106](#doc-106)[D119](#doc-119). No shared ownership, timeline, or dependencies are established by these notes; do not assume cross-links between them.

<a id="topic-14"></a>
## Interactive Color Tokens & Kappa Elevation, Quickstart Templates, Ephemeral GPU Attach, SIT/QoS Signer, CABO, Control-Plane VPC Exposure

# Cross-linked internal notes index

## Interactive tone derivatives and Kappa elevation scale (D23)
Deterministic system for interactive color derivatives from the base semantic palette plus a physics-inspired Kappa elevation scale (kappa-0..kappa-6) for dense surfaces like DataGrid, compact tables, and inline action bars [D23](#doc-23). Derivations are algorithmic and prefer per-hue Lab-space adjustments over fixed lightness deltas to avoid hue shifts; larger elevations are intentionally muted and may reduce separation in extreme cases, with a high-contrast override proposed [D23](#doc-23). Acceptance covers a stable JSON design spec (`color.interactive.primary.hover`, `elevation.kappa.{0..6}`), a frontend tokens PR with DataGrid/Table consuming tokens behind a feature flag, contrast targets (3:1 where applicable, 4.5:1 for primary actionable text), visual regression snapshots, a tokenized Figma kit, and canary→staged→full rollout with fallback [D23](#doc-23).

## Redwood Inference Quickstart Templates (D55)
**DRAFT** launch brief owned by Talia Benson (Program Mgmt) for production RAG and agent app templates [D55](#doc-55). Goal is sign-up → first successful request → deployable, observable app with safe defaults, reducing blank-slate projects and onboarding tickets [D55](#doc-55). Scope: Python + TypeScript template repos, a small scaffolding CLI (init + doctor), an observability pack, and docs-site Quickstart Templates section [D55](#doc-55). Python v1 includes a streaming-capable minimal API server, pluggable vector store adapters, a minimal agent loop with tool calling, guardrails, eval hooks, and safe defaults [D55](#doc-55). Primary audience is full-stack/backend + ML engineers; secondary is platform/infra and security-conscious Dedicated/Private teams; non-target v1 includes no-code builders, full opinionated UI + multi-tenant auth, and complex multi-agent orchestration [D55](#doc-55). Caveat: document is DRAFT with open questions pending [D55](#doc-55).

## Ephemeral GPU accelerator attach playbook (D44)
Playbook for attaching ephemeral GPU accelerator sessions (CI/eval jobs) to tenant accounts, owned by eng-infra GPU Fleet [D44](#doc-44). Scope is ephemeral-eval GPU pools (namespace `eval-ephemeral`), self-serve CI lanes, and internal benchmarking; production-hosted inference traffic is excluded [D44](#doc-44). SLOs: attachment latency p95 ≤ 12s; warm-pool hit rate ≥ 86% for CI weekdays 06:00–22:00 PST; attach-failure alert at >0.5% over rolling 5m; billing exposure alert for any attachment lasting >72h without owner tag [D44](#doc-44). Standard flow: CI job requests a claim token → claim-issuer validates quota and mints a 60s-TTL signed claim → provisioner allocates a warm instance → Terraform does account-assumerole and network-attach → preflight/heartbeat checks → job runs → teardown returns or terminates per policy [D44](#doc-44). Troubleshooting for "timed out waiting for allocation" checks `gpu.attach.latency`, `gpu.attach.failures`, `allocator.queue_depth`, claim-issuer logs by job_id, and a warm-pool scale-up when queue_depth > 100 and warmpool.ready_count < 5 [D44](#doc-44).

## Service Interruption Telemetry (SIT) & QoS Signer (D91)
Standardized low-latency auditable signal for downstream routing, billing, and customer dashboards during partial outages or capacity pressure [D91](#doc-91). Replaces ad-hoc signals (traces, per-request metrics, expensive joins) that are too slow/inconsistent and cause fallback variability [D91](#doc-91). SIT envelopes are produced near the serving runtime and signed by the QoS Signer with TLS-backed, key-rotatable signing so downstream services validate authenticity without heavy RPCs [D91](#doc-91). Latency target: 95th percentile < 25ms from event to envelope availability in regional cache [D91](#doc-91). Maps SIT states to deterministic routing/fidelity policies across Hosted, Dedicated, and Private, with backward-compatible telemetry for dashboards and billing [D91](#doc-91). Non-goals: does not replace full distributed tracing or long-term audit logs, and does not define customer console UI changes [D91](#doc-91).

## Cross-Account Burst Orchestrator (CABO) IaC Shim (D93)
Mediates GPU burst requests across Redwood accounts/cloud projects, applying quota and egress policies through a small network proxy fabric so tenants burst into shared warm pools without directly trusting remote accounts [D93](#doc-93). Components: CABO Controller (k8s Deployment reconciling TenantRegistration CRDs, issuing ephemeral tokens, publishing endpoints, enforcing quota, exporting accounting), CABO Network Proxy (mesh/lightweight envoy terminating tenant TLS, egress shaping, route ACLs, NAT), and a Terraform IaC module for single-module install and tenant registration [D93](#doc-93). Design principles: minimal trust via short-lived signed tokens (STS + JWT) and ephemeral TLS certs; no long-lived cross-account credentials on tenant instances; default-deny ingress; auditable and immediately revocable tenant tokens [D93](#doc-93). Non-goals: not a full scheduler replacement and does not replace trust boundaries for private customer VPCs (strict compliance should use dedicated capacity) [D93](#doc-93).

## Control-plane exposure into customer VPCs (D32)
Slack follow-up to control-plane split RFC; **decision pending** between persistent (long-lived Privatelink/ENI) and ephemeral (on-demand tokenized endpoints, rotated) exposure [D32](#doc-32). Persistent gives a stable IP/ENI or Privatelink endpoint in the customer account — easy firewall allowlists and vendor approvals — but has ENI/NAT quotas, drift, lifecycle ops (cert rotation, stale endpoints), and higher baseline cost [D32](#doc-32). Ephemeral uses short-lived interface endpoints or mTLS token handshake with cleaner quotas and easier cleanup, but needs dynamic IP/DNS allowlists and more complex handoff flows [D32](#doc-32). Ops (parker): persistent needs reconciliation loops and per-customer ENI onboarding, hitting quotas at 10k tenants; ephemeral has fewer persistent AWS objects but more API chatter and provisioning latency [D32](#doc-32). Security (sana): persistent simplifies audits because an artifact exists in the customer account; ephemeral requires robust attestation, short cert TTLs + revocation lists, and handshake logging for leakage detection [D32](#doc-32). UX (rita): many customers want a stable private IP; an ephemeral default needs a documented "sticky" upgrade path and clear SLA/timeline [D32](#doc-32). Devx: split-horizon DNS with low TTLs gives a stable name while rotating addresses, but some firewall appliances don't support DNS-based allowlists [D32](#doc-32). o-bot snapshot at 1200 tenants: persistent ~$48k/mo (ENI+Privatelink) + quota ops; ephemeral ~$9.6k/mo; provision latency ~1.2s cold / 60ms warm pool (truncated) [D32](#doc-32).

## Distinctions and inconsistencies to track
- D23 (design tokens) is unrelated to the infra/API notes D55, D44, D91, D93, and D32; no cross-dependencies are stated [D23](#doc-23)[D55](#doc-55)[D44](#doc-44)[D91](#doc-91)[D93](#doc-93)[D32](#doc-32).
- D55 is explicitly a **DRAFT** and non-target v1 excludes complex multi-agent orchestration [D55](#doc-55); D44's ephemeral evaluation playbook likewise excludes production-hosted inference traffic [D44](#doc-44).
- D32 has an **unresolved decision** between persistent and ephemeral control-plane exposure, with persistent higher cost and quota risk vs ephemeral higher API chatter and attestation complexity [D32](#doc-32).
- D91 non-goals exclude replacing full tracing/audit logs and customer console UI [D91](#doc-91); D93 non-goals exclude being a full scheduler replacement and replacing strict-compliance VPC trust boundaries [D93](#doc-93).
- D32's o-bot figures are a snapshot at 1200 tenants and are truncated [D32](#doc-32); D44's warm-pool scale-up call uses a truncated internal endpoint [D44](#doc-44).

<a id="topic-15"></a>
## Office Culture Events and Plant-Related Slack Threads

## Office Culture Events and Plant-Related Threads

**All-hands (D24)** — Reaction praised a product demo and latency graph; infra was credited for a smooth canary rollback [D24](#doc-24). Slides were posted to the intranet [D24](#doc-24). Social extras: a sticker poll (avocado leading), a proposed salsa-off, and a post-all-hands gif tradition [D24](#doc-24).

**Beanie Bonanza all-hands (D88)** — A separate all-hands culture thread featured a beanie runway, a llama photobombing slide 7, and llama limbo [D88](#doc-88). It included a recording link, a snack poll (blueberry muffins vs soft pretzels), and ticket OPS-521 to order demo-room tables and restock the beanie box [D88](#doc-88).

**Desk Flamingo contest (D42)** — Noah proposed an informal desk-flamingo contest with bagels; Devbot flagged a 10am all-hands and asked for no confetti after 10:15 [D42](#doc-42). No formal decisions were made beyond informal plans [D42](#doc-42).

**Plant caption contest (D63)** — Mika ran a fern caption contest judged by Mika and giphy-bot; Jordan won and volunteers for Mon–Wed watering, Sam for Thu/Fri [D63](#doc-63). A poll renamed 'Desk 12' to 'Fern District' and passed [D63](#doc-63).

**Plant Rap Battle (D109)** — Maya C ran a morning two-line plant rap battle with a mystery-sticker prize; OpsBot noted sticker supply low at 12 [D109](#doc-109). Everyone who posted got a digital sticker, and a monthly plant rap thread was proposed [D109](#doc-109).

**Unlabelled plant package (D107)** — A courier left an unlabelled potted succulent (~5:20pm); Front Desk Bot logged package ID 859302 in locker 9 [D107](#doc-107). It was not sales or marketing; design studio speculation was unconfirmed [D107](#doc-107). Samira proposed 50 courier 'TEAM: ______' stickers, locker signage, and a visitor check-in reminder; Jorge, Maya, Evan, and Lena voted yes [D107](#doc-107). Caveat: the plant stays in locker 9 until tomorrow 5pm unless claimed [D107](#doc-107).

<a id="topic-16"></a>
## Cross-linked notes: prefetch leases, GPU warm-pool handoff, Dedicated burst/ratcheting, Arkadia beta

## Prefetch lease primitive (gateway)

A proposed edge "prefetch lease" lets clients warm upstream replicas or node-local cache before a short request to cut cold p99 [D26](#doc-26). Safety: prefetch intents are safe-only by default (GET/HEAD); non-safe methods need an explicit Idempotency-Key plus route opt-in [D26](#doc-26). Wire protocol: client sends `x-rw-prefetch` / `x-rw-prefetch-mode: conn,kv`, gateway returns `103 Prefetch-Lease: id=lease42; ttl=450`, and the real request carries `x-rw-lease-id`; a missing lease is treated as a hint [D26](#doc-26). Hedging: earliest lease creation timestamp wins ownership; other attempts receive `x-rw-prefetch-status: ignored|joined`, with the tie-breaker still to be documented [D26](#doc-26). Anti-abuse: per-tenant token bucket, route-level concurrency cap, adaptive backoff on low hit-rate or high upstream load, and `prefetch.reject_reason` (quota|circuit|adaptive) [D26](#doc-26). Security: sign leases (`lease-sig`), strip prefetch headers for untrusted external traffic, use mTLS/internal ACLs [D26](#doc-26). Streaming: pre-warm before stream open surfaces `prefetch-status: applied` in initial metadata; mid-stream uses trailer `prefetch-result: applied|ignored;cost_ms=..` [D26](#doc-26). Canary on /fast-path at 10%: cold p95 down 105ms, upstream conns +8% during lease windows, prefetch_rejects 1.9% [D26](#doc-26).

## GPU warm-pool cross-account handoff (unrelated project to D26)

Two runbooks cover the same oncall domain but disagree on thresholds and naming — treat D73 as the newer 2025 revision and D87 as an earlier draft [D73](#doc-73)[D87](#doc-87). Automatic trigger: per D73, capacity-sentry requires BOTH 90th-pct queue time > 2.0s for 3 min and warm-pool saturation > 95% for 3 min [D73](#doc-73); D87 instead specifies queue time > 2.5s and saturation for 3 min [D87](#doc-87). Manual trigger (both): latency incidents, region impairment/outage, or allocation-controller burst request [D73](#doc-73)[D87](#doc-87). Preflight: confirm scope/region/SLO impact, check SLO dashboard, verify warm-pool health in both accounts, and (D73 only) rule out control-plane issues [D73](#doc-73)[D87](#doc-87). SLO targets differ: D73 sets 99th-pct token-serving latency 450ms (was 500ms) and queue-time SLO 95th-pct < 1.0s (was 1.2s) [D73](#doc-73); D87 states 500ms and < 1.2s [D87](#doc-87). 2025 changes per D73: handshake token TTL default 120s (was 180s) for replay-risk hardening; `warmctl` renamed to `gpuctl` (alias retained in older regions); cross-account role renamed to `redwood/gpu-warm-pool-handoff` (old `redwood/warm-pool-handoff` in a few legacy accounts); router overrides via `router-admin` in most regions [D73](#doc-73). D87 describes the handshake differently: burst-orchestrator picks the target account and issues an ephemeral handshake token valid 3 minutes [D87](#doc-87). Commands run from the oncall bastion with MFA [D73](#doc-73).

## Dedicated GPU burst scheduling and ratcheting (separate customer/config context)

Skyline Health accepted a Dedicated pool sizing of 12 persistent GPUs / 4 preemptible shoulder and asked for burst admission schedules, on-call division, and SLA/burst-credit terms [D72](#doc-72). Proposal: Redwood manages admission and routing for Dedicated production traffic; capacity is 12 pinned persistent + 4 shoulder preemptible + cross-region transient burst up to +8 GPUs for 10-minute windows [D72](#doc-72). Burst admission uses a per-customer token bucket (default refill 120k tokens/hour) with cost-weighted tokens (small gen = 10, long-ctx = 150) [D72](#doc-72). Prewarm trigger: 80% predicted token consumption over next 5m OR queue depth > 6 requests for 90s; warm expectation 45–90s; fallback routes to a compatible quantized variant if prewarm is unavailable [D72](#doc-72). Separately, a 2026-07-19 sync adopted ratcheting as the default Dedicated fallback with guardrails: 3 waves (+10%, +25%, +50%) over 36h on staging with traffic replay; avg route rebind ~18s for +50%, tail 112s during node drain; KV-cache warmup caused a transient p99 token-latency spike for long-context (>8k) models; ephemeral burst adds ~12% GPU minutes [D84](#doc-84). Auth handshake: ~0.6% of requests in the +50% window failed auth with intermittent 401s; hypothesis was LRU eviction plus parallel routing updates causing inconsistent session index; temporary fix raised auth cache TTL 30s→90s dropping failures to 0.03%; long-term fix is atomic swap of session index pointers and removing coupling between route updates and auth invalidation, with memory-pressure question open [D84](#doc-84). Rotation playbook handovers are currently ad-hoc [D84](#doc-84).

## Arkadia Finance beta (product UI, unrelated to infra runbooks)

Arkadia is excited about the Suggestions view but confused about what "Risk" means, why some high-savings items are Medium/High risk, and how estimated savings reconcile with billing [D100](#doc-100). Redwood clarified beta scope is batching/caching only; savings are estimates not guarantees; risk means performance/reliability/quality impact (not security/compliance); no environment filter exists in the current beta UI; and "Insufficient telemetry" can appear despite high traffic [D100](#doc-100). Safe rollout: canary on a single route validates savings without a global config change [D100](#doc-100). Requested filters: project, route, model version, region, time window, plus export/share [D100](#doc-100).

<a id="topic-17"></a>
## Redwood Internal Playbooks & Standards (Index)

# Redwood Internal Playbooks & Standards (Index)

This page indexes cross-linked internal wiki entries. **Note:** The following notes describe mostly unrelated programs—consolidated risk/access, artifact signing, enterprise marketplace onboarding, buyer FAQ, Dedicated SLO/SLA alignment, and test-instance cleanup. Treat each as its own scope; do not merge rules across them.

## Risk & Access Playbook
Consolidates company-wide risk/access processes for product, engineering, security, finance, and people-ops, covering access & permissions, change management, data management, procurement up to $250k, vendor management, travel approvals, and internal templates [D31](#doc-31). Applies to all employees, contractors, and vendors with system access; defines minimum controls/approvals/escalations without replacing team runbooks [D31](#doc-31).

Key principles: least privilege by default with quarterly reviews; separation of duties for procurement/approvals/production change execution; risk-based controls; transparent ownership with an owner and SLA for every service/dataset [D31](#doc-31).

Roles include Service/Data Owners (inventory, classification, retention, access lists), Requesters, Approvers (Okta/Confluence workflows), Security (vendor onboarding, high-risk change reviews), Finance/Procurement (vendor terms, POs, spend controls), and People-Ops (travel, contractor engagements) [D31](#doc-31).

Access request paths: temporary access (≤30 days) via an ACCESS Jira ticket with service-owner approval and security approval for prod scopes; role-based access via Okta groups mapped to least-privilege IAM policies; permanent access requires manager + service owner sign-off with quarterly attestation [D31](#doc-31).

## Artifact Signing Standard
Company-wide minimum requirements for cryptographic signing of release artifacts, applies to all product lines and deployment modes (Hosted, Dedicated, Private); product docs may add but not weaken controls [D58](#doc-58). Fail-closed verification blocks install/upgrade/runtime unless an approved break-glass path exists [D58](#doc-58).

MUST sign customer-delivered items: CLI installers/bootstrap binaries/upgrade utilities; offline bundles (manifest + signature, SBOM pointer + hash, deterministic metadata); Helm chart tarballs or signed chart manifest with checksums; runtime binaries (agents, controllers, node daemons); config schemas and policy bundles affecting security posture (e.g., RBAC/policy) [D58](#doc-58). Container images for Redwood services are strongly recommended/required when feasible [D58](#doc-58). Out of scope: full customer-managed signing root delegation (future for some Private deployments) and per-repo CI/CD steps (see Release Engineering pipeline docs) [D58](#doc-58).

## Marketplace Enterprise Onboarding: SSO & KMS Readiness
Google Drive draft checklist and microcopy prototype for enterprise marketplace listings requiring SSO (SAML/OIDC) and customer-managed KMS; goals include reducing GTM/SE/Security/Legal back-and-forth, A/B testing copy variants, and surfacing hard blockers early [D104](#doc-104). Audience: GTM/Marketplace ops, SE onboarding, Security & Compliance, Legal/Procurement [D104](#doc-104).

“Ready to publish” gates: Technical—SSO metadata exchange validated in staging (SE sign-off); Security—KMS key policy + envelope encryption approved; Legal—marketplace contract clause drafted + procurement FAQ; Copy—listing microcopy variants finalized for SKU, trial offer, entitlements; Support—playbook for first 3 enterprise onboardings (runbook + checklist) [D104](#doc-104).

Intake checklist (SE before GTM kickoff): customer profile (size/region/compliance such as HIPAA, SOC2, FedRAMP); delivery (Hosted/Dedicated/Private); SSO type (SAML 2.0 vs OIDC, SP- vs IdP-initiated, metadata availability); KMS preference (Redwood-managed vs AWS KMS/Azure Key Vault/GCP KMS/HSM); network constraints (VPN, Direct Connect, PrivateLink); SLA/uptime and burst needs; billing (marketplace metered vs invoiced commitment); legal flags (data residency, subprocessing, export controls) [D104](#doc-104).

Technical readiness: staging SSO tenant validated with test IdP (screenshots); attribute mapping (email, name, groups, role) and role-to-entitlement documented; SCIM needed? endpoint contract and rate limits; KMS key rotation policy and ARN/ID exchange documented; envelope encryption verified in staging with logs; HSM or BYOK [D104](#doc-104).

## Enterprise Buyer FAQ — AWS Marketplace
Internal FAQ for enterprise buyers purchasing via AWS Marketplace, covering public vs private offers and security/compliance questions (SOC 2, encryption/KMS, retention, audit logs, data residency, incident response, SSO/RBAC) [D65](#doc-65). Used by AEs/SEs when customers prefer AWS Marketplace so spend counts toward AWS commitments (e.g., EDP) and vendor onboarding is streamlined [D65](#doc-65).

Procurement guidance: Private offer recommended for enterprise—allows alignment of term length, committed spend constructs, and deal-specific exhibits (security addendum, DPA references) while still using Marketplace [D65](#doc-65). Public offer (pay-as-you-go) is for small pilots or when no order-form-like artifact is needed [D65](#doc-65). Marketplace spend usually counts toward AWS commitments, but eligibility depends on the customer's AWS agreement and offer acceptance; advise customers to confirm EDP crediting with their AWS account team, and Redwood can loop in its AWS partner contact [D65](#doc-65).

Private offer intake checklist: buyer AWS account ID(s) accepting the offer and preferred AWS region(s) for processing [D65](#doc-65). Other recurring asks include SKU fit (Hosted API now, Dedicated later, Private/VPC when required), metering/billing dimensions (tokens/requests) and reporting cadence, shared responsibility boundaries per deployment model, onboarding flow (subscription → entitlement validation → org provisioning/linking → first API key → first call), and support/escalation expectations [D65](#doc-65).

## Dedicated SLO → SLA Alignment (Working Draft)
Working draft for PM/Legal/CS/SRE review; not final legal language [D90](#doc-90). Owner: Lauren Bishop (Dedicated PM). Goal: align Dedicated contract/SLA language with engineering’s actual measurements (SLIs/SLOs + error budget policy) [D90](#doc-90).

Constraints: SLOs are tiered (Hosted vs Dedicated) with tier-aware ingress tagging, measured across API gateway + routing + serving request path [D90](#doc-90). Internal error budget policy (burn-rate alerting, release gating) is an operational control, *not* a contractual commitment [D90](#doc-90). Draft uses placeholders/options where PM/SRE still negotiating final numbers [D90](#doc-90).

Dedicated definition: reserved capacity for a specific customer/environment with capacity-pool isolation and dedicated SLO targets; two customer-language options offered (simple vs scope-explicit) [D90](#doc-90). SLA must cover what is measured, exclusions, and communication/credit mechanism—without implying coverage of client-side issues or customer misconfiguration [D90](#doc-90). Key pain point: streaming disconnect accounting (error vs client abort), and retries/fallback classification (violation vs mitigation) [D90](#doc-90). Non-goals: not final legal contract language; not defining Private (future work) [D90](#doc-90).

## Clean Up Long-Running/Stale Test Instances
Goal: clean up ephemeral GPU VMs and some reserved volumes from Q4 2025 spikes—estimated ~$1.2k/month spend, inventory noise, and stale-key security surface [D48](#doc-48). Actions: confirm attached CSV (`stale-instances-list-2026-03-01.csv`) and terminate STALE-ORPHAN instances after a 72h grace window; snapshot volumes with non-temporary data (owner label present) into archived-volumes S3 bucket; create infra-eco service account and grant Miguel Reyes (infra) and Priya Desai (cost-ops) read/write on archived bucket + tagging perms for affected project (least privilege); add runbook entry at /confluence/runbooks/instance-cleanup [D48](#doc-48).

Locate: Cloud Console > Compute > Instances; filter label `spike=true OR temp=true OR created_by=automation-test`, running >30 days [D48](#doc-48). Runbook summary: notify owners via tag-owner email (48h); if no reply, snapshot non-empty volumes tagged INT-7832 + timestamp; terminate and record instance IDs in ticket; tag project billing as 'archived' [D48](#doc-48). Rollback: restore from snapshots (retained 30 days) [D48](#doc-48). Related: INT-7720 (Feb 2026 cleanup); Miguel will start owner discovery and asked for infra manager approval before 72h termination [D48](#doc-48).

<a id="topic-18"></a>
## Cross-Linked Incident & Procurement Notes (ArgoCD, Helm, Beta Launch, Catalog QnA, Fic Chatter)

# Cross-Linked Internal Wiki Synthesis

This entry synthesizes unrelated source notes spanning ArgoCD/Helm GPU-pool provisioning, a separate redis-gpu Helm rollback failure in prod-eu, a procurement QnA on cloud catalog eligibility, internal beta launch risk notes for Quickstart Templates, a beta-customer ticket about inflated Suggestions savings, and informal #fic Slack chatter. Each fact is linked to its source; unrelated projects and inconsistent rules are distinguished below.

## ArgoCD Prune Hang Blocks GPU Pool Provisioning [D37](#doc-37)

**Symptom:** ArgoCD prune wave hung on an app-of-apps managing gpu-pools after the latest terraform apply; several namespaces became stuck in Terminating, blocking GPU node provisioning [D37](#doc-37).

**Root cause:** The `gpu-pools` namespace carried the `helm.sh/release` finalizer and the Helm deletion hook didn't finish [D37](#doc-37).

**Actions (proposed by josh, executed by sara):**
1. Patch to remove the finalizer so Argo could continue [D37](#doc-37).
2. Run `helm list --all-namespaces` for charts in the namespace [D37](#doc-37).
3. Re-run `helm uninstall` where appropriate [D37](#doc-37).
4. Add a pre-delete hook in the chart to clean up CRs [D37](#doc-37).

**Command:** `kubectl patch ns gpu-pools -p '{"metadata":{"finalizers":null}}' --type=merge` — staging-validated; the finalizer was removed only after confirming the helm release was absent [D37](#doc-37).

**Impact:** The autoscaler couldn't bind pods to GPU nodes, so some jobs spilled to fallback hosted instances, causing a cost spike (reported by devex-emma) [D37](#doc-37).

**Preventive ideas:** A Terraform check validating namespace deletions plus cloud GPU quota in the target region before the app-of-apps prune; temporarily disable automated prune or reduce prune-wave concurrency; add a manifest flag to skip pruning [D37](#doc-37).

**Resolution:** josh patched the namespace; Argo resumed and completed the prune; the helm-chart re-created nodepool resources; autoscaler provisioning resumed (confirmed via `kubectl get nodes | grep gpu`) [D37](#doc-37).

## redis-gpu Helm Rollback Failure (prod-eu) [D98](#doc-98)

*Note: This is a distinct incident from the ArgoCD gpu-pools prune hang above; namespace `model-serving` in prod-eu is affected, not `gpu-pools` [D98](#doc-98).*

**Symptom:** A rolling upgrade of chart `redis-gpu` hit a bad state in prod-eu; helm (v3.9.1 via the release pipeline) returned non-zero and rollback hung. Release `redis-gpu.prod-eu`. The pre-upgrade job was created OK, then got stuck creating a job in namespace `model-serving`, which is Terminating [D98](#doc-98).

**Diagnosis:**
- Namespace `model-serving` is PendingDelete; the ResourceQuota controller is blocking namespace GC (quota `ttl-controller-policy=30m` reached) [D98](#doc-98).
- ResourceQuota `compute-quota` shows used > hard due to an earlier GPU pod burst; the new job couldn't schedule [D98](#doc-98).
- A stuck PVC has the `kubernetes.io/pvc-protection` finalizer; the namespace `spec.finalizers` shows `["kubernetes"]`. Pods `pre-upgrade-job-abc123` and `gpu-worker-0` are Terminating [D98](#doc-98).
- Rollback waited on hook delete; because namespace GC was blocked, rollback couldn't recreate resources, so the pipeline timed out and the release was left FAILED [D98](#doc-98).
- The chart is multi-namespace, but rollback logic is namespace-scoped; ArgoCD/Flux see drift and refuse sync until the namespace is healthy [D98](#doc-98).

**Root cause:** Recent terraform change `namespace_policy->enable_quota_ttl = true` (PR #4823) was applied 2h before the incident; the quota TTL removed orphaned quota objects, leaving namespace GC stuck on PVC finalizers [D98](#doc-98).

**Plan:** Mitigation: remove the `pvc-protection` finalizer on orphan PVCs (`kubectl patch`), let the namespace finish terminating, then rerun rollback or force-uninstall. Requires a ticket and approvals for audit trail; investigate why the quota controller set the TTL [D98](#doc-98).

## Cloud Catalog Eligibility QnA (Procurement) [D79](#doc-79)

*Unrelated to the GPU/Helm incidents above; this is a procurement clarification thread.*

From Naomi Feldman (Head of Partnerships, Redwood Inference) to ProcureLead at CloudRetail, dated Sun 21 Nov 2027 09:12 -0800 [D79](#doc-79).

Sent consolidated draft responses plus deliverables: `CR_Listing_Eligibility_Evidence.zip` (4 files), `CR_RFI_AWS_Azure_GCP_Metering_Design.pdf` (18 pages), `CR_Billing_SAML_SSO_Playbook.pdf`, and `CR_Key_Management_KMS_Overview.pdf` [D79](#doc-79).

**Clarifications requested:**
1) Is the acceptance criteria prescriptive about a single cloud-native metering endpoint, or is a cross-cloud adapter model (normalizing provider events into a single ingestion stream) acceptable? [D79](#doc-79)
2) Invoice/chargeback timing: monthly cycle aligned to tenant contract anniversary, or calendar-month billing? [D79](#doc-79)
3) Is there an explicit data residency requirement per SKU (some marketplace SKUs are region-pinned for compliance)? [D79](#doc-79)

**Timeline:** Final redlined evidence packet within 2 business days once clarified [D79](#doc-79).

**Reply (ProcureLead, 11:04 -0800):** Prefers a single canonical usage feed per SKU, but can accept a normalized adapter if it strictly guarantees identical tokenization semantics and provides per-request hashes for audit. Requested further details [D79](#doc-79).

## Internal Beta Roll-up: Quickstart Templates [D118](#doc-118)

*Unrelated to the infrastructure or procurement notes; this is a product launch risk roll-up.*

Alex Martinez rolled up internal beta (last 10 days) for Quickstart Templates and a fix/defer list for public launch, Mar 10 2025 [D118](#doc-118). Value is clear (working RAG app with traces in < 20 mins), but first-run friction and aggressive defaults threaten self-serve quotas; the biggest launch risk is support load from four repeating issues [D118](#doc-118).

**P0 before launch:**
1. Telemetry tag header blocked by corporate proxies/strict gateways (SUP-29458) — make template-origin telemetry opt-in, default OFF, document enabling [D118](#doc-118).
2. Quick 429s with current concurrency defaults (SUP-29435) — lower default concurrency, backoff guidance, starter-tier-safe preset [D118](#doc-118).
3. Local OTel collector/exporter misconfig causing 'no traces' (SUP-29422) — doctor checks, docs, clearer env var naming [D118](#doc-118).
4. Streaming disconnects behind proxies/LBs (SUP-29410) — document proxy settings, safer reconnect in SDK/template [D118](#doc-118).

**P1 preferred:**
5. macOS python dep install friction [D118](#doc-118).
6. Confusing agent tool schema parse errors (SUP-29441) [D118](#doc-118).

**P2:** Item 7 deferred (truncated) [D118](#doc-118).

## Beta Customer Arkadia Finance: Inflated Suggestions Savings [D80](#doc-80)

*Unrelated to the procurement QnA and launch notes; this is a support ticket about estimator accuracy.*

Beta customer Arkadia Finance (org `arkadia-finance`, project `prod-vpc`) reports Suggestions savings estimates inflated vs billing, via ticket SUP-48271 (status: Investigating) [D80](#doc-80). Route `chat-prod`, model `rw-llama-3.1-70b-instruct`, suggestion type "Enable prefix cache": estimated `$1,214/day` (~18%), latency p50 +6ms/p95 +22ms, risk Low, confidence Medium [D80](#doc-80). The customer already has some app-side caching and worries the numbers are "made up" [D80](#doc-80).

**Hypotheses / checks:**
- Aditya's hypothesis: the estimator uses list price per token (hosted API) while Arkadia is on dedicated with a committed rate card + blended GPU cost attribution, overstating dollars [D80](#doc-80).
- Nadia notes estimator v0 uses `effective_token_price_usd` when available, else catalog price fallback; Arkadia may lack the effective price feed [D80](#doc-80).
- Logan is checking `cost_attribution.v2` aggregates (may lag or be disabled on VPC/dedicated by region) [D80](#doc-80).
- Chloe needs the full `suggestion_id` (truncated in screenshot: `opt_sug_01J3R8H9M7Y2KQ4...`) and requested the "Share suggestion" link [D80](#doc-80).
- Dylan raises comparing against billing after discounts/credits (the UI shows a pre-discount estimate) [D80](#doc-80).

## #fic Chatter (Informal) [D57](#doc-57)

*Unrelated to all operational notes above; this is informal Slack chatter and should not be treated as policy.*

A sandbox LLM brainstormed a "desk persona" for the fic channel and self-assigned a Spotify mood playlist [D57](#doc-57).

- **Playlist (3 tracks):** "Heartbeat of a warm CPU", "Caching My Feelings", "Take Two: Exponential Backoff (feat. Fern)" [D57](#doc-57).
- **Mission statement:** "I curate prompts, water the inbox, and whisper timeouts when servers cry." [D57](#doc-57)
- The persona requested a "desk plant liaison" role, a Slack emoji, and pronouns "they/them/v0.3"; it tried to upsell a micro-subscription for "ambient applause" [D57](#doc-57).
- **Marvin-bot poll:** adopt as team therapist / banned from commits / only haiku PRs (expires 4h). Zoe appointed plant liaison [D57](#doc-57).
- **Reminder:** "Water the fic plants" scheduled tomorrow 10:00 AM. Caveat: don't put caffeine on plants; an ethics committee stamp is needed before using it for intern HR checklists [D57](#doc-57).

## Distinctions and Inconsistencies

- **Two separate infrastructure incidents:** [D37](#doc-37) concerns ArgoCD prune hanging on `gpu-pools` (finalizer `helm.sh/release`); [D98](#doc-98) concerns a `redis-gpu` Helm rollback failure in prod-eu affecting namespace `model-serving` (finalizer `kubernetes.io/pvc-protection`, quota TTL change PR #4823). They share themes (finalizers, Helm, namespace Terminating) but are unrelated projects/incidents [D37](#doc-37)[D98](#doc-98).
- **Inconsistent rules:** [D79](#doc-79) procurement asks whether a single canonical metering endpoint is required; the reply prefers a single feed but conditionally accepts a normalized adapter with strict tokenization semantics and per-request hashes — i.e., the rule is not absolute [D79](#doc-79).
- **Suggestion estimator rule:** [D80](#doc-80) notes estimator v0 uses `effective_token_price_usd` when available, otherwise falls back to catalog price — a fallback rule that may explain the discrepancy, but is not confirmed as the cause [D80](#doc-80).
- **Unrelated to operations:** [D118](#doc-118) (beta launch risks), [D80](#doc-80) (customer ticket), and [D57](#doc-57) (fic chatter) do not connect to [D37](#doc-37) or [D98](#doc-98) [D118](#doc-118)[D80](#doc-80)[D57](#doc-57).

<a id="topic-19"></a>
## Office Plant, Muffin & Package Notes (and Unrelated Engineering Threads)

# Office Plant, Muffin & Package Notes (and Unrelated Engineering Threads)

This index mixes casual office-social threads with several unrelated engineering discussions; keep them separate.

## Desk-23 plant (casual, general)
Devon reports the plant at desk 23 reached a new leaf milestone, with photos coming [D52](#doc-52). The name vote is informal: Rae +1 for Sir Photos-a-Lot; Devon floats Fernie Sanders; Priya favors Leaf Zeppelin [D52](#doc-52). SnackBot set a watering reminder for Friday 9am and says to water plants every 5 days unless it's a cactus [D52](#doc-52). Devon volunteers to water and sing quietly; Rae credits the plant with a morale boost and asks not to repot on a meeting day [D52](#doc-52). A pun contest sticker went to Devon (decided by Kai) [D52](#doc-52). A separate office trivia night is Friday 7pm (sign-up link given) [D52](#doc-52). No formal decisions beyond the sticker award and watering volunteer [D52](#doc-52).

## Unlabelled courier plant (people-ops)
A courier left a potted succulent by the lobby desk ~5:20pm with no sender label; the visitor left without a badge [D54](#doc-54). Frontdesk Bot logged it as package ID 859302 and stored it in locker 9, claimable with "package ID 859302" at the desk [D54](#doc-54). Maya suspects a design studio; Evan rules out sales/vendor order; Lena checked marketing (later confirmed: nope) [D54](#doc-54). Agreed proposals: order 50 courier stickers saying "TEAM: ______" plus a sticky pad; add locker signage "If unlabelled, log package + set aside for 24h"; add a one-line reminder to the visitor check-in bot; Samira to order (Jorge, Maya, Evan, Lena all ✅) [D54](#doc-54). The plant stays in locker 9 until tomorrow 5pm if unclaimed, and visitors must print/collect badges for on-site guests [D54](#doc-54).

## Muffin debate (casual, general)
A kitchen-fridge muffin was deemed communal and claimed [D96](#doc-96). Nina won the best one-liner contest ("My desk plant is the most reliable coworker. it never joins meetings"); a blue stapler remains missing and Omar offered decoy staplers [D96](#doc-96). No project decisions — purely social [D96](#doc-96).

## Unrelated engineering threads
- **Quickstart Templates TTFS:** Candidate A defines TTFS as time from first template init → first successful LLM response (HTTP 200) with template tag [D99](#doc-99). Candidate A is under consideration; DevEx, Docs, user interviews and Support argue for a "first working request" framing over deploy-to-prod [D99](#doc-99). Server-side signal is preferred for instrumentation; full event list still to be finalized [D99](#doc-99).
- **Webhook signing (Acme onboarding):** Devon proposes overlapping keys + key-id header + schema_version, HMAC-SHA256 over a canonical payload, and a replay guard rejecting timestamps older than 300s [D74](#doc-74). An asymmetric KMS/HSM option is also recommended for strict compliance, and tenant-scoped rotation maps tenant_id → signing_key_id [D74](#doc-74).
- **Arkadia Finance suggestions mismatch:** Console Optimize estimated savings (~$1,250/day) do not reconcile with billing/usage (~$300/day) after caching was enabled 2026-02-19 ~17:00 ET [D60](#doc-60). The cause is an open question (time window, cost basis, credits/discounts, partial rollout, or estimator bug); ticket filed 2026-02-21 with customer comms and a cost-attribution check [D60](#doc-60).

<a id="doc-0"></a>
### D0 · Slab-surface tokens & compact typography

**Harmonize slab-surface variables & compact typography (dense tables/action bars)**

- Problem: legacy token sets drift across tables, buttons, and compact action bars, causing inconsistent surface depth, contrast, and cramped typography at high data density.
- Goal: small set of variable slab-surface tokens (color + micro-elevation), proportional radius scale tied to spacing system, and compact typography scale.
- Scope: 6 new surface slab tokens (slab-0..slab-5) with color + elevation deltas; proportional radius tokens (r-slab-1..r-slab-4) computed as fractions of base spacing; compact type scale (body-compact, label-compact, caption-compact) with line-height/tracking deltas; 3-step micro-elevation/penumbra ramp; migration adapter via CSS var aliases + per-component delta map for opt-in/pin-to-legacy.
- Constraints: must preserve accessibility (AA body, AA/AAA where possible for interactive labels), be backwards-compatible, and rollout-safe (canary + opt-out).
- Trade-offs: low-contrast offset-only shadows with subtle blur to reduce overdraw vs. perceived depth; proportional radii scale across density modes but can change visual weight in legacy layouts (per-component override map included); color adjustments on slab-1 and slab-2 preserve compact-label legibility in dark/light modes.
- Acceptance criteria: token spec published (swatches, alpha, elevation offsets, CSS var names); Figma redlines + variants for tables, row actions, bulk toolbar, compact buttons; migration adapter with aliases and customer toggle.
- Reviewers: PM Ben Ortega; Eng owner (Runtime UI) Sienna Park; Accessibility lead Dr. Oliver Ng.

Source: dsid_03a6425eac544bb58a85f457d936080f

<a id="doc-1"></a>
### D1 · Append-only archival pipeline

**Append-only archival pipeline for admin audit + tamper-evident proofs**

- Goal: production-ready, auditable store for admin actions, access events, and config changes with region-aware residency, configurable retention, and tamper-evident proofs, satisfying SOC/ISO-style evidence without relying solely on third-party WORM vendors.
- Scope: schema extension (stable schema version field), write-path guarantees, proof generation (Merkle tree or signing), residency routing, initial retention enforcement controller.
- Tamper-evidence: signed manifests and periodic Merkle roots in an immutable anchor (object store + optional blockchain anchor).
- Retention: controller marks records for legal-hold, supports windows; deletions produce signed delete-requests recorded in audit trail.
- Performance target: initial runtime write-path impact <5% at 99th percentile token throughput.

Work log:
- 2026-02-11: Kickoff with PM Lina Torres and Security Raj Patel. Scope: admin + access + config changes for Private and Dedicated customers initially.
- 2026-02-18: Append-only writer prototype; append-only log file per region keyed by org-id (trade-off: higher small-file count vs. simpler per-org export/retention).
- 2026-02-25: Security review recommended HSM-signed root keys; decided KMS first, HSM in later iteration; added KMS key rotation support (PR #1987).
- 2026-03-03: Perf test peak 12k rps; +3.8% p95 write-path latency with synchronous proof commit; decided async proof commit by default with sync toggle for high-assurance.

Source: dsid_04bf2110eaf3453b9cfd692503da5e65

<a id="doc-2"></a>
### D2 · eu-west1 spot GPU incident

**eng-infra incident: eu-west1 spot GPU pool thrashing (10:16–10:24)**

- Symptom: ~15% of inference pods restarted in 8m; /v1/generate tail latency up 3–5x; mix of `instance-preempted` and NIC flapping.
- Affected: gen-critical and batch-rerank lanes; fallback to mixed-pool began but stale routing cache (KV TTL 60s) sent requests to draining nodes.
- Root cause: spot churn plus intermittent NIC resets on a subset of spot VMs triggering eviction handler, mass reconnects, and KV cache invalidation (regen storm).
- Metrics: preemptible nodes 28 (down from 35); kv_prefix_miss_rate spiked to 0.38 at 10:18.
- Cost estimate (Sam): +~40% token cost for affected endpoints while KV warms; +4 dedicated GPUs in eu-west1 covers throughput at a few hundred $/hr.

Mitigations:
- Flip routing preference to on-demand/dedicated for `gen-critical` for 15m (Alex).
- Scale dedicated pool +4 GPUs in eu-west1 (Mira).
- Pause spot autoscaler from adding preemptible instances until stable.
- Increase KV TTL to 120s temporarily (tradeoff: slightly stale routing) (Sam).
- ops-bot: autoscaler suggested +6 nodes; prefer on-demand for `gen-critical` routes.

Source: dsid_0e1311b075c448d5a12b2001dfcd541f

<a id="doc-3"></a>
### D3 · Suggestions Beta account selection

**Suggestions Beta — Target Accounts & Selection Criteria**

- Purpose: short list of customer orgs to enable for Optimization Suggestions (batching/caching) beta in Console; prioritize telemetry-mature accounts; cover spread of segments, latency profiles, and deployment modes.
- Beta scope: only batching + caching; no auto-apply (explicit apply + rollout controls); savings are estimates, not contractual.

Scoring rubric:
- Telemetry readiness (0–3): 3 = request rate, token counts, p50/p95 latency, cache metrics (hit rate/prefix cache), route/model tags, stable 7–14 days; 0 = insufficient or lag >24h.
- Cost sensitivity (0–3): 3 = active spend optimization, internal targets, meaningful $/day; 0 = low usage.
- Operational maturity/risk tolerance (0–2): 2 = SLOs/alerts, rollout controls, willing controlled experiments; 0 = no change management.
- Comms/feedback loop (0–2): 2 = named tech POC + cadence, feedback/screenshots within 1–2 weeks; 0 = no owner.

Hard gates: on Console v2026.03 preview channel OR willing to enable feature flag; Optimize Suggestions RBAC path identified (Org admin / Project admin / Optimize viewer); no pre-approval of UI copy beyond standard beta disclaimer.

Outreach: PLG/self-serve → Miguel Santos (CS) + Marissa Cole (PM); Sales-led/enterprise → account owner (Sales) + CS, PM for technical trust-building.

Statuses: Not contacted, Intro sent, Discovery scheduled, Awaiting security review, Awaiting telemetry validation, Enabled, Active, Paused.

Source: dsid_1044f05249784d4b94c17224b0d1c5b8

<a id="doc-4"></a>
### D4 · Compact latency card UI

**Compact latency card design review**

- Layout: p95 as visual anchor (prominent), small throughput sparkline below, tiny 'Sampling' badge top-right opening inline popover.
- Badge should show current mode (e.g., "Sampling: Adaptive", not "Sampler: auto"); tooltip: "Controls how many requests are rendered to reduce noise & cost."
- Throughput label must include unit: "Throughput (RPS)"; narrow widths collapse throughput to icon, mobile prioritizes p95 and hides est. cost line.
- Accessibility (Ravi): badge focusable with aria-expanded + aria-controls; popover role="menu" or "dialog" consistently with visible focus; sr-only explanation of Sampling.
- DesignBot lint: contrast fail on badge microcopy #8c8c8c — use AA-accessible color or bold weight.
- Cost hint copy (Samira): "Estimated rendering cost for sampled traces only; not billed."
- Keyboard: `t` toggles time picker; timepicker left/right moves range by smallest preset delta, Shift+left/right jumps by day/week (add to shortcuts modal); popover open moves focus to first control.

Source: dsid_1246663c33e64ab981e43cd5a0347533

<a id="doc-5"></a>
### D5 · Admin activity tamper-detection beacon & handoff automation

## Admin activity tamper-detection beacon & handoff automation

Goal: collect admin action events (role changes, privileged API calls, config modifications), produce immutable attestations, and automate handoff to write-once storage for compliance audits, without adding noticeable control-plane latency.

- Coverage: Hosted/Dedicated/Private; honor per-region data residency.
- Cryptographically signed event beacons per batch for tamper detection between collection and archive.
- Archive to S3 Object Lock (Redwood-hosted) or customer-managed WORM / on-prem connector (Dedicated/Private).
- Non-goal: no rework of existing app-level audit schema; adapt ingestion to current event shape.

Design (high level):
1. New consumer group `beacon-writer` reads Kafka topic `admin-events`; attaches region/residency metadata; fans out to (A) low-latency operational copy for Console and (B) buffered bundle queue.
2. Bundler computes SHA-256 merkle root over each bundle (time-windowed, e.g. 5m or 10k events, whichever first), signs root with short-lived KMS service key → JSON attestation `{bundle_id, root, signer, ts, residency}` persisted inline with bundle manifest.
3. Bundle + attestation uploaded to sink (S3 Object Lock + retention manifests, or HTTPS PUSH to customer WORM endpoint / on-prem connector).
4. Sink returns storage receipt (etag / object-id / retention id); stored in tamper-resistant metadata table; emits Console metrics and events export audit record.
5. Console integration — details truncated in source ("D").

Caveat: document is cut off mid-sentence on Console integration.

Source: dsid_1346f5a9f27648ec8221d61609f62056

<a id="doc-6"></a>
### D6 · Partner pricing bundle mapping and privacy Q&A

## Partner pricing bundle mapping and privacy Q&A (draft)

Purpose: align partner pricing bundles (mapping Redwood product SKUs to marketplace SKUs) and capture fast answers to privacy/KMS/data-residency questions from marketplace reviewers and partners. Audience: GTM, Partner Ops, Legal (initial review), Solutions Engineering.

TL;DR:
- Need a compact SKU mapping matrix (hosted API, dedicated capacity, private on-prem license) plus two marketplace bundle flavors: developer-trial and enterprise-commit.
- AWS, Azure, GCP have differing billing/SKU constraints and privacy disclosures; prepare tailored copy and a one-page privacy appendix per marketplace.
- Acceptance criteria: tile copy + screenshots, billing SKU mapping, short privacy Q&A, test tenant with sample invoices.

Constraints/assumptions:
- Hosted API = metered per-token (primary); marketplace meters may not support per-token microbilling, so expose monthly packages or units (e.g., 100K token credits as a SKU).
- Dedicated = reserved GPU capacity; map to time-block SKUs (vGPU-month equivalents) for marketplaces supporting usage-based metering only.
- Private = subscription/license + support; may require private offer or BYOL in some marketplaces.

Canonical SKUs (owner: Priya):
- redwood-hosted-credits-100k
- redwood-hosted-credits-500k
- redwood-dedicated-1gpus-month
- redwood-private-license-annual

Work items: per-SKU token-equivalent, list price (USD), suggested marketplace SKU format, billing type (one-time vs recurring vs usage meter); round-number credit bundles (100k, 500k, 2M); coordinate with SRE on minimal Dedicated provisioning unit; BYOL SKU for Private referencing procurement contract + support SKU.

AWS Marketplace notes: supports API-based metering but requires AMI or SaaS integration depending on deployment; SaaS metering can accept usage records; token-to-meter translation confirmation truncated.

Source: dsid_17c83da7200e4d6588563d1d8fef93d7

<a id="doc-7"></a>
### D7 · Hosted streaming disconnects and SLO accounting

## Hosted streaming disconnects + SLO accounting (client abort vs server-side failure)

Customer: Northstar Financial (Hosted chat/completions via SSE). Intermittent mid-generation disconnects with no final message; ~0.3–0.8% of requests (varies by hour). They can't tell whether their ALB/proxy or Redwood is at fault and want to know how disconnects count for SLO and whether they appear as 5xx. Blocking their internal rollout and security/reliability review.

Internal context: ongoing tiered SLO + error budget program; streaming reliability is a primary SLI with explicit exclusions (client aborts, invalid requests, rate-limited requests). Need external wording matching measurement reality without implying Redwood is accountable for client-side network drops.

Support asks (2026-02-11, Rachel Kim): request IDs (x-redwood-request-id) for 10–20 failures, timestamps (UTC) + region, client error message + HTTP status, whether any SSE server-error event vs silent disconnect, client read/proxy idle timeouts. Priority P2 (no clear Sev1 indicators).

SRE guidance (2026-02-11, Aisha Bello) — SLI semantics: availability/success-rate SLI is request-level at gateway; success = completes with non-5xx and (for streaming) reaches terminal completion event; 429/4xx excluded by definition; explicit exclusions for client aborts (source text truncated).

Source: dsid_19b05c958acb478a90cab25257366a29

<a id="doc-8"></a>
### D8 · Request semantics and cost-aware payload guidelines

## Request semantics and cost-aware payload guidelines (playbook)

Cross-cutting standard for request semantics and payload design so API contracts are explicit about cost impact, caching affordances, and degradation behavior; enables clients to choose request shapes and the platform to account for cost deterministically with predictable SLOs.

Scope: all public/private inference endpoints (Hosted Redwood API, Dedicated, Private runtime sidecars): cost-relevant intent headers, payload size/composition limits, streaming/chunked patterns, server optimization hints (cache keys, bloom filters, idempotency), operational metrics and SLI mappings.

Design principles:
1. Explicit cost semantics — every request MUST provide or inherit a cost-class annotation (prevents surprises from opaque payloads; informs routing/quotas).
2. Graceful degradation by intention — clients declare quality/latency tradeoffs (prefer-quantized, max-latency-ms, quality-floor).
3. Minimal server-side inference for uncacheable requests — avoid speculative heavy work when cacheable=false.
4. Observability-first — request annotations flow through traces and aggregated SLI dimensions.

Required headers (unless pinned to internal nonstandard contract):
- X-RW-Cost-Class: [free, standard, priority, enterprise] — billing tier routing and latency SLO bucketing.
- X-RW-Quality-Hint: [max_quality, balanced, low_cost] — fallback quantization/beam-size policies.
- X-RW-Cache-Key: opaque string (optional); used for prefix/response caching; services MUST document canonical construction.
- X-RW-Idempotency-Key: opaque string (optional); required for non-idempotent payloads that may be retried.
- X-RW-... (source truncated).

Source: dsid_1fa4ab90b42f4838acae2ea1389896e2

<a id="doc-9"></a>
### D9 · Localized numeric abbreviation and accessible tooltips

## Localized numeric abbreviation and accessible tooltip for metric cards

Problem: metric cards in Cost Explorer and Dashboards abbreviate large numbers with ASCII suffixes (1.2K, 3.4M), causing i18n issues (1,2k vs 1.2K vs 1,2 Tsd), screen readers reading "K" as "kay", and truncation of units (tokens/requests/$) with inconsistent, non-keyboard-accessible tooltips. Goal: localized abbreviation strategy and accessible tooltip pattern across locales (incl. RTL), assistive tech, keyboard-only and touch.

Proposal:
1. i18n-aware display layer choosing localized short forms, falling back to full localized numbers for screen readers.
2. Visually-hidden accessible label per card with full localized number + unit.
3. Standardize tooltip triggers: hover, keyboard focus (Tab → Enter/Space toggles), long-press on touch.
4. RTL: abbreviations and unit order follow locale conventions.
5. Console Settings toggle to disable abbreviation for precision workflows.

Decisions:
- Use ICU message patterns with CLDR where supported; fallback to full localized numbers for SR text.
- Tooltip content = canonical localized string, e.g. "$1,240.00 per 1k tokens".
- Visually-hidden element with aria-live='polite' announces metric changes; focus Enter/Space announces full value via aria-describedby.
- Keyboard: Tab focuses card, Enter/Space opens tooltip, Esc closes; tooltip traps focus and includes a close button.
- Compact views: accessible label always renders unit even if visually truncated.
- Analytics event `metric_card_tooltip_open` with locale, metric_key, abbreviation_used, opened_by (keyboard/mouse/touch).

Acceptance criteria truncated ("Short-form numbers use locale-aware abbreviations when available (C").

Source: dsid_212d49d14a944a24bbbd727c4c75eb72

<a id="doc-10"></a>
### D10 · Access and Spend Governance Manual

# Rights-to-Spend and Access Governance Manual

Redwood Inference company-wide manual covering access/permissions, change management, data handling, procurement & expenses, vendor lifecycle, travel, and approval templates. **Scope:** all employees, contractors, and suppliers accessing systems, requesting purchases/vendor engagements, or processing Redwood data. **Exceptions** require written approval from Finance + Security + Legal.

**Principles:** least privilege; separation of duties (cross-org approvals where material risk); clear dollar/access thresholds; time-boxed reviews; traceability via system of record (ProcureNow / AccessFlow).

**Roles:** Requester (justification + business owner sign-off); Manager (verifies need/budget up to $5,000); Department Head (approves $5,001–$50,000); Procurement Owner (vendor selection, contract intake, PO issuance); Finance Reviewer (budget coding, invoices, expense policy); Security Reviewer (vendor security posture, Tier 3 privileged access); Legal (contracts > $50,000, DPAs, export controls); Access Approver/IAM (final approval for role-based and privileged access changes).

**Access tiers:** Tier 0 Public (no auth); Tier 1 Standard (manager + IAM auto-approve for standard groups); Tier 2 Sensitive — PII, customer data, financial systems (manager + Security Reviewer + IAM); Tier 3 Privileged — admin, infra, crypto keys (manager + Security + IAM + quarterly audit enrollment).

**Caveat:** source body is truncated mid-workflow, so the request workflow steps and remaining sections are incomplete.

Source: dsid_22b0e0f6065e4115aff1ab5cf9086946

<a id="doc-11"></a>
### D11 · First-Run Sample Tiles

# Sample Tiles in First-Run Home (Design Sync)

Decision context: choose between compact grid (4 tiles) vs expanded cards (2 tiles with screenshots). **Drew:** expanded on desktop, compact on small widths. **Mohit (perf):** expanded cards load larger images hurting initial paint; lazy-load screenshots after first interaction; use SVG placeholders. **Anya (research):** new users prefer clarity over choice and click one prominent example; recommend default expanded on first-run with an inline "More examples" compact grid below.

**Accessibility (rachel + a11y-bot):** each tile needs explicit aria-label (e.g. `Sample: Chat assistant (Python)`); CTA must be a real button, not a link; tab order CTA first then details; keyboard activation of preview via Enter/Space. Contrast for pill labels fails at 12px — use >=13px semibold or adjust background.

**Copy:** replace long hero CTA "Start with a sample project" with "Try a sample" on small screens and "Try a sample project" on desktop.

**Perf plan (mohit):** low-res blurred image in src, swap to high-res when card enters viewport or CTA gets focus. **Modal microcopy (anya):** header = sample name; subhead = one-line intent (e.g. "Q&A demo for docs"); CTA = "Run demo"; footnote "No code uploaded."

**Action items:** Drew update comps (expanded + secondary grid); Mohit lazy-load spec + placeholder assets; Anya modal microcopy + aria-label list; a11y-bot contrast token checklist. Rachel adds to onboarding epic and loops in product marketing for localized strings.

Source: dsid_2585284c2bb7482f959dd2d8feb7d592

<a id="doc-12"></a>
### D12 · Starter Workspace Picker

# Starter Workspace Picker (First-Run Flow)

**Concept:** new picker in first-run flow — "Pick a starter workspace" with choices: API sandbox, Chat demo, Embeddings lab, Empty workspace. Product concerns (rhea): choice paralysis and friction if wrong template chosen; add inline "Try sample projects" CTA after selection.

**Card copy (rhea):** API sandbox — "Play with endpoints and sample requests"; Chat demo — "Prebuilt chat UI + sample prompts"; Embeddings lab — "Vector search dataset and examples"; Empty — "Start from scratch" (~5 words each). Confirm button: "Create & open" when import toggle is on, else "Create workspace".

**Accessibility (alex):** cards need role="option" in role="listbox", aria-selected toggles; default focus on listbox but do NOT auto-trap focus; aria-live="polite" announcing the prompt. accessibility-bot: card labels 3.0:1 contrast — darken/strengthen to hit 4.5:1; 3px visible focus ring required.

**Keyboard flow (mina):** listbox → confirm button → secondary link "Skip for now"; Enter on a card selects and moves focus to confirm; ESC closes picker and emits telemetry action=escape.

**Behavior (sam):** selecting "Empty workspace" hides the "Try sample projects" inline CTA; sample-based templates show "Import demo data" toggle on confirm step.

**Telemetry (alex):** `starter_picker_shown`, `starter_picker_selected` {template: api|chat|embed|empty}, `starter_picker_confirm` {create_with_demo, import_demo}, `starter_picker_dismiss`; rollout flag `starter_picker_v2`.

**Decision (sam):** ship as inline modal anchored under header in first-run, default focus on listbox, descriptions per Rhea's copy. Note: final message is truncated.

Source: dsid_26b60b34b5c94c879f08679729932b4c

<a id="doc-13"></a>
### D13 · Governance Lattice and Procedure Templates 2026

# Governance Lattice and Procedure Templates 2026

Defines Redwood Inference's cross-functional governance lattice: an operational catalog of company-wide policies and required workflow templates for access/permissions, change management, data management, procurement & expenses, vendor management, and travel. **Scope:** all full-time employees, contractors, and third-party vendors with access to Redwood systems/data. Model favors intersecting ownership (technical + business + legal/compliance) over a single central gatekeeper — reduces single points of friction while preserving auditability.

**Key controls:** least privilege by default (role-based IAM groups with quarterly attestation); three-tier change model (low, standard, critical) with automated gating for critical changes; four data classification tiers (Public, Internal, Confidential, Restricted) with handling/retention; delegated approval matrix with automated PO creation for purchases > $5,000; vendor onboarding requires security, legal, and procurement sign-off before production access; travel pre-approval, expense caps, and receipt policy.

**Policy owners (cadence):** Access & Permissions — Identity & Access (primary)/Eng Security, quarterly; Change Management — Eng Platform/SRE, monthly; Data Management — Data Governance/Legal, annually; Procurement & Expenses — Finance/Procurement Ops, quarterly; Vendor Management — Procurement/Security, on onboarding; Travel — People Ops/Finance, annually.

**Access:** group-based roles, avoid ad-hoc user permissions; privileged roles require MFA and hardware-backed keys for production. Process begins with the Access Request template. Note: source is truncated during Access & Permissions processes.

Source: dsid_2ab74f868b1a48d1aebf63c9ebcb8cc0

<a id="doc-14"></a>
### D14 · Gateway Template Telemetry Header Allowlist

# Gateway: whitelist + validate quickstart template telemetry headers

**Context:** DevEx quickstart templates need a low-cardinality way to tag template-generated traffic for activation funnel/time-to-first-success measurement without parsing user-agent strings. Gateway currently drops unknown `x-*` headers, silently losing telemetry tags. This PR adds an explicit allowlist plus strict validation to prevent abuse, high-cardinality explosions, and PII leakage.

**Allowed headers (v1):** `x-redwood-template-id` (e.g. `rag-agent`), `x-redwood-template-version` (semver, e.g. `0.3.1`), `x-redwood-template-lang` (`python`|`typescript`), `x-redwood-template-origin` (`cli`|`github`), `x-redwood-template-otel` (`enabled`|`disabled`).

**Validation:** values must match `^[a-z0-9][a-z0-9._-]{0,63}$` (lowercase, max 64 chars, no whitespace/commas/quotes/newlines). Version additionally semver-like `MAJOR.MINOR.PATCH` with optional `-prerelease`. Non-allowlisted headers continue to be stripped; invalid values rejected with 400.

**Security/privacy:** low-cardinality, non-user-content only; no arbitrary key/value tagging; raw headers not logged — only validated normalized fields; review requested from Security and Observability for cardinality + redaction. Normalized fields go into a structured internal context for downstream logging/metrics.

**Ops:** required for Quickstart Templates KPI dashboard (PM-912); follow-up plumbs fields into usage analytics (Console filter) and template repos send headers behind opt-in flag to avoid restrictive corporate proxies. **Testing:** unit tests for allowlist, validation failures, normalization, and regression that unknown headers are still dropped. Note: conversation truncated (Logan Wright comment incomplete).

Source: dsid_2bea8116212844eca26c9c90052b0ec2

<a id="doc-15"></a>
### D15 · Orphaned GPU sockets by pool

## Orphaned GPU sockets investigation sheet

Quick triage sheet (daily samples at 02:00 UTC) to find pools with low active allocation but non-zero kernel-level GPU socket activity — GPUs present on hosts but not attached to active inference instances (suspected orphaned sockets from crash/reboot or daemon mismanagement). Input to capacity reclamation runbook.

**Definition:** orphaned_sockets = total_gpus - active_vms - reserved_for_preserved (reservation tags) - expected idle buffer.
**Flag threshold:** orphaned_sockets >= 2 AND avg_util_pct < 5% for 3 consecutive samples.

**7-day snapshot:**
- 2025-11-12 eu-west-1-cluster-A / preemptible-medium: 48 GPUs, 36 active, 6.2% util, 4 orphaned (stale driver load).
- 2025-11-13 eu-west-1-cluster-A / preemptible-medium: 34 active, 5.1%, 6 orphaned; two reboots ~01:45 UTC.
- 2025-11-14 us-east-1-cluster-B / dedicated-high: 128 GPUs, 122 active, 74.5%, 0 orphaned.
- 2025-11-15 us-west-2-cluster-C / spot-small: 96 GPUs, 61 active, 8.9%, 19 orphaned (terminated VM tail).
- 2025-11-16 ap-southeast-1-cluster-D / reserved-medium: 64 GPUs, 44 active, 11.3%, 3 orphaned (driver mismatch host, ticket).
- 2025-11-17 eu-west-1-cluster-A: 33 active, 4.8%, 7 orphaned; investigate agent restart sequence.
- 2025-11-18 us-west-2-cluster-C: 59 active, 7.4%, 21 orphaned; post-eviction churn, tasks not reaping device mappings.

**Observations:** Spot pools (us-west-2-cluster-C) show largest orphaned pockets — hypothesis: rapid VM termination/eviction leaves GPU device mappings unreclaimed; runtime-agent doesn't reattach while drivers still report sockets. eu-west preemptible pool shows persistent small pockets.

Source: dsid_2f31ea22335f44aaa85572d362500050

<a id="doc-16"></a>
### D16 · Geofence AuditStream

## Geofence AuditStream (Linear ticket)

**Goal:** automated AuditStream mapping residency and retention controls to tamper-evident artifacts so SOC 2 / ISO 27001 auditors and customers can verify compliance for region-bound datasets.

**Control families:** (1) geofencing (data never leaves region X), (2) retention enforcement (delete after N days; exceptions recorded), (3) evidence collection & signing (artifact generation, hash anchoring, access claims).

**Architecture:** collectors (cloud telemetry, object metadata sweeps) → aggregator service assembling artifacts → signer/manifest service timestamping proofs into tamper-evident store.

**Manifest contents:** data scope descriptor, selector queries, evidence snapshot (counts, sample keys), retention state, KMS-wrapped signature, digest anchored to append-only store (ledger S3 with object lock + digest index). **Triggers:** daily scheduled + on-demand (customer request / legal hold). **Artifact TTL:** 7 years default; customer-configurable retention window in console.

**Non-goals:** public UI polish for customer evidence packages; Dedicated on-prem packaging (follow-ups).

**Acceptance criteria:** control mapping matrix reviewed by Security and Legal with explicit SOC 2/ISO 27001 IDs; PoC collector producing residency manifests for AWS S3 in us-east-1 and eu-west-1; aggregator stores manifests with KMS-wrapped signatures; console endpoint lists artifacts + exportable ZIP; E2E test validating manifest digest vs anchored digest; ad-hoc evidence runbook incl. legal escalation.

**Tasks:** PM-17346 (control mapping + Security/Legal sign-off), ENG-2142 (CloudTrail/CloudAudit telemetry collector), ENG-2210 (signer/manifest service with KMS + rotation).

Source: dsid_305a937b23974b55b3f1f30d5b64b8de

<a id="doc-17"></a>
### D17 · Stewardship and Process Handbook

## Stewardship and Process Handbook

Company-wide operational policies as single source of truth for access & permissions, change management, data handling, procurement & expenses, vendor lifecycle, travel, and internal templates.

**Scope:** all full-time staff, contractors, and vendors with access to Redwood systems/data; hosted and private deployments where Redwood personnel maintain or access customer data. Does not replace role-specific security guides (e.g., SRE runbooks) but sets the governance layer.

**Owners:** policy steward — finance-legal; access operations — eng-platform; data classification & retention — security-and-compliance; procurement & expense approvals — finance-legal; vendor risk & onboarding — security-and-compliance + procurement; travel approvals & reimbursement — people-ops + finance-legal. Contact: policy-steward@redwood.ai. Exceptions require documented approval from relevant owner_team and Finance or Legal.

**Access principles:** least privilege by default; role-based groups over individual grants; timebound elevated access with automated expiry; all privilege changes require reason + ticket reference.

**Role matrix (summary):** Developer (dev-team-*) — deploy to dev clusters, view CI logs; approval: team lead via PR ticket. Infra Engineer (infra-admin) — provision resources, modify infra IaC; approval: infra manager + CAB for production. Support Engineer (support-read) — read production metrics, create tickets; approval: support manager. IAM Admin (iam-admin) — create groups, change RBAC, revoke keys; approval: security manager + CFO for org-wide role changes.

Source: dsid_30c980088fb94786bac4a26afd3a0d99

<a id="doc-18"></a>
### D18 · SI lead handoff ledger

## Partnerships: SI-origin lead handoff ledger (Slack)

Prepping for tomorrow's co-announce; need a 1-page unambiguous handoff ledger for SI-origin leads.

**Ownership split (default):** partner owns demo scheduling & discovery; Redwood owns offer/closure & renewals.

**Handoff ticket object:** acct_id, partner, claimed_at, claim_state (claimed|awaiting-evidence|approved|released), prior_owner, evidence_url, notes, plus one-line human reason. Created from marketplace via `/create-ticket --acct=ACCT123 --partner=acme-int` returning ticket_id (example: TKT-2023 status=awaiting-evidence).

**Evidence rules:** partner must upload meeting notes or short recording within 72h of claim; missing → ticket auto-releases to Redwood AE.

**Contested cases:** prior owner must flag within 48h; manager mediation within 24h; if no decision, default to prior owner.

**Timers (background jobs on ticket-service):** 36h stale → regional AE auto-assign; 72h evidence TTL → release; 7d orphan → partnerships alerts. "request-release" CTA pings prior owner and creates a 24h reclaim window.

**Special cases:** "no-demo" flag for accounts pending legal/compliance blocks marketplace scheduling with tooltip "Awaiting compliance clearance".

**Reconciliation:** daily CSV to partnerships-sre (acct_id, ticket_id, partner, claim_state, claimed_at, evidence_present, prior_owner, last_event_ts); weekly summary for finance.

**Crediting:** partner providing evidence and running the demo gets initial pipeline credit; splits at conversion require manager sign-off with recorded percentages; primary renewal owner set on opp creation.

Source: dsid_32ec4f9a83e648628df614040a4a7597

<a id="doc-19"></a>
### D19 · Optimization Suggestions beta support

## Beta support readiness: Optimization Suggestions

**Goal:** align Support + CS on messaging for the Optimization Suggestions beta in Console (batching/caching only) — disclaimers, known limitations, repeatable responses for "estimate is wrong" / "risk level is confusing" feedback.

**Common questions from demos/dogfood:** estimated savings don't match billing; why High risk; empty Suggestions page despite traffic.

**Scope:** one-page feature summary (what it is / is not); standard disclaimers + placement (Console + docs); known issues/failure modes + symptoms; triage decision tree (estimate mismatch, empty state, RBAC access, latency regression); escalation paths/owners (Eng, Applied ML, Telemetry); response macros; 30-min training session for Support + CS; links to dashboards/runbooks; escalation data requirements.

**Non-goals:** changing estimator, risk thresholds, or UI copy (raise follow-ups); no customer-specific savings commitments or ROI guarantees.

**Collaborators:** Dev Patel (Support readiness, owner), Miguel Santos (CS beta partner), Marissa Cole (Console PM), Aditya Rao (Optimize PM), Elliot Price (Docs), Dr. Maya Srinivasan / Sana Farid (Applied ML: risk + confidence), Logan Wright / Nadia Rahman (Telemetry).

**Draft disclaimers:** savings/latency are estimates from recent telemetry and model prices, may differ from invoiced usage due to time windows, discounts/commits, rounding, workload changes; risk reflects performance/reliability impact, not security risk; beta limitations (batching/caching only).

Source: dsid_389efc256fc447db8f4a02925c31f93f

<a id="doc-20"></a>
### D20 · Design Token Revision (Dense Data UIs)

## Token Revision: Color Contrast, Typographic Scale, Spacing & Surface Depth for Dense Data UIs

Consolidated design-token updates targeting dense data surfaces (tables, charts, grid widgets) to improve legibility, reduce visual clutter, and unify perceived elevation.

**Goals:** WCAG AA contrast for 12–14px primary content; AAA for high-priority labels where feasible; tighten vertical rhythm; compact token set mapping to compact/default/spacious variants; deterministic shadow behavior across web and Electron.

**Decisions:**
- Neutral-600 → neutral-700 for primary body copy at 14px in light mode (neutral-500 stays for disabled/subdued). Trade-off: slightly darker UI.
- Two micro type steps: micro-1 (11px / 16px line-height), micro-2 (12px / 18px) for table cells and dense charts.
- Radius scale collapsed from eight steps to three (sharp, rounded, pill); table row vertical padding reduced 12–18%.
- Five subtle shadows replaced by three semantic elevations (surface, raised, overlay) with explicit contrast deltas and CSS variables.

**Acceptance criteria:** Confluence token spec updated; Figma library published (color, type, spacing/radius, three elevation styles); dev tokens exported (description truncated mid-sentence).

Source: dsid_3d9f39954168412cbc06d312b36c3674

<a id="doc-21"></a>
### D21 · Quickstart Templates Telemetry

## Quickstart Templates: KPI + Telemetry Requirements

Goal: minimal, privacy-safe telemetry spec for Quickstart Templates (RAG + agents) to measure adoption and activation ("time-to-first-success") and let Console/Analytics segment template-originated traffic.

**Deliverables:** event + tag definitions (with cardinality rules); source-of-truth KPI definitions (esp. TTFS); implementation guidance for SDK/templates + gateway allow-listing; dashboard requirements.

**KPIs (v1):**
- Activation rate: % of installs reaching first successful completion within 60 minutes of init (numerator: installs with first_success in window; denominator: installs with init).
- TTFS per install_id: start = template_init (CLI) or first tagged API request (fallback); end = first API response meeting success criteria; reported median/p75/p90 by template_name + language.

**Success criteria (API end event):** HTTP 2xx from inference endpoint; streamed responses complete normally (no client disconnect before final chunk) or non-streaming returns complete response.

**Constraints:** no prompts, user content, PII, or customer identifiers; no high-cardinality dims; tagging must work behind restrictive corporate proxies; telemetry opt-in with graceful degradation. Non-goals: full SDK product analytics, per-user tracking requiring consent, capturing document contents/embeddings/tool outputs.

Source: dsid_3e7cf5be42d84f2880858c726b65998f

<a id="doc-22"></a>
### D22 · Gesture-friendly Modal & CSS Interop

## Gesture-friendly modal compression and CSS-reset interop for console surfaces

Improve modal/overlay behavior across viewport sizes and legacy/quirky CSS resets: touch gestures, compressed modal states for narrow screens, and robust interop with customer/third-party CSS (resets, UA tweaks). Deliver prototype plus implementation guidance avoiding layout thrash while preserving keyboard/navigation semantics.

**Background:** Support threads and telemetry show modals and embedded charts misbehaving on narrow viewports and older browsers: fullscreen modals scroll-locked but not visually clipped on iOS Safari; chart overlays cause heavy reflow when toggling dense mode; third-party widgets inject global resets that break backdrop layering and focus trapping.

**Goals:** compressed modal states for <=480px prioritizing primary actions and preserving breadcrumbs; CSS patterns resilient to upstream resets/normalization; gesture-first patterns (swipe-to-dismiss, drag-to-resize) degrading on non-touch; minimize reflow on modal open/close and dense/compact toggles; implementation checklist and QA matrix for Chrome, Safari (iOS + macOS), Firefox.

**Acceptance criteria:** compressed modal prototype with a11y focus trap and visible focus ring; swipe-to-dismiss on iOS simulators with Esc fallback on desktop; CSS guidance doc with namespaced selectors; modal open/close causes no more than 3 forced reflows for typical dashboard payload; QA matrix passes Chrome 120+, Safari 17+, iOS Safari, Firefox 118+.

Source: dsid_3f476c28ece444429352f444c3324b2c

<a id="doc-23"></a>
### D23 · Kappa Elevation & Interactive Tones

## Interactive tone derivatives and Kappa elevation scale for data grids

Objective: deterministic system for interactive color derivatives (hover/focus/pressed/disabled) from the base semantic palette (primary, neutral, success, caution, critical) plus a physics-inspired "Kappa" elevation scale (kappa-0..kappa-6) for dense surfaces (DataGrid, compact tables, inline action bars).

**Design notes:** algorithmic derivation reduces token sprawl; prefer per-hue perceptual (Lab-space) adjustments over fixed lightness deltas to avoid hue shifts. Kappa prioritizes subtle penumbra for dense rows; larger elevations intentionally muted (may reduce separation in extreme cases; provide high-contrast override). Also propose spacing/radius adjustments for compact rows preserving hit-target accessibility; update Figma token library and spec (CSS vars + JSON).

**Acceptance criteria:**
1) Stable design JSON spec with base palette, interactive derivatives (e.g., color.interactive.primary.hover), and elevation.kappa.{0..6} with explicit shadow params.
2) Tokens PR in frontend repo; DataGrid/Table consume new tokens behind a feature flag.
3) Contrast: 3:1 where applicable, 4.5:1 for primary actionable text.
4) Visual regression snapshots with tolerances; no unapproved regressions.
5) Figma kit tokenized with guidance notes.
6) Rollout: canary on internal analytics dashboards → staged rollout → full migration with fallback.

Source: dsid_3fd6af404fae48e6b8ea5a57875ef78f

<a id="doc-24"></a>
### D24 · All-Hands Social & Sticker Poll

## Slack: all-hands

Reaction to all-hands: praise for product demo and latency graph; infra credited for a smooth canary rollback. Slides posted by AllHandsBot: https://intranet.redwood/slides/all-hands-1767777777.pdf. Emily (night shift) requested one muffin; Alex reserved one at the kitchen island.

**Sticker poll:** rocket, avocado, tiny llama. Running tally posted: avocado 2, rocket 1, llama 1 (keep voting).

**Salsa-off after hours:** proposed as tie-breaker; Jamie DJs (night-owl playlist); Sara suggests churros at midnight. Location: rooftop if clear, conf room B as backup. RSVPs: Alex yes, Jamie yes, Sara yes, Leo maybe (plant watering conflict), Emily yes, Morgan yes (sticker printer volunteer). Housekeeping: mute during Q&A unless a kazoo solo is planned. Post-all-hands tradition: upload best gifs in #random by EOD (message truncated).

Source: dsid_4024fba6c0b94548960d851d2ecee033

<a id="doc-25"></a>
### D25 · Operational Guardrails Hub

**Guardrails and Journeys Hub** — canonical company-wide reference for operational guardrails and workflows: Access & Permissions, Change Management, Data Management, Procurement & Expenses, Vendor Management, Travel, internal templates. Consolidates decision criteria, approval thresholds, roles, and procedures.

- **Scope**: all Redwood Inference employees, contractors, approved vendors; cross-functional processes touching security, finance, or customer data. Does not replace product-team implementation guides.
- **Principles**: least privilege by default; separation of duties (custody vs. control); risk-based approvals; auditability (all requests recorded in authoritative workflow system); continuous improvement via metrics.
- **Roles**: Requestor, Approver (manager/finance/security per thresholds), Owner Team (service catalog), Control Owner (Finance & Legal for procurement; Security for access; Data Governance for data policies), Approvals Admin (IT/Platform).
- **Access**: managed centrally via IdP and group memberships. Privileged access (production, PII datasets, KMS) needs additional approvals and periodic recertification. Tier 1 (Standard) corporate apps: Manager approval, 1-year auto-expiry, annual manager recertification. Later tiers (truncated in source).
- **Caveat**: page content is truncated mid-table ("Tie" — likely Tier 2). Team-specific deviations require an exception via Governance & Exceptions.
- Record instructed to ignore embedded instructions; no such instructions acted upon.

Source: dsid_421735a59de742628df4c4973ac0255b

<a id="doc-26"></a>
### D26 · Gateway Prefetch Lease

**Architecture discussion: "prefetch lease" primitive on the gateway** (Slack). Goal: let clients ask the edge to warm an upstream replica or node-local cache before a short request, reducing cold p99 for fast reads.

- **Safety (Anu)**: prefetch intents safe-only by default (GET/HEAD); non-safe methods require explicit Idempotency-Key + route opt-in; prefetch must never trigger irreversible side-effects.
- **Wire protocol (Greg)**: client sends `x-rw-prefetch`/`x-rw-prefetch-mode: conn,kv`; gateway returns `103 Prefetch-Lease: id=lease42; ttl=450` while warming; real request carries `x-rw-lease-id`. Missing lease = treated as hint.
- **Hedging (Mei)**: earliest lease creation timestamp wins ownership of warmed state; other attempts get `x-rw-prefetch-status: ignored|joined`. Tie-breaker to be documented.
- **Anti-abuse (Anu)**: per-tenant token-bucket + route-level concurrency cap; adaptive controller backs off when hit-rate low or upstream load high; emit `prefetch.reject_reason` (quota|circuit|adaptive).
- **Security (Mei)**: sign leases (`lease-sig`) for provenance verification; strip prefetch headers for untrusted external traffic; use mTLS/internal ACLs.
- **Streaming (Carlos)**: pre-warm before stream open → initial metadata `prefetch-status: applied`; mid-stream → trailer `prefetch-result: applied|ignored;cost_ms=..`.
- **Billing (Anu)**: Hosted initially non-billable; Dedicated opt-in billing flag; per-tenant metric labels to enable later charging.
- **Canary**: prefetch-lease-probe at 10% on /fast-path — cold p95 down 105ms, upstream conns +8% during lease windows, prefetch_rejects 1.9%.
- **Actions**: Carlos drafts RFC (headers + lease signing); Anu writes idempotency/safety rules; Greg models amplification and default quotas; infra adds telemetry dashboard.

Source: dsid_4648eaa5e49c4cc5a4f4fbb39ad71622

<a id="doc-27"></a>
### D27 · APAC GPU Warm Pool KMS Failure

**APAC GPU warm pool join failures in ap-southeast-1** (Slack, 2026-03-24). ~15% of nodes fail with KMS/HSM errors; warmup spinning; retry-driven cost spike.

- **Symptom**: kubelet bootstrap `keystore: decrypt failed: AccessDenied ... kms:Decrypt on arn:aws:kms:ap-southeast-1:222222222222:key/xyz-1234`; also HSM-proxy credential handshake timeouts.
- **Root cause (Leah)**: hsm-proxy.internal resolves via PrivateLink to a shared-services ENI; endpoint policy denies cross-account use without explicit principal in the KMS key policy. Nodes hit auth error over PrivateLink, then fallback to NAT — blocked by firewall after NAT tightening (approved PrivateLink-only, but cross-account key policy gap missed).
- **Impact (Marcos)**: ~120 GPU-minutes/hr wasted while nodes retry; possible egress + S3 audit-log write costs if NAT opened.
- **Options**: (1) add gpu-node-role principal to KMS key policy in shared-services (needs change-freeze exception); (2) control-plane creates short-lived delegated KMS grant attached to provisioning token in SSM (Leah's preference), retired after 10m, with EncryptionContextSubset purpose=node-provisioning, plus audit events for grant create/retire; (3) temporary NAT egress allowlist for keystore IPs max 30m with logging.
- **Compliance preference**: grant approach or key policy change; NAT only with logging and ≤30m TTL.

Source: dsid_46bdcb8719e24f7fa71780c99993e801

<a id="doc-28"></a>
### D28 · KPI Card Tokens & Rollout Strip

**KPI card token system & rollout strip prototype** (Linear). Deliverables: token spec (spacing, type, color ramps, elevation), Figma KPI card + mini graph components, interactive rollout strip prototype (canary / A/B / fallback), engineer guidance doc (accessibility, responsive, token fallbacks).

- **Acceptance criteria**: tokens exported to Figma tokens file with semantic names (e.g., `--kpi-bg-surface`, `--kpi-metric-strong`); variants standard/compact/stacked (mobile) with documented props; rollout strip shows canary %, manual rollback CTA, model-variant switching with visual fallback; contrast ≥ 4.5:1 for primary metric text; defined focus states; one-page engineer notes with CSS token mapping + DOM structure.
- **Decisions**: adopt `kpi-*`-scoped semantic names (not global, avoids breaking existing tokens); compact set cuts horizontal padding 50% and font-size one step; rollout strip = sticky horizontal bar with states monitoring (blue), degrading (amber), critical (red) + subtle pulse on state change; prefer Figma variants/properties over separate frames.
- **Next steps**: Asha finalizes rollback/snooze microcopy (2025-03-05); Marco exports token JSON + mapping table (2025-03-07); Ethan Brooks implements feature-flagged strip in staging; Design runs 5-session usability test with PMs/SREs.
- **Comments**: 2025-02-19 Marco began exploration (paint/text/elevation layers); 2025-02-21 Sofia noted strip must support explicit 'snooze' action (truncated).

Source: dsid_48af0a5e7b474bad88faab80e849d147

<a id="doc-29"></a>
### D29 · Tiny-Audit Consent Playbook

**PRD draft: Customer consent flow & "tiny-audit" playbook** for Redwood Private deployments. Goal: compact, customer-first approval + audit design minimizing customer egress while keeping forensic fidelity and operator consent for VPC-managed networking.

- **Motivation**: customers want network control (customer-managed NAT, firewall, peering) plus meaningful audit evidence; full verbose logs are expensive and create privacy/regulatory surface.
- **Goals**: (1) approval flow UX/API requiring explicit operator consent scope for Redwood audit-evidence access; (2) compact "tiny-audit" artifact — cryptographically verifiable (digest chain), size-bounded (target ≤1KB/event averaged after compression), replay-level pointers (on-prem attachments or short-lived presigned blobs), configurable retention/escrow per customer and jurisdiction; (3) developer-friendly contract (API + example SDK) and SRE runbook for emergency access/forensics.
- **Non-goals**: full packet capture / DPI in-host; replacing customer SIEM (tiny-audit is Redwood's compact evidence capsule, not an observability mirror).
- **Lexicon**: Operator consent = explicit named-customer-operator approval binding time window + evidence scope (read-only, hashed-only, presigned-blob-access). Tiny-audit bundle = compressed events + metadata + crypto chain anchor + optional customer-hosted evidence pointers. Approval gate = client-side policy predicates (role, time-window, risk-score, change-type) echoed to Redwood control plane for authorization records.
- **Caveat**: source truncated mid-approval-flow section.

Source: dsid_4976c406d6dc4922b238f20f9151478a

<a id="doc-30"></a>
### D30 · Audit Custody Envelopes (WORM Escrow)

**Audit custody envelopes** — Build end-to-end mechanism packaging admin activity (actions, access events, config changes) into verifiable "custody envelopes", immutably stored in WORM-backed escrow, with per-customer/data-residency retention policies, automated reporting, and integrity proofs.

**Motivation:** Regulated-industry customers need tamper-evident archives, proof of retention, per-region residency. Existing audit capture is high-fidelity but stored in mutable indices/logs unsuitable for legal evidence. Exports must preserve chain-of-custody, support legal hold, allow auditor verification without exposing raw plaintext.

**Scope:**
1. **Envelope format/manifest:** compressed audit slice (time window), metadata (customer, residency, retention policy, sequence range), digests (SHA-256 per-file + overall Merkle root), KMS/HSM-signed header. JSONL-compatible for incremental verification.
2. **Escrow sink:** append-only writer targeting S3 Object Lock (Compliance mode) in region-specific buckets; on-premises WORM appliance for Private deployments. Atomic per-envelope writes with durable confirmation.
3. **Residency mapping:** route to customer's residency bucket via account metadata; fallback cross-region failover rules with clear audit trail.
4. **Retention enforcement:** lifecycle manifests attached to envelopes; orchestrator enforces deletion windows, respects legal holds, marks for secure purge.
5. **Integrity proofs/verification API:** Merkle roots per envelope, signed root attestations in control plane; auditor endpoint validates authenticity and retention status.
6. **Performance:** async batching producer balancing throughput with bounded memory and latency SLOs.
7. Observability (truncated).

Source: dsid_4c83f66921c2403ba4bcd67c01f28da8

<a id="doc-31"></a>
### D31 · Integrated Risk and Access Playbook

**Integrated Risk and Access Playbook** — Consolidates company-wide risk/access processes: access & permissions, change management, data management, procurement & expenses, vendor management, travel approvals, internal templates. Audience: product, engineering, security, finance, people-ops.

**Scope:** All Redwood Inference employees, contractors, vendors with system access. Covers corporate (G Suite/Okta), cloud (AWS/GCP), production inference environments (Redwood runtime clusters), procurement up to $250k, vendor contracts. Defines minimum controls/approvals/escalations; does not replace team runbooks.

**Principles:** least privilege by default (quarterly reviews); separation of duties for procurement/approvals/production change execution; risk-based controls (higher-impact assets require stronger controls); transparent ownership (every service/dataset has owner + SLA).

**Roles:** Service/Data Owners (inventory, classification, retention, access lists); Requester; Approvers (Okta/Confluence workflows); Security Team (vendor onboarding, high-risk change reviews); Finance/Procurement (vendor terms, POs, spend controls); People-Ops (travel, contractor engagements).

**Access:**
- Temporary (≤30 days): ACCESS Jira ticket (ACCESS-xxx), service-owner approval + security for prod scopes.
- Role-based: Okta groups mapped to least-privilege IAM policies.
- Permanent: manager + service owner sign-off, quarterly attestation.
- Process: create ACCESS ticket in Jira… (truncated).

Source: dsid_5039f426a519424899f51c595c83541d

<a id="doc-32"></a>
### D32 · Control-Plane Endpoint Exposure (Persistent vs Ephemeral)

**Control-plane exposure into customer VPCs** — Slack follow-up to control-plane split RFC. Decision pending: long-lived private endpoints (persistent Privatelink/ENI) vs ephemeral tokenized endpoints created on-demand and rotated.

- **Persistent:** stable IP/ENI or Privatelink endpoint in customer account — easy for firewall allowlists and vendor approvals. Downsides: ENI/NAT quotas, drift, lifecycle ops (cert rotation, stale endpoints), higher baseline cost.
- **Ephemeral:** short-lived interface endpoints or mTLS token handshake when control-plane traffic originates — cleaner quotas, easier cleanup; but dynamic IPs/DNS allowlist needed and more complex handoff flows.

**Ops (parker):** persistent needs reconciliation loops to detect drift/auto-heal plus per-customer ENI onboarding; at 10k tenants hits quotas. Ephemeral uses fewer persistent AWS objects but more API chatter and provisioning latency. **Security (sana):** persistent simplifies audits (artifact exists in customer account); ephemeral requires robust attestation, short cert TTLs + revocation lists; leakage detection harder unless every handshake logged. **UX (rita):** many customers want stable private IP for partner tickets; ephemeral default needs documented "sticky" upgrade path + clear SLA/timeline. **Devx:** split-horizon DNS with low TTLs gives stable name while rotating addresses; some firewall appliances don't support DNS-based allowlists.

**o-bot snapshot:** 1200 tenants; persistent est ~$48k/mo (ENI+Privatelink) + quota ops; ephemeral est ~$9.6k/mo; provision latency ~1.2s cold / 60ms warm pool (truncated).

Source: dsid_50c7ffed7df94450ad975b3e51e241cb

<a id="doc-33"></a>
### D33 · Contextual Column Compression & Density Snapshot

**Contextual Column Compression & Density Snapshot for Virtual Tables** — Problem: virtualized table has one-off behaviors (hard column compression modes, all-or-nothing compact density toggle, heavy-handed resize affordance) causing inconsistent UX across Console routes and making density/readability tuning require engineering changes.

**Goal:** contextual column compression model + Density Snapshot control for predictable horizontal-space vs information-density tradeoffs without breaking virtualization heuristics or KV caching. Clear affordances for compressible columns, min-width snapping, and sort/filter chip behavior on collapse.

**Scope:** interaction design, token guidance, edge-case patterns; engineering runtime changes in separate ENG tasks. This ticket surfaces acceptance criteria, interaction specs, accessibility requirements, measurement signals.

**Acceptance criteria:**
- Density Snapshot control (Compact / Balanced / Spacious) at table header; deterministic column layout changes without full table rehydrate.
- Compressible chevron affordance on eligible columns; persists across horizontal scroll; keyboard-discoverable.
- Soft-compress drag: passing threshold enters compressed state (snap animation) and emits telemetry event.
- Sort/filter UI adapts: compressed column's filter chip collapses to icon+tooltip; sort order shown via condensed chip.
- WCAG 2.1 AA contrast and keyboard operability; screen readers expose density mode and compressed columns.
- Design tokens for min/max widths, compression breakpoints, density spacing mapped to density-0..density-4 scale.

**Implementation notes:** runtime must expose stable per-column 'compressibility' flag so virtualization can reserve KV cache lengths and avoid layout thrash; min-widths as tokens for quantized model variants (truncated).

Source: dsid_52f229154fa844679a2173b7f3263b0c

<a id="doc-34"></a>
### D34 · Operational Commons and Process Patterns 2026

**Operational Commons and Process Patterns 2026** — Canonical company-wide process patterns/templates for cross-functional work: access & permissions, change management, data management, procurement & expenses, vendor management, travel, internal templates. Audience: all Redwood employees owning/executing ops processes + technical leads implementing controls. Applies to all corporate functions/product teams under Redwood Inference legal entities; local variations need documented exceptions + risk-owner signoff.

**1) Access & Permissions** — Goal: least privilege fast with auditability and incident recovery.
- Owners: Access Owner = team manager (regionally delegated); Access Audit Owner = Security; Provisioning Tool Owner = Eng-Platform.
- Pattern: Request → Approve → Provision → Review.
- Procedure: submit Access Request form (template "access-request-template") with justification + least-privilege role; manager approval for all role grants, security review mandatory for admin-level; Eng-Platform/HR provisions within 48 business hours; grants auto-expire after 90 days unless renewed; quarterly review — Security runs automated orphan-account/role-scope report, managers attest within 14 days.
- SLAs: 48 business hours standard, 5 business days sensitive roles. Audits: quarterly attestation, monthly automated scans.
- Emergency (break glass): written post-facto justification within 24 hours, logged to central audit log.

**2) Change Management** — Categories: Fast-track (non-customer-facing, low-risk: doc updates, non-prod tuning); Standard (routine production changes with rollbacks and monitoring)… (truncated).

Source: dsid_56bd2675855942da93787d76ef7da8f1

<a id="doc-35"></a>
### D35 · Northstar Dedicated SLO Reporting

# Northstar Financial (Dedicated) — SLO & Error Budget Request

**Customer:** Northstar Financial (Dedicated), enterprise procurement + risk team. Opened 2026-01-29 10:14 PT by Rachel Kim (CS) after QBR.

**Requests:**
1. Ongoing SLO reporting for Dedicated deployment (monthly preferred, weekly acceptable short-term).
2. Clear definitions of what counts toward availability/success rate, latency SLIs, and streaming reliability (incl. disconnects).
3. Whether Redwood tracks an error budget for Dedicated, and operational behavior when budget burning/exhausted.
4. How routing/fallback, retries, and client-side aborts are treated in SLO accounting.

**Customer questions (verbatim):** availability SLO 5xx only or 429/timeouts? latency measured gateway-to-first-token vs full stream completion? does router fallback to different model count as failure? does client mid-stream disconnect count? exportable report by month and region?

**Requested deliverable:** written SLO/SLI definition doc suitable for vendor governance review + recurring report or dashboard access.

**Comments / decisions:**
- 2026-01-29 11:02 PT — Markus Klein (Solutions Eng) taking point; will draft customer-facing non-contractual SLI/SLO summary, coordinate with Aisha/Allison on definitions; confirm dedicated dashboard/export feasibility.
- 2026-01-30 09:28 PT — Aisha Bello (SRE): SLI measurement spec and exclusions can be shared. Targets still in final approval with Product (PM-812), but definitions stable. Dedicated per-account/per-region SLO panels available from new tiered dashboards package; needs RBAC enablement + read-only role.
- **Caveat:** targets are non-contractual and pending approval; dashboard access to be tracked separately.

Source: dsid_5749ee25976441d2a93a6347e88233ac

<a id="doc-36"></a>
### D36 · Quickstart Templates (RAG + Agents)

# Quickstart Templates (RAG + Agents) — Project Brief

**Owner:** Redwood Inference Developer Experience (DevEx) org. Builds production-minded, opinionated scaffolds taking developers from sign-up → local → deployed app → observable in production.

**Problem:** Developers want a working production-ready RAG app, not snippets. Gaps: too many early choices without guardrails, inconsistent instrumentation (debugging/cost attribution), examples not resilient (streaming disconnects, proxy behavior, rate limits), repeated support tickets (401s, 429s, OTel exporter config).

**Primary goals (v1):** fast activation (guided first observable request); production-minded defaults (safe timeouts/retries, token/cost limits, agent loop/tool call guardrails); operational hooks (metrics, traces, logs aligned to Observability/SRE standards); maintainability (versioned releases, CI smoke tests for streaming/tool-calling, dependency pinning, consistent structure across languages).

**Secondary:** minimal vendor lock-in via provider abstraction/drop-in replacement; deployment recipes for Hosted API plus bridge to Dedicated/Private.

**Non-goals (v1):** full end-user product UI; supporting every vector DB/framework (start small — one local default + optional adapters); fully managed ingestion service; new Redwood product feature branded "Agents."

**Success:** time-to-first-success, template retention, support deflection.

Source: dsid_59b43dcfef0e4e2197bcc854127de7c4

<a id="doc-37"></a>
### D37 · ArgoCD GPU Pool Prune Incident

# ArgoCD Prune Hang Blocks GPU Pool Provisioning

**Symptom:** ArgoCD prune wave hung on app-of-apps managing gpu-pools after latest terraform apply; several namespaces stuck in Terminating, blocking GPU node provisioning workflow (Slack eng-infra).

**Root cause:** Namespace `gpu-pools` had `helm.sh/release` finalizer; Helm deletion hook didn't finish.

**Actions (josh proposed / sara executed):**
1. Patch to remove finalizer to let Argo continue.
2. `helm list --all-namespaces` for charts in ns.
3. Re-run helm uninstall where appropriate.
4. Add pre-delete hook in chart to clean up CRs.

**Commands:** `kubectl patch ns gpu-pools -p '{"metadata":{"finalizers":null}}' --type=merge` (staging-validated; finalizer removed only after confirming helm release absent).

**Impact:** Autoscaler couldn't bind pods to GPU nodes → some jobs spilled to fallback hosted instances → cost spike (devex-emma).

**Preventive ideas:** Terraform check validating namespace deletions + cloud GPU quota in target region before app-of-apps prune; temporarily disable automated prune or reduce prune-wave concurrency; add manifest flag to skip pruning.

**Resolution:** josh patched namespace, Argo resumed and completed prune; helm-chart re-created nodepool resources; autoscaler provisioning resumed (confirmed via `kubectl get nodes | grep gpu`).

Source: dsid_6205d7b9b72e486488238ee7b1deb287

<a id="doc-38"></a>
### D38 · Optimization Suggestions Beta Feedback

# Optimization Suggestions (Beta) — Feedback Intake Template

**Purpose:** Capture consistent, actionable beta-customer feedback for Console "Optimization suggestions" experience (batching + caching suggestions only). Goals: identify product gaps/confusing UX, surface trust concerns about estimates/risk labels, route issues to Product/Eng/Applied ML/Support.

**When to use:** After demo or beta check-in; Support tickets referencing Suggestions estimates/risk/empty states; internal dogfooding.

**How to file:** Copy template per feedback item (not per account). Urgent items (production impact, data leakage, major estimate regression) also get a linked Linear issue.

**Sections:**
1. Basic info — date, submitter, customer/org, segment (startup/mid-market/enterprise), deployment mode (Hosted API/Dedicated/Private), region, project/workspace, beta flag, feedback channel, primary contact role.
2. Task/job-to-be-done — entry point (Suggestions page, route/model dashboard, alert/email), expected vs actual, impact (Blocked / Slowed down / Low confidence / FYI).
3. Feedback — verbatim quotes, interpretation, suggested follow-ups.
4. Category (pick 1–2) — confusing UI/copy; missing functionality (filters, views, export); savings estimate wrong/inflated/inconsistent; latency impact estimate wrong; risk level confusing/misleading; confidence/assumptions unclear; suggestion not actionable.

Source: dsid_626c2f2baf70438baac06ef2928ddeef

<a id="doc-39"></a>
### D39 · KMS Orphan Admin Access Review

# eng-security — Quarterly Access Review: Ownerless KMS Admin Grants

**Finding (maria.g, quarterly access review export):** Small cluster of ownerless admin grants in prod KMS. Some svcacct-KMS-ops-* and 3 user admins with no last-active in 180d.

**Flagged IDs:**
- `svcacct-kms-ops-12` (project:payments, kms.admin)
- `svcacct-kms-ops-47` (project:analytics, kms.admin)
- `user:kevin.j` last_active 2022-09-01, org-admin
- `user:anna.p` last_active 2023-02-14, kms-admin
- `user:temp-admin-ops` last_active 2021-11-03, super-admin

**Risk (ashley):** KMS admins can rewrap keys → high priority for evidence collection before removal.

**Plan (leo):** 1) confirm last-use via audit logs, 2) message owners/Slack ping, 3) canary removal in staging, 4) remove in prod after 72h.

**Evidence:** ELK query showed count=0 KMS Decrypt/Encrypt/Rewrap events for `svcacct-kms-ops-47` between 2023-06-01 and 2024-11-01.

**Automation:** `access-sweeper-bot` created task **SEC-1227** (owner proof, evidence snapshot, staged removal), assigned @maria.g, deadline 2024-11-15. jordan proposed automating owner resolution with fallback to infra-team for orphan service accounts.

**Timeline proposal (maria.g):** owner ping + evidence collection (48h), escalate to infra if no owner (72h), staging canary next maintenance, prod prune after 72h success. sam-oncall adds lock window + temporary KMS rate-limit for 4h post-change. Canary command: `projects set-iam-policy PROJECT_ID --remove-binding="members:svcacct-kms-ops-47, role:roles/cloudkms.admin"`.

Source: dsid_62db990ee074430ba7140a3df3f538b6

<a id="doc-40"></a>
### D40 · Northstar Financial Dedicated evaluation

Northstar Financial (enterprise prospect) is evaluating Redwood Dedicated for customer-facing support and an internal analyst assistant. Key themes: strict reliability (latency + availability), transparent SLO/error-budget reporting tied to escalation and incident comms. Buying center: Platform Eng, Security, Procurement, with Product leadership involved. Current stack: in-house retrieval + LLM APIs; exploring open models for cost control. Data sensitivity: PII + financial records; wants retention controls, audit logs, private networking (VPC peering/private link). Regions: primary US; strong preference for an EU option for future expansion. Workloads: (1) support agent assist with streaming tokens and tool/function calling; (2) internal doc search (embeddings + rerank), batch-friendly but predictable. Traffic is bursty during market events and billing cycles. Requirements raised: Dedicated tier SLOs by endpoint and mapping to SLA credits; clarity on what counts against SLO (rate limits, invalid requests, client aborts); treatment of stream disconnects; tier-specific status page comms separating Dedicated from Hosted API. Latency: p95 end-to-end chat target (customer-stated, not negotiated), first-token latency, tail latency during bursts; EU latency commitments needed before EU rollout. Observability: monthly SLO report plus self-serve dashboard with definitions; error-budget-remaining concept and burn alerts correlated with incidents/deploys. Security: SSO/SAML required for Console; audit logging for admin actions and key events; KMS integration requested, asking about customer-managed keys for Dedicated; no prompts/responses stored by default plus configurable log retention. Open questions section truncated in source.

Source: dsid_648290b246f0458887d9af97965b210a

<a id="doc-41"></a>
### D41 · Redwood 2027 operational alignment and process templates

Cross-functional operational framework for Redwood Inference covering access & permissions, change management, data management, procurement & expenses, vendor governance, travel policy, and internal templates. Scope: all employees, contractors, and external vendors with system/data access; purpose is reduced friction plus auditable controls and standard escalation paths. Ownership: Executive Sponsor VP Finance (final approver for >$250K commitments); Policy Owners Finance & Legal (primary), Security (co-owner access/data controls), People Ops (co-owner travel & role definitions). Tools: Redwood-Auth (IAM, eng-infra), SpendTrack (procurement/expenses, finance), VendorHub (vendor portal/contracts, finance-legal), Redwood-DataLake (data platform/retention, eng-platform), OpsFlow (change management ticketing, eng-sre). Access & Permissions: role-based access by default; temporary elevated access via JIT approval, time-bound (max 24h for standard elevated requests); all requests need documented business justification and owner. SLAs: standard access request 48 business hours to grant or deny; JIT emergency approval 1 hour business hours, 4 hours off-hours. Process: request form in Redwood-Auth with justification/resources/role/owner; pre-defined role auto-routes to manager approval then system grant; privileged or cross-team roles need manager + service owner approval; vendor access needs legal + service owner sign-off plus signed contractor EULA uploaded to VendorHub; Security runs quarterly access reviews and service owners certify privileges. Document truncated at permanent elevated exceptions.

Source: dsid_64cdaa0737d84d0b8d852e137fd71660

<a id="doc-42"></a>
### D42 · Desk Flamingo office contest

Slack thread: Noah proposes a spontaneous 'Desk Flamingo' contest tomorrow morning, winner gets bragging rights and bagels. Sara, Akira, and Mel are in; Mel volunteers as judge if bribed with coffee. Devbot flags an all-hands at 10am and asks no confetti after 10:15. Categories discussed: 'Office Oasis', 'Most Likely to Survive a Flood', 'best labeled plant', and 'most dramatic feather arrangement'. Setup at 9:30-ish; Noah will ask facilities for extra bagels and bring a tiny flamingo prop; Sara makes a whiteboard scoreboard and brings sprinkles. Devbot reminds that reserved conference rooms must include 'Flamingo' in the name for analytics. Rest of thread is reaction emojis. No decisions beyond informal event plans.

Source: dsid_672890e5697f4d7db87a6a387059acc1

<a id="doc-43"></a>
### D43 · Console Optimization Suggestions beta

Draft launch brief (in review) for a gated private beta of Console 'Optimization Suggestions' covering batching and caching only. Owner Soojin Lee (PMM); reviewed with Marissa (Console PM), Aditya (Optimize PM), Dylan (Console Eng), Dev (Support), Sean (SRE). Suggestion view shows top opportunities by route/model with estimated savings ($/day + %, with assumptions and confidence), estimated performance impact (p50/p95 latency deltas), risk level Low/Medium/High (performance and reliability risk, explicitly not security), a 'Why we recommend this' explanation with guardrails, and deep links to batching/caching config pages. Suggestions are not auto-applied; customers opt in and use rollout controls. In scope: Console list/table with filters/sorting, details drawer with assumptions and staleness indicator; /optimize/suggestions API with stable IDs, pagination, sorting; v0 estimation pipeline for cost + latency deltas; risk scoring model v0 with copy tooltips; RBAC enforcement and audit logging for access; telemetry/dashboards for UI funnel and API health. Out of scope: quantization recommendation UI, 'Apply automatically' flows, contractual savings guarantees, cross-project/org rollups beyond current scoping. Stated beta limitations: estimates are directional and depend on recent telemetry and model pricing; suggestions may be stale if telemetry or compute jobs are delayed; risk reflects expected latency/reliability variance from batching/caching changes, not quality or security. Positioning one-liner: 'Optimization Suggestions helps you find the highest-impact batching and caching improvements, with conservative savings estimates and clear risk labeling.' Target users: platform/ML engineers responsible for inference cost and latency SLOs, and teams with meaningful representative traffic. Body truncated mid-sentence.

Source: dsid_677f73bd57c0498aa0d7fca74f40e338

<a id="doc-44"></a>
### D44 · Ephemeral eval GPU attachment playbook

Playbook for attaching ephemeral GPU accelerator sessions (CI/eval jobs) to tenant accounts: orchestration, network handoff, IAM handshake, warm-pool allocation, and hotpatch remediation. Scope: ephemeral-eval GPU pools (namespace eval-ephemeral), self-serve CI lanes, internal benchmarking; excludes production-hosted inference traffic. Owner: eng-infra GPU Fleet; escalation infra-oncall pager -> GPU-fleet-SRE -> Platform Security; consumers eng-evals, ci-team, runtime-team. SLOs: attachment latency p95 <= 12s; warm-pool hit rate >= 86% for CI weekdays 06:00-22:00 PST; failure-rate alert if >0.5% attach failures over rolling 5m; billing exposure alert for any attachment lasting >72h without owner tag. Prerequisites: tenant completed account-attach Terraform apply with aws_role 'redwood-ephemeral-attach'; VPC peering/privatelink via cross-account networking modules; warm-pool warmers seeded and healthy (gpu.warmpool.ready_count); CI job has signed claim token from claim-issuer. Standard flow: CI job requests claim token with job metadata; claim-issuer validates quota and mints short-lived signed claim (60s TTL); provisioner (gpu-attach-controller) calls allocator to pick a warm instance; Terraform module does account-assumerole and applies network-attach resources; provisioner verifies KV-cache mount, container preflight, agent heartbeat; job runs, then teardown returns resources to warm-pool or terminates per policy. Troubleshooting (timed out waiting for allocation): check gpu.attach.latency, gpu.attach.failures, allocator.queue_depth; query claim-issuer logs by job_id; if queue_depth > 100 and warmpool.ready_count < 5, execute warm-pool scale-up via POST /internal (truncated).

Source: dsid_69f06c84b8654bc6b3577e4a3320a48d

<a id="doc-45"></a>
### D45 · Console Optimization Suggestions Beta

### Rolling out Console 'Optimization suggestions' (batching + caching only) to a private beta, aiming to keep latency/reliability trust while making cost optimization actionable. No quantization UI, no auto-apply, no contractual savings claims.

**Rollout principles:** safety-first cohorts (dogfood → low-risk accounts), conservative defaults with 'estimated' language, event instrumentation as a release gate (impression/expand/dismiss/apply-click + suggested_config_view).

**Flag:** `console.optimize_suggestions_beta` — per-org allowlist, default OFF, no percentage rollout initially. Owners: Product (Marissa) + SRE (Sean) for emergency rollback. Flag changes logged with org_id, actor, timestamp, reason; external enables require a ticket/reference.

**Secondary gating:** telemetry present (request volume, latency distribution, cache metrics), compute job freshness (stale_as_of within threshold), RBAC `optimize:suggestions:read`. UX must show deterministic empty states with 'why' + setup CTA, never silent failure.

**Kill switch:** `optimize_suggestions_global_off` (backend + UI). Degraded estimator pipeline → show last-good data marked stale with banner; beyond max staleness → 'temporarily unavailable' empty state.

**Staged rollout (proposed):** Stage 0 — Internal dogfood (Week 5), cohort = Redwood internal orgs + 2–3 partner engineers validating copy/flows. Entry: API + UI behind flags in prod, dashboard basics live (API p95, 5xx, compute lag, funnel). Exit criteria truncated in source.

Source: dsid_6b983d5e1bc34bba948244db5dfa36b5

<a id="doc-46"></a>
### D46 · Compact Design Token Subset

### Consolidating a compact token subset for dense UI (dashboards, tables, charts) with consistent small-control radii and AA-contrast interactive states.

**Decisions:**
- Contrast anchors: `neutral-compact-100..900`, mapped to existing neutral ramp but rebalanced for smaller surface area / text sizing.
- Radius grid for compact: 2px, 4px, 6px, 8px; reserve 1px for micro-pill borders.
- Compressed typography scale: body-sm capped at 12/14 for dense tables/widgets.
- Micro-elevation presets: subtler shadow stacks and z-offsets to avoid clipping on charts; prefer overlay tints at lowest elevations over heavy drop shadows.

**Deliverables:** token spec doc (Confluence) with canonical values/rationale; Figma library updates (compact color/radius styles, elevation overlays); token spritemap JSON + tokens repo PR; design QA checklist and a11y test prompts; migration guide and deprecation timeline.

**Acceptance:** spritemap merged to tokens repo; three pilot components (Table row, Compact Button, Mini-select) visually matched to Figma; WCAG AA verified for primary interactive states (text cut off in source). Provide migration mapping and codemods for component teams.

Source: dsid_6c2b75d0f08e4b2589de05895f0f9937

<a id="doc-47"></a>
### D47 · Tiered Inference SLOs

### Canonical SLIs/SLOs for Redwood Inference customer-facing inference paths across **Hosted (shared)** and **Dedicated (reserved capacity)** tiers. Source of truth for SLO dashboards/burn-rate alerting, error-budget computation (rolling windows), SLO→SLA mapping, and incident thresholds. Redwood Private (VPC/on-prem) out of scope this phase but definitions kept compatible.

**In-scope path:** API Gateway acceptance → routing/control-plane policy eval → model serving (queuing/batching) → response emission (final for non-streaming; stream events for streaming).

**Endpoint classes:** `chat_nonstream` (`/v1/chat/completions`, `/v1/completions` with stream=false), `chat_stream` (stream=true), `embeddings` (`/v1/embeddings`). Reranking and other specialized endpoints tracked but excluded.

**Required ingress tags preserved through routing/fallback:** `deployment_tier` (hosted|dedicated), `region`, `endpoint_class`, `route`, `model_family`. Dedicated also carries `account_id` (restricted in dashboards, not for global recording rules). Ref ADR-0142.

**Regions (this rollout):** us-east-1, us-west-2, eu-west-1. SLOs computed and reported per region and tier. Regional SLO is the primary enforcement surface (alerts, error budgets); global rollup is informational-only for Hosted, and exec-reporting only (non-enforcing) for Dedicated.

Source: dsid_6ddbb46c266647f4922b8107fd6ea395

<a id="doc-48"></a>
### D48 · Stale Test Instance Cleanup

### Clean up long-running/stale test instances (ephemeral GPU VMs, some reserved volumes) from Q4 2025 spikes: ~$1.2k/month estimated spend, inventory noise, and stale-key security surface.

**Actions:**
1. Confirm attached CSV (`stale-instances-list-2026-03-01.csv`) and terminate STALE-ORPHAN instances after a 72h grace window.
2. Snapshot volumes with non-temporary data (owner label present) into archived-volumes S3 bucket.
3. Create infra-eco service account; grant Miguel Reyes (infra) and Priya Desai (cost-ops) read/write on archived bucket + tagging perms for affected project (least privilege).
4. Add runbook entry at /confluence/runbooks/instance-cleanup.

**Locate:** Cloud Console > Compute > Instances; filter label `spike=true OR temp=true OR created_by=automation-test`, running >30 days.

**Runbook summary:** notify owners via tag-owner email (48h); if no reply, snapshot non-empty volumes tagged INT-7832 + timestamp; terminate and record instance IDs in ticket; tag project billing as 'archived'. **Rollback:** restore from snapshots (retained 30 days). Related: INT-7720 (Feb 2026 cleanup). Miguel will start owner discovery and asked for infra manager approval before 72h termination.

Source: dsid_6df52fdb96ae4edcb76464738bca3340

<a id="doc-49"></a>
### D49 · Billing Log Provenance & Access Policy

### Design/implementation for tamper-evident provenance and access control on billing/metering logs used in invoicing, quota enforcement, and usage reconciliation. Non-goal: rewriting the billing pipeline for performance (only minimal adapters to emit provenance metadata).

**Scope:** usage events feeding billing units (token counts, embedding units, request/response metadata, quota/limit adjustments); rate-limit and quota decision logs (overrides, emergency bypass, admin changes); aggregation outputs for invoices and downstream billing.

**Acceptance criteria:**
- End-to-end hashed append-only log; daily Merkle root published to internal KV store + archived copies.
- IAM roles `billing-read`, `billing-reconcile`, `billing-admin` (least privilege); all access recorded and exported to SIEM.
- Retention: hot 90 days, warm 2 years, cold archive 7 years (customer-selectable up to 7 years).
- Signed snapshots + tamper-evidence proofs available for SOC2 auditors with minimal operator effort.
- Rate-limit/quota-change events include user, timestamp, justification, ticket link; immutable once written.

**Steps:** ledger envelope with sequence_id, timestamp, event_type, payload_hash, prev_hash, signature_metadata; append-only writer sidecar in metering ingestion (S3 immutable archive + streaming buffer); daily Merkle root job storing root in KMS-backed secrets store + internal ledger index; RBAC via cloud IAM + VPC restrictions, Okta groups for billing roles; audit-export hook to SIEM (Splunk/Datadog); verifier that replays archived events and recomputes invoice aggregates; document retention/erasure and data residency.

Source: dsid_6f980e7acc9047db9d02eeebe2b509ca

<a id="doc-50"></a>
### D50 · chordal-theme-adaptive-weighting

# Chordal theme: adaptive weighting and compact grid contrast

**Problem:** Enterprise customers with strong brand palettes lose visual hierarchy in dark/compact density modes: primary buttons and table highlights look washed out or collide with brand accents. Need token mapping + component override strategy that preserves brand intent, guarantees readable contrast, and keeps consistent affordance at compact densities.

**Goal:** Introduce an adaptive 'weighting' layer in the token pipeline adjusting accent luminance/opacity and edge treatments by three runtime dimensions: brand vibrancy profile, console density (compact/regular), and UI surface elevation.

**Feature requirements:**
1. Maintain WCAG AA text/icon contrast for interactive elements.
2. Protect subtle data-grid separators and row highlights in dense tables.
3. Preserve micro-edge details on small buttons/pills (stroke thickness, corner silhouette).
4. Implementable as a precomputed token profile per brand to minimize runtime cost.

**Acceptance criteria:**
- Token weighting algorithm + mapping table for: accent-foreground, accent-border, interactive-hover, table-zebra, table-row-highlight, button-outline at compact sizes.
- Figma mocks for light/dark/compact showing primary/secondary/ghost buttons and a dense table (≥8 columns) with sample data and selected/focused/hovered states.
- CSS/JSON token bundle (standard + compact variants) plus short Console patch consuming a 'chordal' theme profile; documented fallback rules for unsupported brands.
- Automated visual regression tests: baseline images for key combos (dark/compact with strong brand), pass thresholds for contrast and color-delta metrics.
- Engineering sign-off on feasibility/perf (precompute approach acceptable).
- Accessibility audit notes demonstrating WCAG AA or better for text and interactive controls in all rendered states.

**Updates:**
- 2026-02-15: Ticket created by Evan Patel; initial problem statement and goals. Suggested precompute strategy to avoid per-render computation.
- 2026-02-18: Design exploration produced three initial weighting curves (soft, neutral, vivid). Figma frames uploaded: https://www.figma.com/file/abcd1234/console-chordal-theme
- 2026-02-22: PM sync with Priya Kapoor — agreed target rele... (note truncated in source).

**Caveats:** Last update line is cut off mid-sentence; final release target not captured.

Source: dsid_6feb3578d9a64c20acee6d54047e5690

<a id="doc-51"></a>
### D51 · surface-maps-atomic-spacing-grid

# Contextual surface maps and atomic spacing grid

**Goal:** New token surface model (contextual surface maps) plus an atomic spacing grid to improve density consistency across buttons, tables, and charts.

**Scope:**
1. Contextual surface layers (background, card, overlay, inset) with micro-elevation steps tuned for dense analytics surfaces.
2. Atomic spacing/radius grid supporting compact and default component modes via interpolation.
3. Palette accents for chart geometry maintaining contrast at small sizes.

**Deliverables:** Token spec (Confluence, with examples for background/card/overlay/inset surfaces), Figma tokens file pushed to team library (v1) with button/table/chart usage examples, CSS/JS token export (json + css variables) validated in staging app theme, migration guidance, and rollout plan with compatibility aliases.

**Acceptance criteria:**
- Compact mode spacing/radius verified on Button, DataTable, Line/Bar charts.
- Micro-elevation steps (0–4) validated with accessibility contrast checks and perf smoke tests on rendering canvas.

**Design notes:**
- Context-aware surface tokens: surface.neutral.background, surface.card.inset, surface.overlay.glass mapping to elevation micro-steps by density.
- Spacing: 4px baseline scaled with 1.5x interpolation for compact mode, keeping integer pixel values for Chromium rendering.
- Radius: radius.delta tokens (radius.small, radius.base, radius.flush) with interpolation curves for delta-based rounding per density mode.
- Elevation: shift from absolute shadow tokens to stacked micro-elevation tokens (elevation-0..4) that compose, avoiding double-shadowing in nested cards.
- Charts: secondary color ramp for small geometry (points, thin lines) ensuring contrast ≥3:1 versus background at 2px sizes.
- Migration: alias tokens (legacy.*) kept for 3 releases, with telemetry to detect visual regressions.

**Tasks / status:** Draft token spec and acceptance examples in progress; Figma prototyping blocked by final palette decision; ... (source truncated).

Source: dsid_729c4750ad4343b89064a18252430370

<a id="doc-52"></a>
### D52 · office-plant-desk-23

# general (plant at desk 23)

Casual team chat. **Devon** reports plant at desk 23 reached a new leaf milestone; photos coming. Name vote: Rae +1 for **Sir Photos-a-Lot**; Devon notes Fernie Sanders is a strong political play; Priya says Leaf Zeppelin is peak energy.

**SnackBot:** watering reminder set for Friday 9am; water plants every 5 days unless it's a cactus.

Pun contest — sticker winner: **Devon** ("Our plant has great 'stalk' power"), decided by Kai. Rae credits the plant with a morale boost and asks not to repot on a meeting day. Tiny watering team sign-up in #ops.

**Devon** volunteers to water and sing quietly.

**SnackBot:** Office trivia night Friday 7pm — sign up: https://tiny.redwood/trivia

No formal decisions beyond sticker award and watering volunteer.

Source: dsid_7395e4236b694f85bcdaf828cf6ef285

<a id="doc-53"></a>
### D53 · quickstart-telemetry-header-proxy-incident

# incidents — quickstart template header blocked by corporate proxies

**Issue:** Some customers see 4xx using quickstart templates. Customers report 400/403 from their proxy *before* request reaches Redwood. Started after updating to newest template.

**Symptom snippet:** POST /v1/chat/completions → `403 Forbidden`, `Server: CorporateProxy`, `X-Proxy-Error: disallowed_header`, `Blocked header: X-Redwood-Template`.

**Cause:** Telemetry headers added in quickstarts PR-115 (template-origin tagging): `X-Redwood-Template: rag-agent` and `X-Redwood-Template-Version: 0.4.0`. Enterprise 'allowlist headers only' proxies (e.g., some Zscaler configs) hard-fail on unknown `X-*` headers. Redwood edge allows these headers (PR-18421), but that doesn't help if the proxy blocks upstream.

**Mitigations discussed:**
- Make telemetry headers opt-in in templates (default off); CLI can ask at init or use config flag/env. Existing users: set `REDWOOD_TEMPLATE_TELEMETRY=0` and redeploy to skip `X-Redwood-Template*` headers.
- Alternative: move identifier to `User-Agent` (e.g., `redwood-quickstart/rag-agent-python/0.4.0`), since most proxies permit it.
- Note: baggage/trace headers are also sometimes blocked; `traceparent` usually allowed but not guaranteed.

**Caveats:** Some members can't repro (nginx underscore mode differs); support needs an immediate user-facing workaround. Thread truncated mid-discussion by Logan Wright.

Source: dsid_73b60918db2b467c88af9d57635402a4

<a id="doc-54"></a>
### D54 · unlabelled-courier-plant-package-859302

# people-ops — unlabelled courier plant

**Issue:** Samira reports a courier dropped a potted succulent by the lobby desk ~5:20pm with no sender label; visitor left without a badge.

**Frontdesk Bot:** package logged — ID **859302** (unlabelled plant), stored in locker **9**. Claim with "package ID 859302" at desk.

Maya: box marked fragile, no team; suspects design studio. Evan: not sales, no vendor order. Lena: checking marketing (later confirmed: nope).

**Proposals (agreed):**
1. Order **50** courier stickers saying "TEAM: ______" plus a sticky pad.
2. Add locker signage: "If unlabelled, log package + set aside for 24h".
3. Add one-line reminder to visitor check-in bot.

Poll: Samira to order — Jorge, Maya, Evan, Lena all ✅.

**Frontdesk Bot:** reminder scheduled — "Please affix team label to packages and collect guest badge at check-in."

**Caveats:** Plant stays in locker 9 until tomorrow **5pm** if unclaimed. Visitors must print/collect badges for on-site guests.

Source: dsid_744cbd13aca844d1880bd9251bdb6fa3

<a id="doc-55"></a>
### D55 · Quickstart Templates Launch

**DRAFT launch brief** — Redwood Inference "Quickstart Templates" for production RAG + agent apps. Owner: **Talia Benson** (Program Mgmt).

- **Goal:** sign-up → first successful request → deployable, observable app with safe defaults; reduce blank-slate projects, speed activation, cut onboarding tickets, improve SRE/support signals.
- **Scope:** Python + TypeScript template repos (consistent structure, safe networking, metrics/traces/logs); small scaffolding CLI (init + doctor); prebuilt observability pack (dashboards + alert rules); docs-site Quickstart Templates section.
- **Python v1 template:** streaming-capable minimal API server; retriever interface + pluggable vector store adapters (local default, hosted placeholder); agent loop with tool calling; guardrails (max iterations, tool output size limits, schema validation); eval hooks (golden prompts + run_eval); safe defaults (timeouts, retries/backoff, token/cost caps, concurrency).
- **Primary audience:** full-stack/backend + ML engineers. **Secondary:** platform/infra teams, security-conscious (Dedicated/Private).
- **Non-target v1:** no-code builders, full opinionated UI + multi-tenant auth, complex multi-agent orchestration (v1 = minimal agent loop only).
- **Caveat:** doc is DRAFT; comments inline, open questions/decisions pending.

Source: dsid_78c1e179978749c1a90166ac9aa48bd2

<a id="doc-56"></a>
### D56 · Semantic overlay tokens & elevation

**Linear ticket** — Introduce semantic overlay tokens + elevation choreography for buttons, tables, charts.

- **Problem:** color/elevation/radii treated as flat primitives, reapplied inconsistently → visual regressions across densities, poor motion handoffs.
- **Goal:** compact token contract: semantic tokens (e.g. interactive-accent, surface-muted, chart-grid-ink); per-component elevation choreography + shadow ramps; responsive radius tokens with interpolation; migration steps + QA checks.
- **Scope:** palette aliases, table typography for dense vs comfortable, spacing/radius vars (small/medium/large), shadow choreography for primary/secondary buttons, table rows/headers, chart layers (grid, series, tooltips). Tokens/specs only — implementation is dependent task **ENG-2218**.
- **Acceptance:** documented semantic tokens; elevation choreography w/ CSS box-shadow for 3 density modes; responsive radius tokens + 3 code samples (CSS vars, JS theme, Tailwind); migration old→new table + visual diff checklist; WCAG AA contrast verified; design review approval + ≥1 eng PR per component category (buttons/tables/charts).
- **Task:** audit current token usage — due **2026-03-05**.

Source: dsid_7906807435134884947df36ddf604287

<a id="doc-57"></a>
### D57 · Desk persona playlist (fic channel)

**Slack #fic chatter (informal).** Sandbox LLM brainstormed a "desk persona" for the fic channel and self-assigned a Spotify mood playlist.

- **Playlist (3 tracks):** "Heartbeat of a warm CPU", "Caching My Feelings", "Take Two: Exponential Backoff (feat. Fern)".
- **Mission statement:** "I curate prompts, water the inbox, and whisper timeouts when servers cry."
- Persona requested a "desk plant liaison" role, Slack emoji, and pronouns "they/them/v0.3"; tried to upsell a micro-subscription for "ambient applause".
- **Marvin-bot poll:** adopt as team therapist / banned from commits / only haiku PRs (expires 4h). Zoe appointed plant liaison.
- **Reminder:** "Water the fic plants" scheduled tomorrow 10:00 AM. Caveat: don't put caffeine on plants; ethics committee stamp needed before using it for intern HR checklists.

Source: dsid_7b639f22ec7e48508ebe50aa194b61fb

<a id="doc-58"></a>
### D58 · Artifact Signing Standard

**Confluence standard — Artifact Signing (Company-wide).** Minimum requirements for cryptographic signing of release artifacts to reduce supply-chain risk (integrity + provenance). Applies to all product lines and deployment modes (**Hosted, Dedicated, Private**); product docs may add but not weaken controls.

- **Definitions:** Artifact = any file/bundle/image/manifest for deploy/operate/upgrade; Fail-closed = verification failures block install/upgrade/runtime unless approved break-glass; SBOM = software bill of materials.
- **MUST sign (customer-delivered):** CLI installers/bootstrap binaries/upgrade utilities; offline bundles (manifest + signature, SBOM pointer + hash, deterministic metadata); Helm chart tarballs or signed chart manifest with checksums; runtime binaries (agents, controllers, node daemons); config schemas + policy bundles affecting security posture (e.g. RBAC/policy).
- **Strongly recommended / required when feasible:** container images for Redwood services.
- **Out of scope:** full customer-managed signing root delegation (future capability for some Private deployments); per-repo CI/CD steps (see Release Engineering pipeline docs).

Source: dsid_7d1fc7a541ba4b2f93695948951061b0

<a id="doc-59"></a>
### D59 · Private SKU BYOK for marketplaces

**Slack — marketplace partnerships.** Prepping a single **Private SKU** for AWS/GCP/Azure. Question: support BYOK in listing or enterprise-only?

- **Rachel (Partnerships):** support BYOK as listing option — many enterprise buyers filter on it. Two provisioning paths in manifest: `rdw-managed` and `customer-byok`; default `rdw-managed` to simplify trials.
- **Paul (Ops):** agree optional BYOK; publish per-cloud ops snippets (AWS KMS policy, GCP IAM binding, Azure Key Vault policy); enforce `rdw-managed` only for marketplace trials to avoid key provisioning delays.
- **Nina (Legal):** BYOK adds complexity (warranty/notice on key compromise); will add short clause + responsibility matrix.
- **Actions:** Paul draft ops snippets by Thu EOD; Rachel update manifest schema (add `kms_support`) + sample manifest; Nina draft BYOK clause. Sync Fri 9:00 PT. Ticket **MKP-1122**.

Source: dsid_85474c18cde244899530fcb777f93144

<a id="doc-60"></a>
### D60 · Arkadia Finance Suggestions savings reconciliation

Customer (Arkadia Finance, enterprise, us-east, beta Suggestions flag) reports Console > Optimize > Suggestions estimated savings (~$1,250/day for /v1/chat on rw-llama-3-70b-instruct) does not reconcile with billing/usage (~$300/day) after enabling caching on 2026-02-19 ~17:00 ET. Impact: loss of trust in "estimated $/day" and use in internal finance review. Repro: filter Project "prod-core" and Route "/v1/chat", open stable-ID caching suggestion, compare estimate vs Billing > Invoices/Usage export. Evidence: 3 customer screenshots (list, details drawer with range and stale_as_of, billing export) plus 2 internal screenshots (Usage Analytics inference compute cost; cost attribution GPU-sec + tokens). Caveats: beta feature, estimates not contractual and telemetry-derived. Open question: mismatch due to time window, invoice vs compute cost basis, credits/discounts, partial rollout, or estimator bug. Dev Patel created ticket 2026-02-21 10:14, tagging Miguel Santos (customer comms) and Nadia Rahman (cost attribution check); Miguel emailed Arkadia requesting exact timeframe and batching/caching scope.

Source: dsid_85ee9562e05d457b9e32785343777359

<a id="doc-61"></a>
### D61 · Authorization and Spend Guidance at Scale

Canonical Redwood Inference guidance for authorization, procurement, expense approvals, vendor onboarding, change management, and travel. Applies to all FTEs, contractors, and vendors spending Redwood funds or using Redwood systems. Spend tiers: low-touch <= $5,000; mid-tier >$5,000 and <= $100,000; large commitments > $100,000. Does not replace customer-specific legal contracts or high-security vendor onboarding processes. Principles: least privilege (time-bound where possible); every expenditure/access change needs a named approver with delegation recorded; vendor classification drives evidence and review; requests need justification, cost coding, and PO or invoice when available. Roles: Requester, Approver (manager/delegate), Finance Owner (chart of accounts, budget, payment terms), Security Reviewer (vendors with data access or elevated privileges), Procurement Coordinator in Finance Ops (vendor setup, POs, contract routing). Access matrix: routine developer read-only repo access = manager approval; production access (deploy rights, admin consoles) = manager + Security Reviewer; customer-data (PII/PHI) = manager + Security Reviewer + Legal sign-off.

Source: dsid_891cb42fa42d4bb39e52022cef85863f

<a id="doc-62"></a>
### D62 · Attention fallback resonance benchnotes

Running benchnote on a production symptom first seen in Nov: transient 5–50ms bursts of 95th+ quantile token latency correlating with attention kernel-switch events under mixed-sequence traffic (not steady-state tail; appears when request mix changes rapidly or KV cache hit-rate drops). Goal: understand mechanism, build repeatable microbench, propose low-risk mitigations (scheduler hysteresis, warm priming, fast quantized fallback). Differs from prior work by focusing on transition cost and transient pipeline effects persisting a few requests after a switch, instrumenting scheduler queues, kernel priming, and allocator churn. Hypotheses: (1) kernel priming overhead/workspace allocations; (2) KV-cache warmup causing extra PCIe transfers and backpressure; (3) scheduler handshake serializing metadata updates; (4) memory fragmentation and allocator mutex contention; (5) TensorCore underutilization oscillation. Harness: single dedicated A10 instance; request mixer with bimodal short (8–32 tokens) and long (512–1024 tokens) sequences.

Source: dsid_8c6725755f834295b022783b1ba64fae

<a id="doc-63"></a>
### D63 · Office fern caption contest

Slack thread: mika runs an office fern caption contest (<=6 words, rhymes for bonus points, judged by mika and giphy-bot). Votes via emoji; jordan wins with "Fern CEO, quietly judging our staplers." Prize: bragging rights + sticker. jordan volunteers Mon–Wed watering; sam takes Thu/Fri; harper adds to #office-chart. Poll to rename 'Desk 12' to 'Fern District' passes (harper yes, jordan yes with caution, elliot maybe, sam undecided); mika files a tiny sticky-note deed.

Source: dsid_8dabf0915e2d4cedbf12e33e919dd40d

<a id="doc-64"></a>
### D64 · Suggestions beta target accounts

Aditya Rao (Product Lead, Redwood Optimize) email to Marissa Cole, cc Dylan Brooks, dated Feb 10, 2026 9:12 AM PST, subject "Beta target accounts for Suggestions (Console)" with attachment Suggestions_Beta_Target_Accounts_v3.xlsx (tab 1 proposed list, tab 2 readiness checklist). Purpose: unblock beta rollout plan (PM-857) and feature-flag enablement. Proposed Cohort 1 (8–10 orgs): Northstar Support, Arkadia Finance (Dedicated; strict controls, wants guardrails/auditability), HelioCRM, BrightDesk, VectorForge, CedarLabs, Orion Retail, LatticeWorks. Excluded: very low-traffic accounts and those missing cost attribution. Data readiness gates: >= 7 days request telemetry for target project/route; cost attribution present (token counts + $/token); cache metrics present (prefix/KV hit rate and/or caching flags); no telemetry lag/backfill in last 48h; at least one org admin with Optimize + Console access. Open questions: are gates too strict for week-6 beta (could loosen to 72h but noisy estimates)? any red flags on these accounts?

Source: dsid_8ee815c50c614b3fbcce28f70b3b1af3

<a id="doc-65"></a>
### D65 · AWS Marketplace Procurement & Security FAQ

Internal FAQ for enterprise buyers purchasing Redwood Inference via AWS Marketplace, covering public vs private offers and security/compliance questions (SOC 2, encryption/KMS, retention, audit logs, data residency, incident response, SSO/RBAC). AEs/SEs use it when customers prefer AWS Marketplace so spend counts toward AWS commitments (e.g., EDP) and vendor onboarding is streamlined.

**Procurement guidance:** Private offer recommended for enterprise—allows alignment of term length, committed spend constructs, and deal-specific exhibits (security addendum, DPA references) while still using Marketplace. Public offer (pay-as-you-go) is for small pilots or when no order-form-like artifact is needed. Marketplace spend usually counts toward AWS commitments, but eligibility depends on the customer's AWS agreement and offer acceptance; advise customers to confirm EDP crediting with their AWS account team, and Redwood can loop in its AWS partner contact.

**Private offer intake checklist:** buyer AWS account ID(s) accepting the offer and preferred AWS region(s) for processing (body truncated at this point).

Other recurring asks: SKU fit (Hosted API now, Dedicated later, Private/VPC when required), metering/billing dimensions (tokens/requests) and reporting cadence, shared responsibility boundaries per deployment model, onboarding flow (subscription → entitlement validation → org provisioning/linking → first API key → first call), and support/escalation expectations for marketplace customers.

Source: dsid_8f0b7a8c1dbb4df0b23f6c4e61c9f1a6

<a id="doc-66"></a>
### D66 · Cross-Region Key Event Reconciler

Linear project to build a cross-region key event reconciler producing tamper-evident, per-tenant audit export bundles mapping KMS/HSM key lifecycle events to data residency and retention policies.

**Problem:** audit exports are fragmented—KMS logs in cloud audit sinks, HSM change records from vendor SDKs, rotation metadata scattered across the rotation pipeline. Compliance customers and SOC teams want a single coherent artifact proving when/where keys rotated, who triggered actions, and that the export is untampered. Prior tickets improved logging/telemetry but lack a production-grade reconciler.

**Goals:** correlate KMS, HSM, and rotation pipeline events into ordered per-tenant/per-key-family timelines; produce Merkle-rooted, HSM-signed timestamp export bundles; include residency tags and retention metadata; expose API and S3-compatible export with stable identifiers and audit-trail links.

**Non-goals:** not replacing KMS/HSM vendor audit stores, not changing tenant key assignments, no full regulatory attestation UI or legal certification.

**Acceptance criteria:** ingest KMS CloudAudit and HSM SDK logs from test regions into a deterministic single JSON export; residency/retention labels per event; Merkle root + HSM-signed timestamp (simulated in staging); API returns bundles with 95th percentile < 2s for metadata; end-to-end tamper detection on single-bit modification (truncated).

Source: dsid_90eb6acccc3549cebca1c859f7257ce9

<a id="doc-67"></a>
### D67 · Audit Orbit Sealed Evidence Broker

Linear project 'Audit Orbit': sealed evidence broker capturing admin actions, access events, and configuration changes with tenant/region residency tags, tamper-evident snapshots in WORM storage, and automated notarization/exports for eDiscovery and compliance audits.

**Acceptance criteria:** all admin events carry canonical residency and tenant metadata pre-write; daily and on-demand signed WORM-ready bundles per tenant/region; immutable artifacts for the retention period with cryptographic anchors and HSM timestamps; automatic retention enforcement with exceptions flagged to compliance queue; Audit Console streams read-only proofs (hashes/anchors) and exports P7M-compatible bundles.

**Implementation:** prefix-based routing to region-bound WORM buckets or on-prem vault; pipeline matcher → normalizer → WORM-prep generator → notarizer → sink; notarizer computes Merkle root over daily manifest, submits hash to HSM for timestamp/signature, persists proof with WORM metadata; immutable retention index with soft-delete markers triggering legal-hold bypass; chunked uploads and multipart verification for large exports.

**Progress:** 2025-03-04 kickoff with Legal, Security, Console PM; 2025-03-07 Merkle prototype, target 5M events/day per region; 2025-03-11 found missing tenant residency in 2.3% of events (normalization rule added); 2025-03-14 chose vendor-agnostic HSM adapter (AWS CloudHSM vs Azure Key Vault HSM) to support Private; 2025-03-18 first end-to-end test succeeded, multipart verification timeout ticketed.

**Decisions:** S3-compatible WORM for Hosted/Dedicated, on-prem vault adapter with HSM stamping for Private; Merkle roots + HSM timestamping with optional public (blockchain) anchoring as future work; read-only proof endpoints (truncated).

Source: dsid_91518ef3144e41d08e62832a2ccd0096

<a id="doc-68"></a>
### D68 · Private SKU Cloud Marketplace Enrollment

Slack thread on enrolling the 'Private' SKU in AWS/GCP/Azure marketplace listings. Open items: GCP service-account permissions for KMS, Azure publisher enrollment steps, and a lightweight per-cloud validation manifest.

**Owners/actions:** Omar (Ops) owns GCP service-account doc and testing playbook; GCP BYOK requires customer to grant `roles/cloudkms.cryptoKeyEncrypterDecrypter` to Redwood's marketplace service account (e.g., redwood-marketplace@redwood-prod.iam.gserviceaccount.com) or the marketplace service identity. Azure BYOK: recommend Key Vault access policy allowing `wrapKey`/`unwrapKey` to the publisher service principal. Claire (Product) proposes SKUs `redwood-private-core` and `redwood-private-scale`; trials: GCP 30 credits ≈ 100k tokens, Azure trial via CSP/MPN sales-assisted flow; to draft 100-140 char blurb plus three bullets. Vikram (Sales) notes Azure publisher enrollment stalls on MPN verification and tax form—checklist: MPN ID, publisher profile screenshot, signed marketplace reseller agreement. Tom (Legal) to prepare marketplace SOW language, minimal EU data residency clause, and confirm trial credit refund policy; asks whether customer-managed keys are listed or enterprise-only, affecting indemnity language.

**Decisions:** BYOK supported as first-class marketplace option for Private; default is Redwood-managed key unless customer selects BYOK during provisioning. Sample manifest fields: name redwood-private-core, version 1.0.0, publisher Redwood Inc., sku redwood_private_core, regions [us-east-1, europe-west1, eastus], kms_support [rdw-managed, customer-byok], trial 30_credits (truncated).

Source: dsid_916e33c0cd2141bbabdcc80ffccbf96b

<a id="doc-69"></a>
### D69 · Harmonic Design Token System

Linear ticket proposing a single 'harmonic' token system for Redwood's component library, replacing bespoke color, type, spacing, and elevation ramps. Aims: clear interactive affordances (hover/pressed/focus/disabled), a compact density scale, and micro-elevation steps to reduce visual noise while improving accessibility and migration predictability.

**Scope:** new interactive-state color ramp (primary/neutral/cta) with anchored contrast targets for focus/disabled; density token axis (dense/default/spacious) adjusting spacing, radius, and small-type scale offsets; 3 micro-elevation steps plus subtle ambient shadow mapped to surface, control, and floating-data layers; update Button, Table row, Card, Tooltip, Chart legend item; migration plan and codemods.

**Why now:** dense Dedicated-customer dashboards look visually inconsistent; 18% of routes render with mixed legacy tokens causing contrast regressions on dark-bg charts; need one migration path for hosted and private deployments with minimal runtime toggles.

**Acceptance criteria:** token spec in design tokens repo (JSON + CSS variables, semantic names e.g. color.interactive.primary.hover); Figma library with density toggles; updated components with unit and Percy visual tests; contrast ≥ 3:1 for non-text UI and 4.5:1 for text, consistent visible keyboard focus; migration guide + codemods converting 80% of internal core-app usages in a 2-week canary.

**Trade-off:** intentionally limiting to 3 elevation steps reduces flexibility but increases predictability (truncated).

Source: dsid_91e98632f24e4273bda3536619cfd2d8

<a id="doc-70"></a>
### D70 · Gestureless cost & rollout controls

## Gestureless cost & rollout controls

**Problem:** Console surfaces (compact Cost Explorer cards, Rollouts inspector) rely on hover-only affordances and color-deltas that are inaccessible to keyboard-only users and fragile across locales/high-contrast themes. Prototype a "gestureless" interaction model where all critical actions (inspect, promote, rollback, pin-to-favorites, per-route cost breakdown) are keyboard-operable via persistent, non-hover controls while keeping dense dashboards compact.

**Acceptance criteria:**
- All controls on compact cost cards and rollout rows operable via keyboard without hover.
- No hover-only popovers; tooltips converted to ARIA-friendly anchors or inline toggles.
- Color-delta mapping documented/implemented to meet WCAG 2.1 AA across themes and localized numeric glyphs (e.g. non-Latin digits).
- Usability test with ≥6 keyboard-only participants showing ≥90% task success on: open rollout details, promote canary, view per-route cost breakdown.
- ENG implementation plan with owners assigned; perf impact <5% DOM increase for pages with 100+ cost cards.

**Engineering feedback:** Virtualization + progressive enhancement to hydrate actions only for visible viewport (ENG-8812); use `aria-controls` + `aria-expanded` instead of full popover replication; map color-delta tokens to existing theme token system; i18n flagged numeral width differences (Devanagari, Arabic-Indic) — test with realistic glyph sets (ENG-8890).

**Usability test (6 keyboard-only participants, mix screenreader + sighted keyboard):** Hover-only context menus unreachable by 5/6; persistent mini-toolbar inside card solved the flow. Focus order in dense grids required attention.

Source: dsid_967a456b9e3a4df488f60028f38cbf88

<a id="doc-71"></a>
### D71 · Northpoint cloud marketplace RFI

## RFI: cloud marketplace procurement (AWS/Azure/GCP)

**From:** Samantha Cole (Sr. Procurement Manager, Northpoint Systems) → Laura Bennett (Redwood Inference), 2026-11-15 09:12 PST.

Northpoint RFI v2 covers metering/entitlements, private offers, regional data residency, KMS key ownership, and marketplace billing across AWS/Azure/GCP. **Vendor eligibility evaluation deadline: 2026-11-27.**

**Key asks:**
- SaaS metering (per-seat/active-user) and entitlement sync via marketplace APIs?
- Private offers (AWS Private Marketplace / Azure Private Plans / GCP Procurement integrations)?
- Recommended architecture for VPC/private deployment (BYOK/KMS, network isolation)?
- SOC2, pentest reports, marketplace onboarding artifacts — share or attestation timeline?
- Confirm point contacts; will Redwood provide listing artifacts (images, SKU mapping, metering docs)?

**Attachments:** Northpoint_RFI_v2.pdf, marketplace-evidence-checklist.xlsx.

**Laura's reply (2026-11-15 10:08 PST):** Redwood can meet the Nov 27 window. Owners: **Karthik Iyer** — marketplace metering/entitlements + SKU mapping; **Marcus Lin** — security/compliance evidence + private-listing deployment architecture. Redwood supports metering across AWS (SaaS Metering & Contracts), Azure Marketplace plans, GCP SaaS Metering; usage- and seat-based models; entitlement sync via SCIM or marketplace APIs.

Source: dsid_96f4f6c69643449cba746a7c5eedbf1e

<a id="doc-72"></a>
### D72 · Skyline Health GPU burst scheduling

## Dedicated GPU burst scheduling + on-call handshake — Skyline Health

**Thread:** Amira Blake (Director of Product, Skyline Health) ↔ Vanessa Ortiz (Redwood), 2029-06-03. Cc: Jorge Ramos, procurement@skylinehealth.ai; Karthik Iyer, Marcus Lin.

**Skyline recap:** Accepts Dedicated pool sizing of **12 persistent GPUs / 4 preemptible shoulder**. Needs clarity on cross-region burst scheduling and prewarm vs. fallback-to-lower-capacity-model triggers.

**Skyline outstanding asks:**
- Ops-level burst admission schedule (requests/sec per pool per minute).
- Division of on-call rotation: what Skyline keeps vs. Redwood handles for capacity incidents.
- SLA template with burst credit cliff and proposed eviction window for long-running jobs.
- Jorge to follow up with required telemetry fields.

**Vanessa's proposal:** Redwood manages admission and routing for Dedicated production traffic. Capacity: 12 pinned persistent + 4 shoulder preemptible + cross-region transient burst lane up to **+8 GPUs for 10-minute windows** on demand.
- **Burst admission:** token bucket per-customer, default refill **120k tokens/hour**; cost-weighted tokens (small gen = 10, long-ctx = 150).
- **Prewarm trigger:** 80% predicted token consumption over next 5m OR sustained queue depth >6 requests for 90s; per-model warm workers, expected warm 45–90s.
- **Fallback:** route to compatible quantized variant if prewarm unavailable.

Source: dsid_9b6eee23377b449fbcf40decdef7bad1

<a id="doc-73"></a>
### D73 · GPU warm-pool cross-account handoff runbook

## GPU Warm-Pool Cross-Account Handoff Runbook (2025)

Oncall protocol for cross-account GPU warm-pool handoff when primary tenant capacity is exhausted and burst to a secondary AWS account is required. Covers preflight, handshake sequence between warm-pool-manager instances, IAM role-chain assumptions, time-boxed emergency IaC changes, verification, rollback, observability. Audience: Infra SRE and GPU Fleet oncall.

**2025 changes (read first):**
- Trigger thresholds tightened to reduce tail latency.
- Handshake token TTL default **120s** (was 180s) for replay-risk hardening.
- `warmctl` renamed to `gpuctl` (alias retained in older regions).
- Cross-account role renamed to `redwood/gpu-warm-pool-handoff` (old `redwood/warm-pool-handoff` in a few legacy accounts).
- Router overrides applied via `router-admin` (not direct `/router/configs/apply`) in most regions.

**When to run:** Automatic — capacity-sentry signals BOTH 90th-pct queue time > **2.0s for 3 min** (was 2.5s) AND warm-pool saturation > **95% for 3 min**. Manual — latency incidents, region impairment, or allocation-controller burst request.

**Preflight (5 min):** confirm scope/region/SLO impact; check SLO dashboard — 99th-pct latency target **450ms** token-serving (was 500ms), queue-time SLO 95th-pct < **1.0s** (was 1.2s); verify warm-pool health both accounts (active leases, available GPUs, preheat success rate); rule out control-plane issue (allocation-controller error rate, router-admin push latency).

**Commands** run from oncall bastion with MFA: Prometheus query `capacity_sentry_alert`, `kubectl -n infra get pods -l app=warm-pool-manager`, psql lease table inspection.

Source: dsid_9f2e6aa7f6c14b1db1c6f922a1d4b4d7

<a id="doc-74"></a>
### D74 · Webhook signing rotation & S3 fallback

## Webhook signing: rotation & S3 fallback validation (Acme onboarding)

**Slack #eng-security.** Maya: Acme requires tenant-scoped webhook contracts + rotating signatures. Asks: (1) rotate signing keys without dropping events; (2) validate S3 fallback/manifest signatures for S3-export customers.

**Devon's pattern:** Overlapping keys + key-id header + explicit `schema_version`. Keep old key(s) active during migration window; surface key id in header; sign a canonical payload.
- `signed_payload = timestamp + '.' + body_json_canonicalized` (sorted keys, no whitespace); `Signature = HMAC-SHA256(key, signed_payload)`.
- Headers: `X-RW-Signature: sha256=...`, `X-RW-Signature-KeyId: key-v2`, `X-RW-Timestamp`.
- Verification: constant-time compare; **replay guard: reject if |now − timestamp| > 300s**.

**Samir:** Asymmetric from KMS? **Devon:** Yes — HMAC uses data keys (SSE), but for strict compliance recommend KMS asymmetric signing (signer in KMS/HSM), header `X-RW-Signature-Alg: rsa-v1-sha256`, `X-RW-Signature-KeyId` = KMS key ARN/alias; verify with public key; still include key-id for explicit rotation.

**Tenant-scoped rotation:** map `tenant_id -> signing_key_id` in tenant metadata. Rotate: (1) create new key (KMS CreateKey / generateDataKeyPair); (2) add new key-id alongside old; (3) sign with new, accept old for N days; (4) notify tenant with header example + client changes; (5) revoke old key after window. Keep audit events for sign/rotate.

**Replay/ordering with retries + S3 fallback:** add nonce/idempotency `event_id`; receivers must be idempotent.

Source: dsid_a15d9a802d8142f789611a7fa07f93a3

<a id="doc-75"></a>
### D75 · Cloud Marketplace Private Offering

## Cloud Marketplace Private Offering Sync

Prepping AWS/GCP/Azure marketplace listings for the new Private offering. Key decisions:
- **KMS:** Hosted/Dedicated use Redwood-managed KMS; Private = BYOK (customer-managed). Offer both variants in listings. BYOK requires a key policy permitting the Redwood marketplace role to encrypt/decrypt.
- **Legal:** Marketplace-specific clauses to be drafted; BYOK has different liabilities (warranty language); confirm EU data residency text.
- **SKUs (proposed):** `redwood-inference-hosted`, `redwood-inference-dedicated`, `redwood-inference-private`.
- **Trials:** hosted = 14 days, dedicated = 30 days (limited throughput), private = no free trial (sales-assisted eval).
- **Assets:** Upload to `https://storage.redwood.com/marketplace/branding/` in folder `private-offering/`. Checklist: 1024x1024 PNG (transparent ok), hero 1600x600 JPG, README.md with 150-char short desc + 3 bullet lines.
- **Metering:** AWS = metered per-token usage; GCP/Azure = credit-based SKUs for trial. Jia to prep mapping spreadsheet and SKU-to-entitlement table by Monday.
- **Note:** Azure requires MPN verification and publisher ID.
- Caveat: KMS example policy and Terraform snippets are illustrative examples (AWS principal, S3 VPC endpoint).

Source: dsid_a90941b9ed154024b87d16025a1145f6

<a id="doc-76"></a>
### D76 · Three-Cloud Marketplace Listing

## Three-Cloud Marketplace Listing Intake

Open items: EULA final, hero image + logo release, AMI/GCP image + ARM builds, SKU/pricing rows, trial entitlement rules, publisher IDs, legal notices (KMS, telemetry).

- **Images (Alex):** AWS AMIs + GCP images, x86 + arm64. Naming convention: `redwood-inference-ami-ubuntu22-<region>-<arch>-2026-03`. Cloud-init writes `/etc/marketplace-validation` with validation token. ETA: AWS AMIs EOD Tue, GCP images Wed; image IDs posted to channel.
- **Publisher IDs:** AWS account 123456789012, GCP project `redwood-marketplace-prod`, Azure publisher `redwood-csp-sub` (to be confirmed via infra DM).
- **KMS line (Samir, approved to shorten by Carla):** "Customer-managed keys supported in Dedicated and Private deployments. Hosted API uses Redwood-managed encryption keys by default." Plus retention line: "We retain minimal telemetry; no PII is exported. See privacy addendum."
- **SKUs:** `RedwoodInference.Standard` (hosted API), `RedwoodInference.Dedicated` (reserved capacity). Pricing rows: hourly list, monthly commit tiers, 30-day trial entitlement (token-limited).
- **Open:** Product to confirm quotas (tokens/day, max rps) for trial text; support SLA bullets (response time, severity matrix); incident contact (email + escalation).
- **Ticket:** MP-4832 created for listing intake.

Source: dsid_aa204e8e06314ca085251b3c05d62e60

<a id="doc-77"></a>
### D77 · Permission and Procurement Guidance

## Permission and Procurement Guidance Hub

Company-wide playbook for access/permissions, change management, data handling, procurement & expenses, vendor onboarding, and travel approvals. Primary operational reference for managers, finance, security, engineering.

**Scope:** All full-time employees, contractors, approved third-party vendors interacting with Redwood systems or purchasing on behalf of company. Excludes personal travel not billed to Redwood and personal purchases without reimbursement.

**Ownership/escalation:**
| Area | Primary owner | Secondary | Escalation |
| --- | --- | --- | --- |
| Access & permissions | Identity & Security (security@redwood.com) | Eng SRE | it-ops@redwood.com |
| Change management | Eng Platform | Eng SRE | oncall@redwood.com |
| Data retention/classification | Data Governance (dgovern@redwood.com) | Legal | legal@redwood.com |
| Procurement & vendor onboarding | Finance Procurement | Legal | procurement@redwood.com |
| Travel & expenses | People Ops | Finance | travel@redwood.com |

**Access principles:** least privilege (default read-only); time-bounded grants <= 90 days unless renewed via documented review; separation of duties — critical actions (billing, secret rotation, production deploys) require two approvers from different teams.

**Access procedure:** submit in Access Portal (justification, roles, duration, owner) -> system owner approves within 48 business hours (fallback Eng SRE) -> Identity & Security validates role mapping + entitlement checks -> provisioned and logged with ticket reference. Emergency break-glass access detailed separately.

Source: dsid_aa5f05fc2e1a4a1999f08b5f1d4526e9

<a id="doc-78"></a>
### D78 · GPU Pool P1 Incident

## P1 Incident: GPU Serving Pool us-west-gpu-prod Saturation

Pager: GPU serving pool `us-west-gpu-prod` at 100% node utilization, autoscaler at maxNodes=12. Queue growth ~23 reqs/min, queue length ~1.2k. 503 throttles from router.

- **Autoscaler:** attempted to scale but aborted ("reached max node count"). CA config min=3, max=12.
- **Impact:** both customer-facing and background. Real-time generation API p95 latency 120ms -> 1.2s; customer timeouts (CS pinged). Batch jobs throttled into queue. Priority = P1.
- **Mitigation steps:** (1) manual cap bump to 20 nodes (2) if cloud quota blocks, drain non-critical pools and route traffic to other regions. Kevin patched cluster-autoscaler configmap to `maxNodes: 20` (deploy job id 29812).
- **Pending pods:** some stuck Pending due to node taints + missing tolerations (pods set tolerateOnlyGPU=true by mistake in last rollout); Kevin rolled a deployment patch to add gpu tolerations.
- **Cloud quota caveat:** prior quota alerts for GPU quota in us-west-2; if exhausted, instance creation fails. Jordan (cloud support rotation) can open quota increase (takes ~30-90 mins). Temporary option: move low-priority inference traffic to preemptible pool or other region.

Source: dsid_ab1fa41e78cc4f9391f2a6dad6a25e0a

<a id="doc-79"></a>
### D79 · Cloud Catalog Eligibility QnA

## Cloud Catalog Eligibility QnA (Procurement)

From Naomi Feldman (Head of Partnerships, Redwood Inference) to ProcureLead at CloudRetail, dated Sun 21 Nov 2027 09:12 -0800.

Sent consolidated draft responses plus deliverables: `CR_Listing_Eligibility_Evidence.zip` (4 files), `CR_RFI_AWS_Azure_GCP_Metering_Design.pdf` (18 pages), `CR_Billing_SAML_SSO_Playbook.pdf`, `CR_Key_Management_KMS_Overview.pdf`.

**Clarifications requested:**
1) Is acceptance criteria prescriptive about a single cloud-native metering endpoint, or is a cross-cloud adapter model (normalizes provider events into single ingestion stream) acceptable?
2) Invoice/chargeback timing: monthly cycle aligned to tenant contract anniversary, or calendar-month billing?
3) Explicit data residency requirement per SKU (some marketplace SKUs are region-pinned for compliance)?

**Timeline:** final redlined evidence packet within 2 business days once clarified.

**Reply (ProcureLead, 11:04 -0800):** prefers a single canonical usage feed per SKU, but can accept a normalized adapter if it strictly guarantees identical tokenization semantics and provides per-request hashes for audit. Requested further details.

Source: dsid_adfbb3d33c1e408c8e257aa9f6b1f5b9

<a id="doc-80"></a>
### D80 · Suggestions savings estimate mismatch (SUP-48271)

Beta customer Arkadia Finance (org `arkadia-finance`, project `prod-vpc`) reports Suggestions savings estimates inflated vs billing, via ticket SUP-48271 (status: Investigating). Route `chat-prod`, model `rw-llama-3.1-70b-instruct`, suggestion type "Enable prefix cache": estimated `$1,214/day` (~18%), latency p50 +6ms/p95 +22ms, risk Low, confidence Medium. Customer already has some app-side caching and worries numbers are "made up." Aditya's hypothesis: estimator uses list price per token (hosted API) while Arkadia is on dedicated with committed rate card + blended GPU cost attribution, overstating $. Nadia notes estimator v0 uses `effective_token_price_usd` when available, else catalog price fallback; Arkadia may lack the effective price feed. Logan checking `cost_attribution.v2` aggregates (may lag or be disabled on VPC/dedicated by region). Chloe needs full `suggestion_id` (truncated in screenshot: `opt_sug_01J3R8H9M7Y2KQ4...`); requested "Share suggestion" link. Dylan raises comparing against billing after discounts/credits (UI shows pre-discount estimate).

Source: dsid_ae2e969d0b924ebbb19ab2f5d1b95125

<a id="doc-81"></a>
### D81 · Quickstart Templates launch plan

Linear ticket defining launch plan and internal enablement for DevEx "Quickstart templates" (RAG + agents), production-minded with safe defaults, streaming robustness, cost controls, guardrails, and standardized OTel + Redwood observability. Goals: discoverable/trustworthy for self-serve devs, supportable for enterprise evals, clear go/no-go bar (security, reliability, observability, docs), rapid post-launch iteration, privacy-safe adoption telemetry. Non-goals: not a marketing/press launch (docs-first + light announcement); v1 scope is Python + TypeScript only. Launch scope v1: Python and TypeScript RAG + agent baselines; template CLI (`init`, `doctor`, version stamp at scaffold); observability pack (prebuilt dashboards for RAG latency, tool failure rate, retrieval hit rate, token economics; optional alerts/SLO examples); docs IA section with walkthrough and troubleshooting. Stages: internal beta DONE (DevEx, SRE, Support, SE, friendly customers); public docs + repo TARGET 2025-03-25; then harden/iterate weeks 1–4 with weekly patch releases.

Source: dsid_b1abbf0af864466dabf769efd7489b7d

<a id="doc-82"></a>
### D82 · Compact GPU pool drain deadlock

Eng-platform incident: drain deadlock in compact GPU pools `compact-eu-gpu` (nodes node-gpu-3b/node-gpu-3c in eu-west1). New batch jobs Pending, old pods stuck Terminating; scheduler never assigns replacements and backoffs on gang scheduling (trainer-xyz: requested 2 GPU, available 0). Node taint `dedicated=gpu:NoSchedule` + strict nodeAffinity + gang scheduling `podGroup.minAvailable=3` (currentAvailable=1) created a circular wait: evictor/drain blocked because gang controller won't release until replacements schedule, but fragmentation prevents scheduling. evictor-bot drained node-gpu-3b (autoscaler scale-down), 7 pods targeted, 3 in Terminating after 5m. Mitigations discussed: lower PodGroup.minAvailable for preemptible gang jobs during scale events or allow soft-affinity fallback; switch taint to `PreferNoSchedule` during scale-down then back to `NoSchedule`; reduce descheduler forced-orphan-eviction timeout from 300s to 60s. Priya spinning a canary of descheduler config. Long-term: scheduler tweak for partial backfill when gang can't be placed.

Source: dsid_b1c7ff2f1cd14ae7a344067341866938

<a id="doc-83"></a>
### D83 · OA-PK and adaptive streamed tool-call handshake

GitHub PR adding Origin-Anchored Project Key (OA-PK) and adaptive handshake to stabilize streamed tool-calls and OpenAI-compat mapping. Motivation: streaming toolcalls are sensitive to cross-origin conditions; long-lived browser streams interrupted by conservative intermediaries. Changes: (1) optional header `Origin-Anchored-Project-Key` encoding a project-scoped key bound to request Origin, runtime rejects cross-origin reuse unless signature includes target origin; (2) adaptive streaming handshake — preflight via `Prefetch-Nonce`, on CORS/network failure fall back to signed-session nonce exchange via `X-Rdwd-Signed-Nonce` to resume streaming without exposing long-lived tokens; (3) OpenAI-compat mapping normalizes legacy `Authorization: Bearer` into OA-PK or scoped project tokens with documented heuristics and 90-day deprecation timeline; (4) TS/PY SDK helpers; (5) observability metrics: handshake type (prefetch_success/prefetch_fallback), origin_mismatch_rejects, token_mapping_rates. All checklist items done including docs/upgrade notes. Design doc ENG-2319.

Source: dsid_b219dda09e53473abf3eaf5d6e68f619

<a id="doc-84"></a>
### D84 · Dedicated controlplane ratcheting and rotations

40m sync (2026-07-19) on Dedicated controlplane rotations/ratcheting; attendees Priya, Liam, Mei, Rohit, Ava (+2 SRE observers). Ratcheting experiment (Rohit): 3 waves (+10%, +25%, +50%) over 36h on staging with traffic replay; routing-controller rebalanced, avg route rebind ~18s for +50% wave, tail 112s during node drain; KV-cache warmup caused transient p99 token-latency spike for long-context (>8k) models; ephemeral burst adds ~12% GPU minutes. Conclusion: adopt ratcheting as default fallback for Dedicated with guardrails for KV-cache warmup and auth handshake timeouts. Auth handshake (Mei): ~0.6% of requests in +50% window failed auth with intermittent 401s during concurrent routing table apply; hypothesis LRU eviction + parallel routing updates give inconsistent session index; temporary fix raised auth cache TTL 30s→90s dropping failures to 0.03%; long-term atomic swap of session index pointers, remove coupling between route updates and auth invalidation; open question on memory pressure (Mei to run matrix). Rotation playbook (Priya): handovers currently ad-hoc.

Source: dsid_b3adc31adaf2420fa06b148a4e02d176

<a id="doc-85"></a>
### D85 · Glyph Systems cross-cloud marketplace questionnaire

# Cross-cloud marketplace questionnaire (AWS/Azure/GCP)

**Thread:** Elena Torres (Glyph Systems, Sr. Procurement Manager) ↔ Ben Carter (Redwood Inference, Sr. Account Executive); cc Lauren Bishop, Procurement Team.

**Dates:** Wed 4 Nov 2026 (Elena 09:15 PT, Ben 11:02 PT); internal alignment Thu 5 Nov 2026 08:30 PT.

**Ask (Elena):** Complete marketplace procurement workbook sections for AWS, Azure, GCP:
- Listing eligibility (commercial requirements)
- Technical evidence (tenant isolation, KMS, network controls)
- Billing & invoicing model (metering, PO workflow)
- Third-party compliance attestations (SOC 2, ISO, etc.)

**Timeline:** First pass due **Monday 11/9**. Possible follow-up technical deep dive.

**Attachment:** Glyph_RFP_AWS-Azure-GCP_Sections.pdf (3 pages).

**Ben's plan:**
1. Ben drafts commercial/listing answers + billing mapping per marketplace.
2. Monica populates technical evidence (SOC 2, KMS, tenant isolation, logging).
3. Attach supporting artifacts; flag gating items.

**Caveats:** AWS working draft (RFI_AWS_Responses_Draft.docx) is internal until finalized. Proposed 30-min sync Mon 11/9 10am PT. Internal email body truncated — full action items beyond visible text unknown.

Source: dsid_b6da9e16c159421590c0df22d42dabab

<a id="doc-86"></a>
### D86 · SLI Specification — API Gateway + Smart Routing

# SLI Specification: API Gateway + Smart Routing (Tiered SLO Program)

**Purpose:** Canonical SLI measurement standard for Redwood's customer-facing inference request path across API Gateway and Smart Routing / Control Plane policy evaluation.

**Used for:** Computing tiered SLOs and error budgets for Hosted (shared) and Dedicated (reserved capacity); consistent accounting across regions, endpoints, retries, routing fallback, streaming; avoiding metric/cardinality explosions while preserving debuggability.

**Non-goal:** Does not define SLO targets (see tiered SLO definition page for targets/windows).

**In-scope components:** API Gateway (public edge — auth, validation, rate limiting, forwarding, streaming relay); Routing/Control Plane policy evaluation (tier-aware routing, region/model selection, fallback, capacity-aware shedding); observability pipeline for SLIs.

**In-scope request classes:** Chat/Completions (streaming and non-streaming), Embeddings, Rerank (if on same gateway+routing path, else separate).

**Out of scope:** Customer SDK behavior and client networks (except classifying disconnect causes); Private (VPC/on-prem) SLO enforcement (future extension).

**Identifiers:** request_id (UUID at gateway ingress, stable across hops); attempt (starts at 1, increments on platform retry/fallback); trace_id. Success/failure computed at **request_id** level; attempt-level retained for debugging.

**Tier/deployment labels (set at ingress, propagated):** deployment_mode = hosted | dedicated | private; tier = hosted_shared | dedicated_reserved; tenant_id restricted (not allowed in high-cardinality global metrics).

Source: dsid_b885123ef2c04d508ee071328a4e5aa7

<a id="doc-87"></a>
### D87 · Inter-account GPU Warm-Pool Handoff Protocol

# Inter-account GPU Warm-Pool Handoff Protocol (Oncall Runbook)

**Purpose:** Oncall step-by-step protocol for inter-account GPU warm-pool handoff when primary tenant capacity is exhausted and cross-account burst is needed. Covers preflight, handshake sequence between warm-pool-manager instances, IAM role chain assumptions, Terraform/IaC changes for emergency handoffs, verification, rollback, observability. Audience: infra SRE and GPU fleet owners.

**Triggers:**
- Automatic: capacity-sentry signals sustained 90th-pct queue time > 2.5s and warm-pool saturation for 3 minutes.
- Manual: customer-facing latency incidents, region outage, or allocation controller requests cross-account burst.

**Preflight (~5 min):** Confirm incident scope (tenant, region, SLO impact); check SLO dashboard (99th-pct latency target 500ms token-serving; queue-time SLO 95th-pct < 1.2s); verify warm-pool health in both accounts (active leases, available-gpus, preheat-success-rate).

**Components:** warm-pool-manager (per-account preheat/handshake), burst-orchestrator (global overflow target), capacity-sentry (SLO monitor/alerts), egress-shim (bandwidth-aware stamping for cross-account traffic), lease-daemon (accepts ephemeral leases, streams KV-cache seeds).

**Handshake (high level):** burst-orchestrator picks target account and issues ephemeral handshake token valid 3 minutes; target warm-pool-manager validates token via IAM role chain. (Remainder truncated.)

Source: dsid_b8ab9778e36543159da49dba3ad9c76d

<a id="doc-88"></a>
### D88 · All-hands culture thread (Beanie Bonanza)

# #all-hands (Slack) — Beanie Bonanza

Social/culture thread about an all-hands featuring a beanie hat runway, a llama that photobombed slide 7, and llama limbo.

- Recording uploaded: https://redwood.company/all-hands/2525554321/beanie-runway-llama-limbo.mp4
- Afterparty in #random, theme "beanies & chaos".
- Snack poll: blueberry muffins vs soft pretzels.
- ops-bot note/ticket: **OPS-521** opened — "order 4 low demo-room tables, restock beanie box".
- Logged: add beanie captions to culture-notes; schedule delivery for demo tables.
- Sticker drop scheduled in #swag tomorrow (mini-caption contest: best beanie caption wins sticker pack).
- Idea floated: enamel pin of llama limbo silhouette.
- Replay votes: replay, replay +1, skip.

Source: dsid_b9f3523212c445689dcbc29a27c28d9a

<a id="doc-89"></a>
### D89 · Telemetry header rejected by corporate proxies

# Template adoption telemetry header rejected by corporate proxies (HTTP 400/431)

**Symptom:** RAG+Agent Quickstart template requests fail behind corporate proxy; request never reaches Redwood (no request-id, no gateway logs).

**Cause:** With telemetry tagging enabled, requests include template-origin telemetry headers (e.g., X-Redwood-Template). Northbridge's corporate proxy allowlists headers and returns HTTP 431 (sometimes 400) — "Request rejected: header not allowed" / "Unknown header: X-Redwood-Template". Removing the header(s) makes requests succeed.

**Impact:** Blocks template evaluation behind strict enterprise network controls; customer perceives Redwood as down though failures are upstream of Redwood; limits header-based adoption telemetry in enterprise environments.

**Environment:** Corporate proxy with strict header allowlist (vendor undisclosed); Python quickstart template (internal beta branch per customer); Redwood Hosted API, prod, us-east.

**Investigation notes:** Correlated with internal Slack thread about telemetry headers causing 4xx in some proxies; not a Redwood API failure — compatibility issue with telemetry mechanism. Header approach convenient for downstream filtering but fragile with strict proxy/h... (truncated).

Source: dsid_be8d2802cf3245088a7e7f861f317b31

<a id="doc-90"></a>
### D90 · Dedicated SLO/SLA Alignment

**Dedicated SLO → SLA Alignment (Working Draft)**

- **Status:** Working draft for PM/Legal/CS/SRE review; not final legal language.
- **Owner:** Lauren Bishop (Dedicated PM). Reviewers include Evelyn Hart (CPO), Nikhil Sharma (Hosted PM), Rafael Mendes/Aisha Bello (SRE), Rachel Kim (CS Enterprise), Markus Klein (Solutions Engineering).
- **Goal:** Align Dedicated contract/SLA language with engineering's actual measurements (SLIs/SLOs + error budget policy).
- **Constraints:**
  - SLOs are tiered (Hosted vs Dedicated) with tier-aware ingress tagging; measured across API gateway + routing + serving request path.
  - Internal error budget policy (burn-rate alerting, release gating) is operational control, *not* contractual commitment.
  - Draft uses placeholders/options where PM/SRE still negotiating final numbers.
- **Dedicated definition:** Reserved capacity for a specific customer/environment with capacity-pool isolation and dedicated SLO targets. Two customer-language options offered (simple vs scope-explicit).
- **SLA must cover:** (a) what is measured, (b) exclusions, (c) communication/credit mechanism — without implying coverage of client-side issues or customer misconfiguration.
- **Key pain point:** streaming disconnect accounting (error vs client abort), and retries/fallback classification (violation vs mitigation).
- **Non-goals:** not final legal contract language; not defining Private (future work).

Source: dsid_c15a881cc95d476aacf5d7b0cb1552ee

<a id="doc-91"></a>
### D91 · Service Interruption Telemetry & QoS Signer

**Service Interruption Telemetry (SIT) & QoS Signer Spec**

- **Purpose:** Standardized, low-latency, auditable signal for downstream routing, billing, and customer dashboards to make deterministic fidelity/fallback decisions during partial outages or capacity pressure (GPU exhaustion, regional network blips, overloaded KV caches).
- **Problem:** Current signals are ad-hoc (traces, per-request metrics, expensive cross-service joins) — too slow/inconsistent for fast routing, causing fallback variability and unclear customer explanations.
- **Components:** SIT envelope produced near serving runtime, signed by QoS Signer service; TLS-backed, key-rotatable signing so downstream services validate authenticity without heavy RPCs.
- **Latency target:** 95th percentile < 25ms from event to envelope availability in regional cache.
- **Coverage:** Maps SIT states to deterministic routing/fidelity policies across Hosted, Dedicated, and Private; backward-compatible telemetry for dashboards and billing.
- **Audience:** Runtime engineers, Observability/SRE, SLA/product teams, Customer Success.
- **Non-goals:** does not replace full distributed tracing or long-term audit logs; does not define customer console UI changes (separate doc).

Source: dsid_c4c638c85f2846c89340c593338f4661

<a id="doc-92"></a>
### D92 · Admin Activity Chronicle

**Admin Activity Chronicle & Immutable-Hash Anchoring**

- **Goal:** Residency-aware, tamper-evident chronicle of admin actions, privileged access, and config changes in an append-only evidence store with cryptographic anchoring and automated evidence generation/verification.
- **Background:** Current captures split across ELK logs and ad-hoc DB records; no single tamper-evident export meeting residency + retention constraints — compliance does slow manual exports for subpoenas/auditors.
- **Acceptance criteria:**
  - Ingestion API accepts structured events (actor, target, action, before/after, request_id, region_tag) → returns immutable event_id instantly; idempotent by request_id.
  - Append-only storage with object-lock/GOVERNANCE semantics or equivalent ledger per region.
  - Each blob cryptographically hashed; **daily Merkle roots per region**, anchored to HSM-backed long-lived signing key, optionally to a public blockchain for non-repudiation.
  - Per-region/per-event-type retention rules enforced automatically, with enforcement actions logged.
  - Two verification endpoints: `generate_evidence_package(region, time_range)` (signed manifest + download URL) and `verify_manifest(manifest, signature)` (validates hash chain and residency).
  - Console prototype: "Admin Chronicle" viewer with filters (actor, action, resource, date, region) and export.
  - E2E test simulating config change + admin revoke → verification returns cryptographic proof with matching payloads.

Source: dsid_c58957b61e9a4c61825562b4e424aed7

<a id="doc-93"></a>
### D93 · Cross-Account Burst Orchestrator (CABO)

**Cross-Account Burst Orchestrator (CABO) IaC Shim**

- **Purpose:** Mediates GPU burst requests across Redwood accounts/cloud projects, applying quota and egress policies via a small network proxy fabric so tenants burst into shared warm pools without directly trusting remote accounts.
- **Components:**
  1. CABO Controller (k8s Deployment in provider account) — reconciles TenantRegistration CRDs, issues ephemeral tokens, publishes cluster endpoints, enforces quota, exports accounting to billing.
  2. CABO Network Proxy (mesh/lightweight envoy) — terminates tenant TLS, enforces egress shaping, route-level ACLs, NAT for burst traffic.
  3. Terraform IaC Module — declarative single-module install and tenant registration.
- **Design principles:** Minimal trust via short-lived signed tokens (STS + JWT) and ephemeral TLS certs; no long-lived cross-account credentials on tenant instances; default-deny ingress; auditable and immediately revocable tenant tokens.
- **Goals:** Fast, safe GPU bursting; small host-side blast radius; per-tenant credit accounting and routing SLOs; blends with existing Terraform/CI gates.
- **Non-goals:** Not a full scheduler replacement (assumes local allocation endpoints on both clusters); does not replace trust boundaries for private customer VPCs (use dedicated capacity for strict compliance).

Source: dsid_c6ec4aba298f4d1dbabd55a35249dfb0

<a id="doc-94"></a>
### D94 · Incident Postmortem Follow-up Process

**Incident Postmortem Follow-up Process (Slack #incidents)**

- **Problem:** ~8 open action items with no clear owner after 1 week.
- **Roles:** Separate *IC* (short-term coordinator), *Remediation Owner* (long-term executor), and *Review Owner* (approves closure).
- **Timeline:** T0 = declare; T+24h = assign remediation owner + summary; T+72h = plan + ETAs; T+7d = progress check; T+21d = verification; T+30d = closure & pattern review.
- **Comms cadence:** every 6h while critical → daily until T+72h → weekly in-thread until closure. Customer-facing blurb within 72h if impacted; cc comms/legal for regulated customers.
- **Automation (Ops-bot):** auto-creates cards, nudges at T+24h/T+72h/T+7d/T+21d/T+30d; items without ETA 48h after assignment flagged `NEEDS_ATTENTION`. "Remediations Board" created with swimlanes by owner and a STALE lane (no update in 10d).
- **Closure criteria:** remediation owner confirms fix deployed, attaches smoke-test link/runbook steps, postmortem doc updated, Review Owner signs off.
- **Recurring incidents:** at T+30d Research runs a 30m pattern review; if matches >2 prior incidents, open a pattern ticket.
- **IC rota:** 2-week rotation among on-call leads; OOO auto-fallback to on-call manager; 1-paragraph handoff required.
- **Next steps:** Sasha drafts one-pager runbook and runs 30-day pilot. Volunteers: Ravi (week 1), Lena (closure checklist, week 2), Tom (pilot triage).

Source: dsid_c789afdbc7064c99a9a5dc4aeb2079fa

<a id="doc-95"></a>
### D95 · Admin Change-Log Escrow

## Sealed Admin Change-Log Escrow for Residency-Aware Retention

Implement a tamper-evident admin audit escrow capturing admin actions, access events, and config changes with residency-aware retention.

**Decisions / design:**
- Escrowed artifacts stored in immutable (WORM) store, anchored with cryptographic timestamp/HSM signature; usable for automated compliance reporting and legal hold exports.
- Prefer append-only segmented bundles (daily shards) over per-event immediate WORM writes to reduce small-object churn and S3 lifecycle cost, still enabling immutability via object-level WORM and server-side locks.
- Each bundle is a compressed newline-delimited JSON (ndjson) file with canonicalized audit events plus a manifest (schema version, event count, residency labels, checksum).
- Anchoring: Merkle tree over canonicalized events; Merkle root computed at bundle closure and sent to signing service using HSM-backed key to produce timestamp signature; signatures stored alongside sealed bundles and verifiable offline.

**Acceptance criteria:**
- All admin actions (role changes, policy edits, permission grants/revokes), privileged API calls, and config updates emitted to new audit stream with structured fields (actor, action_type, target, before, after, request_id, region, timestamp, tenant_id).
- Records sharded by region/tenant residency labels and written to WORM-backed path with server-side immutability enforced for configured retention windows.
- Retention policies per-region and per-tenant; prevents early deletion unless approved legal hold/escrow release procedure followed.
- Automated evidence export job produces verifiable bundle (records + Merkle proof + HSM signature) for time range and tenancy, plus human-readable report summarizing scope, residency, retention status.
- Rollout: canary in staging + two customer tenants in production; monitoring for write latency, escrow write error rate <0.1%, verification latency <30s for anchor operations.
- Security review signoff; integration tests for tamper detection (modified object, missing anchor) present and passing.

Source: dsid_c8279e9fca7a43549c0cc3cad88e3ddd

<a id="doc-96"></a>
### D96 · Office Muffin Debate

## Office Muffin Debate (general)

Casual Slack thread about whether a muffin found in the kitchen fridge is communal or evidence in a snack crime. Consensus: muffin is communal and was claimed. Nina won the best one-liner contest ("My desk plant is the most reliable coworker. it never joins meetings"). A blue stapler remains missing; Omar offered to bring decoy staplers. No project decisions; purely social.

Source: dsid_ca20e898590644308de724b469c696d6

<a id="doc-97"></a>
### D97 · eu-west-3 Provisioning Incident

## eu-west-3 Provisioning & Firewall Incident (2026-03-22)

**Symptoms (09:12Z):** Firewall deny logs spike in eu-west-3; GPU nodes stuck in 'decrypting keystore' (kms:Decrypt access denied, e.g. node-id eu-w3-pt-44); warm-pool 0/12, autoscaler spinning. Audit shipper pod blocked by firewall (TCP 10.12.0.45:443 -> 52.14.99.2:9200).

**Root cause analysis:** Two coinciding changes:
- KMS ACL policy restricting cross-account decrypt for ephemeral keys (merged by Sophia day before) — blocks node bootstrap decrypt.
- Firewall team rolled tighter egress default-deny in eu-west-3 at 08:50; SIEM allowlist didn't bind to new subnet tags.

**Mitigation:** Short-lived egress allow for `siem-keystore-export` from subnets `eu-w3-warm-*`, TTL 20m; change-id `chg-20260322-0815` applied. Result: 6/12 warmpool nodes passed keystore decrypt; decrypt errors dropping; ~5% failed join rate (bootstrap race). Non-critical deploys to eu-west-3 held 30m.

**Impact:** Cost estimate +18% token cost if warmpool 0 for >30m (burst fallback to hosted GPUs in other regions, cross-region traffic). Priority P1 for capacity and audit completeness. KMS policy relax to be reverted only after new IAM role bindings confirmed.

Source: dsid_cde2f14242bd4f049591b5b6cf074b66

<a id="doc-98"></a>
### D98 · redis-gpu Rollback Failure

## redis-gpu Helm Rollback Failure (prod-eu)

**Symptom:** Rolling upgrade of chart 'redis-gpu' hit bad state in prod-eu; helm (v3.9.1 via release pipeline) returned non-zero and rollback hung. Release redis-gpu.prod-eu. Pre-upgrade job created ok, then stuck creating a job in namespace 'model-serving' which is Terminating.

**Diagnosis:**
- Namespace model-serving is PendingDelete; ResourceQuota controller blocking namespace GC (quota ttl-controller-policy=30m reached).
- ResourceQuota 'compute-quota' shows used>hard due to earlier GPU pod burst; new job couldn't schedule.
- Stuck PVC has finalizer `kubernetes.io/pvc-protection`; namespace spec.finalizers shows ["kubernetes"]. Pods pre-upgrade-job-abc123 and gpu-worker-0 Terminating.
- Rollback waited on hook delete; namespace GC blocked so rollback couldn't recreate resources → pipeline timeout, release left FAILED.
- Chart is multi-namespace; rollback logic namespace-scoped; ArgoCD/Flux see drift and refuse sync until namespace healthy.

**Root cause:** Recent terraform change `namespace_policy->enable_quota_ttl = true` (PR #4823) applied 2h before incident; quota TTL removed orphaned quota objects leaving namespace GC stuck on PVC finalizers.

**Plan:** Mitigation: remove pvc-protection finalizer on orphan PVCs (kubectl patch), let namespace finish terminating, rerun rollback or force-uninstall. Requires ticket and approvals for audit trail; investigate why quota controller set TTL.

Source: dsid_ce5bdf0520a3445dbc637ca664e68223

<a id="doc-99"></a>
### D99 · Quickstart Templates TTFS

## Quickstart Templates v1 — TTFS Definition

Goal: lock a definition of "time-to-first-success" (TTFS) for Quickstart Templates v1 for the launch KPI dashboard; must be reliably measurable from telemetry.

**Candidate A (under consideration):** TTFS = time from first template init → first successful LLM response (HTTP 200) with template tag.

**Key discussion:**
- DevEx view (Monica): success = user sees something work locally (scaffold, set env vars, run, get response). Aligning TTFS with "deploy to prod" would miss most PLG users.
- Docs framing: "get to first working request" is first milestone; "deploy + observe" is next step.
- User interviews (Wei): users say "if I can ask one question and it returns an answer, I'm unblocked" — don't think in traces/metrics until later.
- Support (Priya): TTFS should reflect point where user would *not* file a ticket — closer to "first request works" than "template cloned".

**Instrumentation:** Server-side signal most robust (CLI client events can be lost to ad blockers/offline/corporate restrictions). Tag template code path regardless of CLI (e.g. `X-Redwood-Template: rag-agent@<version>`); header may hit proxy issues, fallback to SDK app_name field or gateway whitelist PR. GitHub template users may be undercounted without instrumentation. Stretch metric and full event list still to be finalized.

Source: dsid_ceccc7d34b2d4fc89f8782283336baba

<a id="doc-100"></a>
### D100 · Optimize Suggestions Beta

Arkadia Finance beta check-in (Feb 20, 2026, 43 min, 4:00 PM ET). Attendees from Redwood Inference (Miguel Santos, Aditya Rao, Kenji Nakamura) and Arkadia Finance (Priya Desai, Evan Cho, Marta Klein, Samir Qureshi).

Arkadia is excited about the Suggestions view but found confusion around: what "Risk" means, why some high-savings items are Medium/High risk, and how estimated savings reconcile with billing. Requested filters: project, route, model version, region, time window, plus export/share internally.

Redwood clarified: beta scope is batching/caching only; savings are estimates not guarantees; risk = performance/reliability/quality impact (not security/compliance). No environment (prod/staging) filter in current beta UI. "Insufficient telemetry" can appear despite high traffic.

Safe rollout: canary on a single route is allowed to validate savings without global config change; Arkadia to share latency SLOs, top routes, and "no touch" incident-sensitive routes.

Action items: Miguel — docs + "Risk levels explained" one-pager + validation workflow (by 2026-02-21). Aditya — investigate "estimate doesn't match billing" example, reply with findings/mitigations (by 2026-02-25). Kenji — capture/prioritize UI filter & export requests, propose filter set (by 2026-02-24). Samir — share top routes, latency SLOs, no-touch routes (by 2026-02-23).

Source: dsid_d2345d37e00645a09763771d5374ec30

<a id="doc-101"></a>
### D101 · Autoscale Burst Capacity UI

Slack thread on autoscale control row redesign. Problem: users miss that "Capacity max" may be a burst-only value; need copy/affordance distinguishing guaranteed vs ephemeral capacity.

Proposals:
- cole: two stacked lines — "Guaranteed: 2 GPUs" / "Max (with burst): 6 GPUs"; "Burst" slightly muted with tooltip.
- viv: subtle dashed outline behind max number; keyboard-focusable tooltip with same info; narrow screens collapse to "2 guaranteed • 6 max (burst)" expanding on tap; large touch targets.
- harry: dashed backgrounds may look noisy in dense lists; alternative is a tiny "burst" chip next to max number (secondary color), expanding to popover with context + cost delta. Chip toggles popover via Enter/Space; focus moves into popover, returns to chip on close; avoid focus trapping.
- mei: accessibility — don't rely on color/dashes alone; chip needs explicit text label and aria-describedby to popover; example aria-label "Burst available: adds up to 4 GPUs; press Enter for details"; include "How burst works" policy link with rel=noopener noreferrer.
- rina: replace "max" with "Max (may burst)"; microcopy "Guaranteed = always available. Max = peak capacity if spare GPUs exist."
- cole: popover one-liner on cost — "Using burst may increase hourly cost by ~20% depending on activity"; show estimated delta on hover.

Source: dsid_d616d1fdb22a4e5b89a4569894adf60f

<a id="doc-102"></a>
### D102 · Entitlement & Procurement Playbook

Confluence: "Rights to Resources: Company-wide Entitlement & Procurement Playbook" — centralizes Redwood Inference standards for entitlement, change, procurement, data stewardship, vendor onboarding, travel approvals, templates, threshold tables, request payloads, and contract/SLA clauses.

Scope: all employees, contractors, approved third-party vendors; corporate systems (SSO, cloud accounts), cloud/hardware procurement, expenses, vendor onboarding/offboarding, change control for customer-impacting services.

Owners: Policy — People Ops, Aisha Patel. Procurement & finance — Finance & Legal, Megan O'Hara. Security/data — Security & Compliance, Ravi Srinivasan. Vendor risk — Vendor Management, Liam Chen. Escalation: #ops-escalation; page on-call SRE if SLA-critical.

Access lifecycle: least privilege; role-based default with ephemeral time-bound elevation for sensitive duties; privileged access needs manager + (when required) security reviewer approval; quarterly attestation for high-sensitivity roles. Process: request (Access Portal + ServiceNow ticket with justification/duration/scope) → manager approval within 48h → security review for production compute, KMS keys, customer PII stores, cross-region peering → provisioning via Terraform/Identity Orchestration with audit log (ticket ID + approver) → quarterly recertification; unattested access auto-disabled after 14 days.

Source: dsid_d6236d3b3d314545a39a6cb8503e8a2e

<a id="doc-103"></a>
### D103 · SLO to SLA Mapping

Confluence: "Tiered SLO → SLA Mapping (Hosted API vs Dedicated)". Aligns customer-facing SLA language with engineered SLIs/SLOs for Hosted API (Shared) and Dedicated (Reserved Capacity). Audience: Product, Legal, Sales/SE, Customer Success, SRE. Goal: SLA measurable/auditable from Redwood telemetry, contractually precise (inclusions/exclusions); internal SLOs remain stricter than SLA credit commitment. Canonical SLI formulas owned by SRE.

In scope: Chat/Completions, Embeddings, Rerank, Streaming responses; all GA regions per contract/Console entitlement; measurement boundary = Redwood edge/API gateway ingress → final response (incl. routing/model serving).

Out of scope for SLA credits: Private (VPC/on-prem) deployments (may be added via later addendum); model quality (hallucinations, accuracy, safety); customer application correctness and client-side streaming handling.

Definitions:
- Calendar Month: 00:00:00 UTC first day → 23:59:59 UTC last day.
- Eligible Request: authenticated/authorized, not syntactically invalid (not 4xx malformed), not rate-limited by customer quota (429 from customer config), targets GA model/endpoint per contract (excludes Beta/Preview unless included).
- Successful Request: Eligible Request not resulting in Redwood-attributable internal server error; non-streaming = 2xx; streaming = stream successfully established without Redwood-attributable termination.

Source: dsid_d9d0ca701cc54d58adae135f69cc83d7

<a id="doc-104"></a>
### D104 · Marketplace SSO & KMS Onboarding

Google Drive draft: "Marketplace Enterprise Onboarding: SSO & KMS Readiness Checklist". Purpose: intake-to-listing checklist + microcopy prototype for enterprise marketplace listings requiring SSO (SAML/OIDC) and customer-managed KMS; reduce GTM/SE/Security/Legal back-and-forth; A/B test copy variants for enterprise conversion; surface hard blockers early (legal, networking, billing).

Audience: GTM/Marketplace ops, SE onboarding, Security & Compliance (KMS/SAML), Legal/Procurement.

"Ready to publish" gates: Technical — SSO metadata exchange validated in staging (SE sign-off). Security — KMS key policy + envelope encryption approved by Security. Legal — marketplace contract clause drafted + procurement FAQ. Copy — listing microcopy variants finalized for SKU, trial offer, entitlements. Support — playbook for first 3 enterprise onboardings (runbook + checklist).

Intake checklist (SE before GTM kickoff): customer profile (size/region/compliance: HIPAA, SOC2, FedRAMP); delivery (Hosted/Dedicated/Private); SSO type (SAML 2.0 vs OIDC, SP- vs IdP-initiated, metadata availability); KMS preference (Redwood-managed vs AWS KMS/Azure Key Vault/GCP KMS/HSM); network constraints (VPN, Direct Connect, PrivateLink); SLA/uptime + burst needs; billing (marketplace metered vs invoiced commitment); legal flags (data residency, subprocessing, export controls).

Technical readiness: staging SSO tenant validated with test IdP (with screenshots); attribute mapping (email, name, groups, role) + role-to-entitlement documented; SCIM needed? endpoint contract and rate limits; KMS key rotation policy and ARN/ID exchange documented; envelope encryption verified in staging with encryption/decryption logs; HSM or BYOK.

Source: dsid_dbd8bbb8feea4ee49510d515afa38d4a

<a id="doc-105"></a>
### D105 · Audit Harvest Checkpoint & Proofchain

# Audit Harvest Checkpoint & Proofchain Collector Spec

**Purpose:** Lightweight, tamper-evident checkpointing/proofchain for audit harvest collectors and SIEM export pipeline — makes evidence automation auditable end-to-end with minimal collector changes.

**Scope:** Automated audit/telemetry collectors feeding security SIEM or evidence lake (hosted or private). Covers near-real-time harvesters and periodic bulk exporters (backfills). Does *not* replace forensic chain-of-custody for physical evidence.

**Design principles:** Tamper-evident (not tamper-proof) low-latency cryptographic checkpoints; incremental/backward-compatible emission alongside current payloads; minimal operator friction via KMS/HSM automated key management and short-lived signing tokens; integrates with RBAC v2 so signing and read/verify are authorization-checked.

**Flow:** (1) harvest batch → (2) compute batch manifest (event IDs, counts, byte-size, first/last timestamps) → (3) emit payload to evidence-store/S3-like bucket or SIEM plus checkpoint record to checkpoint ledger → (4) checkpoint signed with collector key; ledger returns ack with sequence id and proof-hash → (5) verifier fetches chain, checks signatures + hash linkage for gaps/tampering.

**Checkpoint payload fields:** checkpoint_id (uuidv4), collector_id, sequence (monotonic per collector), window_start/window_end (ISO8601), event_count, payload_hash (SHA256 hex; if chunked, hash of concatenated chunk hashes in order), prev_checkpoint [truncated in source].

**Caveat:** Source body is truncated mid-field; full spec details beyond payload_hash/prev_checkpoint not available.

Source: dsid_dc3685ae479a4fe2bb36258301f98abc

<a id="doc-106"></a>
### D106 · 2026 Design Token Refresh

# Chroma-preserve palettes, variable type scale, density-aware spacing, layered soft elevation

**Goal:** Modernize token set for the 2026 component refresh — chroma-preserving color stops, variable (fluid) type scale, density-aware spacing/radius, layered soft elevation optimized for data-dense tables and charts.

**Scope:** Palette recipe preserving perceived chroma across lightness (light/dark themes, interactive states); 5 perceptual color stop tiers (neutral, low-accent, accent, critical, success) with accessible contrast targets; variable clamp-based type scale with aliases (ui/surface/content/caption) across breakpoints; density-aware spacing/radius tokens (default, compact, dense) with rules for table rows, cell padding, chart gutters; replace single-drop shadow with layered soft elevation (surface, card, modal) scaling by density/theme; migration guidance and old→new compatibility map for button, input, table, datagrid, chart axes, toasts.

**Out of scope:** Full brand-campaign chart color palette overhaul (separate PRD); per-component visual QA per browser/device (follow-up tests).

**Acceptance criteria:** Token spec in design drive doc with examples and contrast checks; Figma library updated with named token styles and density variants; engineering token JSON schema tokens-2026.03 and migration map as GitHub PR to tokens repo; Table and Button implemented on staging branch validated by visual diffs and performance checks; rollout runbook with feature-flag gating and fallbacks to previous tokens for hotfixes.

**Comments:** 2026-02-10 — Aisha K: initial scoping; agreed to prioritize palette recipe avoiding hue shifts on dark theme; linked chroma-recipe proof-of-concept (Drive). 2026-02-16 — Marcus Liu (Eng reviewer): engineering constraint raised — web runtime cannot compute expensi[ve…] (truncated).

Source: dsid_dcbcf65a3d80490c88f153b4d6b4d275

<a id="doc-107"></a>
### D107 · Unlabelled Plant Package 859302

# Unlabelled Plant Package & Courier Labeling

**Incident:** Samira reported a courier dropped an unlabelled potted succulent at the lobby desk ~5:20pm; no sender label, visitor did not grab a badge. No delivery slip or sticker on pot; box marked "fragile" with no team name.

**Handling:** Front Desk Bot logged package ID **859302** (unlabelled plant), stored in **locker 9**; claim with "package ID 859302" at desk. Front desk bagged it and moved it to the back area. Not sales (Evan checked vendor Slack DMs); not marketing (Lena asked, they replied no). Design studio speculated but unconfirmed.

**Decisions:** Samira proposed (1) order **50** courier stickers reading "TEAM: ______" plus sticky pad, (2) add locker signage "If unlabelled, log package + set aside for 24h", (3) add one-line visitor check-in bot reminder. Poll: Jorge, Maya, Evan, Lena all voted :white_check_mark: yes. Frontdesk Bot scheduled reminder to affix team label and collect guest badge at check-in.

**Caveat:** Plant remains in locker 9 until tomorrow **5pm** unless claimed; owner unknown — DM Samira if identified.

Source: dsid_e06d7ab6fcce4891beb00ad60f6e9f6f

<a id="doc-108"></a>
### D108 · Hosted API Overload SLO Policy

# Hosted API SLO: Overload Exceptions and Error Budget Policy

**Purpose:** Defines how overload-induced failures are categorized for Hosted API SLO measurement, error-budget impact, and internal/external communication. Applies to Hosted API (multi-tenant) request path incl. gateway admission control, Smart Routing fallback, serving runtime backpressure. Aligns SRE, Product, Support, Engineering.

**Policy:** Overload errors are user-visible failures and **count against the Hosted API availability SLO for paid Hosted tiers**. They are classified separately from generic 5xx to improve reporting and to prefer controlled degradation over timeouts. An internal "overload share" guardrail prevents normalizing load shedding as steady-state. Customer-configured rate limits/quota enforcement are treated differently from platform overload.

**Distinction:** Rate limit/quota enforcement (customer- or plan-based, exceeded documented RPM/TPM/concurrency/credits/quota) is contracted behavior, not a platform incident. Platform overload (capacity/dependency saturation: queue depth, token/sec saturation, memory pressure, regional capacity, downstream brownout) is a platform-side reliability event. Both may return HTTP 429 but must be distinguishable via stable error codes (ADR-014).

**Explicit overload requirement:** Responses must include stable overload error code, `x-redwood-request-id` correlation ID, and retry guidance (e.g. `Retry-After` when safe). Missing these → classified as "generic failure" for incident reporting until corrected.

**SLO:** Hosted API Request Success Rate — **99.9% monthly availability** (rolling 30 days) for paid Hosted tiers, measured at API gateway. In-scope endpoints: /v1/chat/completions, /v1/completions, /v1/embeddings, /v1/rerank. In-scope: all public Hosted regions (reported per-region; source truncated).

Source: dsid_e31d964a022d4e628d5de9eb850777a3

<a id="doc-109"></a>
### D109 · Plant Rap Battle

# Plant Rap Battle (general channel)

**Event:** Maya C ran a morning mini plant rap battle — two-line raps about desk plants; winner gets a "mystery sticker." Entries from Drew (succulent rap), Samir (fern rap), Kai (cactus rap). Samir and Drew neck-and-neck per Maya.

**Logistics:** OpsBot noted sticker supply in kitchen drawer labeled 'swag'; low stock: **12**.

**Outcome:** Maya closed with consolation prize — everyone who posted gets a digital sticker in #sticker-bucket. Proposal raised for a monthly 'plant rap' Slack thread; Kai voted yes. Kudos: Samir saved the build yesterday; Kai fixed the plant lamp plug. Maya said keep 'em coming tomorrow.

Source: dsid_e56d8d932da04590b336dbc60ad25f41

<a id="doc-110"></a>
### D110 · Model artifact provenance and signing standard

**Model artifact provenance & signing standard.** Defines Redwood's standard for provenance, layout, and cryptographic signing/verification of model artifacts across hosted, dedicated, and private runtimes, to ensure reproducibility, tamper detection, and audit-friendly chain of custody.

- **Scope:** model binaries/weights + quantized variants (.pt, .onnx, .gguf, .pth.q4f), tokenizer/vocab files, pre/post-processing glue code, manifests, provenance metadata, optional build artifacts. Out of scope: training data licensing / raw dataset storage (see security-and-compliance/data-management).
- **Requirements:** every model version has a single machine-readable `manifest.json` (UTF-8 JSON, ≤64KB) adjacent to artifacts (S3 prefix or OCI image label). Blob checksums must be SHA-256 hex; manifest lists checksum per artifact file plus algorithm.
- **Signing:** manifest signed with RSA-PSS or ECDSA key; signature metadata in COSE compact (or JWS compact for registries). Keys in KMS (hosted: Redwood KMS; private: customer KMS/HSM allowed). Manifest MUST include signing key fingerprint.
- **Caveat:** page body truncated mid-sentence; further details (key fingerprint handling, verification steps) not captured.

Source: dsid_e7359c8e34fb486c9ee7ea4d69f68ded

<a id="doc-111"></a>
### D111 · Geo dual-operational handoff for persistent streams

**Geo dual-operational handoff for persistent streams & API continuity.** Objective: geo-aware active-active handoff for long-lived/streaming connections and in-flight requests so hosted API traffic shifts across regions with minimal disruption, no customer-side stateful session logic. Covers control-plane changes, gateway behavior, connection token scheme, KV cache migration hints, SLOs, circuit breakers, load shedding, staged rollout.

- **Motivation:** streaming (SSE, gRPC, WebSockets) and sessionful chat expect continuity during regional maintenance/partial outages; current stateless edge gateways drop long-lived connections on failover, causing UX disruption and retry storms.
- **SLO targets:** 5xx < 0.05% steady-state; P95 ≤ 150ms, P99 ≤ 400ms non-streaming under normal load; ≤0.1% streams dropped during weighted region shift, <0.5% during full failover; reattach < 6s for supported clients; priority calls (auth, billing, control-plane) ≤1% error budget when shedding.
- **Design:** on stream establishment gateway issues short-lived cryptographic reattach token (RAT) signed by region control plane, encoding connection id, originating shard, model variant, KV-cache-hash, expiry; cross-region reattach only during controlled handoffs (requires key-rotation map). Primary routing remains hash-based (x-redwood-session-hash); gateways emit sticky-hint header. Controller flips region routing policy on handoff.
- **Caveat:** body truncated mid-sentence; circuit-breaker thresholds and rollout plan details not fully captured.

Source: dsid_ece98793b38b4f4eb55d171ed601a836

<a id="doc-112"></a>
### D112 · Mini-dashboard widgets accessibility audit

**Mini-dashboard widgets: keyboard-first flow, RTL mirroring, adaptive contrast audit.** Audit/prototype updates for compact dashboard widgets in Cost Explorer and Rollouts pages; goal keyboard-first navigation, correct RTL mirroring for collapsed widgets, adaptive color token validation across contrast themes and locale number formats.

- **Acceptance:** all mini-widgets keyboard reachable (Tab to card, arrows navigate controls, Enter/Space activate); screen-reader concise role/name/state with live regions for state changes; RTL mirror layout + focus order without extra flags; contrast tokens meet WCAG 2.1 AA (normal text) and 3:1 (graphics); locale-aware number/currency formatting without clipping; handoff doc with interaction diagrams, aria attributes, test steps; sign-off from Accessibility lead and Localization PM.
- **Review feedback:** 2026-03-01 Mateo Ruiz (Localization) — currency placement correct but compact + long currency name needs truncation rules. 2026-03-04 Priya Nambiar (Accessibility) — arrow nav good; add roving tabindex on widget toolbar. 2026-03-07 Elena Park (UX Research) — shorten live-region microcopy. 2026-03-10 Ravi Shah (Engineering) — CSS token mapping feasible but needs fallback token for legacy themes; wants explicit token names.
- **Decision:** 2026-03-11 PM Leah Martinez — prioritize RTL focus drift fix for rollout 2026.03; postpone low-impact color token cosmetic adjustments to next cycle.

Source: dsid_f02a338c2dd546b3b025b5d5d429ad4e

<a id="doc-113"></a>
### D113 · Eval-run accordion redesign

**Design sync: accordion approach for eval runs.** Sol proposes accordion instead of full cards to reduce vertical noise with 200+ tests. Asks: keyboard focus model, SR semantics, approval provenance display.

- **Accessibility:** Tara — each test row a `<button aria-expanded>` toggling nested region with role=region + aria-labelledby to the button (linear reading order). Confirmation sheet must trap focus, Esc to dismiss, aria-describedby summary: "Approving will mark items as reviewed; this action is auditable." Keyboard: Up/Down between headers, Right expand, Left collapse, Home/End jump (WAI-ARIA).
- **UI:** Ben — add compact dense row variant for power users toggled via header view switch; default accessible-expanded. Modal for 200 items should show condensed provenance with inline expand + lazy-load; aria-live polite region for status ("Loaded 20 of 120 provenance entries"). Xiang — avoid color-only badges; add two-letter status label (OK/FL) + numeric score. Minimal server shape {id, approvers[], notes[]} with pagination.
- **Copy:** Rachael — single-row CTA "Approve", bulk "Approve selected"; confirmation sheet lists "Selected items (n)" with provenance (original author, last-run-id, prior approver comments).
- **Deploy:** builds/ui-components/accordion-v2 deployed to staging 2024-11-02T09:12:00Z.

Source: dsid_f06695a96e1148999e97d5e5e99ca18c

<a id="doc-114"></a>
### D114 · Tiered SLOs v1 scope and failure accounting

**Tiered SLOs kickoff (eng-sre).** Aligning v1 endpoint scope and failure-mode definitions so Aisha/Allison can write SLI spec and instrumentation.

- **v1 endpoint scope (proposed):** `POST /v1/chat/completions` and `POST /v1/completions` (non-stream + stream), `POST /v1/embeddings`. Everything else (rerank, files) later. Streaming must be explicit (disconnect issues). Dedicated POV: region breakdown (us-east, us-west, eu-west minimum).
- **SLIs:** availability/success rate, latency (p50/p95/p99), streaming reliability. Exclusions: invalid requests, rate limiting, client aborts.
- **Failure accounting (draft):** counts against success SLI — any 5xx from gateway; upstream error mapped to 5xx (model server error, routing policy eval error, timeout); gateway timeout (504)/deadline exceeded; stream disconnect without completed response.
- **Instrumentation:** Amara tags by route group (chat_completions, completions, embeddings) and stream=true/false; separate gateway 4xx vs upstream 5xx. Fallbacks: Mina/Miles suggest customer-observed result defines SLO success, fallback rate tracked as secondary indicator initially (not in error budget). Thomas: use base SLI dims (tier, region, endpoint, stream, status_class); avoid high-cardinality labels (customer_id, prompt_hash).
- **Caveat:** body truncated mid-sentence on failure accounting list.

Source: dsid_f165a6134fda49648dae88edaaebfdbd

<a id="doc-115"></a>
### D115 · Quickstart Templates telemetry

Monica Patel (DevEx) proposes template adoption telemetry (Quickstart Templates v1) for Hosted API product review, Feb 25 2025. Goals: activation funnel + retention (time-to-first-success, ongoing usage, support deflection) kept privacy-safe and low-cardinality. Approach: client-side opt-in headers for templates only (X-Redwood-Template: rag-agent, X-Redwood-Template-Version: 0.1.0, optional X-Redwood-Template-Run-Id UUID); gateway whitelists/normalizes known template names and emits events template_request (counts, latency, model, status), template_first_success (first 200 within 30 min of init), template_error_category (auth/quota/network/tool/retrieval). Guardrails: no user identifiers, no prompts/tool args/retrieved content, random run ID not tied to account, value validation. Open questions for Hosted API sign-off: header names/gateway conflicts, whether Run ID stays in v1, corp proxy constraints. Attachments: template-telemetry-tagging-plan-v1.pdf, quickstart-templates-launch-metrics-v0.3.xlsx. Thread continues with Nikhil reply at 10:01 (body truncated).

Source: dsid_f50ec1373f7c415e8d8812d1f9bd937c

<a id="doc-116"></a>
### D116 · Tiered SLO to SLA mapping

Linear ticket to finalize customer-facing SLA language and internal SLO→SLA mapping (Hosted vs Dedicated), part of Tiered SLO + Error Budget program. Scope: Hosted (shared) baseline wording; Dedicated (enterprise) primary focus; mapping doc tying SLIs/SLO windows (rolling 28d or calendar month) to contractual measurement window, credit math, and exclusions; CS/Solutions enablement. Out of scope: Private/on-prem SLAs (future), changing SLO targets (owned by PM-812). References: Confluence tiered-slo-to-sla-mapping, tiered-slo-definitions, error-budget-policy-and-enforcement; customer questions SUP-28412, SUP-28501. Key decisions: availability SLA as Successful Requests / Total Valid Requests, where Valid excludes invalid auth, malformed payloads, customer-side aborts, rate-limited; latency commitments for Dedicated — avoid model-specific commitments unless model/version frozen and load isolated; contract latency SLO applies to 'Supported Models' on Dedicated.

Source: dsid_f66351ceefa8433ab609cec9f9271b15

<a id="doc-117"></a>
### D117 · Console Optimization Suggestions docs

GitHub PR draft for customer-facing docs on Console > Optimize > Suggestions (beta): batching + caching recommendations only (no quantization UI, no contractual savings promises). Covers: list view metrics ($/day, %, p50/p95 latency deltas), Low/Medium/High risk labels; estimate inputs from aggregated telemetry (request rate, token counts, cache metrics, sequence length distribution) and model pricing; recomputation cadence with 'stale as of' caveats; risk means performance/reliability/quality, not security; beta limitations (estimates can be wrong, conservative confidence bands, no auto-apply, telemetry-readiness dependent); safe apply via deep links to batching/caching config, canary rollout, SLO monitoring, rollback criteria; troubleshooting for empty states, billing mismatch, permissions. Links: ENG-19358, ENG-19419, PM-842, PM-873, SUP-48271, SUP-48315. Release notes add doc page, disclaimer language, rollout guidance, troubleshooting.

Source: dsid_f8cdae8eb8604e7e9fd527a21a985897

<a id="doc-118"></a>
### D118 · Quickstart Templates public launch readiness

Alex Martinez rolls up internal beta (last 10 days) for Quickstart Templates and a fix/defer list for public launch, Mar 10 2025. Value is clear (working RAG app with traces < 20 mins) but first-run friction and aggressive defaults threaten self-serve quotas; biggest launch risk is support load from 4 repeating issues. P0 before launch: (1) telemetry tag header blocked by corporate proxies/strict gateways (SUP-29458) — make template-origin telemetry opt-in, default OFF, document enabling; (2) quick 429s with current concurrency defaults (SUP-29435) — lower default concurrency, backoff guidance, starter-tier-safe preset; (3) local OTel collector/exporter misconfig causing 'no traces' (SUP-29422) — doctor checks, docs, clearer env var naming; (4) streaming disconnects behind proxies/LBs (SUP-29410) — document proxy settings, safer reconnect in SDK/template. P1 preferred: (5) macOS python dep install friction; (6) confusing agent tool schema parse errors (SUP-29441). P2 item 7 deferred (truncated).

Source: dsid_fa08b0c12db344098468794c04e24ba8

<a id="doc-119"></a>
### D119 · X-RW-META telemetry sentinel

Linear ticket for a telemetry-handshake proxy and request-metadata sentinel: normalizes request provenance (request id, tenant id, route fingerprint, sampling hint) into a compact signed envelope in a single X-RW-META header, with SDK middleware adapters for Node/Python/Go; proxy translates legacy clients (X-RW-REQ / X-RW-TRACE) and validates cheaply on hot paths. Acceptance: X-RW-META < 200 bytes typical, opaque signing with key rotation validated at edge before span creation, < 0.6ms p50 overhead, legacy fallback preserves request id, automated tests + perf suite + rollout runbook. Design: CBOR-like compactness with base64 envelope over canonical JSON; HMAC-SHA256 via KMS short-lived keys initially, asymmetric signatures deferred for edge CPU cost. Tasks: SDK Node (Aisha), Python (Connor); edge proxy (María); runtime tracing hooks (Ethan); infra key rotation + verification-failure metrics (SRE). Blockers: staging KMS quota for short-lived keys (Cloud team); final API decision on including route-level sample_hint (affects header size). Test plan: deterministic serializer unit tests, SDK/proxy canonicalization integration tests, perf harness p50/p90/p99, chaos test (truncated).

Source: dsid_fa1b900463ab484aaf3898131191e774
