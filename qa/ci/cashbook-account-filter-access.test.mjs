import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
test('W29 cashbook account tabs have localized names, selected state and associated panels',()=>{
 const s=readFileSync('apps/web/src/features/finance/Cashbook.tsx','utf8');
 assert.match(s,/role="tablist" aria-label=\{t.title\}/);
 assert.match(s,/role="tab" type="button" aria-selected=\{account===value\} aria-controls=\{`cashbook-panel-\$\{value\}`\}/);
 assert.match(s,/tabIndex=\{account===value\?0:-1\}/);
 assert.match(s,/ArrowLeft","ArrowRight","Home","End"/);
 assert.match(s,/account==="cash"\?"cash_account":"bank_account"/);
});
