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
