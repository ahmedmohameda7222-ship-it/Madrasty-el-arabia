# Navigation and presentation contract

**Status:** Design proposal for owner review, 2026-12-03. No implementation authorized by this document. Values are project recipes, not claims of Apple or Google requirements. See 18_DECISIONS.md.

Source: apps/web/src/ui/Shell.tsx and apps/web/src/app/[locale]/school/[tab]/page.tsx. Android SchoolShell.kt to be re-inspected before implementation.
| Tab | Admin | Guardian | Teacher |
|---|---|---|---|
| 1 | home | home | home |
| 2 | students (students.manage) | children | attendance |
| 3 | messages | messages | messages |
| 4 | calendar | calendar | calendar |
| 5 | more | more | more |
Retain active tab, per-tab stack, scroll position, filters and focus. Calendar separate from Kontakt. News/broadcasts and directory maintain communication context as source. Open record = push; compose/edit = sheet when context warrants; full-screen for long forms/doc/chat; brief select = picker/menu; confirmation = alert; inline direct action = status toggle. Modal blocks underlying navigation. External preview route/role/scene controls remain outside app and hidden in clean capture mode. 
## Transition policy
Open detail from list and return same position. Back goes one hierarchy level; sheet Close exits task, wizard Back previous step. Deep links and authorization stay source-defined. In RTL mirror directional arrows and transitions, not invariant media or numbers. Avoid stacked modal trap: internal picker replaces region or inline drilldown; one scrim. Save success returns to logical record/list; cancelled draft retains prior view. Error retains input. Native gestures optional, always accessible alternative.
## Specific presentations
Admin Home tasks push; each queue push or scoped review sheet; quick Add Family large sheet five steps; create event large sheet; invoice issue guided full-screen/sheet depending scope; announcement compose sheet. Finance details push and document viewer; payment review modal; irreversible confirmation explicit. Chat thread full-screen push with composer. Parent child scope picker sheet and profile push. Teacher attendance inline statuses, sheet for row details, source-defined submit/review. More grouped lists; settings native rows/switches; MFA/auth full-screen.
