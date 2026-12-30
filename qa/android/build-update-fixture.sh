#!/usr/bin/env bash
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
test "${RUNNER_ENVIRONMENT:-}" = github-hosted
test "${RUNNER_OS:-}" = Linux
ROOT="$RUNNER_TEMP/madrasty-android-update-fixture"
test ! -e "$ROOT"
mkdir -p "$ROOT/res/raw" "$ROOT/res/xml"
chmod 700 "$ROOT"
# Disposable fixture TLS: trust only its CA and only the loopback host.
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj '/CN=Madrasty isolated update CA' -keyout "$ROOT/ca.key" -out "$ROOT/res/raw/update_qa_ca.pem"
openssl req -new -newkey rsa:2048 -nodes -subj '/CN=127.0.0.1' -keyout "$ROOT/server.key" -out "$ROOT/server.csr"
printf 'subjectAltName=IP:127.0.0.1\nextendedKeyUsage=serverAuth\nbasicConstraints=CA:FALSE\n' > "$ROOT/server.ext"
openssl x509 -req -in "$ROOT/server.csr" -CA "$ROOT/res/raw/update_qa_ca.pem" -CAkey "$ROOT/ca.key" -CAserial "$ROOT/ca.srl" -CAcreateserial -days 1 -extfile "$ROOT/server.ext" -out "$ROOT/server.pem"
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$ROOT/manifest.key"
openssl pkey -in "$ROOT/manifest.key" -pubout -outform DER | base64 -w0 > "$ROOT/public-key"
cat > "$ROOT/res/xml/update_qa_network_security.xml" <<'XML'
<network-security-config>
    <domain-config cleartextTrafficPermitted="false">
        <domain>127.0.0.1</domain>
        <trust-anchors><certificates src="@raw/update_qa_ca"/></trust-anchors>
    </domain-config>
</network-security-config>
XML
cat > "$ROOT/AndroidManifest.xml" <<'XML'
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />
    <application android:networkSecurityConfig="@xml/update_qa_network_security">
        <receiver android:name=".update.UpdateInstallReceiver" android:exported="false" />
    </application>
</manifest>
XML
PUBLIC=$(cat "$ROOT/public-key")
args=("-Pmadrasty.apiOrigin=https://127.0.0.1:4301" "-Pmadrasty.applicationId=de.madrasty.app.updateqa" "-Pmadrasty.updatePublicKeyBase64=$PUBLIC" "-Pmadrasty.updateArtifactOrigin=https://127.0.0.1:4301" "-Pmadrasty.requireAutoUpdate=true" "-Pmadrasty.updateQaDir=$ROOT")
bash qa/ci/android-gradle-retry.sh bash apps/android/gradlew -p apps/android :app:testDebugUnitTest :app:assembleDebug :app:assembleDebugAndroidTest "${args[@]}" -Pmadrasty.versionCode=100 -Pmadrasty.versionName=9.0.0 --no-daemon --build-cache --stacktrace
cp apps/android/app/build/outputs/apk/debug/app-debug.apk "$ROOT/old.apk"
cp apps/android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk "$ROOT/tests.apk"
bash qa/ci/android-gradle-retry.sh bash apps/android/gradlew -p apps/android :app:assembleDebug "${args[@]}" -Pmadrasty.versionCode=101 -Pmadrasty.versionName=9.0.1 --no-daemon --build-cache --stacktrace
cp apps/android/app/build/outputs/apk/debug/app-debug.apk "$ROOT/new.apk"
SIGNER=$(find "$ANDROID_HOME/build-tools" -type f -name apksigner | sort | tail -1)
"$SIGNER" verify --print-certs "$ROOT/old.apk" | grep 'SHA-256 digest' > "$ROOT/old-signer"
"$SIGNER" verify --print-certs "$ROOT/new.apk" | grep 'SHA-256 digest' > "$ROOT/new-signer"
cmp "$ROOT/old-signer" "$ROOT/new-signer"
MADRASTY_UPDATE_MANIFEST_KEY_FILE="$ROOT/manifest.key" node scripts/sign-android-update-manifest.mjs "$ROOT/new.apk" de.madrasty.app.updateqa 101 9.0.1 https://127.0.0.1:4301 "$(( $(date +%s) + 3600 ))" "$ROOT/envelope.base64"
rm "$ROOT/manifest.key" "$ROOT/ca.key"
# Do not upload fixture APKs, keys or generated TLS material.
