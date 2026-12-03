# Preliminary contrast calculation — Academic Blue

Date 2026-12-03. Derived from exact solid color hex tokens in 02_DESIGN_TOKENS.md using WCAG relative luminance (linearized sRGB, ratio (lighter + 0.05)/(darker + 0.05)). Calculated with local Python; 22 pairs, each above 4.5:1. This is not a rendered contrast or accessibility audit.

| Light foreground / background | Ratio |
|---|---:|
| #202521 / #F7F5EF | 14.29 |
| #626864 / #F7F5EF | 5.23 |
| #202521 / #FCFBF7 | 15.05 |
| #626864 / #FCFBF7 | 5.51 |
| #365D91 / #F7F5EF | 6.15 |
| #365D91 / #FCFBF7 | 6.48 |
| #FFFFFF / #365D91 | 6.71 |
| #203C62 / #DCE7F5 | 8.91 |
| #246B46 / #E0EEE4 | 5.36 |
| #80570D / #F5E9CE | 5.30 |
| #A43138 / #F9E4E4 | 5.61 |

| Dark foreground / background | Ratio |
|---|---:|
| #F2F1ED / #121212 | 16.58 |
| #B1B1B1 / #121212 | 8.74 |
| #F2F1ED / #1C1C1C | 15.08 |
| #B1B1B1 / #1C1C1C | 7.95 |
| #AEC7F0 / #121212 | 10.91 |
| #AEC7F0 / #1C1C1C | 9.92 |
| #142B4A / #AEC7F0 | 8.29 |
| #DCE7F5 / #293D59 | 8.81 |
| #9AD5B2 / #233C2E | 7.13 |
| #F3C77A / #46381F | 7.18 |
| #FFB4B7 / #48292C | 7.65 |

Minimum 5.23. Actual glass tint, background image, blur, focus, disabled/pressed states, component boundaries, selection, semantic icon contrast, typography, screen readers and device checks not measured here. Check actual worst-case composed surface and opaque accessibility fallback after design approval. No full WCAG compliance claim.
