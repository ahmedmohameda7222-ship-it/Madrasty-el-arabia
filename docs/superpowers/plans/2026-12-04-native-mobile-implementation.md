# Native mobile implementation plan

> For agentic workers: use superpowers:executing-plans, test-driven-development, verification-before-completion and finishing-a-development-branch.

**Goal:** migrate mobile clients toward a real SwiftUI iOS application and native Material 3 Android, preserving existing contracts and server authorization.
**Architecture:** native iOS client in apps/ios; existing Android Compose client upgraded in place; web and API remain intact until parity, device QA and distribution approval. No backend/schema rewrite.
**Tech stack:** SwiftUI (iOS 26 design target), Foundation, existing Kotlin Compose Material 3, versioned HTTPS API.
**Spec:** design branch docs/native-product-redesign-blue at 3e1e361; owner explicitly authorized implementation and actual native iOS direction on 2026-12-04.

## Global constraints
- Academic Blue, warm light canvas, #121212 dark, #2355A0 admin hero; original notebook artwork. Native rounded opaque content groups and actual system navigation; no webview shell.
- Admin first, then Parent, then Teacher; preserve existing permission guards, Arabic RTL and German LTR; never invent functionality.
- No production release, migrations, credential capture, signing, or merge until verified parity and owner approval.

## First slice
- [x] Read existing auth/work-queue contracts and Android presentation. Confirm no existing iOS target.
- [x] Write Swift core tests; local RED missing implementation, GREEN five tests on Linux Swift 6.2.1 (core only).
- [ ] Native client auth: contract-backed HTTPS, session and MFA; no credential storage until secure Keychain/revocation lifecycle tests. Unit and integration QA required.
- [ ] SwiftUI application target: sign-in, Admin Home, queue navigation, loading/error/partial states, native glass controls, original art. Do not mark missing actions complete.
- [ ] Android palette/rounded grouping and native navigation audit, compile and screenshot checks.
- [ ] Native macOS build/simulator QA, Android build, role/locale/theme/accessibility matrix.
- [ ] Continue remaining admin routes, then all Parent and Teacher workflows; no release before route parity.

Review focus: authorization boundaries, invalid origin, AAL1, nullable versus zero data, partial queue failures, correct currency minor units, permission changes during navigation, locale and text scaling, no unsupported native feature claims.

## Implementation checkpoint
- Native Swift core: 10 local Linux tests passed, including mocked transport/session boundaries; not real backend/device tests.
- Native app target + Admin Home and task read UI implemented in source; simulator build and visual QA pending. App intentionally incomplete: no full tab bar/links to unsupported workflows; do not claim Home parity or release readiness.
- Android theme/hero/panel source changed, static contract test added; APK build and actual screenshots pending. Existing Android behavior unchanged.
- Next: CI verification, actual simulator/device review, secure session lifecycle, complete Admin Home actions and queue destination screens, then remaining Admin routes. No deployment/merge.
