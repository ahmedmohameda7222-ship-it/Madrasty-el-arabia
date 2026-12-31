import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
test('W29 cashbook account filter has exact localized accessible name and stable label association',()=>{
 const s=readFileSync('apps/web/src/features/finance/Cashbook.tsx','utf8');
 assert.match(s,/label htmlFor="cashbook-account-filter"/);
 assert.match(s,/NativeScopeSelect id="cashbook-account-filter" aria-label=\{ar\?"الحساب":"Konto"\} value=\{channel\}/);
 assert.match(s,/financeLedgerChannel\.safeParse\(e\.target\.value\)/);
 assert.match(s,/channel==="bank"/);
});
