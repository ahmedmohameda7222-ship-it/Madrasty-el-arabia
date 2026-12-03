# Motion, responsiveness and optimistic feedback

**Status:** Design proposal for owner review, 2026-12-03. No implementation authorized by this document. Values are project recipes, not claims of Apple or Google requirements. See 18_DECISIONS.md.

Use references MOV-009/010 for iOS controls/tab bar; MOV-001 Android picker, not iOS authority; inspect actual videos before implementation per relevant family.
| Event | iOS prototype | Android prototype |
|---|---|---|
| Press | immediate highlight, 80–120ms release | native ripple/state layer |
| Select | indicator spring or 160–220ms | M3 selection transition |
| Push/pop | 250–350ms, logical direction | system navigation motion |
| Bottom-up sheet | 300–450ms, interruptible easing/spring-like | ModalBottomSheet default motion |
| Menu/dialog | 180–250ms | native anchored/dialog |
| Expand | 180–280ms localized | M3 expand |
| Loading | immediate reserved content/indicator | same |
| Success | restrained local confirmation after real confirmed action | snackbar/local |
Times are preview heuristics, not system constants. No fake wait; no transition:all, full-page blur, many animated shadows, unrelated content movement. Reduced motion removes nonessential translation and morph; preserve visible state change. No fake native haptic.
## Optimistic policy
Safe reversible UI (select filter, scope, draft, attendance status within draft) updates immediately. Pending send shows sending then delivered or failed/retry only in source-supported states. Do not mark published/sent/paid/approved/invited/permissions changed before confirmation. Payment, finance allocations, audit corrections, final attendance approval, invitations, access, destructive operations wait for source acknowledgement; retain data, show progress and failure. Prototype uses explicitly simulated outcomes only.
## Measure
Track tap-to-visible-ack and tap-to-usable content separately; target local ack <=100ms in prototype, no promise for network. Simple task 3–4 interactions/10 seconds using already available data. At least 5 matched runs; log p50 and range, p95 only with adequate sample. Measure warm/cold, reduce motion, real device separately. 60/120Hz frame budgets ~16.7/8.3ms; not proof of achieved FPS.
