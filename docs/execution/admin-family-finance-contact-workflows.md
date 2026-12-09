# Admin, family finance, contact and guardian reports — execution ledger

## Checkpoint: 2026-12-09
Baseline main: `9c98839be2498774dc1eba30442aa1c37c65c34b`, tree `7294959bc670270dbcda1b2c337ce74c4992a4e8`. PR #42 merged at this baseline. Branch `feat/admin-family-finance-contact-workflows` created from exact baseline. This is a **partial detached implementation checkpoint, not an integrated release candidate**. No branch advance, PR, official CI, deployment, linked migration, live account/invoice/notification mutation or merge. Exact checkpoint identity is the containing commit; not self-referential.

Source package: Madrasty_Admin_Workflows_Implementation(1).zip; all seven SHA-256 manifest entries verified. Existing specification and acceptance matrix remain authoritative. No new implementation plan.

| Phase | Status | Changes / evidence |
|---|---|---|
| F0 | IMPLEMENTED (partial) | Baseline verified; disposable detached checkout; frozen pnpm install; exact-head CI branch conditions in .github/workflows/performance-regression.yml and native-reference-parity.yml. RED 0/2 then GREEN 2/2 qa/readiness/admin-workflows-ci.test.mjs. Full old-policy conflict inventory and new final journey wiring pending. |
| F1 | NOT RUN | Existing-account promotion and admin parity not implemented. Baseline capability, persona, root guard and contact eligibility source inspected. A01–A04 pending. |
| F2 | NOT RUN | Family-first finance and custom monthly issuance not implemented. A05–A10 pending. |
| F3 | IMPLEMENTED (partial verification) | Additive migration 20261209000100_automatic_invoice_schedule.sql; schedule settings overload, legacy-compatible input, school-local clock gate and due-date rollover; Web/Android schedule editing, read projection, OpenAPI and localized resources. Existing worker locks, payer checks, invoice uniqueness and outbox body retained. Real Supabase controlled-clock issuance/race/notification acceptance not run. Native text fields are interim, native time-picker interaction and invoice-list shortcut not implemented. A11–A13 pending. |
| F4 | NOT RUN | Restricted contacts, shared school threads, personal sender mode and profile not implemented. A14–A20 pending. |
| F5 | NOT RUN | Contact broadcasts not implemented. A21–A23 pending. |
| F6 | NOT RUN | Recipient delivery acknowledgements and two-check rendering not implemented. A24–A26 pending. |
| F7A | NOT RUN | Guardian written school-year reports not implemented. A27–A29 pending. |
| F7B | IMPLEMENTED (partial) | Independent settings links on Web and native Compose, existing account preference API screens reused; safe return path, compact gear, profile kept independent, fullscreen chat nav unchanged. Source regression RED then GREEN 2/2; existing profile/scope/chat browser tests updated, actual browser/Android tests not run. Persona switching/Admin tab not implemented. A30–A31 pending. |
| F8 | BLOCKED | No complete integrated candidate. Full official CI, fresh/upgrade migration replay, Android build, native/device visuals, end-to-end gates and comprehensive security review not run. A32–A35 pending. |

## Executed evidence (detached workspace only)
- `pnpm install --frozen-lockfile`: exit 0; Node 24, pnpm 11.25.0.
- `node --test qa/readiness/admin-workflows-{ci,header}.test.mjs qa/readiness/automatic-invoice-schedule.test.mjs`: 5 passed, 0 failed, 0 skipped.
- `pnpm exec tsx --test qa/contracts/{automatic-schedule,contextual-back,retired-admin-features,api-route-inventory}.test.ts`: 17 passed, 0 failed, 0 skipped.
- `pnpm generate:contracts`: exit 0, 3 models and 284 operations. Stale application enum in baseline OpenAPI was aligned with already-retired TypeScript resource enum; Android generated enum aligned. No retired capability restored.
- `pnpm check:types`: exit 0 after changes.
- `pnpm build:web`: exit 0 after changes.
- `git diff --check`: clean.
- PGlite temporary isolated SQL smoke: actual new migration parsed against minimal synthetic schema, day 1/00:00 default, common/leap February, April clamp, spring/fall DST, due rollover/clamp, v2 update, legacy overload preservation, stale revision, runtime vs worker execute permission passed. **Not full Supabase migration or actual issuance E2E**. Added repeatable real local-QA pure probe in qa/fixtures/local.sql and qa/finance/automatic-schedule.test.ts, plus round-trip/old-client preservation cases in existing finance ledger test. These actual local-QA domain tests have not run.
- No inherited #42 check counted as candidate pass. No screenshots captured, no independent reviewer; limited self-review only.

## Acceptance matrix
A01–A10 NOT RUN; A11–A13 NOT RUN (focused component evidence above only); A14–A29 NOT RUN; A30 NOT RUN; A31 NOT RUN (static gear evidence only); A32–A35 NOT RUN. **0/35 full automated acceptance gates passed**. A36 owner physical device/operations gate NOT RUN and outside this approval.

## Rulings and blockers
- Ruling: preserve existing worker signature, locks, payer checks and outbox; school-local timestamp helper and additive schedule overload, no historical migrations edited. Reason: compatibility and no historical sends. Risk: full actual DB upgrade and issuance race tests required.
- Ruling: next planned timestamp advances after current scheduled instant; currentIssueAt is separate; PostgreSQL standard offset rule used for DST gap/overlap consistently. Due day lower than configured issue day rolls to next month. Risk: real school timezone/worker acceptance still required.
- Ruling: header gear routes to existing authenticated account preferences rather than duplicate settings. Safe profile return allowlist reused; no actor privileges altered. Risk: real narrow RTL/LTR screenshot and Android build/journey needed.
- Ruling: preserve old checks and intentionally update only old no-gear assertions; no full CI until integrated. Source readiness tests are component evidence, not a substitute for official acceptance.
- Ruling: local container GitHub DNS unavailable; used one ephemeral Vercel sandbox with exact baseline, no deployment, no exposed ports, network restricted to GitHub/npm. No PowerShell, Docker, real Supabase local stack or Android SDK available. PGlite installed outside repository only for smoke. No linked database accessed.
- Work incomplete; do not merge or deploy this checkpoint. Continue from detached checkpoint using same requested remote branch, not PR #42. Final PR not opened because integrated candidate and preflight are incomplete.
