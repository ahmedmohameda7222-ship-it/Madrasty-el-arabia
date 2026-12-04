# Design constitution

**Status:** Design proposal for owner review, 2026-12-03. No implementation authorized by this document. Values are project recipes, not claims of Apple or Google requirements. See 18_DECISIONS.md.

## Composition
One focal point per viewport. Top identity/context, task/action, then supporting content. 16–20 logical-unit horizontal margins; 24–32 section gaps; 12–16 related content gaps. Lists remain flat or grouped; allow full-width readable text. One primary CTA per task region. A second CTA is text/tonal; never equal competing primary actions. No repeated title, ornamental badge, background gradient, needless chart, generic nested cards or arbitrary drop shadow.
## Layer system
Canvas > opaque content > raised content when meaningfully separate > controls/navigation > one modal. Glass expresses controls and navigation on iOS, not data. Android uses tonal containers, state layers and system shapes. One material group instead of per-row glass; legible under busy scroll content. Background always exact #121212 dark (base), never a blue-black tint. Light canvas warm #F7F5EF. Surface differences quiet, not every card framed.
## Geometry
Use related corners; radius outer 28 / inset 12 => inner 16 for circular arcs. Outer 24/inset 8 => inner 16; 20/inset 8 => 12. Continuous native curves are optically reviewed, not assumed equal to CSS circular curves. Never nest third decorative card. Circle = square footprint; capsule = half actual height. Clip content separately from shadow. Do not mask controls to create rounding. Component specs in 05_COMPONENTS.md.
## Content patterns
Home: editorial hierarchy. Task queue: list and count. Directory: avatar, name, supporting metadata, chevron only if actionable. Finance: amount first, tabular figures, clear units. Attendance: direct controls, labels/icons, single summary. Timetable: time grid or agenda responsive. Chat: conversation bubbles + keyboard-aware composer. Documents: readable page, action toolbar. Forms: section labels, preserved draft, contextual validation. Settings: list and native switch. Prefer typography over boxing.
## Adaptive behavior
At 320 CSS px wrap labels and use vertical layout before reducing tap targets; normal 390/430. Tablet: two columns only when context and reading order preserved. No fake status bar in production; preview chrome external. Avoid scroll traps. Support large text, RTL, keyboard, reduced motion/transparency and clear focus.
## Role order
Foundation only what Home requires. Admin Home → remaining Admin sections → signoff → Parent Home → remaining Parent → signoff → Teacher Home → remaining Teacher → signoff. No broad uncontrolled redesign of unrelated routes. Every change has before/after evidence and source path.

## Owner correction (2026-12-04)
32_NATIVE_VISUAL_REVIEW_GATE.md overrides ambiguous flat-list wording: default rounded inset/grouped surfaces, not exposed generic web lists; meaningful groups, not gratuitous per-row cards. Separate high-fidelity iOS and Android proposals and actual platform references required before review. Source-backed functionality unchanged.
