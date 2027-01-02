import assert from 'node:assert/strict';

// AX-001: owner-approved exception is the single exact MainActivity uiMode
// attribute only. This is not a normalized-XML or path-level allowlist.
export function approvedUiModeManifest(original){
  assert.ok(Buffer.isBuffer(original));
  const text=original.toString('utf8');
  assert.ok(Buffer.from(text,'utf8').equals(original));
  const anchor="        <activity android:name=\".MainActivity\" android:exported=\"true\" android:launchMode=\"singleTop\" android:windowSoftInputMode=\"adjustResize\">";
  const replacement="        <activity android:name=\".MainActivity\" android:exported=\"true\" android:launchMode=\"singleTop\" android:windowSoftInputMode=\"adjustResize\" android:configChanges=\"uiMode\">";
  assert.equal(text.split(anchor).length,2,'Exact immutable MainActivity line required');
  return Buffer.from(text.replace(anchor,replacement),'utf8');
}


// BR-001: owner's approved adaptive launcher only; preserve every other byte.
export function approvedBrandManifest(original){
  const text=approvedUiModeManifest(original).toString('utf8');
  const anchor='        android:icon="@drawable/school_seal"';
  const replacement='        android:icon="@mipmap/school_launcher"';
  assert.equal(text.split(anchor).length,2,'Exact immutable launcher icon line required');
  return Buffer.from(text.replace(anchor,replacement),'utf8');
}


// BR-002: refresh the public offline shell cache for the approved school logo.
// Exact single version replacement; never authorize worker lifecycle, vault,
// IndexedDB, push, navigation, or unrelated cache modifications.
export function approvedBrandCacheRevision(original){
  assert.ok(Buffer.isBuffer(original));
  const text=original.toString('utf8');
  assert.ok(Buffer.from(text,'utf8').equals(original));
  const anchor='const attendanceShellCache = "madrasty-attendance-shell-v4";';
  const replacement='const attendanceShellCache = "madrasty-attendance-shell-v5";';
  assert.equal(text.split(anchor).length,2,'Exact immutable public cache revision required');
  return Buffer.from(text.replace(anchor,replacement),'utf8');
}
