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
| P2 navigation and Back | Open | Teacher More attendance-review link appears inconsistent with server-side attendance.supervise guard; requires role-fixture regression. |
| P3 performance | Open | Static performance tests passed; no new runtime latency measurements. |
| P4 parent workflow | Open | No verified parent journey changes. |
| P5 authentication and launch | Open | Root welcome intermediate screen identified in source; session-restoration and install behavior require regression testing. |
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
