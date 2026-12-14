"""Focused offline source predicates for the identity/public audit.

Run with Python 3; no dependencies, no simulated runtime or UI acceptance.
The original RED results were recorded in the static progress ledger.
"""
import pathlib, sys
ROOT = pathlib.Path(__file__).resolve().parents[1]
ALL = {}

def security_checks():
    r=ROOT; w=(r/'apps/web/src/features/identity/SecurityForms.tsx').read_text().split('export function AccountSecurity',1)[1]; a=(r/'apps/android/app/src/main/java/de/madrasty/app/identity/SecurityScreen.kt').read_text(); p=(r/'apps/android/app/src/main/java/de/madrasty/app/identity/PasswordField.kt').read_text()
    checks={
     'web mismatch focuses repeat': 'rejectPassword(form,"confirmPassword",text.mismatch)' in w,
     'web schema and same-as-current focus new': 'rejectPassword(form,"newPassword",dictionary(locale)["password.requirements"])' in w and 'rejectPassword(form,"newPassword",dictionary(locale)["password.sameAsCurrent"])' in w,
     'web field errors named': all(f'aria-invalid={{invalidField==="{name}"}}' in w and f'invalidField==="{name}"&&<p id="change-password-error" role="alert">' in w for name in ['currentPassword','newPassword','confirmPassword']),
     'web server explicit field and focus after unlock': all(s in w for s in ['setInvalidField("currentPassword")','setInvalidField("newPassword")','if(!pending&&invalidField)document.getElementById(`change-${invalidField}`)?.focus()']),
     'web generic error remains': '{failure&&!invalidField&&<p role="alert">{failure}</p>}' in w,
     'native password field has error and support slots': all(s in p for s in ['isError=error!=null','supportingText=','modifier.fillMaxWidth().heightIn(min=56.dp)']),
     'native known field errors map after actual password submit': all(s in a for s in ['passwordAttempted&&action!="email"','R.string.password_current_incorrect','R.string.password_new_rejected','error=currentError','error=nextError']),
     'native focus rejected fields after unlocked': all(s in a for s in ['if(!model.pending&&activeAction=="password")','currentFocus.requestFocus()','nextFocus.requestFocus()']),
     'native reserved action slots use actual operation': all(s in a for s in ['busy=model.pending&&activeAction=="email"','busy=model.pending&&activeAction=="password"']) and a.count('reserveBusy=true')==2,
     'native persistent generic error semantic role': 'model.failure?.takeIf{it!=currentError&&it!=nextError}' in a and 'color=MaterialTheme.colorScheme.error' in a,
     'native confirmation native minimum actions': all(x in a for x in ['LaunchedEffect(windowFocused)','withFrameNanos','defaultAssigned=cancelFocus.requestFocus()']) and a.split('AlertDialog(',1)[1].count('Modifier.sizeIn(minWidth=48.dp,minHeight=48.dp)')>=2,
    }
    return checks

def public_checks():
    r=ROOT; read=lambda x:(r/x).read_text()
    c=read('apps/web/src/app/school.css'); m=read('apps/web/src/app/mobile-account-polish.css'); s=read('apps/web/src/features/identity/SecurityForms.tsx'); i=read('apps/web/src/features/identity/Invitations.tsx'); q=read('apps/web/src/features/identity/SessionControls.tsx'); l=read('apps/web/src/ui/PresentationLanguage.tsx'); k=read('apps/android/app/src/main/java/de/madrasty/app/identity/SecurityScreen.kt'); p=read('apps/android/app/src/main/java/de/madrasty/app/identity/PasswordField.kt'); a=read('apps/android/app/src/main/java/de/madrasty/app/identity/InvitationScreens.kt').split('private val validity',1)[0]; n=read('apps/android/app/src/main/java/de/madrasty/app/identity/SignInScreen.kt').split('private fun SignInScreen',1)[1]; h=read('apps/android/app/src/main/java/de/madrasty/app/ui/NativePolish.kt').split('internal fun PolishDetailHeader',1)[1].split('internal fun PolishGroup',1)[0]; f=read('apps/web/src/app/[locale]/install/page.tsx')
    checks={
     'public secondary target and original button padding': '--public-action-padding:16px' in c and 'padding: 6px var(--public-action-padding,12px)' in c and '.public-page .plain-button:not(.native-icon-button,.app-settings-trigger) { min-block-size:48px; }' in c,
     'public header and compact title roles': '--public-toolbar-min:44px' in c and '--public-toolbar-min:64px' in c and 'font-size:var(--compact-title-size); line-height:var(--compact-title-line); font-weight:600' in c and '.security-task-header .security-brand' in c and 'min-inline-size:var(--public-hit-min,44px); min-block-size:var(--public-hit-min,44px)' in c,
     'public grouped field helper spacing': '.public-page .auth-form .account-preference-field { gap:4px; }' in c and 'margin-block-end:4px;' in c and '.public-page .auth-form .account-preference-field > p' in c,
     'public native action labels wrap nested': '.public-page .auth-form .native-button > span:last-child' in c,
     'public eye actual hit and RTL padding': 'min-inline-size:var(--public-hit-min,44px); min-block-size:var(--public-hit-min,44px)' in m and 'padding-right:var(--public-field-padding,12px)' in m,
     'language selected does not override disabled role; actual busy': 'button[aria-pressed=true]:not(:disabled)' in c and 'busy={pending&&requested===language}' in l and 'busyLabel={dictionary(locale).loading}' in l,
     'email action explicit server field known focus': 'if(action!=="email"&&failure?.fields?.newPassword)setInvalidField("password")' in s and 'document.getElementById(invalidField==="email"?"recovery-email":invalidField==="password"?"recovery-new-password":"recovery-confirm-password")?.focus()' in s,
     'public password hints are inside field groups': all(f'id="{x}"' in s for x in ['change-password-hint','recovery-password-hint']) and s.count('aria-describedby=')>=5 and 'id="change-password-hint">{dictionary(locale)["password.requirements"]}</p></div>' in s and 'id="recovery-password-hint">{dictionary(locale)["password.requirements"]}</p></div>' in s and 'id="invite-password-hint">{dictionary(locale)["password.requirements"]}</p>}</div>' in i,
     'invite invalid and continue states structured': '<p role="alert">{text.expired}</p>{signin}' in i and '!open ? <div className="auth-form"><NativeButton' in i,
     'sign-in label gap via field groups': '<div className="account-preference-field"><label htmlFor="email">' in q and '<div className="account-preference-field"><label htmlFor="password">' in q,
     'install authoritative unavailable status': '<p role="status">{text.unavailable}</p>' in f,
     'native header actual compact64': 'heightIn(min = 64.dp)' in h,
     'native email appropriate LTR and 16 field gap': 'textStyle=MaterialTheme.typography.bodyLarge.copy(textDirection=TextDirection.Ltr)' in k and 'verticalArrangement=Arrangement.spacedBy(16.dp)' in k,
     'native support text typography': 'style=MaterialTheme.typography.bodyMedium' in p and 'supportingText=if(error!=null)' in p,
     'native invite uses appropriate email/primary and full target': 'keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Email,imeAction=ImeAction.Next)' in a and a.count('variant=SchoolButtonVariant.Primary')==2 and a.count('modifier=Modifier.sizeIn(minWidth=48.dp,minHeight=48.dp)')==2 and 'color=MaterialTheme.colorScheme.error' in a,
     'native sign-in localized error and shared primary target': 'color=MaterialTheme.colorScheme.error' in n and 'heightIn(min=50.dp)' not in n,
    }
    return checks

def settings_checks():
    r=ROOT; read=lambda x:(r/x).read_text()
    p='apps/android/app/src/main/java/de/madrasty/app/'
    n=read(p+'ui/InterfaceLanguage.kt').split('internal fun InterfaceSettingsAction',1)[1].split('internal fun InterfaceLanguageWorkspace',1)[0]
    a=read(p+'identity/InvitationScreens.kt').split('fun InvitationLanding',1)[1].split('private fun PasswordInput',1)[0]
    s=read(p+'school/CalendarScreen.kt').split('internal fun Submit',1)[1]
    c=read('apps/web/src/app/school.css')
    checks={
     'native settings actual shared 48dp icon and 24dp graphic':n.count('SchoolIconButton(')==2 and n.count('Modifier.size(24.dp)')==2,
     'native settings keyboard focus restored only when opener was focused':'restoreFocus=openerFocused' in n and 'if(!open&&restoreFocus){restoreFocus=false;opener.requestFocus()}' in n and '.focusRequester(opener).onFocusChanged' in n,
     'native settings exact padding16 and selectable group':'padding(horizontal=16.dp,vertical=16.dp)' in n and 'Modifier.fillMaxWidth().selectableGroup()' in n,
     'native settings explicit close text action target and padding':'sizeIn(minWidth=48.dp,minHeight=48.dp)' in n and 'PaddingValues(horizontal=16.dp,vertical=8.dp)' in n,
     'native landing close and account switch use explicit text action target and padding':a.count('sizeIn(minWidth=48.dp,minHeight=48.dp)')==2 and a.count('PaddingValues(horizontal=16.dp,vertical=8.dp)')==2,
     'native landing status body and semantic error':a.count('style=MaterialTheme.typography.bodyMedium')>=3 and 'color=MaterialTheme.colorScheme.error' in a,
     'native shared submit status semantic role based on actual error keys':'if(it==R.string.conflict||it==R.string.generic_error) MaterialTheme.colorScheme.error' in s and 'style=MaterialTheme.typography.bodyMedium' in s,
     'public settings short sheet bounded 60%/94% and padding16 at existing owner':all(x in c for x in ['--sheet-safe-height:calc(var(--sheet-viewport-height,100dvh) - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px))','--sheet-medium-height:calc(var(--sheet-safe-height) * .60 + env(safe-area-inset-bottom,0px))','--sheet-expanded-height:calc(var(--sheet-safe-height) * .94 + env(safe-area-inset-bottom,0px))','padding:16px 16px max(16px,env(safe-area-inset-bottom,0px))','max-block-size:var(--sheet-medium-height)','[data-sheet-detent="expanded"]{max-block-size:var(--sheet-expanded-height)}']),
     'public settings exact compact title and language group gap':'.app-settings-sheet .sheet-header h2{margin:0;font-size:var(--compact-title-size);line-height:var(--compact-title-line);font-weight:600' in c and '.app-language-settings{display:grid;gap:12px;' in c,
    }
    return checks

def detent_checks():
    r=ROOT; read=lambda p:(r/p).read_text()
    w=read('apps/web/src/ui/NativeOverlays.tsx'); a=read('apps/web/src/ui/AppSettingsSheet.tsx'); l=read('apps/web/src/ui/PresentationLanguage.tsx'); c=read('apps/web/src/app/school.css'); n=read('apps/android/app/src/main/java/de/madrasty/app/ui/NativePolish.kt'); i=read('apps/android/app/src/main/java/de/madrasty/app/ui/InterfaceLanguage.kt'); b=read('apps/web/src/app/native-polish.css')
    checks={
     'web sheet safe medium and expanded bounds':all(x in c for x in ['--sheet-safe-height','--sheet-medium-height:calc(var(--sheet-safe-height) * .60','--sheet-expanded-height:calc(var(--sheet-safe-height) * .94','[data-sheet-detent="expanded"]','--sheet-viewport-bottom']),
     'web actual visual viewport listener and content-fit':all(x in w for x in ['visualViewport','viewport?.addEventListener("resize", measure)','dialog.scrollHeight > dialog.clientHeight + 1','dialog.dataset.sheetDetent = "expanded"']),
     'web actual handle geometry and accessible action':all(x in c for x in ['.native-sheet-handle','inline-size:36px','block-size:5px','min-block-size:44px']) and 'aria-label={sheet.closeLabel}' in w and 'className="native-sheet-handle"' in w,
     'web sheet gesture guards and cancellation':all(x in w for x in ['gestureAxis','releaseHorizontal','dialog.scrollTop > 1','touchcancel','pointercancel','lostpointercapture','sheetBlocked.current','event.cancelable']),
     'web pending guards existing language operation': 'onPendingChange?.(pending)' in l and 'onPendingChange={setPending}' in a and 'if(!pending)setOpen(false)' in a and 'blocked:pending' in a,
     'native settings selects material partial detents': 'skipPartiallyExpanded = !allowPartial' in n and 'allowPartial=true' in i,
     'native pending guards hide': 'SheetValue.Hidden' in n and 'confirmValueChange' in n and 'dismissBlocked=operationPending' in i,
     'native settings close target remains reachable': 'Row(Modifier.fillMaxWidth()' in i and 'enabled=!operationPending' in i,
     'web original effective iOS radius corrected': 'border-radius: 28px 28px 0 0;' in b and '.scope-sheet:not([data-sheet-detent]) > .sheet-header::before' in b,
    }
    checks.update({'fallback focus after origin loss': 'const fallback=Array.from' in w and 'fallback.focus({ preventScroll: true })' in w,'avoid stale suppressed click':'if(event.pointerType!=="touch")suppressClick=false' in w,'horizontal handle drag does not close':'if(drag.axis==="horizontal"){suppressClick=true;reset();return;}' in w,'pending resets drag':'[open,sheetEnabled,sheet?.blocked]' in w})
    checks.update({
     'sheet gesture gated by existing G6 capability': 'NEXT_PUBLIC_MADRASTY_G6_COMPACT_NAV==="verified"' in w and 'if(!sheetGestureVerified||blocked()' in w,
     'sheet settle gated by G3 and exact emphasized timing': 'NEXT_PUBLIC_MADRASTY_G3_MOTION==="verified"' in w and 'data-sheet-motion={sheetEnabled&&sheetMotionVerified||undefined}' in w and '[data-sheet-motion="true"]:not([data-sheet-dragging]){transition:transform 250ms cubic-bezier(.2,.8,.2,1)}' in c,
     'normal scroll fallback when G6 unverified': '[data-sheet-gesture="true"] .native-sheet-handle{touch-action:none}' in c and 'data-sheet-gesture={sheetEnabled&&sheetGestureVerified||undefined}' in w,
    })
    return checks

def secure_control_checks():
    r=ROOT; p="apps/android/app/src/main/java/de/madrasty/app/"; read=lambda s:(r/s).read_text()
    t=read(p+'ui/SchoolTheme.kt'); f=read(p+'identity/PasswordField.kt'); a=read(p+'identity/SecurityScreen.kt'); n=read(p+'identity/SignInScreen.kt'); m=read('apps/web/src/app/mobile-account-polish.css'); c=read('apps/web/src/app/school.css')
    checks={
     'native disabled fields bind exact frozen roles':all(x in t for x in ['disabledTextColor=palette.schoolOnDisabled','disabledContainerColor=palette.schoolDisabledContainer','disabledBorderColor=palette.schoolOnDisabled','disabledLabelColor=palette.schoolOnDisabled','disabledTrailingIconColor=palette.schoolOnDisabled','disabledSupportingTextColor=palette.schoolOnDisabled']),
     'native secure input consumes disabled palette': 'colors=SchoolInputColors()' in f,
     'native security email consumes disabled palette': 'colors=SchoolInputColors()' in a,
     'native sign-in email consumes disabled palette': 'colors=SchoolInputColors()' in n,
     'native secure icon uses exact visual size and disabled foreground': 'Modifier.size(24.dp)' in f and 'tint=if(enabled) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.schoolOnDisabled' in f,
     'web secure reveal exact 24px graphic': '.password-field > .password-eye svg { width:24px; height:24px; }' in m,
     'web secure reveal disabled icon uses onDisabled role':'.password-field > .password-eye:disabled { color:var(--on-disabled);' in m,
    }
    return checks

def public_layout_checks():
    r=ROOT; p="apps/android/app/src/main/java/de/madrasty/app/identity/"; read=lambda s:(r/s).read_text()
    c=read('apps/web/src/app/school.css');s=read(p+'SignInScreen.kt').split('private fun SignInScreen',1)[1];i=read(p+'InvitationScreens.kt').split('private val validity',1)[0];k=read(p+'SecurityScreen.kt');n=read('apps/web/src/ui/NativeOverlays.tsx')
    checks={
     'invite shares exact public form maximum': '.public-page:is(.public-sign-in,.public-security-action,.public-invite) { max-inline-size:452px; --public-page-inset:16px; }' in c and 'public-page public-invite' in read('apps/web/src/app/[locale]/invite/page.tsx'),
     'public header logo all actual public modes 56': '.public-page > .school-header .brand img { inline-size:56px; block-size:56px; object-fit:contain; }' in c and 'width={32} height={32}' in (ROOT/'apps/web/src/features/identity/SecurityForms.tsx').read_text(),
     'standard back visual 24': '.more-back-link svg { flex: none; inline-size: 24px; block-size: 24px; }' in c,
     'settings sheet actual section gap12 and header padding zero': 'display:grid;align-content:start;gap:12px;' in c and '.app-settings-sheet .sheet-header{flex-wrap:wrap;padding:0;' in c and '.app-language-settings{display:grid;gap:12px;margin:0}' in c,
     'native sign-in field gap16': 'Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(16.dp))' in s,
     'native invitation fields gap16 and requirement helper gap4': 'Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(16.dp))' in i and 'Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(4.dp))' in i,
     'native recovery link explicit target/padding': 'Modifier.sizeIn(minWidth=48.dp,minHeight=48.dp)' in k.split('fun RecoveryLink()',1)[1].split('fun SecurityScreen',1)[0] and 'PaddingValues(horizontal=16.dp,vertical=8.dp)' in k.split('fun RecoveryLink()',1)[1].split('fun SecurityScreen',1)[0],
    }
    return checks

def public_field_checks():
    r=ROOT; p="apps/web/src/features/identity/"; read=lambda s:(r/s).read_text()
    s=read(p+'SessionControls.tsx').split('export function SessionControls',1)[0];i=read(p+'Invitations.tsx').split('const list =',1)[0];e=read(p+'SecurityForms.tsx').split('export function AccountSecurity',1)[0]
    checks={
     'sign-in uses only explicit field metadata and focuses after settle': 'error.fields?.email' in s and 'error.fields?.password' in s and 'if(!pending&&invalidField)document.getElementById(invalidField)?.focus()' in s and 'aria-invalid={invalidField==="email"}' in s and 'aria-invalid={invalidField==="password"}' in s,
     'sign-in clears stale field attribution on actual revocation outcome': 'setPending(false); setFailure(""); setInvalidField(null);' in s and 'setInvalidField(null); setFailure(labels[presentation.current.locale].revoked)' in s,
     'sign-in unknown auth failure remains summary': 'failure&&!invalidField' in s and 'text.invalidCredentials' in s,
     'recovery request explicit email metadata and focus': 'requesting&&error instanceof ApiResponseError&&error.fields?.email' in e and 'id="recovery-email"' in e and 'aria-invalid={invalidField==="email"}' in e and 'invalidField==="email"?"recovery-email"' in e,
     'invitation explicit schema fields and focus after actual settle': 'cause.fields?.email' in i and 'cause.fields?.password' in i and 'if(!pending&&invalidField)' in i and 'aria-invalid={invalidField==="email"}' in i and 'id="invite-email"' in i,
     'unknown invitation failures remain summary': 'error && !invalidField' in i and '[401,403,404].includes(cause.status)' in i,
    }
    return checks

def public_route_bindings():
    r=ROOT; read=lambda p:(r/p).read_text()
    route='apps/web/src/app/[locale]/'; feature='apps/web/src/features/identity/'
    sign=read(route+'account/sign-in/page.tsx'); sec=read(route+'account/security/[action]/page.tsx'); inv=read(route+'invite/page.tsx'); ins=read(route+'install/page.tsx'); e=read(feature+'SecurityForms.tsx').split('export function EmailAction',1)[1].split('export function AccountSecurity',1)[0]; i=read(feature+'Invitations.tsx').split('export function InvitationLanding',1)[1].split('const list =',1)[0]; s=read(feature+'SessionControls.tsx').split('export function SessionControls',1)[0]; opt=read(feature+'OptionalInstallLink.tsx'); css=read('apps/web/src/app/school.css')
    return {
     'four real public owners use same localized header and no workspace navigation': all('SchoolHeader locale=' in x and 'public-page' in x and 'SchoolShell' not in x for x in [sign,sec,inv,ins]),
     'sign-in actual refresh continuation, password changed, recovery and install': all(x in sign for x in ['refreshable={refreshable}', 'android === "1"', 'passwordChanged === "1"', '<RecoveryLink', '<OptionalInstallLink']) and 'autoComplete="username"' in s and 'autoComplete="current-password"' in s and 'matchMedia("(display-mode: standalone)")' in opt and 'if(standalone)return null' in opt,
     'all three token modes share protected metadata and original back': all(x in sec for x in ['referrer: "no-referrer"','index: false, follow: false','action !== "recover" && action !== "email" && action !== "activate"','<EmailAction locale={locale} action={action} token={token}','more-back-link']),
     'recovery request actual no token and localized outcome': 'const requesting = action === "recover" && !token' in e and 'requesting && <div' in e and 'requesting ? text.sent' in e and 'aria-busy={pending}' in e,
     'reset and activation actual password fields, expired and success': 'token && action !== "email"' in e and 'autoComplete="new-password"' in e and 'action === "recover" ? "password.changed" : "password.created"' in e and 'role="alert">{text.expired}' in e,
     'email verification actual confirmation only and verified status': 'action === "email" ? text.verified' in e and 'token && action !== "email"' in e and 'action !== "email" && { newPassword:' in e,
     'invite initialization, existing/new proof selection and actual status': 'referrer: "no-referrer"' in inv and all(x in i for x in ['window.location.hash.slice(1)','window.history.replaceState','!initialized ?','!secret ?','!open ?','setExisting(!secret.proof)','{existing &&','{!existing &&','setCompleted(true)','role="status"','autoComplete="username"','Idempotency-Key']),
     'install actual release gate and isolated fingerprint': all(x in ins for x in ['release=androidRelease()','{release?','href="/download/android"','<details><summary>','<code dir="ltr">','<p role="status">','/account/sign-in']) and '.public-install { max-inline-size:760px; }' in css and 'font-variant-numeric:tabular-nums; unicode-bidi:isolate' in css,
    }

def native_public_completion_checks():
    p="apps/android/app/src/main/java/de/madrasty/app/"
    read=lambda f:(ROOT/f).read_text()
    invite=read(p+'identity/InvitationScreens.kt').split('private val validity',1)[0]
    submit=read(p+'school/CalendarScreen.kt').split('internal fun Submit',1)[1]
    sign=read(p+'identity/SignInScreen.kt').split('private fun SignInScreen',1)[1]
    field=read(p+'identity/PasswordField.kt')
    sheet=read(p+'ui/NativePolish.kt').split('internal fun PolishModalSheet',1)[1].split('internal fun PolishScopeSheet',1)[0]
    settings=read(p+'ui/InterfaceLanguage.kt')
    return {
     'invite email consumes shared input colors': 'colors=SchoolInputColors()' in invite,
     'invite rejected fields attributed only to explicit server metadata and same submitted mode': all(x in invite for x in ['error.code=="validation"','submittedExisting==existing','"email" in error.fields','"password" in error.fields','onHttpFailure=']),
     'invite invalid field support and focus': all(x in invite for x in ['isError=fieldError=="email"','emailFocus.requestFocus()','passwordFocus.requestFocus()','error=if(fieldError=="password")','supportingText=']),
     'shared submit delegates only handled HTTP presentation, default unchanged': 'onHttpFailure:((HttpFailure)->Boolean)?=null' in submit and 'if(onHttpFailure?.invoke(error)==true) null else if (error.status == 409) R.string.conflict else R.string.generic_error' in submit,
     'public native keyboard progression without submit shortcuts': 'imeAction=ImeAction.Next' in sign and 'imeAction=ImeAction.Done' in sign and 'imeAction=imeAction' in field and 'imeAction=ImeAction.Next' in invite and 'ImeAction.Done' in invite,
     'settings essential initial content uses expanded when native partial exists': all(x in sheet for x in ['expandEssentialOnOpen:Boolean=false','snapshotFlow{state.currentValue}','first{it!=SheetValue.Hidden}','if(state.currentValue==SheetValue.PartiallyExpanded)state.expand()']) and 'expandEssentialOnOpen=true' in settings,
    }

def native_public_route_bindings():
    p="apps/android/app/src/main/java/de/madrasty/app/"
    read=lambda f:(ROOT/f).read_text()
    root=read(p+'identity/SignInScreen.kt'); sign=root.split('private fun SignInScreen',1)[1]
    inv=read(p+'identity/InvitationScreens.kt').split('private val validity',1)[0]
    repo=read(p+'identity/AuthRepository.kt'); main=read(p+'MainActivity.kt'); theme=read(p+'ui/SchoolTheme.kt')
    controls=read(p+'ui/SchoolControls.kt'); locale=read(p+'ui/InterfaceLanguage.kt')
    import xml.etree.ElementTree as ET
    keys=['app_name','sign_in','email','password','recovery','sign_in_failed','auth_unavailable','invite_landing','invite_continue','invite_invalid','invite_confirm','invite_activate','invite_have_account','invite_new_password','invite_repeat_password','invite_success','password_created','password_requirements','password_continue_signin','close','app_settings','show_password','hide_password']
    resources=[]
    for variant in ['values','values-de']:
        resources.append({e.attrib.get('name') for f in (ROOT/('apps/android/app/src/main/res/'+variant)).glob('*.xml') for e in ET.parse(f).getroot() if e.tag=='string' and (e.text or '').strip()})
    return {
     'native public actual root routes, no protected workspace before session': all(x in root for x in ['if (invite != null) {','InterfaceLanguageWorkspace { InvitationLanding(model, invite, consumed) }','if (session == null && model.passwordChanged)','else if (session == null) {','SignInScreen(model)','SchoolWorkspace(model,session,navigation)']),
     'both public owners centered scroll and safe IME, seal and heading':all(all(x in src for x in ['widthIn(max=420.dp)','safeDrawingPadding().imePadding()','padding(horizontal=16.dp)','verticalScroll(rememberScrollState())','Arrangement.spacedBy(12.dp)','R.drawable.school_seal','Modifier.size(56.dp)','heading()','MaterialTheme.typography.headlineMedium']) for src in [sign,inv]),
     'actual active theme and locale RTL/LTR owner':all(x in main for x in ['InterfaceLanguageProvider(language','SchoolTheme(darkMode = darkMode)','Surface(color = MaterialTheme.colorScheme.background)']) and 'LocalLayoutDirection provides if(language=="de") LayoutDirection.Ltr else LayoutDirection.Rtl' in locale and 'fontSize = 28.sp, lineHeight = 36.sp, fontWeight = FontWeight.Bold' in theme,
     'sign-in uses actual pending, same submit and provider generic failure':all(x in sign for x in ['enabled = !model.pending','busy=model.pending,reserveBusy=true','model.signIn(email, password); password = ""','model.failure?.let','RecoveryLink()']) and 'mapOf("apikey" to config.key), decodeApiError = false' in repo,
     'invite actual token/proof modes and confirmed result only': all(x in inv for x in ['token == null ->','!open ->','mutableStateOf(proof == null)','completed ->','model.acceptInvite(existing, body, key)','password = ""; repeat = ""; completed = true','BackHandler(onBack = close)','if (existing) body.put("email", email.trim()) else body.put("proof", proof)','UUID.randomUUID()']),
     'invitation actual field values/validation retained and no duplicate requirements error': 'email.isNotBlank() && password.isNotBlank() else meetsNewPasswordRequirements(password) && password == repeat' in inv and 'if(fieldError!="password")Text(stringResource(R.string.password_requirements)' in inv and 'if (existing) R.string.invite_confirm else R.string.invite_activate' in inv,
     'native action role and stable shared slot':all(x in controls for x in ['modifier.heightIn(min = 48.dp)','PaddingValues(horizontal = 16.dp, vertical = 8.dp)','Box(Modifier.size(20.dp)','Arrangement.spacedBy(8.dp)','enabled && !busy','stateDescription = pending']),
     'public UI resources present in both existing locales':all(set(keys)<=res for res in resources),
    }

def security_mode_completion_checks():
    p="apps/android/app/src/main/java/de/madrasty/app/"
    read=lambda f:(ROOT/f).read_text()
    w=read('apps/web/src/features/identity/SecurityForms.tsx').split('export function AccountSecurity',1)[1]
    css=read('apps/web/src/app/school.css');dialog=read('apps/web/src/features/identity/ProfileEditor.module.css');a=read(p+'identity/SecurityScreen.kt')
    return {
     'web email actual explicit server field mapping and input association':all(x in w for x in ['error.fields?.newEmail','error.fields?.reauthProof','id="change-newEmail"','id="change-reauthProof"','aria-invalid={invalidField==="newEmail"}','aria-invalid={invalidField==="reauthProof"}','id="change-email-error"']),
     'web existing credential confirmation is native top layer with safe cancel':all(x in w for x in ['<NativeOverlay open={confirmOpen}','trigger={confirmationOpener}','onDismiss={cancelConfirmation}','<NativeButton autoFocus onClick={cancelConfirmation}>','onClick={()=>void confirmPasswordChange()}','aria-describedby="password-confirmation-notice"']) and 'window.confirm' not in w,
     'web confirmation holds exact original form data only until cancel/confirm and request is confirm-only':all(x in w for x in ['confirmation.current={form,input}','confirmation.current=null','const captured=confirmation.current','if(!captured||pending||!captured.form.isConnected)return','const {form,input}=captured','if(pending||confirmation.current)return','await run("password",async()=>']) and w.index('const {form,input}=captured')<w.index('fetch("/api/v1/auth/password-change"'),
     'web existing centered confirmation geometry and platform radius': 'confirmationStyles.discardConfirmation' in w and 'border-radius: var(--public-dialog-radius,var(--task-dialog-radius,24px));' in dialog and '--task-dialog-radius:28px' in dialog and '--public-dialog-radius:28px' in css and 'padding: 24px;' in dialog and '480px' in dialog,
     'native security confirmation uses native shape, wrap, gap and safe default':all(x in a for x in ['shape=MaterialTheme.shapes.extraLarge','FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp,Alignment.End)','verticalArrangement=Arrangement.spacedBy(12.dp)','windowFocused&&!defaultAssigned','defaultAssigned=cancelFocus.requestFocus()','PaddingValues(horizontal=16.dp,vertical=8.dp)']),
     'native credential forms use Next/Done, explicit localized status role and preserved requirements':all(x in a for x in ['imeAction=ImeAction.Next','imeAction=ImeAction.Done','Text(stringResource(R.string.password_requirements)','R.string.email_change_pending), Modifier.semantics { liveRegion = LiveRegionMode.Polite },style=MaterialTheme.typography.bodyMedium']),
     'web confirmation scope and error focus restoration': all(x in w for x in ['useLayoutEffect(()=>','[action,persona]','confirmationAccepted.current=true','shouldRestoreFocus={()=>!confirmationAccepted.current||!invalidField}']) and 'restoreFocus.current?.()===false' in read('apps/web/src/ui/NativeOverlays.tsx'),
    }

def security_route_bindings():
    p="apps/android/app/src/main/java/de/madrasty/app/"
    read=lambda f:(ROOT/f).read_text()
    r=read('apps/web/src/app/[locale]/account/security/page.tsx');w=read('apps/web/src/features/identity/SecurityForms.tsx').split('export function AccountSecurity',1)[1]
    a=read(p+'identity/SecurityScreen.kt');nav=read(p+'identity/SchoolWorkspace.kt');model=read(p+'identity/SignInScreen.kt');contract=read('packages/contracts/src/security.ts')
    css=read('apps/web/src/app/school.css');theme=read(p+'ui/SchoolTheme.kt')
    return {
     'web authorized standalone route actual three mode bindings':all(x in r for x in ['if (!session) redirect','selected==="email"||selected==="password"?selected:undefined','<main className="public-page">','persona={session.activePersona}','backHref={profileHref}','profileReturn(locale,search.returnTo??null)']) and 'SchoolShell' not in r and all(x in w for x in ['action!=="password" && <form','action!=="email" && <form','!heading&&<h1>','<header className="security-task-header">']),
     'native actual account mode standalone dispatch and existing back':all(x in nav for x in ['WorkspacePage.Account, WorkspacePage.Profile, WorkspacePage.Security, is WorkspacePage.Credential -> ScreenKind.Account','WorkspacePage.Security -> SecurityScreen(model,close=state::back)','is WorkspacePage.Credential -> SecurityScreen(model,page.action,close=state::back)']) and all(x in a for x in ['if (action!="password")','if (action!="email")','PolishDetailHeader(when(action)','safeDrawingPadding().imePadding().padding(16.dp)','verticalScroll(rememberScrollState())']),
     'web contract exact fields and requests preserved':all(x in contract for x in ['emailChangeInput = z.object({ newEmail: email, reauthProof:','passwordChangeInput = z.strictObject']) and all(x in w for x in ['newEmail: input.get("email"), reauthProof: input.get("password"), locale','currentPassword:input.get("currentPassword"),newPassword:input.get("newPassword")','chatDrafts.clear()','discardAttendanceDrafts(),detachBrowserPush(false)','setPasswordChanged(true)']),
     'web actual sent and post-password-change status and pending lock':all(x in w for x in ['disabled={sent||pending}','busy={pendingAction==="email"}','busy={pendingAction==="password"}','{sent && <p role="status">','if (passwordChanged) return','dictionary(locale)["password.continue"]','if(pending||confirmation.current||sent)return']),
     'native model email generic and confirmed result only':all(x in model for x in ['fun requestEmailChange(email: String, password: String, locale:String = "ar") = run(R.string.auth_unavailable)','repository.requestEmailChange(email, password, locale)','sentEmail = true','repository.changePassword(current,next)','passwordChanged=true','session=null']) and 'if (model.sentEmail)' in a and 'model.requestEmailChange(email,password,locale)' in a and 'model.changePassword(current,next)' in a,
     'web public geometry and single flow layout':all(x in css for x in ['--public-form-gap:16px','--public-toolbar-min:44px','--public-toolbar-min:64px','--public-card-padding:16px','gap:12px;','min-block-size:50px','min-block-size:56px','overflow-wrap:anywhere']) and 'margin-inline:auto' in css and 'padding-bottom:calc(32px + env(safe-area-inset-bottom,0px))' in css,
    }

def excuse_checks():
    read=lambda f:(ROOT/f).read_text()
    e=read('apps/web/src/features/attendance/FamilyExcuse.tsx');c=read('apps/web/src/app/native-polish.css');a=read('apps/web/src/ui/AsyncSurface.tsx');overlay=read('apps/web/src/ui/NativeOverlays.tsx');school=read('apps/web/src/app/school.css')
    return {
     'excuse reason field explicit original owner geometry and read flow':all(x in e for x in ['className="auth-form auth-card family-excuse-date"','className="auth-card auth-form guardian-excuse-editor"','<NativeMultiline required disabled={busy}','maxLength={500}']) and all(x in c for x in ['.guardian-excuse-editor textarea','min-block-size:112px','--excuse-field-min:50px','--excuse-field-min:56px','--excuse-inset:14px','--excuse-inset:16px']),
     'excuse actual separate send and withdraw reserved slots and original confirmation revision':all(x in e for x in ['pendingKind!==null','change("send",async()=>','change("withdraw",async()=>','busy={pendingKind==="send"}','busy={pendingKind==="withdraw"}','revision:withdraw.revision','disabled={busy}']),
     'excuse existing withdraw confirmation is native modal safe default and real pending guard':all(x in e for x in ['<NativeOverlay open={!!withdrawItem||pendingKind==="withdraw"}','trigger={withdrawOpener}','onDismiss={()=>{if(!busy)setWithdraw(undefined)}}','<NativeButton autoFocus disabled={busy}','restoreFallback','withdrawItem&&withdraw']) and 'else if(sheetEnabled||restoreFallback)' in overlay,
     'excuse initial load owns appropriate noninteractive placeholder and frozen colors': 'shape="excuse"' in e and 'shape==="excuse"' in a and 'skeleton-excuse-reason' in a and 'skeleton-excuse-action' in a and '.skeleton-excuse-reason' in school and 'background:var(--skeleton-base)' in school,
     'excuse actual explicit server reason field and focus, otherwise persistent summary':all(x in e for x in ['kind==="send"&&error instanceof ApiResponseError&&error.fields?.reason','aria-invalid={feedback?.field==="reason"}','aria-describedby={feedback?.field==="reason"?"excuse-reason-error":undefined}','document.getElementById("excuse-reason")?.focus()','showReason&&feedback.field==="reason"','id="excuse-reason-error"']),
     'excuse semantic storage closed day and receipt status with stable row identities':all(x in e for x in ['{storageUnavailable&&<p role="alert">','{!record.teachingDay&&<p role="status">','key={item.id}','<bdi>{item.reason}</bdi>','role={feedback.problem?"alert":"status"}']),
    }

def excuse_route_bindings():
    read=lambda f:(ROOT/f).read_text()
    r=read('apps/web/src/app/[locale]/school/children/[childId]/excuse/page.tsx');e=read('apps/web/src/features/attendance/FamilyExcuse.tsx');shared=read('apps/web/src/features/school/timetable/shared.tsx');shell=read('apps/web/src/ui/Shell.tsx');mode=read('apps/web/src/ui/ScreenMode.tsx');contract=read('packages/contracts/src/attendance/excuses.ts');css=read('apps/web/src/app/native-polish.css')
    return {
     'excuse actual guardian UUID date route and existing child Back, task tabs hidden':all(x in r for x in ['if(!session)redirect','session.activePersona!=="guardian"||!z.uuid().safeParse(childId).success','schoolDateSchema.safeParse(query.date).data','<ActiveTask/>','<FamilyExcuse']) and all(x in shell for x in ['const showTabs = screenMode==="root" || screenMode==="browse"','childScope.safeParse(childPath).data','<MoreBackLink locale={locale} child={returnChild}','<SchoolHeader']) and 'register(1)' in mode and 'register(-1)' in mode,
     'excuse exact read scope, error/forbidden/retained states and no new private cache':all(x in shared for x in ['const scope=JSON.stringify([accountId,sessionId,persona,path])','[401,403,404].includes(resultError.status)','{kind:"stale",content:children(data),lastConfirmed:result.value.confirmedAt,retry:result.retry}','{kind:"error",message:timetableError(locale,resultError),retry:result.retry}','{kind:"initialLoading",shape}','value?.scope===scope?value:undefined']) and all(x in e for x in ['if(lost){','records.current.clear();setDrafts({});','purgeAttendanceSlots(actor,`excuse/${child}/`)','/offline/attendance.html']),
     'excuse actual draft, original idempotency and validation boundary retained':all(x in e for x in ['const promise=saveTail.current.catch(()=>false).then(()=>writePrivateDraft(actor,excuseSlot(child,record.schoolDate),record))','readPrivateDraft<CachedExcuse>(actor,excuseSlot(child,date))','reason:already?"":old?.reason??""','const showReason=record.teachingDay&&!active&&records.current.has(date)','if(busy||!reason.trim())return','if(!original||!navigator.onLine)return','const body={schoolDate:date,reason:reason.trim()}','original.inFlight?.reason===body.reason?original.inFlight','"Idempotency-Key":attempt.key','await save({...original,reason:"",inFlight:undefined})','revision:withdraw.revision']) and all(x in contract for x in ['reason:z.string().trim().min(1).max(500)','withdrawExcuseInput = z.object({revision:revisionSchema})']),
     'excuse localized date, real receipt permission, retained original labels and row token geometry':all(x in e for x in ['<bdi dir="ltr">{date}</bdi>','new Date(item.submittedAt).toLocaleString(locale==="ar"?"ar":"de-DE")','item.withdrawable&&','{text[item.state]}','})}}>{text.confirm}</NativeButton>']) and all(x in css for x in ['--excuse-card-radius:20px','--excuse-card-radius:16px','min-block-size:84px','min-block-size:88px','inset-inline:16px; inset-block-start:0','textarea[aria-invalid="true"] { border-color:var(--error); }']),
    }

for category, test in [("security", security_checks), ("public", public_checks), ("settings", settings_checks), ("detents", detent_checks), ("secure controls", secure_control_checks), ("public layout", public_layout_checks), ("public fields", public_field_checks), ("public route bindings", public_route_bindings), ("native public completion", native_public_completion_checks), ("native public bindings", native_public_route_bindings), ("security mode completion", security_mode_completion_checks), ("security bindings", security_route_bindings), ("excuse", excuse_checks), ("excuse bindings", excuse_route_bindings)]:
    ALL.update({f"{category}: {name}": passed for name, passed in test().items()})
for name, passed in ALL.items():
    print(("PASS" if passed else "FAIL"), name)
print(f"{sum(ALL.values())}/{len(ALL)} focused source predicates")
sys.exit(not all(ALL.values()))
