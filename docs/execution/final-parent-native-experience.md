# Final Parent & Native Experience — execution ledger

Scope: owner-approved Madrasty_Final_Implementation ZIP, 21 decisions, B1–B5. No unrelated audit or framework changes.
Baseline refreshed: `6fa3da75f8985b6ed3e5883ac9759c6d7e2100eb` (newer than planning main f62789b).
Branch: `feat/final-parent-native-experience`. Existing unrelated draft PRs #15, #23, #33 preserved.
Required-check lookup /branches/main/protection returned 403; main branch metadata says protected=false, but merge requirements not confirmed. No merge until mandatory acceptance and actual checks verified.

| Batch | State | Evidence / next action |
|---|---|---|
| B1 | In progress | 01 greeting implemented both platforms; 10 initial viewport colors aligned only; 02/03/13 and remaining 10 pending. Local checkout DNS failure; GitHub-only editing. Regression assertions confirmed fixed greeting/split-name baseline; focused greeting tests added, runtime pending. |
| B2 | Pending | Inbox/composer/voice |
| B3 | Pending | Finance |
| B4 | Pending | Academics/calendar |
| B5 | Pending | Room integration |
| Final gate | Pending | Exact-head functional tests, builds, review, migration and deployment verification. |

Ruling: greeting uses user's device-local clock (not academic scheduling clock); SSR shows neutral greeting until hydration. No fabricated name. Both clients use 05–11, 12–17, 18–04 hour bands.
Physical-device QA: owner after merge. No migrations or deployments performed. No mandatory tests marked PASS.
