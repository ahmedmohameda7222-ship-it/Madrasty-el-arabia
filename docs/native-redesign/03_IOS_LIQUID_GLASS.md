# iOS — expressive Liquid Glass

**Status:** Design proposal for owner review, 2026-12-03. No implementation authorized by this document. Values are project recipes, not claims of Apple or Google requirements. See 18_DECISIONS.md.

Native iOS target: content and functional layer separation. Apple guidance in handoff 04_APPLE/APPLE_NATIVE_GUIDANCE.md; actual native APIs only in future SDK-specific implementation. Reference IOS-004 and MOV-009/010. 
| Surface/control | Spec |
|---|---|
| Tab bar | Floating glass capsule/group, 12–16 side inset, proposed 64 logical height excluding safe area, 5 equal targets; active pill, filled glyph, selected label; inactive outline; 4 items if admin lacks students.manage. Scroll content under glass but reserve scroll-end inset. |
| Top bar | Large scrolling title → compact title when appropriate; no duplicated logo/title. Leading Back (direction mirrored), trailing bell/settings and contextual action. Glass group only for adjacent floating controls. |
| Contextual plus/search/filter | 44x44 hit target, ~22 glyph. Anchor menu when short; medium sheet when selection needs rows. No floating Add button that navigates as tab. |
| Sheet | Surface mostly opaque, rounded top 32, grabber 36x5 visual, title and cancel/close, footer CTA. Medium picker ~50% if fits, large wizard ~90–96% available height, full screen for keyboard/long flow. Dismiss via swipe/back/close; dirty draft prompts. |
| Button | Filled primary blue capsule, tonal alternative, plain tertiary. System destructive role with confirmation as needed. Glass icon actions independent of content surface. |
| Lists | Inset grouped when meaningfully grouped; flat row with thin inset separator only if necessary. 52–60 row baseline, variable height. Swipe actions only if actually supported + visible accessible alternative. |
| Search | 48 high pill with search and clear; typing filters actual data; filtered empty separate. Retain search on push/back. |
| Chat | Full-screen push, glass composer grouping and clear send/mic/attach affordances only if source supports. Keyboard and safe-area reserve; unread badge only if unread. |
| Dialog/menu | Native semantic short options; no modal stacking; restore focus. |
| Motion | Interruptible spring-like transitions, native stack behavior; no gratuitous page entry animation. |
Reference layers are illustrative; do not clone Apple branding, artwork, proprietary assets. Actual native SF Symbols and UI controls require supported SDK and licensing. HTML has SVG equivalents, not SwiftUI. If app currently uses web iOS shell, report its boundary honestly.

## Owner-mandated visual correction
Use rounded inset content groups by default, continuous corners, generous spacing and native composition; not a flat web list. See 32_NATIVE_VISUAL_REVIEW_GATE.md. Genuine native iOS is the visual target; present PWA runtime is not SwiftUI. Architecture approval pending.
