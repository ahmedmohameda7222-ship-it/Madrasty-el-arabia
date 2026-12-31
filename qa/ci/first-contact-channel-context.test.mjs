import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");
test("W21 direct first contact shows one selected recipient, never assigns an invented shared office viewer count",()=>{
 const w=read("apps/web/src/features/identity/ContactDirectory.tsx"),n=read("apps/android/app/src/main/java/de/madrasty/app/identity/DirectoryScreen.kt");
 assert.match(w,/data-contact-channel=\{!adminCompose\|\|sendAs==="personal"\?"direct":"office"\}/);
 assert.match(w,/1 Empfänger · Private Unterhaltung/);
 assert.match(w,/Zugriff für berechtigte Mitarbeitende der Schulverwaltung; Anzahl nicht bekannt/);
 assert.match(n,/if\(!admin\|\|senderMode=="personal"\)R.string.first_contact_direct_context else R.string.first_contact_office_context/);
 assert.match(read("apps/android/app/src/main/res/values-de/academic-comms-context.xml"),/1 Empfänger · Private Unterhaltung/);
 assert.match(read("supabase/migrations/20261210220022_broadcast_private_threads.sql"),/if persona_key<>'admin' or coalesce\(sender_mode,'school'\)='personal' then/);
});
test("W22 preview count is authorized audience rather than delivery confirmation, with immediate explicit publishing",()=>{
 const w=read("apps/web/src/features/comms/BroadcastComposer.tsx");
 assert.match(w,/Anzahl der berechtigten Empfänger in der Vorschau ist keine Zustellbestätigung/);
 assert.match(w,/wird nach Bestätigung veröffentlicht/);
 assert.match(read("apps/android/app/src/main/res/values-de/academic-comms-context.xml"),/Anzahl der berechtigten Empfänger in der Vorschau ist keine Zustellbestätigung/);
 assert.match(w,/keine Gruppen-Antwort/);
 assert.match(read("apps/android/app/src/main/java/de/madrasty/app/comms/BroadcastComposer.kt"),/R.string.broadcast_delivery_separate/);
});
