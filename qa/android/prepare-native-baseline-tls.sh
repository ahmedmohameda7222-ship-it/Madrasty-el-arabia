#!/usr/bin/env bash
set -euo pipefail
: "${RUNNER_TEMP:?}"
certdir="$RUNNER_TEMP/native-local-tls"
mkdir -p "$certdir"
chmod 700 "$certdir"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj '/CN=localhost' -addext 'subjectAltName=DNS:localhost' -addext 'basicConstraints=critical,CA:TRUE' -keyout "$certdir/key.pem" -out "$certdir/cert.pem" >/dev/null 2>&1
chmod 600 "$certdir/key.pem"
# This source set is generated only inside the disposable CI checkout; release stays unchanged.
debug=apps/android/app/src/debug
test ! -e "$debug/AndroidManifest.xml"
mkdir -p "$debug/res/raw" "$debug/res/xml"
cp "$certdir/cert.pem" "$debug/res/raw/qa_loopback_ca.pem"
cat > "$debug/AndroidManifest.xml" <<'XML'
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
  <application android:networkSecurityConfig="@xml/qa_loopback_network"/>
</manifest>
XML
cat > "$debug/res/xml/qa_loopback_network.xml" <<'XML'
<network-security-config>
  <domain-config cleartextTrafficPermitted="false">
    <domain includeSubdomains="false">localhost</domain>
    <trust-anchors><certificates src="@raw/qa_loopback_ca"/></trust-anchors>
  </domain-config>
</network-security-config>
XML
