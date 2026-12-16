import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const config = readFileSync(new URL('../apps/web/next.config.ts', import.meta.url), 'utf8');
test('QA-only screenshot environment disables Next dev badge without hiding actual app errors globally', () => {
  assert.match(config, /devIndicators:\s*process\.env\.QA_SCREENSHOTS_ONLY\s*===\s*["']1["']\s*\?\s*false\s*:\s*undefined/);
  assert.doesNotMatch(config, /devIndicators:\s*false\s*[,}]/);
});

test('signed browser voice uses the existing QA dev badge suppression before Next starts', () => {
  const harness = readFileSync(new URL('./native/run-authenticated.mjs', import.meta.url), 'utf8');
  assert.match(harness, /if\s*\(process\.env\.QA_NATIVE_VOICE_BROWSER\)\s*appEnv\.QA_SCREENSHOTS_ONLY\s*=\s*"1";[\s\S]*?next=spawn\([^\n]*env:appEnv/);
});
