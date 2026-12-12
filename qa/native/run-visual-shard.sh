#!/usr/bin/env bash
# Ordinary debug-only APKs: no local database, session tokens or generated QA certs.
set -euo pipefail
journey="${1:?exact class#method required}"
folder="${2:-}"
count="${3:?expected screenshot count required}"
[[ "$journey" =~ ^de\.madrasty\.app\.[A-Za-z0-9_.]+#[A-Za-z0-9_]+$ ]]
[[ "$count" =~ ^[0-9]+$ ]]
[[ -z "$folder" || "$folder" =~ ^madrasty-[a-z-]+-qa$ ]]
evidence="${QA_ORDINARY_EVIDENCE_ROOT:-qa-artifacts/native-visual}"
case "$evidence" in qa-artifacts/native-visual|qa-artifacts/native-visual/children/outline|qa-artifacts/native-visual/children/attendance|qa-artifacts/native-visual/children/wizard|qa-artifacts/native-visual/children/signout) ;; *) exit 2 ;; esac
mkdir -p "$evidence"
adb install -r -t qa-native-apks/app.apk
adb install -r -t qa-native-apks/tests.apk
adb shell am instrument -w -r -e class "$journey" de.madrasty.app.prelaunch.test/androidx.test.runner.AndroidJUnitRunner | tee "$evidence/instrumentation.txt"
python3 - "$journey" "$evidence" <<'PY'
import re,sys,xml.etree.ElementTree as ET
from pathlib import Path
klass,method=sys.argv[1].split("#")
output=Path(sys.argv[2])
log=(output / "instrumentation.txt").read_text()
assert re.search(r"^INSTRUMENTATION_CODE: -1\s*$",log,re.M),log
assert re.search(r"^OK \(1 test\)\s*$",log,re.M),log
assert re.findall(r"^INSTRUMENTATION_STATUS_CODE: (-?\d+)\s*$",log,re.M)==["1","0"],log
assert set(re.findall(r"^INSTRUMENTATION_STATUS: class=(.+?)\s*$",log,re.M))=={klass},log
assert set(re.findall(r"^INSTRUMENTATION_STATUS: test=(.+?)\s*$",log,re.M))=={method},log
suite=ET.Element("testsuite",name=klass,tests="1",failures="0",errors="0",skipped="0")
ET.SubElement(suite,"testcase",classname=klass,name=method)
ET.ElementTree(suite).write(output / "instrumentation.xml",encoding="utf-8",xml_declaration=True)
PY
if [[ "$count" != 0 ]]; then
  test -n "$folder"
  mkdir -p "$evidence/screens"
  adb pull "/sdcard/Download/$folder/." "$evidence/screens/"
  test "$(find "$evidence/screens" -name '*.png' | wc -l)" -eq "$count"
fi
