# Madrasty — product design charter

**Status:** Design proposal for owner review, 2026-12-03. No implementation authorized by this document. Values are project recipes, not claims of Apple or Google requirements. See 18_DECISIONS.md.

## Mission
One bilingual school product, two genuinely platform-appropriate visual experiences. Native-first visual and interaction hierarchy, calm academic blue identity, legible data, clear tasks, fast acknowledgement. Work in the existing preview first, then obtain separate implementation approval. Android is not iOS with a different color. Web/HTML emulates behavior; cannot certify native Liquid Glass or Compose.

## Confirmed direction
Academic Blue, balanced density, expressive Liquid Glass on iOS, separate Material 3 Expressive Android. Dark base exactly #121212; gentle warm off-white light base. Preserve approved Admin notebook artwork. Complete Admin first (Home first), then Parent/Guardian, then Teacher. Shared flows verified for each role. No new business features or backend edits. Simplify presentation of existing workflows without losing fields, permission checks, confirmation, audit or data integrity.
## Source of truth
Production main inspected at b90fab0bec705b4bf25eb8e43f4f6f8eaa6de77a. Handoff: Madrasty_Native_Preview_Handoff(1).zip; baseline 01_BASELINE/Madrasty_Visual_Workflow_Preview.html SHA-256 08d220bef678626a51c33bc85ad62b8bdecf242c77a82faa06c62f186919b564. Native Design OS v5.3 is guidance, not authority to add features. Handoff includes 49 base IDs, 196 additional scene definitions, 0 accepted. Do not equate render coverage with completion.
## Approaches considered
A: one shared visual shell — rejected: Android loses Material semantics. B: shared semantic tokens, separate platform presentation/component recipes — selected direction. C: rewrite all platforms and business flows — rejected as out of scope. Current design-only branch contains Markdown, not product code. Preserve source route and capability model. No real transaction, message, invite or login in prototype.
## Success
A user knows where they are, what to do next, what changed and how to undo/return. Simple workflows target <=4 interactions and <=10 seconds measured with known pre-existing data, not a promise for typing long forms, security or financial reviews. No P0/P1 defects, no inaccessible or unverified state silently marked complete. Real-device verification explicitly separate.
