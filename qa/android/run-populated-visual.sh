#!/usr/bin/env bash
set -euo pipefail
: "${RUNNER_TEMP:?}"
: "${NATIVE_PRINCIPAL:?}"
: "${NATIVE_MODE:?}"
fixture="$RUNNER_TEMP/native-qa-fixture.json"
test -f "$fixture"
out=qa-artifacts/native-populated
mkdir -p "$out"
adb shell wm size 1080x2340
adb shell wm density 420
adb shell wm size
adb shell wm density
adb reverse tcp:8443 tcp:8443
chmod +x apps/android/gradlew
(cd apps/android && ./gradlew :app:assembleDebug :app:assembleDebugAndroidTest -Pmadrasty.apiOrigin=https://localhost:8443)
adb install -r -t apps/android/app/build/outputs/apk/debug/app-debug.apk
adb install -r -t apps/android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
package=de.madrasty.app.prelaunch
adb shell "run-as $package mkdir -p files"
adb shell -T "run-as $package sh -c 'cat > files/native-baseline-fixture.json'" < "$fixture"
adb shell "run-as $package chmod 600 files/native-baseline-fixture.json"
# Always remove the private fixture file; only screenshots and metadata are collected.
trap 'adb shell "run-as $package rm -f files/native-baseline-fixture.json" >/dev/null 2>&1 || true; rm -f "$fixture"' EXIT
base=de.madrasty.app.identity.NativePopulatedVisualTest
if [ "$NATIVE_MODE" = smoke ]; then
  classes="$base#authSmoke"
  expected=1
else
  classes="$base#germanLight,$base#germanDark,$base#arabicLight,$base#arabicDark"
  expected=4
fi
adb shell am instrument -w -r -e class "$classes" "$package.test/androidx.test.runner.AndroidJUnitRunner" | tee "$out/instrumentation.txt"
adb pull /sdcard/Download/madrasty-native-populated "$out/screens"
grep -Eq "OK \\($expected tests?\\)" "$out/instrumentation.txt"
! grep -q 'FAILURES!!!' "$out/instrumentation.txt"
find "$out/screens" -type f -name '*.png' | sort
test -n "$(find "$out/screens" -type f -name '*.png' -print -quit)"
