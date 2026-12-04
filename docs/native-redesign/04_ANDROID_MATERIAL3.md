# Android — Material 3 Expressive

**Status:** Design proposal for owner review, 2026-12-03. No implementation authorized by this document. Values are project recipes, not claims of Apple or Google requirements. See 18_DECISIONS.md.

Use existing Compose SchoolTheme.kt and SchoolShell.kt as source of actual platform structure; current theme dark background #0E1623, light #F7F9FC; change only after approval. Verify installed Compose Material 3 version before choosing Expressive APIs, do not claim unsupported experimental components.
| Element | Android target |
|---|---|
| Navigation bar | Edge-to-edge tonal full-width surface, system insets, default M3 height ~80dp before insets, selected icon pill ~64x32dp, label below, 4/5 destinations per capability. No floating Apple bar. |
| App bar | Small/medium/large M3 app bar according to screen hierarchy, contextual action on trailing, Back/up leading. System scroll behavior. |
| CTA | FilledButton for primary, FilledTonalButton secondary, TextButton tertiary, IconButton 48dp, default M3 geometry; expressive size variants when SDK supports. |
| FAB | Only when a source-supported dominant create action benefits; e.g. calendar or families; no extra duplicate plus in toolbar, safe clearance from nav. |
| Sheets | ModalBottomSheet, drag handle, expanded detent for long workflow; edge-to-edge keyboard handling and platform Back. Large top radius 28dp recipe; use native default. |
| Dialog | AlertDialog for brief confirmation; text actions, no iOS button style. |
| Search/filter | Material SearchBar, filter chips when useful, checked/selected state and count only meaningful. |
| Lists | ListItem or equivalent, 56/72dp depending one/two lines; leading avatar/icon and trailing action; tonal grouping not nested card. |
| Forms | Material filled or outlined TextField, label persistent, supporting/error text, native pickers, keyboard types. |
| Progress | Material linear/circular indicators, not Apple's ring aesthetics for every section. |
| State | Native ripple, touch target 48dp, keyboard and accessibility. Respect predictive Back where available. |
| Adaptive | Compact nav bar, wider rail or adaptive panes only after preserving route state. |
References M3E-001,002,003,004,007,008,012. M3E-008 observed: tonal bar with icon selection capsule and label below, unlike iOS. Use system shape, color, motion defaults first. Do not transplant iOS glass or glass shadows into Android.

## Owner-mandated visual correction
Use distinctly Material 3 Expressive rounded tonal cards and connected lists, not an iOS recolor. See 32_NATIVE_VISUAL_REVIEW_GATE.md. Verify actual Compose support.
