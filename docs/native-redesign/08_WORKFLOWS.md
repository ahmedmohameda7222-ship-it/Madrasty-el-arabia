# Workflow simplification and integrity

**Status:** Design proposal for owner review, 2026-12-03. No implementation authorized by this document. Values are project recipes, not claims of Apple or Google requirements. See 18_DECISIONS.md.

| Task | Proposed path | Mandatory safeguards |
|---|---|---|
| Open student | Students → search/filter → row | preserve role access and query |
| Edit profile | detail → edit → save | source fields/validation, no changed permission |
| Add Family | plus → menu → one large wizard → review → save | exact 5 source steps retained: family, guardians, children, links, review; explicit link status/relationship, payer only if financeIssue, existing record not overwritten, no auto invite |
| Add child/guardian to family | choose family → sheet → review/save | source-defined links and permissions |
| Import | file → mapping → preview/decisions → review/commit/result | no removal of conflict/decision and receipt states |
| Review task | Home → tasks → item | keep asOf/date and unavailable state |
| Record attendance | class/date → per-student status → source save/review | immediate draft, late/absent labels, no final approve without confirmation |
| Open invoice | Finance → invoice row → detail/PDF | preserve status, child, currency, scope |
| Issue invoices | method → selections → review → result | monthly/class/manual, duplicates, permissions |
| Record payment | person/invoice → amount/method → review → result | simple/advanced source modes; no fake final receipt |
| Receipt correction | row → action → review → confirmed result | allocate/unapply/void/refund audit, exact source rules |
| Message | Kontakt → thread → compose/send | actual supported attachment/mic states only, retry |
| Publish event/news | Calendar/Feed → Add → form → review/publish | source visibility and audience, confirmation if required |
| Parent child | Home picker → child → detail | only authorized child |
| Parent excuse | child attendance → excuse → required input → submit | source states, no automatic approval |
| Teacher grading | class/work → roster → edit marks → source save/review | preserve individual/group source modes |
| Settings | More → settings → select | language/theme, security distinct |
Complex flows exceed 10 sec because typing or mandatory review; optimize steps within stages, not security. Do not merge family wizard until owner approves source-contract-safe grouping. Prefill only known source defaults, not consent or permission. Explicit mock fixtures in preview.

## Detailed Admin workflow contracts
See 25–28 for precise existing controls, validation and gates. Family membership ≠ access; no grant by default. Import and rollover stay full-screen due to review. Existing record lookup and direct scoped actions target <=4 interactions where possible; preserve mandatory confirmations and data entry. All timing targets remain unmeasured.

## Staff and monitoring workflow refinement
Directory → staff record → edit → save (existing fields); class → assignment → scoped action → confirmed save; More → access → target → edit draft → explicit save; oversight → class → section/student. Short read paths target <=4 interactions where preexisting context; provisioning, dates and security review excluded from ten-second target. No automatic access grants or credentials persistence. See 29–31.
