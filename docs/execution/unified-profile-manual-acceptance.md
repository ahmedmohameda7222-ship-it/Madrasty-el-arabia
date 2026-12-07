# Unified profile — hybrid acceptance record

Status: **manual acceptance pending**. Owner approved hybrid approach on 2026-12-07; exact test candidate and merge SHA must be recorded before device testing. No preview currently available.

## Must pass before development merge

- Web and Android build, contracts, domain policy, database migration application against isolated stack.
- Credential rotation, CSRF, MFA, email confirmation, child authorization and session invalidation.
- Targeted Android lifecycle stability check and real authenticated journey; do not waive a reproducible crash.
- Preserve required branch protection; no false green checks, no suppression of unexpected failures.
- Existing production HTTPS 5-second navigation checks retained. Investigate actual regression, not only timeout.
- Review security and database diff. Independent review availability and hosted Auth configuration parity must be honestly recorded; verify hosted config before exposing credential-change functionality.

## Owner device acceptance after merge

Use actual deployed revision and test accounts only. No screenshots of passwords, QR seeds, tokens, private student data or real contact details. For each case record device/OS/browser/app version, revision, role, locale, expected and actual, PASS/FAIL/NOT RUN. If any failure, record steps and screenshot or screen recording with sensitive values redacted.

| ID | Case | Status |
| --- | --- | --- |
| M01 | Guardian Home → Profile → Back, five repetitions; verify exact origin | Pending |
| M02 | Guardian edit/save/reload/cancel with disposable values | Pending |
| M03 | Guardian multiple children, select second child and confirm correct identity | Pending |
| M04 | Arabic/German, light/dark, layout, touch targets, keyboard and scroll | Pending |
| M05 | Admin Home → Tasks, open authorized list | Pending |
| M06 | Admin Classes → Klassenübersicht and return | Pending |
| M07 | Admin Profile edit and exact contextual return | Pending |
| M08 | Teacher read-only assignments and self edit | Pending |
| M09 | Chat draft → Profile → same chat, unsent text remains | Pending |
| M10 | Password visibility toggle each field independently, default masked, correct accessible controls | Pending |
| M11 | Android repeat Profile open/back ten times, theme and language changes | Pending |
| M12 | Android logout/login Guardian → Teacher → Admin with MFA; no crash or freeze | Pending |
| M13 | PWA home-screen installed and Android real device: safe-area/IME, RTL, settings, child routes and finance navigation | Pending |

If the app crashes, stop testing, capture exact action and device/app version. Treat as blocking for release; no manual waiver of crash. Manual acceptance is distinct from automated CI results, and physical-device tests have not been performed.

## Evidence already collected

At 0d14b21: isolated production HTTPS Profile passed 5/5 Chromium and 5/5 WebKit; Android 390dp 9/9; Android language rerun successful; domain suite successful. Android 320dp rerun failed at Compose disposal after six passed cases. Dev UI/navigation failures remain recorded. Earlier screenshots and previous successful 320dp runs are historical evidence, not acceptance for a new revision.
