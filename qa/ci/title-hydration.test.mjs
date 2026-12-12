import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';

test('school title collapse styles a React-owned root instead of writing to a streamed heading',()=>{
  const shell=readFileSync('apps/web/src/ui/Shell.tsx','utf8');
  const css=readFileSync('apps/web/src/app/native-polish.css','utf8');
  assert.doesNotMatch(shell,/\.(?:setAttribute|removeAttribute)\("data-shell-large-title"/);
  assert.match(shell,/<main[^>]*data-shell-title-kind=\{collapseKind\}/);
  for(const kind of ['home','students','messages','more','notifications','finance'])assert.match(css,new RegExp(`data-shell-title-kind="${kind}"`));
});
