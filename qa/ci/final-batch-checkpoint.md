# Parallel V3 qualification launch

The owner requested running the existing GitHub Actions acceptance suites in parallel on this draft before making any merge decision. This launch uses the existing Full mode; it is not acceptance evidence by itself.

- Launch parent: `557457d6fb9fe6861560f0f88f5ff0b9a3bc8969`.
- Full matrix at launch: 175 ordinary Web/PWA lanes, 10 trusted authenticated Web voice lanes, 93 authenticated Android lanes and 85 ordinary Android lanes. Full also includes Core, migration rehearsals, domain regression, compiled reference workloads, paired performance, and required evidence import.
- Every fixture runs against the existing isolated provider. The existing job-level selection, tested actions, UI screenshots, exact candidate and source provenance still govern what can be admitted; one green job is not equivalent to a case with multiple owners or variants.
- Tracker states: real success, real failure, infrastructure/test fixture stop, unavailable/manual, executed but unadmitted evidence, and no executable producer. Keep old workflows through verified equivalence. Hardware checks remain owner-deferred until the approved post-merge phase.
- Launch a broad baseline now, triage failed lanes and evidence gaps independently, then requalify the final candidate only when the outstanding required work has been resolved. No production deploy, no premature squash, no test or threshold bypass.
