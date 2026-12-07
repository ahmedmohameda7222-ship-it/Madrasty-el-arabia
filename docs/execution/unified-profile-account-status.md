# Unified profile execution ledger
Base: ef535d9b31d8a9507870365c6bbf355ad3e7d666
Branch: feat/unified-profile-account-management
Owner approved P0–P8 and conditional squash merge after verification. No production migration is authorized independently of acceptance.

## P0
- Exact main verified; branch created via GitHub connector, no force push.
- Local checkout unavailable: container DNS cannot resolve github.com; local Node 22 does not match required 24, pnpm absent.
- PR #37 candidate 05c089088d2e458c9195ea9dfd9f76e2d55c3e23: Performance successful; Prelaunch and UI remediation skipped. Not a complete exact-main baseline.
- Ruling: use branch-scoped GitHub CI (existing same-repository guard retained; checkout exact head) to obtain executable evidence. Do not mark skipped jobs as verified.
- Plan source: Madrasty_Profile_Account_Implementation_Plan.md approved in conversation; P1 profile self-service, P2 secure credential changes, P3 password controls, P4 role-aware UI, P5 header/back, P6 settings/family links, P7 visual QA, P8 whole-branch review and exact-head CI.

## P1
Pending RED test for staff self profile and guardian name. No production code or migrations changed.

## Remaining
P2–P8 pending. Merge prohibited until verified.

## P1 RED / implementation
- RED verified: https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/47713514268/job/146284457095 — 5 old policy tests passed; new staff record missing and guardian name PATCH 422 failed as intended.
- Ruling: fixture and original Hauptadmin may lack a staff row. Add private account fallback fields only for authenticated admin, not fabricated staff records; cost if wrong is inconsistent personal data if later provisioned as staff. Existing active staff row retains its own name/revision; institutional grants unchanged.
- Implemented additive migration, self-profile schema, API and provider login email. Green pending.
- CI runner port conflict in guardians route job 146284457388; not a product-code failure; rerun on candidate.

## P1 GREEN
- Prelaunch domain acceptance on 4ec786d: https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/47714084024/job/146286279946 — 7 policy tests passed, including both new profile tests; all domain suites passed. Web build and Android debug passed on same commit.
## P2 and P3 RED
- Test-only d6b1070: https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/47714687789/job/146288193660 — password endpoint 404 instead of 401; missing eye icon in Chromium and WebKit. New isolated job also lacked main synthetic actor seeding; fixed by explicit school.seed() in applicable test cases. Do not treat unseeded profile UI tests as valid RED.
- P2 implementation prepared in 0a57055: strict password contract, fresh proof, rate limit, original MFA gate, session cutoff before and after password update, global logout, localized email callback; isolated acceptance pending. Older AAL2 provider sessions may need a fresh sign-in (secure_password_change is enabled). No live auth settings or user data touched.

## P2–P6 checkpoint
- `9b30b16`: [unified profile acceptance](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/47715677591/job/146291350124): 2 profile policy tests and 2 security policy tests passed; both Chromium and WebKit passed the login eye test and all three role-profile entry/edit-cancel tests (8/8). Guardian settings test failed on the exact-text locator for a label containing a select; accessible locator fix and rerun required. Build web and Android debug passed on that historical commit, not the current candidate.
- `2c08080`: Android profile read/edit, child details, account actions, separate credentials, guardian settings and family-wide finance entry implemented; exact HEAD acceptance pending.
- Ruling: preserve ability to switch language during unsaved edits via language-only action in affected authenticated web workspaces outside the header (no push/settings duplication). Guardian legacy academic detail Back returns to Kinder rather than app settings. Public login and MFA gateway retain language access.
- Scope: no live data migration or deployment, no merge. P7/P8 pending exact-head CI, visual artifacts, email confirmation and end-to-end native verification.

## Additional P7/P8 coverage
- Exact-head domain regression revealed the expected OpenAPI operation count changed 281→282; corrected count and explicitly asserted the new operation. No uniqueness check removed.
- Added double-confirmation isolated Mailpit email-change test, provider config parity, password reset visibility, Android child class display and eye checks, Arabic/German light/dark screenshot matrix. These additions require fresh CI evidence; no merge claimed.

## Continuation 2026-12-07
- On 895197c, Prelaunch 15/20 jobs green, including Android debug, native authenticated journeys and both native language/visual suites; five jobs failed. [Prelaunch](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/47717178803).
- Email change RED at account-security.test.ts:93 in two jobs: provider accepted new mailbox after one confirmation. Production config already sets enable_confirmations=true; disposable stack lacked it. Upstream Auth documents this coupling (https://github.com/supabase/auth/issues/2600). Ruling: align fixture enable_confirmations with checked-in configuration, strengthen provider identity assertions, and require an actual passing dual confirmation test; no live settings touched. Hosted auth config parity still needs verification.
- Performance-domain run returned 401 instead of 403 for unassured admin. Assert AAL1, reject either authorized denial code, verify old credentials unchanged; do not allow success.
- Guardian settings locator failed twice; explicit label association rather than loosening test. Family browser tests failed because family-wide links shared child-specific CSS selector; separate scopes, assert no revoked child IDs. Keep family-wide links even when selected child is revoked, consistent with prior More access; backend still enforces permissions.
- Chat tests referred to removed gear; assert profile link and absence of old gear, retain all geometry and attachment checks. Move screenshot upload to actual unified acceptance job. Exact-head green pending.

## P7 refinement and verification
- c74673c [unified-profile-acceptance](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/47718389573/job/146299992888) passed 5/5 API and 16/16 browser cases. Both email confirmations required in aligned isolated provider. Prelaunch 19/20; sole failure Kotlin plugin repository resolution in family-native-visual (320), not a compilation error. 24 actual web screenshots captured; WebKit contact sheet reviewed in 320px Arabic/German light/dark. German section edit action wrapped; bottom sections not captured by document screenshot because content scrolls inside shell.
- 36950e3 adds responsive profile title/action, RTL password padding, associated password labels, explicit dual-mail confirmation copy, re-login/draft-loss warning, profile discard guard, teacher read-only assignments and safe family return parameters.
- Follow-up adds actual web save/reload/restore for all personas, cancellation and logout confirmation checks, independent password field visibility, additional web screenshots and Android guardian save/restore/credential screen screenshots. Android teacher assignment summary and dirty-edit confirmation added. All changes need exact-HEAD verification. Physical-device testing and deployed provider config not verified; no merge or production migration.

## Extended P7 acceptance
- Added role-matrix native journey using real sessions and existing MFA, actual save/cancel/reload and screenshot captures of login, profile, edit, child, email/password and settings in two languages/themes at the existing 390dp emulator. Browser matrix at 320/390/1280 and both browsers; added explicit RTL eye-padding/heading checks, real preference saves, password mismatch rejection before network, and profile-return check. No production code changes in this acceptance commit. Native 320dp profile-specific capture still requires a separate run; existing family/communication 320dp tests do not establish profile visual acceptance.

- Native fixture review: synthetic root deliberately has no staff row or display name; enter required synthetic name via actual editor before exercising phone save. Extended positive fresh-AAL2 password change and new login MFA/restore checks for the second disposable admin; no live credentials involved. Exact final CI pending.

- Whole-branch password field inventory found legacy invitation/activation and direct staff creation fields. Reused the same masked accessible eye component for web invitations, direct staff creation and native invitations, retaining password policies and existing enrollment routes. Credential forms now explicitly use POST before hydration. No unrelated workflow redesign.

- 26de65d: domain acceptance passed including six account policy tests (positive admin MFA password change, double-confirmed email change, session revocation). Prelaunch 18/20. Web role journeys failed only after save/restore at global alert locator collision with Next route announcer (actual mismatch message rendered); Android 8/9, new matrix failed matching dialog dismissal by ancestor/label. Scope web assertion to form; resolve localized dialog labels before opening and give dismissal stable semantics tag. Assert displayed localized label and retained edited phone after dismissal. No acceptance removed. Re-run exact candidate.

## Regression closure: 3b2492b
- Prelaunch 19/20, unified profile acceptance green; UI fixture 63/67, performance 12/14 jobs. Native 7/9: role matrix saved twice (PATCH 200) but timed out after restore waiting for edit action; independent attendance test had Compose SlotTable disposal exception. Preserve both tests. Prevent edit action reappearing with stale revision while save reloads; test waits for rendered confirmed value before second save.
- Ruling: preserve first-run setup language switch with the existing inline language-only control, not the removed header gear. Relocate dual-role switch test to Profile and public settings-sheet geometry/focus test to login; verify authenticated settings tab and absence of duplicate header trigger. Keep teacher attendance link test against actual section (not obsolete details). Eye uses shared pressable style with position-preserving transform. Dev-only prewarming for observed HMR cancellation; production navigation remains cold. Exact-head tests pending.

## Original-plan recovery and P7 viewport gate (2026-12-07)
- Owner supplied the complete 29-task plan and explicitly authorized continuation. Preserved original plan at `docs/superpowers/plans/2026-12-06-unified-profile-account-management.md`; its planning-time status is historical, this ledger controls execution status.
- Ruling: retain the existing isolated branch and GitHub CI because local github.com DNS remains unavailable and local Node 22/pnpm missing. Do not claim a local baseline, test run or independent reviewer. Cost if wrong: remote-run feedback is slower and visual artifacts need separate retrieval.
- On 84b38d7, actual current logs show native role matrix fails at AuthenticatedJourneyTest.kt:155 (cancel after phone edit not displayed), finance-native-visual (320) fails two window-focus/Back/clipboard tests, communication-native-visual (320) fails Compose plugin marker resolution before instrumentation, and both browser performance integrations fail navigation assertions in different existing workflows. Preserve all acceptance assertions; these are not green.
- P7 acceptance gap: the real authenticated Android job had only 390dp. Add 320dp isolated matrix alongside 390dp, keep all nine native journeys and independent media acceptance per size, assert actual emulator overrides and preserve partial screenshot artifacts on failure. 320dp uses existing AOSP image strategy; 390dp Google APIs remains unchanged. No production changes in this commit; exact-head verification pending.

## P7 repeated Android failure and concurrent-edit regression gate
- On c6fd89e, native 320dp real journeys 9/9 passed ([job](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/47728074826/job/146330850945)); 390dp repeats the exact displayed-cancel assertion after phone replacement ([job](https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia/actions/runs/47728074826/job/146330851062)), while 8 other journeys passed. Both finance native widths and domain acceptance green on that SHA. Fixed the production edit layout: bounded scrolling fields and a visible action footer, with test requiring both Save and Cancel displayed immediately after text entry. Root-cause hypothesis is IME/focus-driven scrolling; do not mark fixed until both widths pass. Existing discard/restore assertions remain.
- P4 review found uncontrolled inputs retain their original edit values but the PATCH closure uses a potentially newer background-loaded revision. Added a genuine delayed GET plus concurrent PATCH browser regression with isolated disposable guardian, expects 409 and no loss of the other writer. This is intentionally a test-first commit for the web bug; observe RED before modifying ProfileEditor. No auth settings, live data or deployment changes.

## P4/P7 follow-up after 2deb8f8
- Prelaunch 18/21 green. Both native widths failed only the legacy German guardian journey at line 270: it calls performScrollTo on the now fixed Save footer (no scroll semantics parent). The other 8/9 journeys, including the new role matrix, passed on each width. Replace the two obsolete scroll calls with explicit displayed/enabled assertions and actual clicks. Do not remove any mutation or persistence assertions. Exact-head green still pending.
- Unified web acceptance: 9/10 Chromium and 9/10 WebKit (18 existing cases passed). The newly added concurrent edit regression timed out rather than reaching its 409 assertion; this is NOT a valid RED for the defect. Gate all initial GETs, including React Strict Mode effect restarts. Snapshot the revision when the user enters self or child edit; ignore obsolete pre-save responses. Retain the real fixture PATCH and 409/no-lost-write assertions. Fresh browser evidence required.
- P2 boundary fault tests: 5/5 isolated local Node tests exercised first/second cutoff, provider mutation and revocation ordering; extracted the same production sequence into the tested helper, without changing credentials or revocation policy. These are injected failures, not actual hosted-provider outages. Actual isolated Auth acceptance remains required.
- Reviewed 85 native 320dp screenshots at c6fd89e and the exact Ionicons/Material icon geometry and licenses. Read-only hosted Supabase function review confirms existing session cutoff and actor checks. Hosted Auth config parity and physical-device tests remain unverified. No live DB or deployment modifications, no independent reviewer.
