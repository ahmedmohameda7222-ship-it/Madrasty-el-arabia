# Native product redesign — implementation plan draft

**Status:** Design proposal for owner review, 2026-12-03. No implementation authorized by this document. Values are project recipes, not claims of Apple or Google requirements. See 18_DECISIONS.md.

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:executing-plans or subagent-driven-development, systematic-debugging, test-driven-development and verification-before-completion. This is a DRAFT. Owner must approve design before any implementation.
**Goal:** Incrementally redesign existing HTML preview, separately iOS and Android, all current routes by role.
**Architecture:** Preserve standalone HTML baseline and external preview controls; semantic tokens shared; platform-specific shell/control/presentation styles, source-derived fixture scenes, no backend. Production implementation is a separate approved phase.
**Spec:** 01_DESIGN.md through 15_VISUAL_QA.md and 19_ACCEPTANCE.md.
**Files:** Existing handoff 01_BASELINE/Madrasty_Visual_Workflow_Preview.html immutable. Working copy in isolated preview workspace; proposed preview/ (HTML, tests, ledger, evidence), exact file layout to be confirmed after approval and baseline inspection. Do not alter production app on this docs branch.
## Global constraints
#121212 exact computed dark base; warm off-white; Academic Blue; balanced density; expressive Liquid Glass iOS and independent Material 3 Android; original notebook hero; Arabic/German; no backend or new business feature; no skipped gates; Admin → Parent → Teacher. 
## Review focus
1. Admin lacking students.manage or finance/capability must not see unauthorized actions. Test Home permission fixture.
2. Modal keyboard/scroll end and dirty cancel; test Add Family from real plus and back/focus.
3. Arabic RTL mixed numbers/currency/long names; test each platform compact width and large text.
4. Actual dark canvas #121212 across modal and route changes, contrast over glass; test computed styles.
5. Pending/error versus real success on irreversible action; test receipt/approval/message mock states.
## Task loop (repeat for every row, never batch unrelated screens)
- [ ] Inspect source and record path/actions/capabilities/scene delta; verify baseline SHA and capture.
- [ ] Inspect matching reference IDs and motion; document exact component choices.
- [ ] Write observable failing test with specific state/action expectation; run RED and record reason.
- [ ] Implement minimal visual change in working preview copy only.
- [ ] Run test GREEN, render all applicable matrix variants and actual click path.
- [ ] Visually inspect before/after at useful resolution; log and fix defects; rerender/review.
- [ ] Run regression of related shared routes; commit only preview artifacts in authorized scope; update ledger and checkpoint. Mark accepted only if gates met.
## Execution order / independently reviewable tasks
- [ ] P0: owner review of these docs, palette, hero layout, geometry, navigation, workflow constraints.
- [ ] P1.1: Admin Home baseline source and tests; preview platform toggle, theme and canvas, clean capture; exact dark check and immutable original.
- [ ] P1.2: shared iOS/Android Home shell, tab state/back, 4/5 nav, safe-area, RTL, long labels. Test navigation state and actual 44/48 target.
- [ ] P1.3: Home header and approved notebook hero only; compare layout alternatives, verify real tasks action.
- [ ] P1.4: Home metrics, attendance ring/data label and zero state.
- [ ] P1.5: Home finance value/cash/bank, permissions and zero/negative fallback.
- [ ] P1.6: Home quick actions, next day, updates; permission variants and actual links.
- [ ] P1.7: complete Home states and full visual matrix, owner review.
- [ ] P2: Admin tasks then each queue subtype; students/families then add modal and person/detail/import; classes/assignments/oversight; calendar/timetable; enrollment-stops/reviews; finance overview → invoices → issue → payment → receipts → settings/bank; communication/directory → calendar/news/broadcasts → moderation; More/account/access/invitations/deep links. One source-mapped scene family per task, subdivide when independent. Check complete Admin ledger before Parent.
- [ ] P3: Parent Home, children, attendance/excuse, academics/curriculum/homework/exams/evaluations/reports, timetable, finance/receipts allowed, enrollment stops, communication/calendar/news, account. Reuse shared components only after reviewing role-specific behavior. Parent signoff before Teacher.
- [ ] P4: Teacher Home, attendance/review/history, grading, homework, exams, evaluations, academics, curriculum, reports, timetable, communication/calendar, account. Teacher signoff.
- [ ] P5: public/auth/invitation/security/deep-link and cross-role regression; full visual audit, accessibility, motion, timing, evidence/checkpoint. 
- [ ] P6: deliver latest complete preview, remaining exact tasks, no production implementation without separate owner approval.
This is program-level plan, not an execution-ready line-by-line code plan for all 196 scenes. Before each task, expand source-verified file paths, exact test assertions and run commands (baseline tools/SDK not yet inspected fully). Do not invent file names or pretend TDD ran.
