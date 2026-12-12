#!/usr/bin/env bash
# Bounded synthetic UI cases on the same disposable emulator. No app data,
# credentials, provider, or other registered scenario enters this cohort.
set -euo pipefail
mode="${1:?exact ordinary cohort slot required}"
case "$mode" in both) selected=(outline attendance) ;; outline|attendance) selected=("$mode") ;; *) exit 2 ;; esac
[[ "${GITHUB_SHA:-}" =~ ^[0-9a-f]{40}$ && "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]]
root=qa-artifacts/native-visual
mkdir -p "$root/children"
summary="$root/ordinary-320-cohort.tsv"
printf 'candidate\t%s\n' "$GITHUB_SHA" >"$summary"
red=0
for child in "${selected[@]}"; do
  case "$child" in
    outline) method=de.madrasty.app.school.NativePolishShellTest#outlinedFieldsUseTheMediumShapeForParentAndTeacherAndKeepTheAdminDefault ;;
    attendance) method=de.madrasty.app.school.LanguageStateTest#attendanceConfirmationUsesInterfaceLanguageAndPreservesCancelAndConfirm ;;
    *) exit 2 ;;
  esac
  result=failed
  if QA_ORDINARY_EVIDENCE_ROOT="$root/children/$child" bash qa/native/run-visual-shard.sh "$method" '' 0; then
    result=exact-pass
  else
    red=1
  fi
  printf '%s\t%s\t%s\n' "$child" "$result" "$method" >>"$summary"
  adb shell am force-stop de.madrasty.app.prelaunch >/dev/null
  adb shell am force-stop de.madrasty.app.prelaunch.test >/dev/null
  # Complete the second independent child even when the first reports a red.
done
exit "$red"
