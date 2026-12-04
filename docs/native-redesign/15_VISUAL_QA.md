# Strict visual QA protocol

**Status:** Design proposal for owner review, 2026-12-03. No implementation authorized by this document. Values are project recipes, not claims of Apple or Google requirements. See 18_DECISIONS.md.

Per task: read actual source; capture baseline; open 2–5 relevant original images and relevant motion; propose two plausible compositions for key screens; record chosen/rejected; write failing behavior test; make minimal implementation; verify actual clicks; capture after; open full-size screenshot; identify defects; fix; rerender and visually inspect again; update status. 
Matrix: platform iOS/Android × locale de/ar × light/dark for every applicable role/scene. Compact 320, normal 390, large 430, tablet where relevant; text scale 200%, keyboard, long text, no content, partial errors, permission denied, reduced motion/transparency. Screen state fixture names and source mapping mandatory. Clean app-only captures, no external preview selectors. 
Evidence path proposal: evidence/<role>/<route>/<scene>/<platform>-<locale>-<theme>-<width>-before.png and after.png, motion.mp4, inspection.md. Include actual source SHA, preview SHA, viewport, fixture, platform/runtime (Chromium/WebKit/real device), timestamp, reviewer observations, failures and rerun. 
Inspect at whole screen then 100% and detail crop: focal point, typography, spacing, touch targets, optical corners, contrast, scroll end, sticky controls, keyboard overlap, action semantics, state retention, RTL and clipping. Test route via app controls rather than external selector only. 
Known defects UX-001 inline Add Family, UX-002 dark #121917, UX-003 cool/pure light, UX-004 generic scene routing, UX-005 gradebook clipped at scroll boundary (not proven permanent), UX-006 preview controls in screenshots. Reproduce and track, don't declare fixed here.
Use V5.3 acceptance >=85/100 and each applicable dimension >=3 as provisional guidance, not automatic acceptance. Independent review if available; user visual approval separate. No P0/P1 open. Browser not actual iPhone/Android proof. No screenshots created or claimed from this documentation-only turn.

## Mandatory design-review evidence before implementation
32_NATIVE_VISUAL_REVIEW_GATE.md: actual Apple and M3 reference images plus separate high-fidelity platform proposal images per screen; no generic shared wireframe accepted. Prior visual proposals require review/rework; source documentation does not count as visual acceptance.
