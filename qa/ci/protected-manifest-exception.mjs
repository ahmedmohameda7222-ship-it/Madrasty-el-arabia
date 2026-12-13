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
