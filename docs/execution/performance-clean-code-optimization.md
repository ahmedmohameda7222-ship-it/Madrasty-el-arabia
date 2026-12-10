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

## Production diagnostic baseline acquired
- Run [48577160702](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/48577160702), baseline artifact 16418929355, candidate (QA-only) artifact 16418604864. Baseline app SHA a01c9c0fcf9f5eff879d6c52e51450afadfd621e; harness SHA 8dabda3b171ae45c233acf9868c0ec6c95ca10ae. Both production comparison jobs succeeded, including all three previously failing clicks in both Chromium and WebKit. No product fix or performance improvement is implied by these QA-only results.
- Baseline 54 API measurements, 3 per endpoint/persona: admin work queues 68–84 ms; directory 42–46 ms; finance reports summary 23–30 ms. Diagnostic navigation 90 observations across profiles: guardian Kinder Chromium normal 113–132 ms (2 API requests), throttled 627–647 ms (2 requests); guardian Home Chromium normal 168–171 ms (5 requests), throttled 1153–1161 ms (5 requests); teacher Home normal 159–460 ms (5 requests), throttled 659–662 ms (5 requests); admin Students normal 410–412 ms (2 requests); admin Calendar normal 170–185 ms (3 requests). All are host-observed existing harness timings, not certified primary-content P95. No navigation failure in these artifacts. WebKit throttling not measured.
- Baseline evidence preserved before product changes. Existing harness still needs cold/warm primary readiness budgets and sufficient navigation samples. No claim of production SLA.

## First product candidate (after baseline)
- P1: Children renders validated authorized summary directly; selected detail API remains available for other clients. Collect every authorized page using existing scoped request transport; repeated cursor or failed page fails the read. Focus revalidation retained, no account/global cache. Home also follows child pagination. Unit tests cover >100 children and failure behavior; updated real browser test asserts one list request, no child detail GET on entry/switch/focus and all 13 actions. Existing foreign deep-link and focus navigation tests retained. Real browser gates pending.
- P2: additive `/school/timetable?view=today` projection uses school-local server date and existing actor authorization/weekly timetable SQL, filters slots to current day before returning, preserves weekly response and empty setup. Teacher schedule and assignments start independently; guardian summary first, selected-child daily timetable thereafter. This removes one frontend waterfall request; no claim that underlying timetable_week SQL has been optimized. Runtime equivalence and request-count tests added. Midnight/DST, substitute and full negative coverage remain to verify.
- P4 partial: list-only family summary, skip unchanged family search URL and deduplicate paginated IDs. Runtime request count test added; broader shared pagination and SQL detail profiling remain.
- P12 partial: strict production mode collects 20 API samples per path/persona with nearest-rank P95 budgets 300 ms ordinary/1000 ms reporting. Invalid/missing samples cannot pass, baseline reports without enforcing candidate budgets; dev diagnostics retain 3 iterations. Navigation P95 and throttled/cold primary readiness gates still outstanding.
- Local static suite 79/79 passed; pnpm check:types passed (then Playwright discovery failed only because isolated sandbox has no qa/.env.local/Docker fixture). No synthetic fixture tests were executed in sandbox; production candidate verification requires hosted CI.
- P3, P5–P10, remaining P11/P12/P13, P14 migration reconciliation/apply, P15 acceptance and P16 release are not complete. Main and linked Supabase untouched. No squash merge authorized until all release conditions are verified.
