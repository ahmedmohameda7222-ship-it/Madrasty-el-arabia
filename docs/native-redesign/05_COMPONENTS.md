# Component catalogue and interaction states

**Status:** Design proposal for owner review, 2026-12-03. No implementation authorized by this document. Values are project recipes, not claims of Apple or Google requirements. See 18_DECISIONS.md.

Every control must have a role, action, placement, accessible name, default/pressed/focus/disabled/busy/selected/error (as applicable), and matching RTL/LTR rendering. Disabled not used to conceal reasons: explain requirements. Use system focus and semantic labels.
| Component | iOS proposal | Android proposal | Contract |
|---|---|---|---|
| Primary save/create/confirm | Filled 50h capsule, 20 side padding | Filled 48–56h | One per task, fixed label while busy, no double submit; sticky bottom when long |
| Secondary edit/next alternative | Tonal capsule 44–48h | Filled tonal 48h | Clearly subordinate |
| Cancel/back | Plain text or 44 icon | Text/48 icon | Close vs previous step distinct; dirty draft alert |
| Delete/void/revoke | Destructive text/tonal | Error text/tonal | Explicit consequence and confirmation, no optimistic final |
| Toolbar +/search/filter | Glass 44 circle | 48 IconButton | Contextual, never meaningless |
| Row disclosure | Entire row min 52, trailing chevron | ListItem 56/72 | Push detail; chevron mirrors RTL; not fake button |
| Toggle | System Switch | Material Switch | Label + checked semantic state; pending/failure |
| Checkbox | Native check row | Material Checkbox | Multi-select, label hit area |
| Radio | Checkmarked selection row | RadioButton list | Single selection, preserve current value |
| Segments | Native-style inset pill | Single-choice segmented buttons | Only peer views, not global tab replacement |
| Chip | Compact active filter tone | FilterChip | Only source-backed filters, clear/reset |
| Search | Pill, clear, cancel if focused | SearchBar | Debounce as needed; results, empty, retry; retained query |
| Text input | 48–52, inset rounded group, persistent label | Material TextField 56 | Label never placeholder-only, keyboard type, helper and error |
| Multiline input | Grows with content | Material multiline | Counter only if source limits |
| Number/amount | Tabular, currency fixed | Same semantics | Input locale and precision source-defined |
| Date/time | System picker/compact sheet | Material picker | Calendar semantics source-defined; no arbitrary default |
| Select existing person | Search sheet with one result tap | Search modal/inline drilldown | No hidden duplicate selection, exclude source-ineligible |
| Avatar | 40 list / 64 profile | 40 / 64 | Initial fallback; no invented photo |
| Badge | Small unread or critical count | Badge | No badge for every neutral status |
| Separator | Hairline inset | HorizontalDivider | Only meaningful grouping |
| Card/hero | 20 group / 28–32 hero | 20 group / 24–28 hero | One focal container; no nested decoration |
| Progress | Inline linear or meaningful ring | Material progress | Determinate only if data known |
| Chart | Clean ring/bar/line only with source data | Native-style data viz | Labels and textual alternative; no fabricated trend |
| Toast/snackbar | Short clear feedback, unobstructed | Snackbar | Undo only if source truly supports reversible action |
| Skeleton | Same layout dimensions, subtle/static reduce motion | Same | No flashing or fake delay |
| Empty | Meaningful message + optional source action | Same | Filtered empty different from no records |
| Error/offline | Inline recovery/retry; retain known data | Same | Don't silently lose drafts or assert success |
| Sheet/footer | Radius 32 top / pinned CTA | 28 top / pinned CTA | Safe areas and keyboard, single modal |
| Attachment/voice | Source-supported composer action | Material controls | Upload/recording/pending/fail/cancel if source exists |
| Document | Full document, fit/readable zoom | Same | No clipping; actions only supported |
Focus on optical alignment: system glyph 20–24, separate hit target. Spacing 8 between sibling controls, 12 within group, 16 content padding, 24 section break. Long translated labels wrap. Hit areas never overlap. Test source action reachability from actual app controls, not just external Flow selector.
