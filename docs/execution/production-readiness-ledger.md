# Production readiness execution ledger — 2026-12-05

Status: IN PROGRESS; NOT MERGE READY. Owner-supplied IMPLEMENTATION_PLAN.md is the governing plan; this is evidence, not a replacement plan.

- Baseline main verified: 36bd7ba7266796cd5ca765b22e24f76a0581ec41.
- Branch: feat/production-readiness-native-experience. No merge or production deployment authorized.
- Initial source manifest: production-readiness-inventory.md, commit 9f524395678b05c53d5995849b8fca847063af7e.
- Architecture unchanged: Next.js PWA and Kotlin/Compose; no database or auth-policy changes.
- Superpowers execution, systematic debugging, TDD, verification and review requirements applied. Independent reviewer unavailable.

| Phase | State | Evidence |
| --- | --- | --- |
| P0 inventory and functional audit | Partial | 973 repository blobs inventoried; 47 web pages, 216 route handlers, 80 Android Kotlin production files, 91 QA test files, four workflows. Source enumeration is not runtime acceptance. |
| P1 workflow engineering | Open | No end-to-end cross-role acceptance yet. |
| P2 navigation and Back | Partial | Confirmed teacher dead route and admin capability mismatch addressed; browser regressions pending. |
| P3 performance | Open | Static performance tests passed; no new runtime latency measurements. |
| P4 parent workflow | Open | No verified parent journey changes. |
| P5 authentication and launch | Partial | Real isolated Next HTTP launch regression 4/4 passed; authenticated browser, standalone and device acceptance pending. |
| P6 calendar | Open | No verified calendar acceptance. |
| P7 chat/offline reliability | Partial | PWA-01 source defect reproduced and offline fallback/recovery changed. Chat screenshot symptoms remain open. |
| P8 native experience | Open | No comprehensive browser/emulator visual or interaction acceptance. |
| P9 verification | Partial | Static tests re-run successfully; full CI, review, runtime acceptance pending. |

## Verified defect: PWA-01
Original service worker routed failed root, locale root and home navigations to attendance drafts regardless of intended screen. Attendance shell could render an empty state without retry/return and ignore German UI preference; no selected draft meant no automatic reconnect.

Changes: distinguish public connection shell and attendance-specific offline routes; preserve network-first and do not intercept API or mutations; localized recovery controls and reconnect, existing scoped encrypted draft behavior and pending saves retained.

Local initial RED: normal navigation expected generic shell, got attendance shell; empty scope locale/reconnect tests failed. Initial GREEN: six offline tests and 51 static/performance tests passed. Post-commit readback detected truncated transfer of three files in c2634f7dd51ce13fac41b6bc0c25ba5df51eeeb6. Restored from complete baseline source and rebuilt tests in commits 99694e20a8050e13d818d4cf11f59cb0d7327a23, d665551ea8642ed34a24b9240c4c439c6cee3e12, 85884895fa6d74c7c982075e3908f6ea7d7d46d1. Exact fresh Git checkout at 85884895fa6d74c7c982075e3908f6ea7d7d46d1, clean working tree: node --test qa/*.test.mjs qa/performance/*.test.mjs -> 51 pass, 0 fail, 0 skipped, exit 0. VM-based browser-boundary tests, not actual installed PWA acceptance.

## Environment and gate findings
Original isolated sandbox: dependency install passed; typecheck hit Node heap OOM exit 134; retry did not yield final verified result before sandbox expiry. Playwright Chromium download failed DNS EAI_AGAIN. No local Docker/Supabase isolated database, Android emulator, or physical devices. Fresh 4 GB isolated sandbox verified committed static tests; no production data or preview ports used. The existing CI job conditions explicitly allowlisted the old visual-polish branch, so prelaunch/UI/performance workflow conditions and exact-head checkout were extended for this initiative, without removing existing conditions or checks. Offline regression included in performance workflow. Initiative branch preview deployment disabled in apps/web/vercel.json. Initial manifest commit preceded that configuration; automatic deployment history not yet verified.

Decision: address confirmed offline defect early despite P0 runtime coverage being incomplete; do not make unsupported phase completion claims. No scores assigned without acceptance evidence. Physical iPhone/Android tests intentionally deferred by owner to post-merge; automated acceptance is not waived. Remaining tasks follow the supplied plan. All merge approval remains with owner.

## Continuation checkpoint
- Draft PR #36: https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/pull/36. No merge requested.
- First PR head c52b7eab52d17f1de465c9f7231c6aca3363d519: GitHub prelaunch build-web and UI static verify jobs passed; integration/native jobs remained in progress at inspection. Run IDs 47576123591, 47576123636, 47576123606. These passes do not certify later commits.
- IOS-01 CSS hypothesis reproduced in local Chromium with actual conflicting nested selectors in a synthetic guardian iOS shell at 390×844: before, thread paddingBottom and scrollPaddingBottom both 78px; after, 0px and auto. Normal tab content remained 78px in both cases. Commit 90530c22f8307a8341025796d845b4c91b5237eb excludes thread views from the tab-clearance rule. This is a reduced CSS reproduction, not complete real application or installed-device verification.
- Commit 2ed0f5e636a8d3d9d1c38cd3dab889ec098f11dc supplies localized empty conversation and empty search messages without changing send, permission or draft paths.
- Commit 88beefe649711ca145fccac62bac511eb8d82238 adds iPhone user-agent, thread padding, and localized empty chat assertions to the existing authenticated mobile chat Playwright test. Real browser execution still outstanding. Chat contextual options row and keyboard/safe area acceptance remain open. No completed phase claim.
- Later head 88beefe649711ca145fccac62bac511eb8d82238 CI observed queued/pending: 47576548262, 47576548236, 47576548292. Prior head results are not final head evidence.
- Larger 4 GB isolated sandbox: fresh checkout regression already passed, later full typecheck command on c52b7eab52d17f1de465c9f7231c6aca3363d519 did not provide a verified exit result at checkpoint; full CI remains required.
- Remaining acceptance gates: complete P0–P9 with source inventory expansion, route/action and API role coverage, cross-module data workflows, native launch/back/parent/calendar, chat contextual menu, neutral theme and interaction, performance measurements, automated native/browser tests and independent quality review. No physical tests before approved squash merge.


## Continuation: launch, navigation and CI diagnosis
- Owner plan and physical feedback re-read; Superpowers execution, systematic debugging, TDD and verification applied. No merge, production data changes or deployment requested.
- Exact prior head 406cb1c834006d47c04b792203b8f72f36d67855: performance run 47576636401 static/domain and WebKit integration passed, Chromium integration failed (job 145851333375): second warm admin Students-to-Messages navigation remained at Students; teacher/guardian iterations passed. No runtime latency improvement claimed. Prelaunch 47576636341 had successful build-web, domain acceptance, Android debug, dashboard, family browsers, language and communication native visual jobs at inspection. Communication WebKit job 145851415800 failed 1/19 (18 passed). UI run 47576636331 static verify and finance iOS WebKit passed; remaining jobs canceled on superseding push.
- Communication failure root cause verified from error-context.md in downloaded artifact: fixture expected empty chat but contained three messages from prior tests sharing the guardian-de/teacher pair. iPhone user-agent, thread and zero bottom-padding assertions passed before the empty-state failure. Changed fixture to guardian-ar/teacher, distinct from preceding tests, and explicitly assert empty message API response before UI assertion. No product assertion removed. New browser result pending.
- P5: real Next.js dev server isolated on loopback, with dummy local-only DB URLs and no live DB. RED: both signed-out locale roots returned welcome screen rather than sign-in. GREEN: four HTTP tests passed (Arabic/German direct sign-in, saved German preference at manifest root, unsupported locale 404). Existing session/lock security reused; valid session redirects home, signed-out goes to existing sign-in/refresh flow. Optional install link hidden in standalone mode; added browser tests for authenticated launch and standalone install link. Static regression 51/51 passed. Commit d5aa907cd66cb96d364dc3f7b690ba0966a975a5; all transferred Git blobs verified by hash, fresh checkout clean. Browser acceptance pending. Intermediate CI runs 47577788252, 47577788246, 47577788223 superseded by later push.
- P2: source-confirmed teacher More attendance link dead because server requires mayUseMany admin-only capabilities. Route now redirects teacher to canonical assigned-class attendance, preserving validated class/date; teacher More links directly there. Admin monitoring links now require both capabilities as destination already does. Guardian remains denied. No policy/grant changes. Added regression for teacher legacy link and primary navigation.
- Admin Students RecordPicker unconditionally wrote history on initial debounce, even unchanged URL; captured pathname and query comparison now avoid redundant router state writes and stale route writes. This is a plausible contributor to Chromium failure, not a proven causal fix; original performance test remains unchanged. Added repeated Students/Messages and no-op history assertions.
- Navigation + communication fixture commit ffcf43b832c91e0111ca44a1725e3c6e5bda42ab: seven file blob SHA and content-length checks passed before branch update. Browser regressions not yet executed successfully on this commit; no red/green claim for these source-confirmed fixes.
- Isolated 4 GB sandbox expired after tests and transfer. No local full DB/emulator; independent reviewer still unavailable. P0/P1 comprehensive action/API and cross-role coverage, P3 measured performance, P4 direct children workflow, P6 full calendar, P7 contextual chat actions, P8 neutral/native polish, P9 acceptance remain incomplete. Physical devices remain after approved merge only.
