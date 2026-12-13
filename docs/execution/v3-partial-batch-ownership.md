# PR 51 partial-case batch ownership

This is a routing index of the 45 remaining partial cases, not a result promotion. All rows retain the complete frozen case, additional consumer bindings, applicable variants, and Final requirements. Batch 1 and Batch 2 completed; verified intake is in the continuation ledger. Each wave shares owner or actual condition, and already confirmed artifacts are reused only within their verified scope. The 49 unreconciled and 2 actual-device cases remain separate.

## appearance-theme-type-reflow

| Frozen case | Owner IDs (primary) | Required outcome |
| --- | --- | --- |
| UI-T01-01 — Semantic light/dark palette | AK-089, CS-003, CS-002 | Approved D01 pairs, text >=4.5:1 (large >=3:1), no white icon on dark-mode mint primary; state meaning conveyed by text/icon |
| UI-T01-03 — Essential outline and focus contrast | AK-084, CS-003, CS-006 | Outline/focus essential >=3:1; decorative separator not used as sole outline; 2px/2dp visual focus target where supported |
| UI-T01-05 — Standard surface and group grammar | WF-066, AK-073, WF-035, AK-042, WF-023 | Standard card radius 20/16, padding 16, card gap 12, section gap 24; related rows grouped; independent publication cards retained |
| UI-T01-06 — Row hierarchy and conditional chevron | WU-007, AK-084, WU-010, AK-086 | Chevron 16 only on navigable row; value/fact not presented as link; inset separator under text; trailing critical value readable |
| UI-T01-07 — Stable avatar and fallback | WF-051, AK-056, WF-026, AK-035, WF-056, AK-062 | 40 standard/48 inbox/80 profile box stays stable; current initial or neutral icon; no stale previous image |
| UI-T01-09 — Brand and icon meaning | WU-005, WU-001, AK-088, AK-001 | Existing school identity retained; consistent action meaning, localized label for icon-only action; directional arrow mirrors, media/logo do not |
| UI-T01-10 — Typography tokens at rendered consumers | CS-003, CS-004, AK-089 | D01 role values including body 17/24 web, 16/24 Android, caption 12/16, Arabic normal/supporting >=1.5 and no clipping |
| UI-T01-12 — Theme continuity and first paint | CS-003, CS-002, AK-089, WU-013, AK-064 | Correct active D01 palette on first stable render; explicit preference overrides OS; no avoidable opposite-theme app frame, no route/scope/draft reset or write. |
| UI-T12-01 — 320 reflow and text scaling | WU-013, AK-088, WF-007, AK-010, WF-056 | No page-wide horizontal scroll except documented grid region, essential values readable, actions reachable, row grows; zoom not disabled |
| UI-T12-02 — RTL direction and bidi isolation | WU-008, AK-083, WU-005, AK-088, WU-010, AK-086 | Logical start/end mirrored, actual media/logo/play unchanged, mixed IDs isolated, accessible Arabic/German names |
| UI-T12-11 — Calendar caption and natural long-text wrapping | CS-009, CS-003, CS-006, CS-010, WF-061, WF-037, WF-076, AK-071 | Caption >=12/16 base, weekday >=12, buttons D01 token; natural wrapping/hyphenation for ordinary words, emergency breaks for genuinely unbreakable IDs only; no clipped essential text or page overflow. |

## shell-scope-and-scroll

| Frozen case | Owner IDs (primary) | Required outcome |
| --- | --- | --- |
| UI-T01-04 — Selected state semantic marker | WF-002, AK-005, WF-034, AK-042 | Selected indicator beyond tint plus correct semantic selected state, exactly one selected for single selection |
| UI-T03-01 — Root header priority and scope row | WU-013, AK-088, AK-064 | At most two trailing actions; notifications first and account second when present; profile/settings/role remain reachable; scope row directly below title |
| UI-T03-02 — Screen mode and tab visibility | WU-013, AK-064, WF-042, WF-018 | Matches V2.1 mode table: root/valid browse retains tabs, task/account/thread/media hides, correct caller and no duplicate title |
| UI-T03-06 — Scroll ownership | WU-013, AK-088, WF-013, AK-019, WF-018, AK-025 | One vertical owner per pane; explicit timeline/table/overlay exception; header stable, no nested scroll trap |
| UI-T03-07 — Adaptive pane actual width | WF-051, AK-056, WF-026, AK-035, WF-037, AK-044 | Split only when existing context supports it and list>=320/detail>=360/gap24 fit; otherwise single pane, no overflow |
| UI-T03-10 — Account and public/security screen modes | WR-004, WF-057, WF-056, AK-065, AK-062, WU-013, AK-064 | Account standalone, public/security/task modes have no main tabs; existing actions and password-only admin workflow retained; exactly one meaningful heading/back where applicable; no private data shown signed out; keyboard-safe shared frame. |
| UI-T04-01 — Authorized root destinations | WU-013, AK-064, AK-088 | Matches pinned baseline role/capability order; no Guardian More, unauthorized access unchanged |
| UI-T04-07 — Session and role switch isolation | WU-013, AK-064, WU-002 | Old private content hidden immediately, stale response cannot paint, transient state cleared, no new persistent snapshots or private metadata |

## action-feedback-and-editor

| Frozen case | Owner IDs (primary) | Required outcome |
| --- | --- | --- |
| UI-T02-08 — Button hierarchy and states | CS-003, AK-084, WF-042, AK-049 | Primary min50/48, secondary min48, only one visual primary per group; destructive semantic style and existing confirmation; disabled no action |
| UI-T02-10 — Full inventory target sweep | WU-013, AK-088, CS-003 | Every visible interactive control meets target except documented D12/dense exceptions, no overlapping hits, all exceptions listed with alternatives |
| UI-T03-05 — Sticky action keyboard fallback | WF-042, AK-049, WF-056, AK-062 | Field/error and existing action visible above IME or normal-flow reachable; no covered focus/duplicate save |
| UI-T04-04 — Dirty editor exit guard | WF-007, AK-010, WF-013, AK-019, WF-056 | Existing dirty/offline policy invoked before commit; cancel retains value, focus and context; no silent discard |
| UI-T05-01 — Busy button stable geometry | WF-056, AK-062, WF-042, AK-049 | Original visible/accessibility name retained; reserve spinner20+gap8 inline slot in both states or native equivalent; icon-only same box; no jump beyond <=1 rounding, no min target rounding; label wraps identically; progress announced once, no duplicate mutation. |
| UI-T05-05 — Snackbar placement and timing | WU-004, AK-081, WU-010, AK-086 | Simple ~3s target, action-bearing >=8s and platform accessibility adjustment, persistent critical outcome; no covering composer/CTA |
| UI-T05-06 — Feedback deduplication and scope clear | WU-013, AK-064, WU-004, AK-081 | One noncritical notice at a time, duplicate coalesced; old scope notice cleared |
| UI-T07-02 — Finance filter and scope selection sheet | WF-039, AK-038, WF-070, AK-082 | Web medium60%/expanded<=94% when appropriate; native detents, radius28, no lost selection, content scroll wins until top |
| UI-T07-06 — Sheet keyboard height and focus return | WU-003, AK-084, WF-061 | Actions and focused field visible; expanded or normal-scroll fallback; opener restored or authorized heading fallback |
| UI-T07-07 — Dialog action priority | WF-056, AK-062, WF-061, AK-071 | Explicit destructive verb, safe cancel where applicable, gap12, radius24/28, exact existing action only on confirm |
| UI-T12-03 — Keyboard focus and accessible alternative | WF-061, AK-084, WF-026, AK-035, WU-013 | Visible/unobscured focus, logical order, no trap outside modal; gesture alternate reaches same allowed action |

## financial-domain-and-numeric

| Frozen case | Owner IDs (primary) | Required outcome |
| --- | --- | --- |
| UI-T06-02 — Money parsing and date/ID preservation | WF-042, AK-049, WF-033, AK-085 | Exactly existing minor units/date/locale serialization; IBAN/ID LTR isolation; no new trim/normalization |
| UI-T06-09 — Read-only versus disabled and credential workflow | WF-057, AK-065, WF-029, AK-037 | Password-only admin login, existing bank permission and current-password proof preserved; no MFA/QR/authenticator restored; read-only contrast, disabled inert; no auth/business code changes. |
| UI-T08-06 — Confirmed KPI motion and reduced motion | WF-035, WF-036, AK-043, AK-077, WF-077 | Confirmed decorative roll max500, authoritative final exact value accessible immediately; unknown not zero; unit change direct; no animated editable value |
| UI-T12-06 — Existing numeric hierarchy and data accuracy | WF-035, WF-036, AK-043, WF-001, AK-012 | KPI36/44, secondary24/32, true zero distinct from unknown, currency/sign unchanged; existing chart data only, textual alternative |
| UI-T12-13 — Chart and numeric presentation consumer | WF-035, WF-036, AK-043, WF-037, WF-077, WF-001 | Existing unit, sign, values and calculations unchanged; no fake chart or unknown-as-zero; chart visual contract D14 and no animation on each refresh; reduced motion immediate. No new metric or query. |

## async-data-owners

| Frozen case | Owner IDs (primary) | Required outcome |
| --- | --- | --- |
| UI-T09-07 — Refresh with existing valid data | WU-004, AK-081, WU-009, AK-077 | Authorized old data remains visible, indicator does not move anchor, failure retains permitted data with warning |
| UI-T09-14 — Profile cold-load and stale identity | WF-056, AK-062, WU-004, AK-081 | Avatar80 header and grouped facts placeholder matches eventual profile only at real cold branch; no fake name/value or new fetch; warm data retained where authorized; never previous identity after scope change. Synchronous branch recorded N/A, not fabricated. |

## motion-comms-and-review

| Frozen case | Owner IDs (primary) | Required outcome |
| --- | --- | --- |
| UI-T08-04 — Press feedback and action interruption | WU-013, CS-003, AK-084 | Local feedback target <=100ms, eligible web scale .98 and 90/140ms targets; native ripple; new action not blocked; canceled state clears |
| UI-T08-09 — Gesture axis lock and cancellation | WU-009, WF-026, AK-035, AK-025 | Only intended local gesture after threshold; ambiguous diagonal waits without blocking scroll, never steal native scroll; cancellation resets with zero commits. Native built-in system gestures retain defaults. |
| UI-T08-12 — Reduced motion end-state equivalence | WU-013, CS-003, AK-089, AK-084 | Nonessential custom motion immediate, no stagger/rolling/blur change; same final state and focus; meaningful progress retained |
| UI-T11-02 — Swipe reveal follows finger | WF-026, AK-035 | Continuous trailing reveal, correct logical direction, resistance .20 max24; open at half width or correct same-direction>=800 after>=10; opposite direction settles closed; one open row; all existing actions accessible via explicit tap/menu/long press, no action on release. |
| UI-T11-07 — Composer and mic/send transitions | WF-018, AK-025, WF-020, AK-027 | 44/48 hit and min composer, gap8, input grows <=140 or available then scroll; mic/send180 custom crossfade; existing send behavior, visible action |
| UI-T12-05 — Localization copy and exceptional screens | WF-058, AK-067, WF-053, AK-059, AK-069, OF-004 | No untranslated control, duplicate redundant headings or fake OS permission; preserve policy/actions and current communication language |
| UI-T12-08 — Performance baseline comparison | WU-013, AK-064, WF-007, AK-010, WF-018, AK-025 | Report median/p95 nearest-rank and frame/missed-frame data; press feedback p95<=100ms; no new artificial wait/duplicate request or visible stalls; block reproducible latency regression>max(10% baseline p95, one frame interval) or missed frames +>2pp in both pairs; uncertainty documented; lab not field INP; real field p75<=200ms only if available. |
| UI-T12-09 — Approved visual reference and state comparison | AK-089, CS-002, AK-088, WU-013 | Every applicable target and consumer assertion met; no self-approved golden or candidate-as-target; missing owner/reviewer proof is VISUAL_REVIEW_PENDING; no unapproved pixel target invention. |

## Active evidence waves

- Batch 1: 29a792ed / 49057400483 — Directory, Timetable return, dirty and cold theme, Basic Payment. 10 exact passes; 7 Basic Payment REDs before held submit. T09-08 and T10-06 closed after cross-platform reconciliation.
- Batch 2: 555a1b43 / 49057804586 — held actual final Import and revised Invoice issue, both compact widths. 4 exact passes; mapped shared final response holds, T06-10 closed after independent historical receipt and additional owner reconciliation.
- T01-08 closed using 15 independently checked prior artifacts; no duplicate runtime jobs. Full Final remains separately pending.

## Next cohorts (remaining 45 partial cases)
- A — appearance/theme/type/reflow and shell/scope/scroll (19): existing shared owners; confirm P1-01 state pairs and theme startup, plus remaining header/mode/pane and scale requirements.
- B — action-feedback/editor and financial-domain/numeric (16): isolate the 7 payment REDs in one bounded test-only wave, then shared remaining busy/focus/target/receipt/numeric owners. Reuse 4 passing final holds.
- C — async-data owners and motion/comms/review (10): remaining verified-data refresh/Profile, reduced motion/gestures/performance and independent review. Combine compatible missing witnesses with A/B whenever scope permits. No new claim from these routing counts.

- Active bounded B-subwave: V3_ANDROID_BATCH_PAYMENT_RENDERING_REDS — exactly seven still-unqualified Basic Payment width/locale/font variants; new strict real paragraph/raster and idle viewport recovery. No green sibling replay; wait for actual hosted results before closure.

- 0952a22/49060222211 completed: A390 AR100 exact pass retained, six viewport/geometry REDs. V3_ANDROID_BATCH_PAYMENT_SETTLED_VIEWPORT selects just those six, invoking actual IME Done before idle snapshot and retaining every strict raster, geometry and authority requirement. No product mutation or T05-01 promotion.

- Owner-directed deferral: 1329f1c/49061274361 finished 5/6 green; 7/8 Basic Payment profiles have passing runtime results overall. Stop isolated A390 DE200 Payment retests (150913800557/16653874170, idle display assertion). Keep T05-01 partial, tests and Final gate intact. Switch active priority to independent cohorts A/C and remaining B owners; do not make this one lane a prerequisite for their execution. See continuation ledger for exact scope and owner ruling.

- Independent intake: signed direct Roster replacement (3 profiles), Staff type (WI/WD), Guardian invoice type and actual trusted Chat URL/photo (3 each), Native Staff field-purpose (2) and Native Account dialog crops (2) independently recovered and mapped; remaining additional consumer assertions are explicitly not inferred. Start separate V3_WEB_CALENDAR_NAV_TARGETS, 3 exact locked signed Web lanes for UI-T02-01 (both locales, 320 plus standard width, genuine edges, no writes). No Payment retest.

- 73db771/49063594617: all three exact Calendar navigation target jobs passed; independently validated 24 PNG hashes, 12 locale/width samples and measured 44/48 minimum targets, 8 gap, intended edge transitions, localized Close and zero writes. T02-01 branch-closed; 33/130 including G1 fallback, 46 partial. Close control stretches with the header at narrow widths; this is a separate observed visual polish issue, not a failed minimum-target predicate. No Final admission.

- V3_WEB_SIBLING_BOUNDARY_AND_CALENDAR_CLOSE: independent T02-09 actual Web Inbox and Family sibling owners × 3 profiles, plus three affected Calendar square-icon regression lanes. The existing Calendar CSS stretch was measured/observed before the limited visual correction. T02-09 remains partial until the exact signed Web and Native owner bindings pass; no Payment retest, no new acceptance credit before evidence.

- V3_ANDROID_SIBLING_BOUNDARY: four exact Native lanes (actual Inbox and Family sibling owners × 320/390), bilingual physical edge taps, measured non-overlap, exact permitted destination and independent read-only host. Runs in parallel with 1c13cc9 Web cohort; T02-09 remains partial until signed artifacts are verified.

- Verified all three square Calendar Close regressions (1c13cc9/49066055208); WA/WI Inbox and WI Family signed exact passes independently inspected. Actual WA Family payer height 44 vs 48 is a scoped visual RED; V3_WEB_FAMILY_PAYER_TARGET_WA corrects only the Android Web min target and replays its exact original lane. No green sibling replay. Keep Native 49066575048 running independently.

- Verified all six Web T02-09 sibling lanes (including WA corrected 48px and both WD lanes); exact archives and captures recorded in continuation. Native 49066575048 shared compile passed; four real runtime lanes still pending. T02-09 stays partial, 33/130 unchanged.

- Native 49066575048: all four RED (Inbox unmerged localized matcher, Family target size). Test-only diagnostic retry uses prior proven merged action matcher and reports numeric dp bounds while retaining all assertions; no Web rerun and no case promotion.

- Independently validated historical T09-14 Web warm and stale-scope switch three profiles (49049655098, six captures); Native stale-scope/other registered consumers still open. V3_WEB_ADAPTIVE_THREAD_PANE adds three exact T03-07 Conversation owner lanes while Native T02-09 runs; no whole-case credit before verified evidence.

- Native T02-09 verified A390 overlap RED and A320 Family size RED; product corrections limited to sibling action placement and explicit payer min target. Re-run four exact native lanes, unchanged strict assertions and numeric diagnostics. Web T03-07 three lanes independently running, no case promotion.

- T03-07 WF-026 three exact Web lanes 49069969319 passed geometry, signed thread/draft retention and zero mutations (18 original captures independently checked). Actual visual inspection found separate T11-07 short-draft clipping at 704px German Chromium. Shared Conversation width-observer correction and strict short-draft viewport measurement now require all three affected lanes to rerun. Keep T03-07 and T11-07 partial; Native/other consumers remain distinct.

- T02-09 branch-closed after six prior Web and four corrected Native owner lanes, 24 new Native captures, zero overlap/writes; 34/130 including G1 fallback. Web composer/Adaptive Pane three affected retests passed, 18 captures verified, short draft fully visible; T03-07/T11-07 remain partial. New post-split regression marker covers exact affected Native menu placement, archive and interrupted hold at both compact widths. Duplicate Family Back controls require separate caller analysis; preserve existing navigation until an exact failing behavior test. No Final claim.

- Family Back GREEN 6c0113a/49073442487: exact touch/system caller and one Back across compact A320/A390 bilingual; 0 writes. One A320 DE transient skeleton image is not counted as ready-state visual evidence. Next wave V3_ANDROID_ADAPTIVE_AND_FAMILY_REGRESSIONS: 1 exact signed adaptive Thread lane on 840dp emulator with measured constrained content widths, plus 2 affected Family sibling lanes and existing wizard regression A320. T03-02/T03-07 stay partial until remaining bindings proven.
