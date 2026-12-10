# PR #43 — performance and clean-code execution

## Incoming checkpoint (2026-12-10)
Application baseline: a01c9c0fcf9f5eff879d6c52e51450afadfd621e.
Main: 9c98839be2498774dc1eba30442aa1c37c65c34b. PR #43 open/draft; mergeable but unstable.
Exact-head workflows 48558515452 and 48558515540: 11/13 executed gates passed; Chromium and WebKit performance integration failed.
Isolated Vercel clone at exact baseline; clean before edits; frozen pnpm install succeeded. No Docker or Supabase CLI in this environment.
Static baseline 73/73. New QA routing/cookie tests RED 0/2 then GREEN 2/2; complete static suite 75/75 and 147 QA TS sources parsed.

## P0 / P11 / P13 — partial harness preparation
Reuse same-repo hosted production comparison, pin application baseline to incoming PR head (not main), verify application and harness SHAs separately. Production Students test uses secure production cookie. Both browsers get the three previously failing actual-click journeys; production benchmark normal network in both, CDP throttling Chromium only. Retain failure traces. No product code modified.
Current harness still diagnostic: existing sample counts and readiness boundaries do not certify P95 targets; cold/warm acceptance, WebKit network shaping, repeated critical journeys and before/after metrics pending. No P1–P10, P12, P14–P16 completion claimed. F8 A01–A35 remaining gaps still apply.

## Linked database — read-only
Project ycsyghyigkadtugluugm ACTIVE_HEALTHY. Repository 96 migrations vs linked 75. Thirteen older migration names match but versions differ; 21 later names are absent (13 notification and eight PR43 migrations). Verify effective definitions and reconcile historical IDs before any apply. No linked writes, fixture resets, migration application, merge or deployment.
