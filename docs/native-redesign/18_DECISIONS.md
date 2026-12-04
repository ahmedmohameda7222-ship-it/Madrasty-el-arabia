# Decision ledger

**Status:** Design proposal for owner review, 2026-12-03. No implementation authorized by this document. Values are project recipes, not claims of Apple or Google requirements. See 18_DECISIONS.md.

| ID | Status | Decision | Rationale / tradeoff |
|---|---|---|---|
| D01 | owner selected provisionally | Academic Blue | replace prior green proposal |
| D02 | owner selected provisionally | Balanced density | readability and operational efficiency |
| D03 | owner selected provisionally | Expressive Liquid Glass | visible functional layer, no glass on every data surface |
| D04 | locked | #121212 dark base | explicit owner requirement |
| D05 | locked direction | warm off-white | exact #F7F5EF proposed |
| D06 | locked | Admin Home first → Admin all → Parent → Teacher | supersedes original handoff Add Family first |
| D07 | locked | preserve notebook hero artwork | no asset substitution |
| D08 | owner approved 2026-12-04 | Notebook Hero B — Deep Blue (#2355A0), original artwork, white text and white CTA | explicit owner selection; not global accent or canvas; verify actual art/contrast and layout |
| D09 | proposed | exact palette/token values in 02 | contrast and owner approval pending |
| D10 | proposed | platform-specific shared semantic architecture | avoid generic cross-platform skin; increased QA |
| D11 | proposed | retain 5 family steps in one sheet | source guards and handoff say 5; possible four visible groups only after approval and proof |
| D12 | proposed | fixed brand palette over Android dynamic colors | consistency; ask if dynamic color desired |
| D13 | locked | design docs only now | no preview or product implementation before owner approval |
| D14 | proposed | HTML first, actual product separate | preserves handoff and avoids premature production changes; scope clarified by owner before execution |
| D15 | proposed | no invented charts or features; source-backed figures | financial/attendance accuracy |
| D16 | proposed | simple tasks <=4 interactions / <=10s | measure with existing data; long data-entry exception |
| D17 | proposed | no optimistic success for sensitive writes | preserve audit/security |
| D18 | proposed | blue primary filled CTA, glass icon controls; M3 tonal controls | clear hierarchy and native differences |
No owner decision inferred beyond explicit selections. Approve/revise remaining choices before implementation.

D19 proposed: retain source five-stage Add Family in a single large sheet; owner has approved modal direction, not a reduction in stages. D20 proposed: directory/profile forms become focused sheets or push details while preserving source fields/permissions. D21 proposed: full-screen import and rollover, due to review complexity. All remain design-review proposals.

D22 proposed: personnel directory/detail and direct account creation remain separate from class assignments and access grants; distinguish web direct account from native profile-only creation. D23 source/previous owner decision reaffirmed (2026-11-23 spec): class list first, then class dashboard, then student; official read-only records, no drafts, no teacher editing. D24 proposed: high-risk access edits use explicit save and scope-specific deactivation confirmation, never optimistic final success. D25 OPEN platform parity decision: Android native direct provisioning and dedicated class monitor not found in inspected routes; must not implement new feature or claim parity without owner authorization. D26 proposed: label exam count as announced rather than upcoming if source query is not future-only; verify before implementation. Deep Blue D08 unchanged.

D27 owner locked 2026-12-04: rounded native content groups/cards as default, iOS authentic Apple design and Android distinct Material 3 Expressive; no generic web-like shared mockups. D28 owner locked: show relevant original Apple and M3 references and separate high-fidelity iOS and Android visual proposals every screen review. D29 OPEN: native SwiftUI/UIKit product architecture vs current PWA; no implementation authorized. See 32.
