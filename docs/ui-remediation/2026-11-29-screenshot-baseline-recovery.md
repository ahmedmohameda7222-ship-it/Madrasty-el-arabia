# Visual baseline: confirmed findings from capture run 46284191623

Source application: main b90fab0bec705b4bf25eb8e43f4f6f8eaa6de77a.
Capture branch head 746ff8324f08576c3548eea853bb7d3fc2ef4654.

- Native instrumentation: 18 tests, 0 failures, 26 PNG files (artifact 15319416888). Workflow false failure: emulator runner executed script lines as independent shells, losing result variable. A single Bash invocation preserves the test exit status.
- Secondary administrator: More menu advertises /staff/access because schoolMenuAccess uses access.manage, but page requires mayProvisionAdmin (original Hauptadmin). Keep this as a product permission-navigation defect, not as successful page coverage.
- Teacher: More menu unconditionally advertises /school/more/attendance; destination calls mayUseMany for attendance.supervise and academics.supervise, which returns false for non-admin persona. Keep this as a product permission-navigation defect. Do not broaden grants or change application UI in baseline branch.
- Academic error test: original WebKit test did not prove that the injected response was delivered. Recovery records exact API path and observed 503 before asserting the error UI; these are deliberate failure states, not ordinary ready screens.
- Family wizard/import failures: server-rendered forms can be visible before client-side effects and handlers are initialized. Recovery waits for existing client-read response and verifies the intended form step / upload response. Hydration hypothesis is pending runtime verification.
- Some disposable Supabase startups failed in a grouped resource/port category. Recovery splits categories, logs disk usage, retries only the designated local QA stack, never a remote project. No production data is used.
- Original run's existing images must be retained. New recovery workflow reruns only failed scenarios; full capture workflow is manual-dispatch to avoid cancelling in-flight evidence.
- Native evidence is component-level only. Full native app navigation, all modal states and all populated records are still not proven complete. Do not label the full-app baseline complete until an explicit screen inventory and coverage review support it.
