# Native UI V3 — Strict agent rules

This contract is specific to the owner-directed Madrasty native UI V3 project. It is not approval to implement or release. Read the actual repository plan, freeze, placement, token registry, acceptance registry, scene catalog and progress before touching anything. Use Classic ChatGPT with Superpowers, never Codex. The owner has approved the V3 design for planning, not the implementation plan yet. After owner approves execution, continue through ready tasks until final acceptance or an actual blocker; never repeat work merely because the chat changed.

| ID | Binding rule |
|---|---|
| AR01 | Keep current product behavior; no new API, database/RLS, auth/session policy, role/capability, notification/payment/mail behavior, calendar/date model, finance computation, offline draft model or release change. Password-only admin and current-password bank confirmation remain. |
| AR02 | One shared semantic design system across roles, platform-specific presentation; no separate admin/teacher/parent styling, no new iOS native app or Navigation Compose migration. |
| AR03 | Use frozen D01–D22, CR-01–13, tokens and placement. No new design values, layout decisions, gestures, content, routes or actions invented by executor. If ambiguity material, block only affected task, record exact conflict and request owner resolution; continue independent ready work. |
| AR04 | For each task bind exact real source symbols, path, render region and current caller/handler before editing. Allowed file IDs are maximum prospective scope; no blanket rewrites, no unrelated cleanup; no dependency or codegen without explicit approval. |
| AR05 | Preserve 56 PRESERVE rows. CONDITIONAL COPY ONLY means paired Arabic/German UI wording only, after exact approved wording and semantics; no validation or permission text meaning changes. Existing assets/logo preserved. |
| AR06 | Do not add a duplicated local control if approved shared owner already exists. Reuse Material primitives/HTML semantics, existing CSS and Compose adapters. Do not force iOS physics on Android or vice versa. |
| AR07 | Before each changed behavior author focused executable test using real code and independent expected literals. Verify RED for the intended missing behavior, not compile/setup/fixture error. Existing correct behavior gets baseline pass; no fake RED. Manual visual/device evidence separate. |
| AR08 | No test cheating: no source-grep-only acceptance, no matching implementation's own result, no mock UI, zero tests, hidden failures, skips, permissive retries, disabling CI, golden auto-approval or relaxing thresholds. Expected change only after documented owner design revision. |
| AR09 | Preserve exact authorization, dirty drafts, pending operations, idempotency, actual server-confirmed success, keyboard/accessibility, scoped history, old deep links and current data isolation during transitions. No stale scope pixels/metadata, no persistent snapshots. |
| AR10 | B00 binds all real scenes/fixtures/conditional regions and G1–G6; no invented loading/request/metric or unauthorized screen for coverage. A static seed is not verified runtime scene. Unsupported optional effects get approved fallback with evidence. Mandatory device absence is BLOCKED, never N/A. |
| AR11 | Each case's home Batch is scheduling only. Every affected consumer/variant needs its own real assertion before edit, then green and visual evidence; execute cross-Batch rechecks. Preserve full actual scene census, independent visual approval and measured performance. |
| AR12 | Follow phase gate strategy: scoped tests per slice, relevant cumulative regression and build at Batch gate, full required project tests/CI before merge. Never turn off existing mandatory checks. Unknown branch protection status blocks merge. |
| AR13 | Synthetic isolated fixtures only. No production data, live database, mail, payment, release signing, private keys or credentials in logs/artifacts; preserve existing private fixture safeguards. Never use real accounts for screenshot QA. |
| AR14 | No product code before owner approves the plan and B00 bindings/probes for affected work. No unrelated branch edits, no auto merge/deploy. Use one feature branch; preserve other PRs. Verify actual branch state before every write and use ordinary fast-forward commits. |
| AR15 | Verify before claiming completion: run command, read exact output and exit, case counts, actual evidence and tested SHA. A green build is not UX acceptance. Independent reviewer or owner signs VR01–VR16; no self-approved after screenshot. |
| AR16 | Append progress on every independently verified slice: task ID, SHA, exact changed paths, RED/GREEN/BASELINE_PASS, case/scene/consumer results, CI run IDs, evidence, blockers, next action. Never mark test or Batch passed without evidence. Resume from actual latest checkpoint. |
| AR17 | Work continuously on ready tasks while tools allow; do not return merely because CI started. Inspect active CI, investigate failures, repair under test-first workflow and rerun. If runtime/tool/session prevents progress, record exact state and disclose it. No fabricated polling, asynchronous promise or claim of background work. |
| AR18 | B10 final single-candidate evidence: all applicable scenarios and consumer instances, 175 trace records, 12 additional areas, all actual reachable scenes, G1–G6, 16 visual targets, device gate, required checks. Scope diff check. Merge and live release each require actual authority; no automatic squash merge. |

## Mandatory reading order on resumption

1. `AGENTS.md` scoped V3 entry; `docs/execution/native-ui-v2-progress.md` newest entry, actual `git status` and current branch HEAD/PR/CI.
2. `docs/design/native-ui-freeze-v3.md` and `native-ui-v2.md`, `madrasty-tokens.json`, `native-ui-placement-v2.md` (stable names, V3 content).
3. `docs/superpowers/plans/2026-12-11-native-ui-v2.md`, `native-ui-v3-task-registry.json`, `native-ui-v3-consumer-bindings.md` and `docs/execution/native-ui-v3-workflow.md`.
4. `docs/design/native-ui-acceptance-v3.md`, `native-ui-acceptance-registry-v3.json`, `native-ui-screen-catalog-v3.json`; open exact relevant section/IDs, not a generic summary.
5. Recheck actual owner approval and task prerequisites. If approval pending, stop before B00 execution/product changes. Otherwise resume first ready incomplete task. Do not restart design or previous product roadmap.

## Required case decision

For each candidate case/consumer: actual existing behavior and condition → independent expected result → required test or manual measurement → specific evidence at exact SHA → accept only if evidence matches; if absent optional feature record source-backed N/A and verify alternative; if required feature/device/fixture unverified mark BLOCKED. If plan ambiguity would change what is built, do not resolve it silently. Historical V1/V2 drafts and illustrative interactive demos are not normative code.
