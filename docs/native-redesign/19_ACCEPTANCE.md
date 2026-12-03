# Acceptance and review gates

**Status:** Design proposal for owner review, 2026-12-03. No implementation authorized by this document. Values are project recipes, not claims of Apple or Google requirements. See 18_DECISIONS.md.

## Design approval
Owner reviews color swatches, hero treatment, component geometry, platform navigation, modal policy, role designs and workflow targets. Approval recorded in decision ledger. 
## Route acceptance
- [ ] Actual source and role/capability/query/subflow matched.
- [ ] Relevant references and motion personally inspected at readable resolution.
- [ ] All source-supported actions, states, fields, transitions and return path accessible.
- [ ] iOS/Android light/dark and Arabic/German variants visually inspected.
- [ ] Root dark computed #121212; contrast verified; warm light appearance.
- [ ] No clipped content, overlapping controls or hidden sticky action; 320/390/430, keyboard, safe-area, 200% text tested as applicable.
- [ ] Motion interruptible and reduced motion respected; pending/error/retry honest.
- [ ] Before/after screenshots and actual visual notes; defects fixed and re-inspected.
- [ ] No P0/P1 open; V5.3 rubric documented; owner review separate; actual device checks explicitly recorded.
- [ ] Source SHA, preview SHA, exact scene IDs and next task in ledger.
## Role/whole-app acceptance
All source-verified routes and permission states of Admin before Parent, Parent before Teacher; shared roles re-reviewed. No source feature removed/invented, no backend mutation, no production release. Measure simple workflow interaction/time target. Native device proof separate from HTML. A green CI/render-only test never substitutes for visual acceptance.
