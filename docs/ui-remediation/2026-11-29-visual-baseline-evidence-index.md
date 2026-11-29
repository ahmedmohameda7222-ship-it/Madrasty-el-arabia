# Screenshot baseline evidence index (pre-polish)

Application source: main b90fab0bec705b4bf25eb8e43f4f6f8eaa6de77a. Only QA tests, fixtures, CI workflows and documentation changed on this branch. No app UI, database policies, deployment or release change.

## Evidence available

| Capture family | Run | Evidence |
| --- | --- | --- |
| Web route inventory | 46284191623 + 46287475188 | 4,629 original captures in V4; 3,289 unique PNGs; 24 account/locale combinations |
| Permission navigation diagnosis | 46290149177 + 46290911259 | 8/8 reproduced; two Web link/authorization mismatches |
| Web interaction recovery | 46291425122 + 46293977811 | 227 captures in Web Interactions V5 (includes historical diagnostic evidence); all four recovery jobs passed |
| Native workspace | 46291763831 | 2,674 captures, 2,372 unique PNGs, 48/48 combinations; 33 required state gaps in initial archive |
| Native populated details | 46294301809 | 692 captures, 675 unique PNGs; 16/16 combinations across Admin, Teacher, Guardian Arabic and Guardian German; 12 required gaps in initial populated archive |
| Native guardian payer receipt recovery | 46295272847 | Run in progress at this checkpoint, not a completion claim |

## Acceptance limits

The archived PNGs are original unmodified renderings of synthetic local QA fixtures. Exact SHA-256 duplicates may share storage, with one catalog row per original capture. The native harness mounts real production composables and navigates the production workspace controller with actual isolated Auth/API. This is not exhaustive launcher, deep-link, every modal, every edit action, every dataset or device evidence. Captured denied/loading states are not successful ready-state coverage. Rendered-unclassified is an observed view, not a proof of populated readiness. Any omitted dynamic route or interaction must remain explicit in future visual-audit checklists.

Do not squash-merge a screenshot baseline merely to change the app. Preserve the reference against main and implement visual polish and product remediation in separate branches after the evidence review.
