# Native reference parity execution ledger
- Baseline main: `2dd8978f61b301b0fd60d34255a1c241da269570` (merged #40). Fresh branch `fix/native-reference-parity`; no matching branch or PR before creation. Open unrelated PRs #33, #23, #15 left untouched.
- Package 2026-12-07: `Madrasty_Native_UI_Implementation(1).zip`, all 108 SHA-256 manifest entries verified; approved HTML SHA-256 `91421eb66e4f09de13442d4921cea64fb0a81281adcee4a0664a6eb7a62784dc`; design contract `1adea35008ccd337d966ed02b051e35b51da90e1125be60e6e67ddfcc2d1834e`.
- Actual local command `python tests/verify_preview.py`: PASS 12 width/locale/theme combinations, prototype ONLY. 36 current screenshots, 44 target states and six WhatsApp reference images are in owner package. No production screenshots captured.
- Direct local git clone unavailable: DNS resolution failed for github.com. GitHub API source read/write works. No uncommitted remote state observable. Required branch protection not verified; earlier baseline has no push/PR workflow runs returned for exact main SHA.
- Existing commands verified in package.json: pnpm check:types, pnpm build:web, pnpm build:android, pnpm qa:web, qa:contracts, qa:policy, qa:academics, qa:communication, qa:finance. Existing performance-regression.yml runs core browser specs and node performance tests on PR; final-parent targeted workflows are restricted to old branch. A new focused native lane still required. No hosted DB changes authorized.
- Reference fixture requirements: freeze to 2026-12-07 09:35 Europe/Berlin; viewport 320/393/430 CSS px x de/ar x light/dark; fixture only, no real records. PWA Chromium/WebKit; Android Compose 320dp/normal. Same-fixture captures and production scroll measurements NOT RUN.
- Measured approved Kinder preview at 393x852 Chromium: toolbar 54px, body insets 16px, title 34px/750, grouped radius 13px, bottom bar x11 width371 radius33. These are reference geometry, not production metrics.

| Phase | State | Evidence / next action |
|---|---|---|
| P0 | PARTIAL | Integrity, prototype and main verified; real fixture, production before captures and full role/route map still pending. |
| P1 | IN PROGRESS | Actual old Shell.tsx selection expression extracted and executed in JS: all 13 guardian child-owned route cases returned more (RED). New pure resolver executed on 20 scenarios: expected owner (GREEN source-level only); added tracked Node and browser tests, not yet CI verified. Web canonical finance entry moved from Settings to Kinder; all payer default with returnChild context; old routes preserved. Scroll, overlay context, auth-negative tests and native implementation pending. |
| P2–P9 | NOT STARTED | No production visual parity or device acceptance claimed. |

Ruling: use route ownership independent of authorization; child-context calendar link carries existing returnChild; canonical finance uses existing overview without student query; existing child-specific legacy URL remains authorized at server. Root Kinder tab does not cache child-owned descendant URL. This is a scoped first P1 change, not a phase-complete checkpoint. Native/scroll/overlay work still mandatory. No merge or deployment approval.
