#!/usr/bin/env bash
# Bounded synthetic UI cases on the same disposable emulator. No app data,
# credentials, provider, or other registered scenario enters this cohort.
set -euo pipefail
mode="${1:?exact ordinary cohort slot required}"
width="${WIDTH:-320}"
case "$width" in 320|390) ;; *) exit 2 ;; esac
case "$mode" in
  both) [ "$width" = 320 ]; selected=(outline attendance) ;;
  language-320) [ "$width" = 320 ]; selected=(wizard signout) ;;
  language-390) [ "$width" = 390 ]; selected=(wizard attendance outline) ;;
  signout) [ "$width" = 320 ]; selected=(signout) ;;
  outline|attendance|wizard) selected=("$mode") ;;
  *) exit 2 ;;
esac
[[ "${GITHUB_SHA:-}" =~ ^[0-9a-f]{40}$ && "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]]
root=qa-artifacts/native-visual
mkdir -p "$root/children"
summary="$root/ordinary-${width}-cohort.tsv"
printf 'candidate\t%s\n' "$GITHUB_SHA" >"$summary"
red=0
for child in "${selected[@]}"; do
  case "$child" in
    outline) method=de.madrasty.app.school.NativePolishShellTest#outlinedFieldsUseTheMediumShapeForParentAndTeacherAndKeepTheAdminDefault ;;
    attendance) method=de.madrasty.app.school.LanguageStateTest#attendanceConfirmationUsesInterfaceLanguageAndPreservesCancelAndConfirm ;;
    wizard) method=de.madrasty.app.school.LanguageStateTest#changingLanguagePreservesWizardStepAndEnteredData ;;
    signout) method=de.madrasty.app.school.LanguageStateTest#signOutConfirmationUsesTheSelectedGermanInterfaceAndCanBeCancelled ;;
    *) exit 2 ;;
  esac
  result=failed
  if QA_ORDINARY_EVIDENCE_ROOT="$root/children/$child" bash qa/native/run-visual-shard.sh "$method" '' 0; then
    result=exact-pass
  else
    red=1
    if [[ "$child" == signout ]]; then
      # Only named window-focus booleans from this disposable emulator. Do not
      # upload raw dumpsys, user data, or any unrelated logcat lines.
      adb shell dumpsys window windows | awk '
        /mCurrentFocus=/ { print "current-focus=" ($0 ~ /de[.]madrasty[.]app[.]prelaunch/ ? "fixture" : "other") }
        /mFocusedApp=/ { print "focused-app=" ($0 ~ /de[.]madrasty[.]app[.]prelaunch/ ? "fixture" : "other") }
      ' >"$root/children/$child/window-focus.txt" || true
    fi
  fi
  printf '%s\t%s\t%s\n' "$child" "$result" "$method" >>"$summary"
  adb shell am force-stop de.madrasty.app.prelaunch >/dev/null
  adb shell am force-stop de.madrasty.app.prelaunch.test >/dev/null
  # Complete later independent children even when an earlier child reports red.
done
exit "$red"
