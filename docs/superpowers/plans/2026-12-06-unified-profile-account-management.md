# Madrasty El Arabia — Unified Profile & Account Management Implementation Plan

> **For agentic workers:** REQUIRED: use superpowers:executing-plans (Classic ChatGPT), test-driven-development, systematic-debugging, requesting-code-review and verification-before-completion. Work through every task; do not end at a CI trigger. No product implementation is authorized until the owner says Start. All checkboxes below are execution tasks, not completed work.

**Goal:** A single role-aware Profile entry point and separate app preferences, with secure self-service email/password changes on the existing iPhone PWA and Android Compose app.

**Architecture:** Keep the existing Next.js shell, Supabase Auth, SQL actor authorization and revision/idempotency model, shared Zod contracts, and Android repository/ViewModel/navigation. Reuse existing screens and APIs; extend the account profile and add one authenticated password-change endpoint. No replacement authentication stack, no native Swift rewrite, no new features outside the agreed scope.

**Tech stack:** Next.js/React/TypeScript, PostgreSQL/Supabase Auth, Zod, Kotlin/Jetpack Compose Material 3, Playwright, existing policy/integration tests. Node 24, pnpm 11.25.0 (from package.json).

**Spec:** Approved conversation decisions, reproduced in Scope below; this standalone plan is the execution handoff. Proposed repository location after Start: `docs/superpowers/plans/2026-12-06-unified-profile-account-management.md`.

**Repository:** https://github.com/ahmedmohameda7222-ship-it/Madrasty-el-arabia
**Read-only planning snapshot:** main `ef535d9b31d8a9507870365c6bbf355ad3e7d666` (PR #37, More root navigation fix); PR #36 already merged. Tree `8cab11f724bb9c5ffbc4692a63c10e696ed0898b`, not truncated.
**Proposed branch:** `feat/unified-profile-account-management` from latest verified main. Recheck HEAD at execution, never reopen merged PR #36 or overwrite new main commits.
**Status:** plan only, no branch, commit, migration, deployment or CI run created for this feature.

## Scope and design decisions

- Authenticated main headers: one profile icon instead of the settings gear for parent (`guardian` in code), teacher and admin. Keep notifications and any existing role/scope selector. Use logical trailing position in both languages; German LTR / Arabic RTL. Preserve public sign-in language access and pre-auth/admin MFA-gate flows.
- Profile: role/name, personal information (name, login email, phone, birth date, optional address); separate read and edit modes. Parent also has linked active children, each child's name/birth date/age and class where available, separate child edit action. Teacher may see assigned subjects/classes, admin sees role, all institutional assignments/permissions read-only. No avatar uploads or initials-as-photo feature. Keep simple profile outline icon.
- Profile bottom: `E-Mail-Adresse ändern`, `Passwort ändern`, existing admin MFA and `Abmelden` with confirmation. Existing multi-persona switch and existing global logout capability must not be lost. Do not add a device list or session-management product. Existing global logout can remain a secondary action within the sign-out confirmation/options, not a new section; confirm this small presentation choice at review.
- Parent `Mehr` becomes `Einstellungen` (`الإعدادات`), with only App-Sprache, Sprache für Schulmitteilungen, Darstellung, Gerätebenachrichtigungen. Keep the underlying `/school/more` route for old links and compatibility. Teacher/admin retain `Mehr`, with existing school tools and a single `App-Einstellungen` row. Remove duplicate Profile/Security/sign-out entries from More only after replacement entry points are verified.
- Parent school and finance workflows stay in Kinder. Add a clearly separate family-wide finance entry in Kinder, with all-child invoices and payments and a route to participation pauses (including unlinked/zero-child safe state). Retain per-child links and authorization. No removal of backend routes just because their menu link changes.
- Eye/eye-off as individual in-field trailing controls for login, change email current password, password change all three fields, and existing recovery/activation password fields. Default hidden; no password persistence or logs; localized accessible names, keyboard support, no layout shifts. No separate textual show-password checkbox.
- No separate email verification feature/badge, photo upload, session/device list, new help pages, unrelated redesign, changes to finance/academic semantics, or removal of MFA. Existing email-change confirmation is a required security step, not an optional feature.
- Native style: preserve current Madrasty color tokens and components; iPhone PWA uses iOS-inspired grouped surfaces and navigation, Android uses Compose Material 3. Supericons actual catalog SVGs: Ionicons (iOS-inspired, not Apple SF Symbols) `person-circle-outline`, `eye-outline`, `eye-off-outline`, `settings-outline`, `log-out-outline`; Material Symbols Android `account_circle`, `visibility`, `visibility_off`, `settings`, `logout`. Inspect existing equivalent assets first, obtain exact SVG geometry and license from catalog before integration, retain consistent sets. No unnecessary dependency or global icon replacement.
- Scope decisions made by planner: private staff phone/address rather than changing published work contact fields; authenticated password change signs out all sessions and requires re-login; guardian own display name becomes editable without changing identifiers; staff personal name editable only on own active staff profile; family-wide finance entry in Kinder. These are proposed implementation decisions visible for owner approval, not existing features. Class/subject summary only from existing authorized read model; do not invent data.

## Verified baseline facts

1. `account-profile.ts` currently returns displayName, nullable guardian and children. PATCH discriminates `guardian` and `child` only. `server/identity/profile.ts` rejects all non-guardian writes. `20261124231000_account_profile.sql` enforces guardian scope, approved child link locking and revision. Staff read currently returns only name. Existing staff table has work_email/work_phone, role, revision, effective dates; do not conflate private phone with work_phone.
2. Web `SecurityForms.tsx`, Android `SecurityScreen.kt`, `AuthRepository.kt` implement email change using `/auth/email-change` and reauthProof. `recovery.ts` implements provider verification, fresh admin factor and email confirmation. Current request hardcodes Arabic callback; address locale correctness without removing allowlist. No dedicated authenticated password-change found; recovery is distinct.
3. Web `SessionControls.tsx` and Android `SignInScreen.kt` already toggle visibility with TEXT controls. Reuse state; change presentation to eye controls. `SignInScreen.kt` also houses IdentityViewModel and AccountActions; there is no separate IdentityViewModel.kt in inspected tree.
4. More index is `apps/web/src/app/[locale]/school/[tab]/page.tsx`, not `/school/more/page.tsx`. PR #37 opens the root and displays every section. In Android More is `SchoolSettings` in `SchoolWorkspace.kt`. `SchoolShell.kt` and `InterfaceLanguage.kt` both expose gear shortcuts, including detail wrappers. Public login needs language control.
5. Existing Kinder detail exposes all child actions, including invoices, finance-reports and enrollment-stops. More still offers family-wide unfiltered finance and pause routes. Do not simply hide them. Existing contextual back uses returnChild and falls back to More; account routes need their own return semantics.

## File map (existing paths verified; CREATE paths are proposed)

### Shared contracts, database and API

| Action | Exact path | Responsibility |
|---|---|---|
| MODIFY | `packages/contracts/src/account-profile.ts` | Extend profile payload and strict self PATCH variants; retain legacy guardian/child shape |
| MODIFY | `packages/contracts/src/security.ts` | New password-change input; locale-compatible email change |
| MODIFY | `packages/contracts/openapi.yaml` | New endpoint and profile schemas; regenerate `packages/contracts/src/generated.ts` and `apps/android/app/src/main/java/de/madrasty/app/navigation/GeneratedSchoolContract.kt` via existing generator if affected |
| CREATE | `supabase/migrations/<next-free-UTC-timestamp>_unified_account_profile.sql` | Forward-only additive migration, self-only staff data and scoped functions; choose actual migration timestamp at execution after checking latest main; do not edit historical migrations |
| MODIFY | `apps/web/src/server/identity/profile.ts` | Scoped reads and per-kind writes with revision/idempotency and separate login email retrieval |
| MODIFY | `apps/web/src/app/api/v1/account/profile/route.ts` | Return role-specific own data and verified login email on explicit profile GET |
| MODIFY | `apps/web/src/server/identity/recovery.ts` | Reuse secure email workflow, locale callback, shared fresh reauthentication helper |
| CREATE | `apps/web/src/server/identity/password-change.ts` | Authenticated password change and existing revocation/cutoff integration |
| CREATE | `apps/web/src/app/api/v1/auth/password-change/route.ts` | POST contract, actor/CSRF checks, credential change and session clearing |
| MODIFY | `apps/web/src/app/api/v1/auth/email-change/route.ts` | Pass optional locale and preserve API compatibility |
| REVIEW/conditional | `apps/web/src/server/identity/session.ts`, `apps/web/src/server/identity/assurance.ts`, `supabase/config.toml` | Reuse clearWebSession, providerSignOut, requireFreshFactor and callback allowlist; change only where tests establish need |

### Web / iPhone PWA

| Action | Exact path | Responsibility |
|---|---|---|
| MODIFY | `apps/web/src/ui/Shell.tsx` | Authenticated-only Profile link; keep public header settings; role-aware last tab label/icon; profile overlay/back semantics; preserve More-root fix |
| MODIFY | `apps/web/src/ui/MoreBackLink.tsx`, `apps/web/src/ui/contextual-back.ts` | Explicit safe profile/child/family-finance return destinations, localized labels |
| MODIFY | `apps/web/src/ui/Icon.tsx` | Verified Supericons assets or reusable existing equivalents; no broad icon rewrite |
| CREATE | `apps/web/src/features/identity/PasswordField.tsx` | Shared per-field visibility toggle, accessible label and input attributes |
| MODIFY | `apps/web/src/features/identity/SessionControls.tsx` | Eye control on Login; reusable sign-out/role-switch at profile bottom, preserve draft and offline revocation logic |
| MODIFY | `apps/web/src/features/identity/ProfileEditor.tsx` | Read mode, edit mode, selected child, secure action links, empty/error/retry states |
| MODIFY | `apps/web/src/app/[locale]/account/profile/page.tsx` | Authenticated entry, load session/preferences/profile; reuse SessionControls; explicit return handling |
| MODIFY | `apps/web/src/features/identity/SecurityForms.tsx` | Split email and password forms, shared PasswordField; MFA gate retained; localized validation and feedback |
| MODIFY | `apps/web/src/app/[locale]/account/security/page.tsx` | Keep standalone security document for MFA; safe account-action selector and explicit back to Profile; direct entry remains valid |
| MODIFY | `apps/web/src/features/identity/AccountPreferences.tsx` | Settings only, remove security duplicate, reuse locale/theme/push controls |
| MODIFY | `apps/web/src/app/[locale]/account/preferences/page.tsx` | Existing staff settings entry and guardian compatibility return |
| MODIFY | `apps/web/src/app/[locale]/school/[tab]/page.tsx` | Guardian More root renders AccountPreferences; staff More retains capability-gated groups and a settings row |
| MODIFY | `apps/web/src/features/school/Families.tsx` | Family-wide finance/participation entry outside individual selection; preserve child actions |
| MODIFY | `apps/web/src/app/mobile-account-polish.css`, `apps/web/src/app/school.css` | Platform-specific profile/forms/header spacing, logical layout, dark mode and 320px widths; scope CSS to account features |
| MODIFY | `apps/web/src/i18n/ar.json`, `apps/web/src/i18n/de.json` | Role-specific navigation, accessible labels, back labels and confirmation/errors |
| REVIEW | `apps/web/src/app/[locale]/account/sign-in/page.tsx`, `apps/web/src/ui/AppSettingsSheet.tsx`, `apps/web/src/ui/PresentationLanguage.tsx` | Preserve public language control and safe login redirects; only modify if required |

### Android / Compose

For this table `K = apps/android/app/src/main/java/de/madrasty/app`; `R = apps/android/app/src/main/res` (literal path prefix).

| Action | Path | Responsibility |
|---|---|---|
| MODIFY | `K/ui/SchoolShell.kt` | `profileAction` slot, role-specific More label/icon; leave other tabs unchanged |
| MODIFY | `K/ui/InterfaceLanguage.kt` | Authenticated detail wrapper profile entry or appropriate back control, no duplicate gear; preserve signed-out language access |
| MODIFY | `K/identity/SchoolWorkspace.kt` | Profile destinations, selected child, security action routes, stack back, direct guardian settings, staff More, family-wide links |
| MODIFY | `K/identity/ProfileScreen.kt` | Native role-aware read/edit and child sections, account actions; existing Profile data load |
| MODIFY | `K/identity/AccountScreen.kt` | Reusable settings content for guardian root, remove security duplicate, preserve pending state and theme/locale behavior |
| MODIFY | `K/identity/SecurityScreen.kt` | Dedicated email/password actions, existing MFA and recovery, error and success handling |
| MODIFY | `K/identity/SignInScreen.kt` | IdentityViewModel action `changePassword`, eye on login, reusable AccountActions at profile bottom |
| MODIFY | `K/identity/AuthRepository.kt` | Authenticated new endpoint, existing request headers and sign-out cleanup |
| CREATE | `K/identity/PasswordField.kt` | Shared OutlinedTextField trailingIcon control, localized accessibility; no saved secret state |
| MODIFY | `K/school/FamiliesScreen.kt` | Family-wide invoice/report/pause callbacks and UI independent of child selection |
| CREATE (if no equivalent) | `R/drawable/ic_profile.xml`, `R/drawable/ic_visibility.xml`, `R/drawable/ic_visibility_off.xml`, `R/drawable/ic_logout.xml` | Material vector drawables from verified SVG paths |
| MODIFY | `R/values/profile.xml`, `R/values-de/profile.xml`, `R/values/security.xml`, `R/values-de/security.xml`, `R/values/identity.xml`, `R/values-de/identity.xml`, `R/values/account.xml`, `R/values-de/account.xml`, `R/values/strings.xml`, `R/values-de/strings.xml` | Arabic default and German strings; exact app settings label, visibility descriptions, new security copy |
| REVIEW | `K/identity/SessionStore.kt` | Reuse existing credential cleanup; no new session-management surface |

### Tests and verification

- Existing: `qa/policy/profile.test.ts`, `qa/identity/launch-http.test.mjs`, `qa/ops/recovery-email.test.ts`, `qa/web/ui-language-state.spec.ts`, `qa/web/ui-more-back.spec.ts`, `qa/web/ui-more-disclosure.spec.ts`, `qa/web/ui-guardian-children.spec.ts`, `qa/web/ui-guardian-native-home.spec.ts`, `qa/web/ui-sign-in-errors.spec.ts`, `qa/web/ui-production-session.spec.ts`, `qa/web/ui-readiness-routes.spec.ts`, `apps/android/app/src/androidTest/java/de/madrasty/app/school/LanguageStateTest.kt`, `.../school/NativePolishShellTest.kt`, `apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/AuthenticatedJourneyTest.kt`.
- CREATE: `qa/policy/account-security.test.ts`, `qa/web/ui-account-profile.spec.ts`, `apps/android/app/src/androidTest/java/de/madrasty/app/school/AccountProfileTest.kt`. Add contract cases in existing `qa/contracts` test convention (choose exact existing test after inspecting directory). Test fixtures must be isolated/synthetic and never use real account credentials.

## Execution order and acceptance gates

### P0 — Freeze baseline and map routes

- [ ] Fetch latest main and compare to planned SHA; inspect changed target files, existing generated contract scripts, tests/fixtures and existing icon licenses. Reconcile only conflicting assumptions; no blind overwrite.
- [ ] Create proposed feature branch/worktree and record baseline; open draft PR only after first verified implementation commit. Save plan and execution ledger under docs/execution (new `unified-profile-account-ledger.md`).
- [ ] Inventory every role/locale route and all existing More links, account actions, public gear and authenticated gear, profile/security direct links, deep links, offline/sign-out flows; record destination, caller, expected back target and permissions. Explicitly identify family-wide links before any removals.
- [ ] Run baseline relevant tests (commands below); log pre-existing failures separately. Do not mark an unexecuted baseline green.

### P1 — Extend self-profile backend and shared types (TDD)

**Interfaces:** retain GET/PATCH `/api/v1/account/profile`; add `staff` nullable personal record `{revision,birthDate,phone,address}` and preserve existing guardian/children. Add `displayName` optional on legacy guardian patch for backward compatibility; add strict `{kind:'staff',revision,displayName,birthDate,phone,address}`. Staff values are private, nullable; do not populate from published work contact data without owner consent. Add optional `loginEmail` on explicit profile GET from provider `/user`, authenticated and no-store; not `guardian.contact_email` or `staff.work_email`. Keep `schoolProfile(session)` fast for Home (no extra provider lookup). Explicit profile page may load login email through authorized GET after render, showing loading/unavailable instead of guessing. If desired teacher class/subject summary uses existing authorized effective teaching assignments, read-only, empty state if none. No role/capability/student IDs in self edit payloads except existing child target.

- [ ] Extend `qa/policy/profile.test.ts`: guardian own name/contact persists; teacher/admin can update only own profile, read after reload; child edit still guardian-only; unauthorized persona, stale revision, unknown fields, future date, overlength and inactive/revoked link rejected; unrelated profiles unchanged; no staff private phone/address in directory response. Add authenticated login email read separate from school contact email. Run `pnpm qa:policy`; verify new cases fail on baseline.
- [ ] Extend Zod contract and `profile.ts`. Reuse `commitCommand`, `hashCommand`, `withActor` and strict schemas; write handlers must branch by `kind` and actor, not UI-supplied role. Preserve existing status conventions (403/404/409 and existing validation mapping). Use private staff fields in additive migration, `app.self_profile()` and new self-only SQL mutation or compatible extension of `app.update_self_profile`; set search_path pg_catalog, explicit grants to app_runtime only, self scope, active staff row and fresh guard. Retain child-link row lock and stale checks. Keep account identity, institutional IDs, role and grants immutable. Admin AAL requirements enforced server-side. Do not broaden RLS to allow arbitrary updates.
- [ ] Generate contracts if needed, run `pnpm generate:contracts`, `pnpm check:types`, `pnpm qa:contracts`, `pnpm qa:policy`, relevant school/identity tests; verify migration on isolated DB and current older client payload compatibility. Commit `feat(identity): extend scoped personal profiles`.

### P2 — Secure password/email changes (TDD)

**Interfaces:** create strict `passwordChangeInput` `{currentPassword: string(1..1024), newPassword: string(12..128)}`; reject same password, confirm mismatch client-side, preserve password text exactly (no trimming). POST `/api/v1/auth/password-change` with active persona and existing cookie CSRF or bearer. Response 204 only after password update and application session invalidation; web clears session cookies, Android clears local tokens using existing cleanup. Proposed `changeOwnPassword(access:string, persona:Persona, input:PasswordChangeInput): Promise<void>`. Existing email change remains 202 accepted + confirm endpoint; optional locale defaults compatibly, UI sends selected locale. Existing contact email and login email are distinct; inspect delivery workflows and verify contact data remains correct, no unrequested synchronization.

- [ ] Add `qa/policy/account-security.test.ts`: valid change (old password fails, new login works, old session/refresh rejected), wrong current password (credentials unchanged), too short/too long/same, no auth, persona mismatch, missing CSRF, admin stale/non-AAL2 rejected, provider failure/timeout, duplicate submission, unchanged other account, no secrets in responses/logs. Email: current password wrong, invalid/new duplicate email, accepted pending not changed prematurely, confirmation using isolated mail capture, Arabic/German callback, actual post-confirm login email. Use isolated synthetic auth users and existing fixture cleanup. Run red tests first; if actual email capture unavailable record blocker and run configured recovery-email test separately.
- [ ] In `password-change.ts` reuse `verifiedClaims`, `providerRequest`, `authProvider`, `requireFreshFactor`, `providerSignOut`, `withRuntime` and existing `app.recover_account`/session cutoff semantics. Reauthenticate against verified provider account, verify subject matches, clean temporary reauth session. Apply rate limits via existing auth protections; avoid logging credentials or sending them to generic command/idempotency/audit stores. Define fail-closed ordering for provider update vs cutoff (cannot be atomic across systems); validate existing recovery cutoff behavior before reusing, and ensure partially failed operation never claims success or leaves old application sessions valid after confirmed credential change. No automatic retry of secret mutations. If cutoff is written first, provider update must still be authorized with held provider token and failure must be recoverable through existing recovery; explicitly test both failure sides. Use `clearWebSession` only on confirmed transition; revoke all sessions on success. Android/ web need explicit re-login and localized status. Preserve MFA and login rate limits.
- [ ] Extend existing email change to localized callback path only if allowlist permits both; preserve confirmation rules and fresh admin MFA. Verify whether provider configuration requires both email confirmations; UI must not claim completion at HTTP 202. Existing recovery remains separate. Update contract/openapi and tests. Run `pnpm qa:contracts`, `pnpm qa:policy`, `pnpm qa:recovery-email` when isolated mail configured; run `node --test qa/identity/launch-http.test.mjs` using required fixture environment. Commit `feat(auth): add verified self-service password change`.

### P3 — Password controls and security UI (Web + Android)

**Interfaces:** Web `PasswordField({id,name,label,autoComplete,required,minLength,maxLength,disabled,ariaDescribedBy})` uses native input type and icon button type=button; Android `PasswordField(value,onValueChange,label,enabled,isNewPassword=false,modifier=Modifier)` per-field local visibility. Use Supericons exact assets, preserve existing focus/IME/autofill. No real passwords in visual screenshots; demo/test values only. Native keyboard behavior preserved.

- [ ] In `ui-sign-in-errors.spec.ts` and `ui-account-profile.spec.ts`, assert login hidden by default, eye toggles type without changing value or submitting form, keyboard accessible, no text toggle, independent fields in change password, reset on route exit/submit, validation before request. Android `AccountProfileTest.kt` tests password visibility, independent field toggles, semantics and RTL. Run red tests.
- [ ] Implement shared controls and substitute all in-scope password fields (login, email change, password change, existing recovery/activation). Preserve recovery links, existing sign-in errors and MFA. Add security action selector (web existing `/account/security?action=email|password`; Android `WorkspacePage.Security` action parameter or explicit destinations); direct `/account/security` remains functional for admin gate. Explicit admin MFA reverify return to pending action without persisting secrets; if reverify requires fresh entry, preserve route and ask re-entry. Never bypass current MFA gate.
- [ ] Wire Android `AuthRepository.changePassword(currentPassword,newPassword)` and `IdentityViewModel.changePassword(...)` to the new endpoint; on success clear via existing cleanup pathway, show localized sign-in feedback; no duplicate revocation with stale token. Web uses existing headers, pending state, error mapping, revocation cleanup (including unsent-draft warning before destructive session change). Sign-in, email and password forms have back/cancel, pending-disabled submit and retry-safe errors. No confirmation badge or devices feature.
- [ ] Run targeted Playwright and Android instrumentation; commit `feat(auth-ui): native password visibility and account actions`.

### P4 — Role-aware Profile UI (both platforms)

- [ ] Write `ui-account-profile.spec.ts`/`AccountProfileTest.kt`: each persona sees own name/role/email and editable fields; read mode no editable text fields; explicit Bearbeiten enters edit mode; save/reload/cancel, stale response, blank optional fields, unsaved confirmation, zero/one/multiple children; selected child name/birthday/age correct (no first-child leakage); other child direct target blocked; teacher assignment summary read-only; admin privileges cannot be changed. Verify logout confirmation cancel/confirm and existing role switch, no photo/verification/devices feature.
- [ ] Web ProfileEditor + profile route: grouped read-only sections, separate edit view, child detail from authorized list using selected ID, explicit per-child save; no unrestricted query-based profile lookup. Render real login email and allow change only via security workflow. Add account actions at bottom using existing SessionControls. Teacher/Admin own fields use staff contract, institutional assignment read-only. Use existing async surfaces, revision and retry feedback. Android ProfileScreen mirrors content in Compose, uses current model scope and save/reload; do not persist sensitive drafts across account/persona switch. Reuse `AccountActions` without duplicated requests.
- [ ] Verify save/cancel/back/persistence on both platforms and Arabic/German; run contract/policy and targeted browser/instrumentation tests. Commit `feat(profile): unified role-aware account screens`.

### P5 — Header entry + navigation/back safety (both platforms)

- [ ] Extend `ui-more-back.spec.ts`, `ui-language-state.spec.ts`, `NativePolishShellTest.kt`, `LanguageStateTest.kt`: authenticated header profile icon exactly once for each role; no authenticated gear; public language control still available; notifications intact; profile entry from Start/Kinder/Kontakt/Kalender/Mehr returns to exact prior safe route and query; direct link fallback Start; security actions return Profile, not More; old links remain valid; native Back closes screen, no recursive profile stack. PR #37 More tab always root; switching locale/theme retains route and selection.
- [ ] Web Shell: add authenticated `profileHref`/profile entry only when `ScopedShell` supplies it; do not replace public `SchoolHeader` gear with profile link. Keep notification action. Add safe return context validated against internal locale/route allowlist, no external redirect or secret query. Avoid storing account pages as last More tab history; preserve existing tab memory. Account screens use contextual back distinct from `MoreBackLink`. Keep standalone security full-document return (prior regression fix). Role-specific last tab label from guardian only; staff unchanged. Android SchoolShell adds `profileAction`, SchoolWorkspace pushes `WorkspacePage.Profile` once, details use appropriate navigation instead of blanket gear via InterfaceLanguageWorkspace; existing preauth language and MFA remain accessible. Preserve system Back and state restoration.
- [ ] Verify direct entry, back, interrupted transitions, RTL, role switching and no route permission bypass; commit `feat(navigation): move profile to authenticated header`.

### P6 — Parent settings and safe removal of duplicated More links

**Migration of user-facing links (route URLs stay valid):** parent More root -> settings content; guardian timetable/homework/reports/exams/evaluations/activities/curriculum -> existing Kinder actions; child invoices/report/pauses -> existing child actions; family-wide invoices, finance reports and pauses -> grouped family entry on Kinder list. Notifications remain header, role switch and sign-out move profile. Staff More keeps all authorized school groups, offline attendance drafts if applicable, and app settings row. Offline drafts are not removed globally; if guardian-specific access has a genuine workflow retain an appropriate accessible entry before cleanup.

- [ ] Write route inventory assertions for all current guardian destinations, including family invoices and payment reports with no `student` filter, pauses, zero/one/multiple children and returning to family-wide Kinder state; verify per-child 14 action links and no loss of existing school functions. Existing `ui-guardian-native-home.spec.ts` contains child action URLs; update expected root-menu labels intentionally, not by weakening security/navigation checks. Verify admin/teacher More all sections visible and root opening behavior. Update `ui-readiness-routes.spec.ts` to include new reachable routes and account actions. Android tests equivalent. Red before cleanup.
- [ ] Add `Families.tsx` and Android `FamiliesScreen.kt` family finance section outside child selection; safe explicit family return context (e.g. allowlisted `returnFamily=1`, no user URL). Reuse original routes/API, no finance computation rewrite. Validate returnChild remains scoped; all-child actions not accidentally filtered by previous selected child. Implement guardian root settings by reusing AccountPreferences/AccountScreen contents, preserve four settings and saves; no duplicate nested settings link. Staff menu retains group/capability gating, single App-Einstellungen row, and any offline staff draft action. Remove only verified duplicate entries. Use bilingual label `Einstellungen`/`الإعدادات` and compact label only if necessary for actual 320px fit; accessible full name. Retain underlying More URL and existing deep links.
- [ ] Run targeted navigation, finance and child workflow tests before and after removing menu rows. Commit `feat(navigation): simplify guardian settings without losing workflows`.

### P7 — Visual and accessibility verification

- [ ] Acquire exact Supericons SVGs (get_icon) and attribution/license; inspect existing design assets for equivalent icons. Web Ionicons iOS-inspired, Android Material Symbols vector drawables. Use existing native tokens; no arbitrary colors, mixed stroke/fill weights or photo. Preserve system dark/light, RTL and accessible tap targets (target ≥44pt-equivalent iOS CSS and ≥48dp Android). Ensure email/phone LTR fragments without breaking Arabic layout. Test long names, addresses, error messages, keyboard/IME, zoom/font scale, safe areas, password trailing controls, bottom nav 320px, full width desktop.
- [ ] Capture actual app screenshots (not mockups) of Profile/read/edit, child, email change, password change, Login, settings, Header for all roles/Arabic-German/light-dark, iPhone WebKit and Android emulator; include 320/390px and representative desktop. Verify geometry and inspect screenshots; mask password and PII. No actual user passwords in artifacts. Keep screenshot inventory and test result links in ledger. Fix visual or navigation regressions. Commit `fix(ui): verify native account layouts and accessibility`.

### P8 — Whole-branch review and exact-HEAD CI

- [ ] Self-review against approved scope and file map; independent code review if available; specifically inspect SQL authorization, session cutoff, partial auth failures, CSRF, role switching and link preservation. If no independent reviewer available, disclose limitation and do thorough manual review; never claim an independent review occurred.
- [ ] Run full existing CI workflows on exact candidate HEAD: `.github/workflows/prelaunch-checks.yml`, `performance-regression.yml`, `ui-remediation-checks.yml`, `communication-playwright-audit.yml` when applicable. Use actual repository workflows, no invented commands or disabled checks. Check queued/running jobs approximately every 20 seconds within tool/session limits; inspect logs for failure and fix root cause, rerun and verify exact SHA. Continue independent checks while CI runs. No background promises. Record evidence and blockers if runtime limits prevent completion.
- [ ] Acceptance: no lost route or existing operation; profile only self-authorized; all changes persist on reload; correct password/email flows and previous credentials/session invalidation verified; locale/theme/push intact; zero known blocking regression; CI green on exact final HEAD. No weakening tests or changing unrelated architecture. Physical phone testing is not emulated and must be explicitly distinguished.
- [ ] Prepare PR for owner review/squash merge. No automatic merge or production migration/deployment without approval. Report changed files, commits, verification evidence and any remaining failures. Do not claim ready if security, navigation, or required tests remain blocked.

## Verification commands (existing scripts; actual fixture prerequisites from repo)

```bash
pnpm generate:contracts
pnpm check:types
pnpm build:web
pnpm qa:contracts
pnpm qa:policy
pnpm qa:school
pnpm qa:finance
pnpm qa:web --project=chromium ui-account-profile.spec.ts ui-sign-in-errors.spec.ts ui-language-state.spec.ts ui-more-back.spec.ts ui-more-disclosure.spec.ts ui-guardian-children.spec.ts ui-guardian-native-home.spec.ts ui-production-session.spec.ts
pnpm qa:web --project=webkit ui-account-profile.spec.ts ui-sign-in-errors.spec.ts ui-language-state.spec.ts ui-more-back.spec.ts ui-more-disclosure.spec.ts ui-guardian-children.spec.ts ui-guardian-native-home.spec.ts ui-production-session.spec.ts
pnpm qa:web --project=chromium ui-readiness-routes.spec.ts
pnpm qa:web --project=webkit ui-readiness-routes.spec.ts
pnpm build:android
pnpm qa:android
pnpm qa:recovery-email
```

Run against isolated test stack and actual project definitions; execute Android instrumentation using existing Gradle/CI configuration (discover flavor and task in checked-out repository before running, do not invent a successful command). `pnpm qa:android` includes static/toolchain checks, not a substitute for instrumentation. Test expectations are planned, not current results. Preserve original assertions, adapt only intentionally changed UX targets, not authorization or data assertions.

## Review focus / execution traps

1. User changes password while another device holds active access/refresh: P2 tests both provider failure and cutoff failure, real old-token denial and login again.
2. Account has multiple personas or admin AAL1: P1/P2/P5 tests actor mismatch, profile authorization and fresh admin MFA; role switch must not leak data/drafts.
3. Parent has no linked child or revoked link and tries family invoices or direct child profile: P1/P4/P6 tests scope, stale link, empty state and no data leak.
4. User opens profile from nested finance/communication screens and changes locale: P5/P6 tests exact safe return, PR #37 More-root behavior, family-vs-child route distinction.
5. Arabic/German long labels, IME, dark mode and small devices: P3/P7 tests hidden-password semantics, per-field state, no overflow, layout and back handling.

## Self-review & limitations

- Coverage mapping: P1 personal data and self-write policy; P2 auth; P3 password eye/security forms; P4 role UI and logout; P5 header/back; P6 settings + non-loss of workflows; P7 native visual quality; P8 end-to-end/CI. Dependencies P0 → P1/P2 → P3/P4 → P5 → P6 → P7 → P8. P1 and P2 can be separate reviewable commits; frontend only after contracts.
- Verified exact existing path inventory against GitHub tree and read relevant functions. Some full test harness details, current Supabase runtime settings, deployed mail delivery, current staff assignment summary response and existing vector license metadata still need checking in P0/P1/P2/P7. New file names and migration timestamp are proposed, not existing. No tests were run in this planning turn. No actual device screenshots were captured. Cannot guarantee zero defects in advance; acceptance gates require evidence.
- Preserve the latest main at Start; no product modifications now. Owner can approve the above explicit decisions by saying Start, or amend them first.
