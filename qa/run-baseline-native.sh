#!/usr/bin/env bash
# One shell invocation: the emulator action executes each script line in a separate shell.
set -euo pipefail
adb shell wm size 1080x2340
adb shell wm density 420
adb shell wm size
adb shell wm density
chmod +x apps/android/gradlew
mkdir -p qa-artifacts/native-components
result=0
(cd apps/android && ./gradlew :app:connectedDebugAndroidTest -Pandroid.testInstrumentationRunnerArguments.class=de.madrasty.app.comms.CommunicationVisualTest,de.madrasty.app.finance.FinanceVisualTest,de.madrasty.app.school.FamilyVisualTest) || result=$?
for group in comms finance family; do
  if ! adb pull "/sdcard/Download/madrasty-$group-qa" "qa-artifacts/native-components/$group"; then
    echo "::error::Missing native screenshot group $group"
    if [ "$result" -eq 0 ]; then result=1; fi
  fi
done
printf 'Gradle/collection exit status: %s\n' "$result"
find qa-artifacts/native-components -type f -name '*.png' | sort
exit "$result"
