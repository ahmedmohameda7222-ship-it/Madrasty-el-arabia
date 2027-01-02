import {readFileSync} from 'node:fs';import assert from 'node:assert/strict';import {test} from 'node:test';
const read=path=>readFileSync(path,'utf8');
const web=read('apps/web/src/features/identity/ProfileEditor.tsx'),prefs=read('apps/web/src/features/identity/AccountPreferences.tsx'),route=read('apps/web/src/app/[locale]/account/profile/page.tsx'),alias=read('apps/web/src/app/[locale]/account/preferences/page.tsx'),shell=read('apps/web/src/ui/Shell.tsx');
const native=read('apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt'),workspace=read('apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt'),nativePrefs=read('apps/android/app/src/main/java/de/madrasty/app/identity/AccountScreen.kt'),access=read('apps/android/app/src/main/java/de/madrasty/app/identity/SchoolCapabilityAccess.kt');
test('Admin and Teacher use one compact profile, no management duplication, only Admin sees authoritative role fact',()=>{
 assert.match(route,/mayProvisionAdmin\(session\)/);assert.match(route,/adminRole=\{session.activePersona==="admin"&&rootAuthority.status==="fulfilled"/);
 assert.match(web,/admin=actor.persona==="admin",parent=actor.persona==="guardian",compactStaff=teacher\|\|admin,compactProfile=compactStaff\|\|parent/);assert.match(web,/!compactProfile&&<section className="profile-identity"/);assert.match(web,/adminRole==="root"/);assert.match(web,/adminRole==="admin"/);
 assert.match(web,/!editing&&actor.persona==="teacher"/);assert.match(web,/parent\?<dl>\{row\(t.name,profile.displayName\)\}/);
 assert.match(alias,/if\(!session\)redirect[\s\S]*redirect\(`\/\$\{locale\}\/account\/profile\?returnTo=/);assert.match(shell,/settingsHref=\{undefined\} profileLabelOverride=/);
 assert.match(native,/model.schoolRequest\("\/auth\/capabilities"\)\)\.optJSONObject\("meta"\)\?\.opt\("mayManageStaffAccess"\) as\? Boolean/);assert.match(access,/rootAuthority/);
 assert.match(native,/if\(admin\)\{ProfileSeparator\(\);ProfileValue\(R.string.profile_admin_role/);assert.match(native,/if\(!admin&&!parent\)\{\s*Text\(stringResource\(R.string.profile_teaching\)/);assert.match(native,/teacherCompact=compactStaff/);
});
test('Admin language is single and stored correspondence preference is preserved; secure controls and unsaved guards retained',()=>{
 assert.match(web,/singleLanguage=\{admin\|\|parent\}/);assert.match(prefs,/!singleLanguage&&<div className="account-preference-field"><Icon name="messages"/);assert.match(prefs,/\.\.\.value,uiLocale:locale/);assert.match(prefs,/singleLanguage&&hasDraft/);
 assert.match(web,/preferencesExit.current.dirty\|\|preferencesExit.current.working/);assert.match(web,/security\?action=password/);assert.match(web,/security\?action=email/);assert.match(web,/SessionControls locale=\{locale\} session=\{staffSettings.session\}/);
 assert.match(nativePrefs,/if\(!singleLanguage\)\{\s*PreferenceMenu\(stringResource\(R.string.account_mail_language\)/);assert.match(native,/\(admin\|\|parent\)&&adminPreferenceDirty\)settingsExit=close/);assert.match(native,/SignOutRows\(model,controlsEnabled=actionEnabled\)/);assert.match(native,/openSecurity\("password"\)/);assert.match(native,/openSecurity\("email"\)/);
});
