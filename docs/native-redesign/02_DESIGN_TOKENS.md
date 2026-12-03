# Academic Blue semantic tokens

**Status:** Design proposal for owner review, 2026-12-03. No implementation authorized by this document. Values are project recipes, not claims of Apple or Google requirements. See 18_DECISIONS.md.

Exact proposal, subject to rendered contrast and owner approval. Do not hard-code screen-local color values.
| Token | Light | Dark | Purpose |
|---|---|---|---|
| canvas | #F7F5EF | #121212 | root/background (dark locked) |
| surface | #FCFBF7 | #1C1C1C | content |
| elevated | #FFFFFF | #252525 | sheet/raised focal content, pure white only isolated if necessary |
| inset | #EDEEEA | #303030 | secondary group |
| primary | #365D91 | #AEC7F0 | action/selected |
| onPrimary | #FFFFFF | #142B4A | filled text |
| primaryContainer | #DCE7F5 | #293D59 | tonal selection |
| onPrimaryContainer | #203C62 | #DCE7F5 | tonal label |
| text | #202521 | #F2F1ED | primary |
| secondaryText | #626864 | #B1B1B1 | secondary |
| separator | #DEDFD8 | #353535 | subtle noninteractive |
| outlineInteractive | #7C858C | #888888 | meaningful boundary/focus |
| successText | #246B46 | #9AD5B2 | status, not accent |
| successContainer | #E0EEE4 | #233C2E | semantic tone |
| warningText | #80570D | #F3C77A | warning |
| warningContainer | #F5E9CE | #46381F | semantic tone |
| errorText | #A43138 | #FFB4B7 | error/destructive |
| errorContainer | #F9E4E4 | #48292C | semantic tone |
| infoText | #365D91 | #AEC7F0 | informational |
| scrim | rgba(0,0,0,.32) | rgba(0,0,0,.48) | modal |
| disabledText | #777A75 | #8E8E8E | noninteractive |
| disabledSurface | #E8E9E5 | #303030 | noninteractive |
Native platform system semantic roles preferred where available; custom brand uses these mappings. Native API values may vary; document exceptions. Do not use pale accent text on white. Verify contrast of actual composed glass and imagery (normal text >=4.5:1, large >=3:1, essential nontext >=3:1 where applicable). Never use color alone.
## Type (logical pt/dp/sp, CSS px in preview)
| Role | iOS size/line | Android size/line |
|---|---|---|
| Large title | 34/41 semibold-bold | 32/40 regular-medium |
| Page title | 28/34 semibold | 28/36 |
| Section | 22/28 semibold | 22/28 |
| Row title/body | 17/22 regular | 16/24 |
| Secondary | 15/20 | 14/20 |
| Caption | 13/18 | 12/16 |
| Tab label | 11–12/15 | 12/16 |
| KPI | 32–40/40–48 tabular | 32–40/40–48 tabular |
Use system SF/Arabic fallback or Roboto/system Arabic (no redistributed font). Dynamic text reflows; do not constrain Arabic to Latin baseline. Numbers LTR isolated where appropriate. 4,8,12,16,20,24,32,40 spacing; 44pt iOS and 48dp Android min target. 
## iOS prototype glass recipe
Default control light tint rgba(252,251,247,.72) / dark rgba(37,37,37,.72), backdrop-filter blur(20px) saturate(1.25) as heuristic. Subtle 1px highlight only glass edge, low contact shadow only for floating control. Stronger opaque fallback #FCFBF7/#252525 for unsupported or reduced transparency and insufficient contrast. No full-screen animated blur. Exact glass parameters must be judged over matched busy and plain content, not copied from Apple.
## Android mapping
primary/onPrimary, primaryContainer/onPrimaryContainer, surface, surfaceContainer, surfaceContainerHigh, onSurface, onSurfaceVariant, outline and error map semantic colors. M3 ripple/state layer and tonal elevation; no backdrop blur. Disabled, focus and press use native component defaults where possible. Dynamic wallpaper palette is not enabled by proposal (identity consistency); discuss separately if desired.

## Owner-approved hero exception (D08, 2026-12-04)
| Token | Light | Dark | Usage |
|---|---|---|---|
| adminHero | #2355A0 | #2355A0 | Notebook Hero B only |
| onAdminHero | #FFFFFF | #FFFFFF | hero title/value |
| adminHeroSecondary | #DCE7F5 | #DCE7F5 | secondary highlights |
| adminHeroCTA | #FFFFFF | #FFFFFF | primary hero capsule |
| onAdminHeroCTA | #2355A0 | #2355A0 | capsule label |
Calculated solid-color ratios white/deep-blue 7.30:1, secondary/deep-blue 5.83:1. These are not rendered contrast results. Preserve original notebook artwork and theme base. No tonal candidate comparison required unless actual visual defect warrants owner review.
