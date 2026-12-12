import {pathToFileURL} from 'node:url';

const run=(file,grep,env={},trace)=>({file,grep,env,trace});
const publicRules=[
  run('ui-native-v2-contract.spec.ts','UI-T01-01 dark New Chat semantic foreground'),
  run('ui-native-v2-states.spec.ts','UI-T06-04 inbox clear retains search focus and keyboard entry'),
  run('ui-native-v2-public.spec.ts','D17 public sign-in|VR07 public settings keeps keyboard focus|D17 public recovery|VR07 public settings uses'),
  run('ui-native-controls.spec.ts'),run('ui-native-v3-public-sweep.spec.ts'),
];
const lane=(project,specs,{trace='retain-on-failure',artifacts=true}={})=>({project,specs,trace,artifacts});
const finance=(scenario)=>lane('chromium',[run('ui-finance-populated.spec.ts','populated finance: actual synthetic invoices',{QA_FINANCE_SCENARIO:scenario})]);
const inventory=(scope)=>lane('chromium',[run('ui-readiness-routes.spec.ts',undefined,{QA_NATIVE_V3_ROUTE_DISCOVERY:'1',QA_ROUTE_AUDIT_CASE:scope})]);
const lanes=Object.freeze({
  'core-chromium':lane('chromium',[...publicRules,
    run('ui-native-v2-public.spec.ts','D17 real offline connection'),
    run('ui-finance-populated.spec.ts','UI-T04-05 pending payment rejects same-document Back'),
    run('ui-native-reference-voice.spec.ts','controlled microphone PCM preview pauses, resumes, plays and discards',{QA_NATIVE_V3_RECORDING_BACK:'1'},'retain-on-failure')],{trace:'off'}),
  'core-webkit':lane('webkit',publicRules,{trace:'off'}),
  'guardian-reference':lane('webkit',[run('ui-native-reference-capture.spec.ts','capture authenticated Kinder reference evidence')]),
  'teacher-attendance':lane('chromium',[run('ui-attendance-ready.spec.ts')]),
  'teacher-assessment':lane('webkit',[run('ui-teacher-academic-polish.spec.ts','Teacher can open a homework roster and save zero without grading the second pupil|Teacher exam editing and reviewed publication remain separate from Parent result visibility')]),
  'finance-admin-de':finance('admin-de'),
  'finance-admin-ar':finance('admin-ar'),
  'finance-guardian-de':finance('guardian-de-de'),
  'finance-guardian-ar':finance('guardian-ar-ar'),
  'guardian-navigation':lane('chromium',[run('ui-native-reference-overlay.spec.ts')]),
  'account-recovery':lane('chromium',[run('ui-native-v3-recovery.spec.ts')],{trace:'off',artifacts:false}),
  'inbox-gestures':lane('chromium',[run('ui-native-v3-gestures.spec.ts')]),
  'inventory-teacher':inventory('teacher:teacher:de'),
  'inventory-guardian':inventory('guardian-ar:guardian:de'),
  'inventory-admin':inventory('admin:admin:ar'),
});
export function getWebLane(id){
  if(!Object.hasOwn(lanes,id))throw new Error(`Unknown V3 web lane: ${JSON.stringify(id)}`);
  return structuredClone(lanes[id]);
}
export function listWebMatrix(){return Object.keys(lanes).map(id=>({lane:id,project:lanes[id].project,artifacts:lanes[id].artifacts}));}
if(import.meta.url===pathToFileURL(process.argv[1]??'').href){
  if(process.argv[2]!=='matrix'||process.argv.length!==3)throw new Error('Usage: web-selection.mjs matrix');
  console.log(JSON.stringify({include:listWebMatrix()}));
}
