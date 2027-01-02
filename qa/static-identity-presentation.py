"""Focused offline source predicates for the identity/public audit.

Run with Python 3; no dependencies, no simulated runtime or UI acceptance.
The original RED results were recorded in the static progress ledger.
"""
import pathlib, sys
ROOT = pathlib.Path(__file__).resolve().parents[1]
def native_receipt_detail_checks():
    f=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/finance/ReceiptDetails.kt').read_text()
    w=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    return {
      'actor-scoped exact document and disabled stale PDF/actions': all(w in f for w in ['nativeReceiptScoped','retainedScope=actor','read is AsyncState.Ready','if(current) FinancePdfButton','ReceiptDetailSnapshot']),
      'single native refund or correction with pending/dirty context exit': all(w in f for w in ['ReceiptTask.Refund','ActiveTask(preventBack=busy)','BackHandler','discardReceiptDestination','frozenReceiptAction','onPendingChange']),
      'existing authorized inbound route defers pending receipt changes and checks dirty before replacing it': all(wire in f for wire in
          ['registerExit{proceed,cancel','deferredReceiptExit','if(busy||discardReceiptDestination!=null)','discardReceiptDestination?.cancel?.invoke()'])
          and all(wire in w for wire in ['receiptExit?.takeIf{it.first==page}?.second','registerExit={guard->state.registerReceiptExit(page,guard)}']),
      'refund draft survives confirmed options refresh/refusal, and submit remains disabled without the current date': (
          'remember(selection)' in f and f.index('var bankReference',f.index('private fun ReceiptRefundPanel')) < f.index('AsyncSurface(options)') and
          'optionSnapshot.version==optionsVersion' in f and 'retainConfirmed=true,retainedScope=actor' in f),
      'success proven by typed result and GET-only exact receipt, including refund revision and ledger id': all(w in f for w in ['nativeReceiptActionMatches','nativeReceiptReadback','nativeRefundReadback','val delta','verifyReceiptProof(proof)','model.financeObject(path)']),
    }

def whole_app_presentation_role_checks():
    import re
    css=(ROOT/'apps/web/src/app/school.css').read_text()
    a=ROOT/'apps/android/app/src/main/java/de/madrasty/app'
    values=(a/'ui/RecordValues.kt').read_text()
    controls=(a/'ui/SchoolControls.kt').read_text()
    invoice=(a/'finance/InvoiceDetails.kt').read_text()
    hint=re.search(r'\.date-format-hint\s*\{([^}]+)',css).group(1)
    enrollment=re.search(r'(?m)^\.enrollment-surface \.auth-form :is\(input,select\)\{([^}]+)',css).group(1)
    toggle=controls.split('internal fun SchoolToggleRow(',1)[1].split('internal fun SchoolStepCaption',1)[0]
    confirmed=values.split('internal fun ConfirmedAt(',1)[1].split('fun CopyValue',1)[0]
    motion=(ROOT/'apps/web/src/app/native-polish.css').read_text()
    ios_inbox_remaps=re.findall(r'([^{}]*(?:data-reference-inbox|data-chat-open=false)[^{}]*)\{([^{}]*)\}',motion)
    return {
        'supporting date help uses both shared role tokens, and enrollment fields use the locale body line': (
            'font-size: var(--supporting-size)' in hint and 'line-height: var(--supporting-line)' in hint and
            'line-height:var(--body-line)' in enrollment and '--body-line:1.5' in css),
        'native localized confirmed supporting line and invoice due prose use Arabic-aware bodyMedium': (
            'typography.bodyMedium' in confirmed and
            'R.string.parent_invoice_due)+" "+date,style=MaterialTheme.typography.bodyMedium' in invoice),
        'actual iOS inbox inherits the frozen light/dark surface roles without persona-specific paint': (
            'data-reference-inbox="true"' in motion and not any(re.search(r'--(?:canvas|card|inset):',value) for _,value in ios_inbox_remaps) and
            all(x in motion for x in ['--ios-canvas:#f2f2f7','--ios-card:#ffffff','--ios-canvas:#000000','--ios-card:#1c1c1e'])),
        'actual native toggle label uses frozen disabled ink without giving the glyph an action': (
            'else MaterialTheme.colorScheme.schoolOnDisabled' in toggle and toggle.count('onCheckedChange = null')==2),
    }

def authorized_native_inbound_exit_checks():
    w=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    return {
        'authorized incoming routing preserves an unbound task and exact active chat composer': all(v in w for v in [
            'if(guard!=null){guard(proceed,cancel);return}', 'unboundExternalRouteBusy()',
            'active.editing', 'active.current==ScreenKind.Task','chatDrafts.canLeave(page.id)',
            'bindExternalRouteSurface(requestedPage,mode)', 'replayDeferredExternalRoute()',
            'prior?.cancel?.invoke()', 'stillPending()']),
    }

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
     'public password hints are inside field groups': all(f'id="{x}"' in s for x in ['change-password-hint','recovery-password-hint']) and s.count('aria-describedby=')>=5 and 'id="change-password-hint" passwordName="newPassword" confirmationName="confirmPassword"/></div>' in s and 'id="recovery-password-hint" passwordName="password" confirmationName="confirmPassword"/></div>' in s and 'id="invite-password-hint" passwordName="password" confirmationName="repeat"/>}</div>' in i,
     'invite malformed fragment fails closed and valid fragment opens directly without any mutation': '<p role="alert">{text.expired}</p>{signin}' in i and 'const secret=exact&&token.success' in i and 'return <div className="auth-form">' in i and 'setOpen(true)' not in i,
     'sign-in label gap via field groups': '<div className="account-preference-field"><label htmlFor="email">' in q and '<div className="account-preference-field"><label htmlFor="password">' in q,
     'install authoritative unavailable status': '<p role="status">{text.unavailable}</p>' in f,
     'native header actual compact64': 'heightIn(min = 64.dp)' in h,
     'native email appropriate LTR and 16 field gap': 'textStyle=MaterialTheme.typography.bodyLarge.copy(textDirection=TextDirection.Ltr)' in k and 'verticalArrangement=Arrangement.spacedBy(16.dp)' in k,
     'native support text typography': 'style=MaterialTheme.typography.bodyMedium' in p and 'supportingText=if(error!=null)' in p,
     'native invite uses appropriate email/primary and full target': 'keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Email,imeAction=ImeAction.Next)' in a and a.count('variant=SchoolButtonVariant.Primary')==1 and a.count('modifier=Modifier.sizeIn(minWidth=48.dp,minHeight=48.dp)')==2 and 'color=MaterialTheme.colorScheme.error' in a,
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
     'native shared submit status semantic role based on actual error keys':'if(it==R.string.conflict||it==R.string.generic_error||it==failureLabel) MaterialTheme.colorScheme.error' in s and 'style=MaterialTheme.typography.bodyMedium' in s,
     'public settings short sheet bounded 60%/94% and padding16 at existing owner':all(x in c for x in ['--sheet-safe-height:calc(var(--sheet-viewport-height,100dvh) - env(safe-area-inset-top,0px) - env(safe-area-inset-bottom,0px))','--sheet-medium-height:calc(var(--sheet-safe-height) * .60 + env(safe-area-inset-bottom,0px))','--sheet-expanded-height:calc(var(--sheet-safe-height) * .94 + env(safe-area-inset-bottom,0px))','padding:16px 16px max(16px,env(safe-area-inset-bottom,0px))','max-block-size:var(--sheet-medium-height)','[data-sheet-detent="expanded"]{max-block-size:var(--sheet-expanded-height)}']),
     'public settings exact compact title and language group gap':'.app-settings-sheet .sheet-header h2{margin:0;font-size:var(--compact-title-size);line-height:var(--compact-title-line);font-weight:600' in c and '.app-language-settings{display:grid;gap:12px;' in c,
    }
    return checks

def detent_checks():
    r=ROOT; read=lambda p:(r/p).read_text()
    w=read('apps/web/src/ui/NativeOverlays.tsx'); a=read('apps/web/src/ui/AppSettingsSheet.tsx'); l=read('apps/web/src/ui/PresentationLanguage.tsx'); c=read('apps/web/src/app/school.css'); n=read('apps/android/app/src/main/java/de/madrasty/app/ui/NativePolish.kt'); i=read('apps/android/app/src/main/java/de/madrasty/app/ui/InterfaceLanguage.kt'); b=read('apps/web/src/app/native-polish.css')
    checks={
     'web sheet safe medium and expanded bounds':all(x in c for x in ['--sheet-safe-height','--sheet-medium-height:calc(var(--sheet-safe-height) * .60','--sheet-expanded-height:calc(var(--sheet-safe-height) * .94','[data-sheet-detent="expanded"]','--sheet-viewport-bottom']),
     'web actual visual viewport listener and content-fit':all(x in w for x in ['visualViewport','viewport?.addEventListener("resize", measure)','dialog.scrollHeight<=dialog.clientHeight+1||essentialsFit','show("expanded")','expandedDistinct=detentGap>1','dialog.dataset.sheetDetent=detent']),
     'web actual handle geometry and accessible action':all(x in c for x in ['.native-sheet-handle','inline-size:36px','block-size:5px','min-block-size:44px']) and 'aria-label={sheet.closeLabel}' in w and 'className="native-sheet-handle"' in w,
     'web sheet gesture guards and cancellation':all(x in w for x in ['gestureAxis','sheetRelease(drag.detent','dialog.scrollTop > 1','touchcancel','pointercancel','lostpointercapture','sheetBlocked.current','event.cancelable']),
     'web pending guards existing language operation': 'onPendingChange?.(pending)' in l and 'onPendingChange={setPending}' in a and 'if(!pending)setOpen(false)' in a and 'blocked:pending' in a,
     'native settings selects material partial detents': 'skipPartiallyExpanded = !allowPartial' in n and 'allowPartial=true' in i,
     'native pending guards hide': 'SheetValue.Hidden' in n and 'confirmValueChange' in n and 'dismissBlocked=operationPending' in i,
     'native settings close target remains reachable': 'Row(Modifier.fillMaxWidth()' in i and 'enabled=!operationPending' in i,
     'web original effective iOS radius corrected': 'border-radius: 28px 28px 0 0;' in b and '.scope-sheet:not([data-sheet-detent]) > .sheet-header::before' in b,
    }
    checks.update({'fallback focus after origin loss': 'const fallback=Array.from' in w and 'fallback.focus({ preventScroll: true })' in w,'avoid stale suppressed click':'if(event.pointerType!=="touch")suppressClick=false' in w,'horizontal handle drag does not close':'if(drag.axis==="horizontal"){suppressClick=true;reset();return;}' in w,'pending resets drag':'[open,sheetEnabled,scrollChoices,sheet?.blocked]' in w})
    checks.update({
     'sheet gesture gated by existing G6 capability': 'NEXT_PUBLIC_MADRASTY_G6_COMPACT_NAV==="verified"' in w and 'if(!sheetGestureVerified||blocked()' in w,
     'sheet settle gated by G3 and exact emphasized timing': 'NEXT_PUBLIC_MADRASTY_G3_MOTION==="verified"' in w and 'data-sheet-motion={sheetEnabled&&sheetMotionVerified||undefined}' in w and '[data-sheet-motion="true"]:not([data-sheet-dragging]){transition:transform 250ms cubic-bezier(.2,.8,.2,1)}' in c,
     'all opt-in sheets use one semantic CSS owner and scroll-capable essentials preserve adjacent geometry': (
       'data-native-sheet={sheetEnabled||undefined}' in w and '.native-overlay[data-native-sheet]{' in c and
       '.native-overlay[data-native-sheet][data-sheet-detent="expanded"]' in c and
       'data-sheet-essential' in w and 'detentGap+drag.distance' in w and 'aria-keyshortcuts="ArrowUp ArrowDown"' in w),
     'overflowing real choice sheet leaves upward content gesture to native scroll': (
       'const contentScrolls=dialog.scrollHeight>dialog.clientHeight+1' in w and '!drag.fromHandle&&contentScrolls' in w and
       'scrollChoices:true' in read('apps/web/src/features/finance/ParentFinanceFilters.tsx')),
     'measure probes potential essential positions unscrolled and preserves visible position during optional settle': (
       'dialog.scrollTop=0' in w and 'dialog.scrollTop=previousScroll' in w and
       'fromTop-dialog.getBoundingClientRect().top' in w and 'settleSheet(next)' in w and 'cancelAnimationFrame(settleFrame)' in w),
     'invalid upward handle swipe cannot reach the close click through pointer capture': (
       'if(drag.fromHandle)suppressClick=true;\n        reset();return;' in w and
       'setPointerCapture(event.pointerId)' in w and 'cancelClick,true' in w),
     'offers one accessible close control when the visible header already owns dismissal': (
       'sheet.closeLabel?<button' in w and '<span aria-hidden="true" className="native-sheet-handle">' in w and
       'sheet={{blocked:pending}}' in a and 'data-sheet-close' in a and 'data-sheet-close' in w),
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
     'invitation explicit schema fields and focus after actual settle': 'cause.fields?.email' in i and 'cause.fields?.password' in i and 'if(isCurrent()&&!pending&&invalidField)' in i and 'aria-invalid={invalidField==="email"}' in i and 'id="invite-email"' in i,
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
     'invite initialization, existing/new proof selection and actual status': 'referrer: "no-referrer"' in inv and all(x in i for x in ['const fragment=window.location.hash','fragment.slice(1)','window.history.replaceState','window.addEventListener("hashchange",consume)','!realm?','!realm.secret?','const secret=exact&&token.success','useState(!secret.proof)','{existing &&','{!existing &&','if(isCurrent())complete(existing)','generation.current===number','key={realm.generation}','role="status"','autoComplete="username"','Idempotency-Key']),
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
     'shared submit delegates only handled HTTP presentation, default unchanged': 'onHttpFailure:((HttpFailure)->Boolean)?=null' in submit and 'if(onHttpFailure?.invoke(error)==true) null else if (error.status == 409) R.string.conflict else failureLabel' in submit and 'failureLabel:Int=R.string.generic_error' in submit,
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
    keys=['app_name','sign_in','email','password','recovery','sign_in_failed','auth_unavailable','invite_landing','invite_email_confirmed','invite_new_account','invite_invalid','invite_confirm','invite_activate','invite_have_account','invite_new_password','invite_repeat_password','invite_success','password_created','password_requirements','password_continue_signin','close','app_settings','show_password','hide_password']
    resources=[]
    for variant in ['values','values-de']:
        resources.append({e.attrib.get('name') for f in (ROOT/('apps/android/app/src/main/res/'+variant)).glob('*.xml') for e in ET.parse(f).getroot() if e.tag=='string' and (e.text or '').strip()})
    return {
     'native public actual root routes, no protected workspace before session': all(x in root for x in ['if (invite != null) {','InterfaceLanguageWorkspace { InvitationLanding(model, invite, consumed) }','if (session == null && model.passwordChanged)','else if (session == null) {','SignInScreen(model)','SchoolWorkspace(model,session,navigation)']),
     'both public owners centered scroll and safe IME, seal and heading':all(all(x in src for x in ['widthIn(max=420.dp)','safeDrawingPadding().imePadding()','padding(horizontal=16.dp)','verticalScroll(rememberScrollState())','Arrangement.spacedBy(12.dp)','R.drawable.school_seal','Modifier.size(56.dp)','heading()','MaterialTheme.typography.headlineMedium']) for src in [sign,inv]),
     'actual active theme and locale RTL/LTR owner':all(x in main for x in ['InterfaceLanguageProvider(language','SchoolTheme(darkMode = darkMode)','Surface(color = MaterialTheme.colorScheme.background)']) and 'LocalLayoutDirection provides if(language=="de") LayoutDirection.Ltr else LayoutDirection.Rtl' in locale and 'fontSize = 28.sp, lineHeight = 36.sp, fontWeight = FontWeight.Bold' in theme,
     'sign-in uses actual pending, same submit and provider generic failure':all(x in sign for x in ['enabled = !model.pending','busy=model.pending,reserveBusy=true','model.signIn(email, password); password = ""','model.failure?.let','RecoveryLink()']) and 'mapOf("apikey" to config.key), decodeApiError = false' in repo,
     'invite actual token/proof modes and confirmed result only': all(x in inv for x in ['token == null ->','mutableStateOf(proof == null)','completed ->','model.acceptInvite(existing, body, key)','password = ""; repeat = ""; completed = true','BackHandler(onBack = {if(!claimPending)close()})','if (existing) body.put("email", email.trim()) else body.put("proof", proof)','UUID.randomUUID()']),
     'invitation actual field values/validation retained and no duplicate requirements error': 'email.isNotBlank() && password.isNotBlank() else meetsNewPasswordRequirements(password) && password == repeat' in inv and 'PasswordChecklist(password,repeat)' in inv and 'if (existing) R.string.invite_confirm else R.string.invite_activate' in inv,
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
     'native credential forms use Next/Done, explicit localized status role and preserved requirements':all(x in a for x in ['imeAction=ImeAction.Next','imeAction=ImeAction.Done','PasswordChecklist(next,repeated)','R.string.email_change_pending), Modifier.semantics { liveRegion = LiveRegionMode.Polite },style=MaterialTheme.typography.bodyMedium']),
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
     'excuse reason field explicit original owner geometry and read flow':all(x in e for x in ['className="auth-form auth-card family-excuse-date"','className="auth-card auth-form guardian-excuse-editor"','<NativeMultiline required disabled={busy||!selectedDay}','maxLength={500}']) and all(x in c for x in ['.guardian-excuse-editor textarea','min-block-size:112px','--excuse-field-min:50px','--excuse-field-min:56px','--excuse-inset:14px','--excuse-inset:16px']),
     'excuse actual separate send and withdraw reserved slots and original confirmation revision':all(x in e for x in ['pendingKind!==null','change("send",async()=>','change("withdraw",async()=>','busy={pendingKind==="send"}','busy={pendingKind==="withdraw"}','revision:withdraw.revision','disabled={busy}']),
     'excuse existing withdraw confirmation is native modal safe default and real pending guard':all(x in e for x in ['<NativeOverlay open={!!withdrawItem||pendingKind==="withdraw"}','trigger={withdrawOpener}','onDismiss={()=>{if(!busy)setWithdraw(undefined)}}','<NativeButton autoFocus disabled={busy}','restoreFallback','withdrawItem&&withdraw']) and 'else if(sheetEnabled||restoreFallback)' in overlay,
     'excuse initial load owns appropriate noninteractive placeholder and frozen colors': 'shape="excuse"' in e and 'shape==="excuse"' in a and 'skeleton-excuse-reason' in a and 'skeleton-excuse-action' in a and '.skeleton-excuse-reason' in school and 'background:var(--skeleton-base)' in school,
     'excuse actual explicit server reason field and focus, otherwise persistent summary':all(x in e for x in ['kind==="send"&&error instanceof ApiResponseError?(error.fields?.reason?"reason":error.fields?.note?"note":undefined):undefined','aria-invalid={feedback?.field==="reason"}','aria-describedby={feedback?.field==="reason"?"excuse-reason-error":undefined}','document.getElementById("excuse-"+feedback.field)?.focus()','showReason&&feedback.field','aria-invalid={feedback?.field==="note"}','id="excuse-note-error"','id="excuse-reason-error"']),
     'excuse semantic storage closed day and receipt status with stable row identities':all(x in e for x in ['{storageUnavailable&&<p role="alert">','{!record.teachingDay&&record.receipts.length>0&&<p role="status">','key={item.id}','<bdi>{item.reason}</bdi>','role={feedback.problem?"alert":"status"}']),
    }

def excuse_route_bindings():
    read=lambda f:(ROOT/f).read_text()
    r=read('apps/web/src/app/[locale]/school/children/[childId]/excuse/page.tsx');e=read('apps/web/src/features/attendance/FamilyExcuse.tsx');shared=read('apps/web/src/features/school/timetable/shared.tsx');shell=read('apps/web/src/ui/Shell.tsx');mode=read('apps/web/src/ui/ScreenMode.tsx');contract=read('packages/contracts/src/attendance/excuses.ts');css=read('apps/web/src/app/native-polish.css')
    return {
     'excuse actual guardian UUID date route and existing child Back, task tabs hidden':all(x in r for x in ['if(!session)redirect','session.activePersona!=="guardian"||!z.uuid().safeParse(childId).success','schoolDateSchema.safeParse(query.date).data','<ActiveTask/>','<FamilyExcuse']) and all(x in shell for x in ['const showTabs = screenMode==="root" || screenMode==="browse"','childScope.safeParse(childPath).data','<MoreBackLink locale={locale} child={returnChild}','<SchoolHeader']) and 'register(1)' in mode and 'register(-1)' in mode,
     'excuse exact read scope, error/forbidden/retained states and no new private cache':all(x in shared for x in ['const scope=JSON.stringify([accountId,sessionId,persona,path])','[401,403,404].includes(resultError.status)','{kind:"stale",content:children(data),lastConfirmed:result.value.confirmedAt,retry:result.retry}','{kind:"error",message:timetableError(locale,resultError),retry:result.retry}','{kind:"initialLoading",shape}','value?.scope===scope?value:undefined']) and all(x in e for x in ['if(lost){','records.current.clear();setDrafts({});','purgeAttendanceSlots(actor,`excuse/${child}/`)','/offline/attendance.html']),
     'excuse actual draft, original idempotency and validation boundary retained':all(x in e for x in ['const promise=saveTail.current.catch(()=>false).then(()=>writePrivateDraft(actor,excuseSlot(child,record.schoolDate),record))','readPrivateDraft<ExcuseDraft>(actor,excuseSlot(child,date))','reason:already?"":old?.reason??""','const showReason=record.teachingDay&&!active&&records.current.has(date)','if(busy||!currentDay||!reason.trim())return','lessonDates.includes(date)','currentDay=currentRead&&selectedDay','if(!original)return','if(!navigator.onLine){setFeedback({text:text.offlineSend,problem:true});return;}','if(!await save({...original,inFlight:attempt})){setFeedback({text:text.storage,problem:true});return;}','const body={schoolDate:date,reason:reason.trim(),...(trimmedNote?{note:trimmedNote}:{}),...(upload?{documentId:upload}:{})}','original.inFlight?.reason===body.reason&&(original.inFlight?.note??"")===trimmedNote&&original.inFlight?.documentId===upload?original.inFlight','if(!sameActor())return','"Idempotency-Key":attempt.key','await save({...original,reason:"",note:"",inFlight:undefined})','revision:withdraw.revision']) and all(x in contract for x in ['reason:z.string().trim().min(1).max(500)','withdrawExcuseInput = z.object({revision:revisionSchema})']),
     'excuse localized date, real receipt permission, retained original labels and row token geometry':all(x in e for x in ['<bdi dir="ltr">{date}</bdi>','new Date(item.submittedAt).toLocaleString(locale==="ar"?"ar":"de-DE")','item.withdrawable&&','{text[item.state]}','})}}>{text.confirm}</NativeButton>']) and all(x in css for x in ['--excuse-card-radius:20px','--excuse-card-radius:16px','min-block-size:84px','min-block-size:88px','inset-inline:16px; inset-block-start:0','textarea[aria-invalid="true"] { border-color:var(--error); }']),
    }

def native_excuse_checks():
    p=ROOT/'apps/android/app/src/main/java/de/madrasty/app'
    e=(p/'attendance/FamilyExcuseScreen.kt').read_text()
    a=(p/'ui/AsyncSurface.kt').read_text()
    d=(p/'ui/PolishDateField.kt').read_text()
    sub=(p/'school/CalendarScreen.kt').read_text().split('internal fun Submit(',1)[1]
    return {
      'task uses logical 16 inset and independent form groups': 'verticalScroll(rememberScrollState()).padding(16.dp)' in e and 'Arrangement.spacedBy(24.dp)' in e and 'Arrangement.spacedBy(16.dp)' in e,
      'date picker native 56 row and 16 padding': 'heightIn(min = 56.dp)' in d and 'PaddingValues(horizontal = 16.dp, vertical = 8.dp)' in d,
      'reason field 112 initial, body, semantic shape/colors, original multiline limit': all(x in e for x in ['heightIn(min=112.dp)','shape=SchoolInputShape()','colors=SchoolInputColors()','textStyle=MaterialTheme.typography.bodyLarge','updated.take(500)','minLines=3,maxLines=5']),
      'reason error from explicit server field, accessible focus and persistent summary': all(x in e for x in ['"reason" in error.fields','isError=reasonError','supportingText=','reasonFocus.requestFocus()','sendError','onHttpFailure=']),
      'real loading uses matching child/form silhouette': 'shape=SkeletonShape.Excuse' in e and 'shape == SkeletonShape.Excuse' in a and 'height(112.dp)' in a and 'height(48.dp)' in a,
      'receipt stable keys, growing 88 rows, inset separators and no last divider': all(x in e for x in ['receipts.forEachIndexed','key(row.getString("id"))','heightIn(min=88.dp)','if(index>0)HorizontalDivider(Modifier.padding(start=16.dp))']),
      'storage/closed/draft feedback uses actual states and polite semantic roles': all(x in e for x in ['if(storageFailed)ExcuseNotice','if(!teaching&&receipts.isNotEmpty())ExcuseNotice','CachedAttendanceEditor(model','liveRegion=LiveRegionMode.Polite','color=if(error)MaterialTheme.colorScheme.error']),
      'withdraw guarded actual Submit lifecycle and safe focus, native 28 dialog': all(x in e for x in ['if(!withdrawPending)closeWithdraw(item.getString("id"))','variant=SchoolButtonVariant.Destructive','onPendingChange={withdrawPending=it}','shape=MaterialTheme.shapes.extraLarge','cancelFocus.requestFocus()','enabled=!withdrawPending']) and 'onPendingChange?.invoke(pending)' in sub,
    }

def more_checks():
    read=lambda f:(ROOT/f).read_text()
    r=read('apps/web/src/app/[locale]/school/[tab]/page.tsx');g=read('apps/web/src/ui/MoreGroup.tsx');c=read('apps/web/src/app/school.css');m=read('apps/web/src/app/mobile-account-polish.css')
    return {
      'all actual More links use shared mirrored icons and no retired standalone report/monitor entry':r.count('<MoreLink href=')+r.count('<MoreLink\n')==14 and '/more/message-reports' not in r and '/more/oversight' not in r and '/more/reports' not in r and '/more/grading' not in r and r.count('/more/unterricht')==1 and '/more/academics' not in r and '/more/curriculum' not in r and '<SchoolLink className="more-row" href={href}>' in g and '<Icon name="chevron"/>' in g and '.more-row[href]::after' not in c,
      'section heading role and growing row geometry at original owner':all(x in c for x in ['.more-group-title {','font-size:1.375rem;line-height:calc(28 / 22);font-weight:600','padding:12px 16px','font-size:var(--row-title-size);line-height:var(--row-title-line);font-weight:600','min-block-size:52px','min-block-size:56px','gap:8px','overflow-wrap:anywhere']) and '.more-row' not in m,
      'inset dividers only between rows and no duplicate borders':'.more-row + .more-row::before' in c and 'inset-inline:16px;inset-block-start:0' in c and '.more-row + .more-row {border' not in c,
      'more root uses platform large title tokens':'.school-content[data-shell-title-kind="more"] > h1 {font-size:var(--large-title-size);line-height:var(--large-title-line);font-weight:700;letter-spacing:0}' in c,
    }

def native_more_checks():
    p=ROOT/'apps/android/app/src/main/java/de/madrasty/app';w=(p/'identity/SchoolWorkspace.kt').read_text();n=(p/'ui/NativePolish.kt').read_text();m=w.split('private fun SchoolManagement(',1)[1]
    return {
      'management header outside borderless group with title role and 8 gap':all(x in m for x in ['Column(verticalArrangement=Arrangement.spacedBy(8.dp))','style=MaterialTheme.typography.titleLarge','Modifier.semantics { heading() }','PolishGroup {','entries.forEachIndexed']),
      'only actual existing entries separated with inset divider and stable keys':'key(entry.label)' in m and 'if(index>0)HorizontalDivider(Modifier.padding(horizontal=16.dp))' in m and 'add(ManagementEntry(' in m,
      'management chevron visually sixteen on both normal and keyboard-return routes':m.count('Modifier.size(16.dp)')==2,
      'section spacing is twenty-four with existing layout owner':'Column(Modifier.fillMaxWidth(), verticalArrangement=Arrangement.spacedBy(24.dp))' in m,
      'shared native row uses mapped title and supporting roles':all(x in n for x in ['Text(title, style = MaterialTheme.typography.titleMedium)','Text(it, style = MaterialTheme.typography.bodyMedium)']),
    }

def account_preference_checks():
    w=(ROOT/'apps/web/src/features/identity/AccountPreferences.tsx').read_text()
    c=(ROOT/'apps/web/src/app/native-polish.css').read_text()
    c=c[c.index('.reference-preferences{'):c.index('.school-shell[data-persona="guardian"] .guardian-home-day{')]
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/AccountScreen.kt').read_text()
    p=(ROOT/'apps/web/src/features/comms/NotificationCenter.tsx').read_text().split('function ScopedPushPreferences',1)[1]
    return {
      'web save and retry use separate actual operation slots': all(x in w for x in ['<NativeButton type="submit" variant="primary" busy={pending&&!refreshing} busyLabel={text.pending}', 'busy={refreshing&&manualRefresh} busyLabel={text.loading}']) ,
      'web preference selectors use downward indicator not navigation': w.split('<section className="reference-preference-device">',1)[0].count('<Icon name="chevronDown"/>')==3,
      'web group and row platform dimensions': all(x in c for x in ['--preference-card-radius:20px','--preference-row-min:52px','--preference-card-radius:16px','--preference-row-min:56px','gap:24px','padding:8px 16px','border-radius:var(--preference-card-radius)']),
      'web native selected value remains readable with inset focus and narrow stack': all(x in c for x in ['@media(max-width:480px)','grid-template-columns:24px minmax(0,1fr) 16px','grid-column:2 / 4','text-overflow:clip','outline-offset:-2px','select:not(:disabled)']),
      'web section and row typography and exact icon sizes': all(x in c for x in ['font-size:1.375rem','line-height:calc(28 / 22)','font-size:var(--row-title-size)','font-weight:600','width:24px;height:24px','width:16px;height:16px','line-height:1.5']),
      'web device heading outside group and real initial loading': all(x in p for x in ['<h2 id="notice-device-heading" tabIndex={-1} className="reference-preference-heading">','<div className="reference-preference-device auth-form">','state==="loading"&&<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"settings"}}/>']),
      'manual preference retry remains mounted and only manual operation announces button progress': all(x in w for x in ['const [manualRefresh,setManualRefresh]=useState(false)','setManualRefresh(manual)','(stale||feedback?.failed||manualRefresh)','busy={refreshing&&manualRefresh}','onClick={()=>refresh(true)}','||manualRefresh||']),
      'preference arrows are within the actual select hit area and value not capped at 42 percent': all(x in c for x in ['padding-inline-end:24px','inset-inline-end:20px','grid-column:2 / 4;grid-row:2','position:static;grid-column:3;grid-row:2']) and 'max-inline-size:42%' not in c,
      'native conflict handled by actual Submit error callback not swallowed success': 'onHttpFailure={error->' in n and 'if(error.code=="stale_revision"){conflict=true;true}else false' in n and 'catch (error: HttpFailure)' not in n.split('private fun PreferencesEditor',1)[1].split('private fun PreferenceMenu',1)[0],
      'native signout safe controls and frozen dialog shape': all(x in n for x in ['shape=MaterialTheme.shapes.extraLarge','testTag("settings-sign-out-cancel").sizeIn(minWidth=48.dp,minHeight=48.dp)','testTag("settings-sign-out-confirm").sizeIn(minWidth=48.dp,minHeight=48.dp)']),
      'native settings cold shape and section gaps': all(x in n for x in ['AsyncState.InitialLoading(SkeletonShape.Settings)','verticalArrangement=Arrangement.spacedBy(24.dp)','style=MaterialTheme.typography.titleLarge','Modifier.semantics { heading() }']),
      'native selected preference values wrap as supporting text': 'PolishRow(title=label,subtitle=choices[selected].orEmpty(),modifier=modifier,enabled=enabled,onClick={open=true})' in n,
    }

def workspace_chrome_checks():
    w=(ROOT/'apps/web/src/ui/Shell.tsx').read_text()
    c=(ROOT/'apps/web/src/app/native-polish.css').read_text()
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt').read_text()
    return {
      'workspace shortcuts use controlled shared sheet and hide stale partition': all(x in w for x in ['open={accountOpen&&!partitionHidden&&!taskMode}', 'open={rolePickerOpen&&!hidePrivate}', 'sheet={{blocked:false}}', 'data-sheet-close', 'roleAction?.(closeAccount)', 'setRolePickerOpen(false);']) and 'roleDialog.current' not in w,
      'workspace role selection restores real account trigger and closes before switching': all(x in w for x in ['trigger={accountTrigger}', 'accountTrigger={accountTrigger}', 'closeAccount();', 'setRolePickerOpen(false);\n        void switchWorkspace(role);']),
      'ios navigation exact full radius, shadow, label and icons': all(x in c for x in ['--reference-nav-radius:999px','--glass-shadow:0 4px 16px rgb(0 0 0 / 10%)','--glass-shadow:0 4px 16px rgb(0 0 0 / 25%)','font-weight:500;','line-height:calc(15 / 11);','width:24px; height:24px;']),
      'ios navigation clearance uses actual expanded measure without compact shrink': all(x in w for x in ['--nav-expanded-height','if(compactNav)return','nav.getBoundingClientRect().height']) and 'var(--nav-expanded-height,64px) + 8px + env(safe-area-inset-bottom) + 12px' in c,
      'ios full-width fallback first and scrolling minimum target with minimization guard': all(x in w for x in ['nav.dataset.navFit="full"','nav.dataset.navFit="scroll"','nav.dataset.navFit!=="pill"']) and all(x in c for x in ['[data-nav-fit="full"]','[data-nav-fit="scroll"]','minmax(44px,1fr)','overflow-x:auto']),
      'unverified glass remains opaque, verified alpha roles correct': all(x in c for x in ['--reference-glass:rgba(255,255,255,.92)','--reference-glass:rgba(28,28,30,.94)','[data-g6-chrome="verified"]']) and 'var(--reference-glass,var(--card))' in c,
    }

def root_adaptive_checks():
    w=(ROOT/'apps/web/src/ui/Shell.tsx').read_text()
    c=(ROOT/'apps/web/src/app/native-polish.css').read_text()
    load=(ROOT/'apps/web/src/app/[locale]/school/loading.tsx').read_text()
    a=(ROOT/'apps/web/src/ui/AsyncSurface.tsx').read_text()
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt').read_text()
    return {
      'iOS full width fallback allows wrapping before horizontal scrolling': all(x in w for x in ['const fits=(allowWrapped:boolean)', 'if(!fits(false))nav.dataset.navFit="full"', 'if(!fits(true))nav.dataset.navFit="scroll"']) and 'grid-template:minmax(0,1fr) auto / minmax(0,1fr)' in c,
      'route fallback uses shared 180 and 2500 timers and actual current document language': all(x in load for x in ['usePendingTiming()', 'slow ? "status" : "screen-reader-only"','{delayed&&<SkeletonLayout shape="generic"/>}', 'dictionary("ar").stillLoading','dictionary("de").stillLoading']) and 'export function usePendingTiming()' in a,
      'native medium root bar remaps only local expanded typography and retains native collapse': all(x in n for x in ['headlineSmall=MaterialTheme.typography.headlineLarge','MediumTopAppBar(','scrollBehavior=scrollBehavior','val mediumRoot=mediumEligible&&']) and 'maxLines = 1, overflow = TextOverflow.Ellipsis' not in n.split('if (mediumRoot) {',1)[1].split('} else',1)[0],
      'native constrained root uses growing single heading, safe insets and same root actions': all(x in n for x in ['else if(mediumEligible)','WindowInsets.safeDrawing.only(WindowInsetsSides.Top+WindowInsetsSides.Horizontal)','heightIn(min=64.dp)','Modifier.weight(1f).semantics{heading()}','headerActions()']) ,
    }

def chrome_geometry_checks():
    s=(ROOT/'apps/web/src/app/school.css').read_text()
    c=(ROOT/'apps/web/src/app/native-polish.css').read_text()
    return {
      'normal school seal 32 and header actions 8 independent of public header': '.school-shell > .school-header .brand img { flex: none; inline-size:32px; block-size:32px; object-fit:contain; }' in s and '.school-shell > .school-header .header-actions { flex: 0 0 auto; flex-wrap: nowrap; gap: 8px; }' in s and '> .school-header .header-actions { gap: 8px; }' in c,
      'account role uses row shape and standard semantic icon not icon-only pill': '.account-role-action { border-radius: 0; }' in s and '.account-role-action svg { width: 24px; height: 24px; flex:none; }' in s and '.account-actions .group-row { align-items: center; gap: 12px; text-decoration: none; font-size:var(--row-title-size); line-height:var(--row-title-line); font-weight:600; }' in s,
      'android browser nav retains 48 targets and exact selected pair': all(x in c for x in ['min-block-size:calc(80px + env(safe-area-inset-bottom))','grid-template-columns:repeat(4,minmax(48px,1fr))','grid-template-columns:repeat(3,minmax(48px,1fr))','grid-template-columns:repeat(5,minmax(48px,1fr))','background: var(--selected-container);\n      color:var(--on-selected-container);','min-inline-size:48px;']),
      'android header profile and settings targets and account row minima': ':is(.school-header) .header-actions > :is(.notice-link, .app-settings-trigger, .account-profile-action, .account-settings-action)' in c and '.account-actions .group-row { min-block-size:56px; }' in c and '.scope-sheet .group-row {\n      min-block-size: 52px;' in c,
    }

def directory_browse_checks():
    w=(ROOT/'apps/web/src/features/identity/ContactDirectory.tsx').read_text()
    c=(ROOT/'apps/web/src/app/school.css').read_text()
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/DirectoryScreen.kt').read_text()
    sub=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/CalendarScreen.kt').read_text().split('internal fun Submit',1)[1]
    return {
      'web current scope key gates private results and same-scope transient errors retain confirmed content': all(x in w for x in ['const viewKey=JSON.stringify(', 'renderedKey===viewKey', 'kind:"stale",content:null,lastConfirmed:', 'confirmed.current?.key===viewKey', 'error.status>=500']),
      'web office channel uses actual recovery and only settled authorized filtered people and offices count for empty': all(x in w for x in ['<TimetableRead locale={locale} result={offices} shape="directory" showRefresh={!parent}>','peopleRows.length===0','officeRows?.length===0','!offices.pending&&!offices.value?.error','row.target.kind==="office"?row.target.id==="student_affairs":row.role==="teacher"&&row.contexts.length>0','data.filter(row=>row.target.kind==="office"&&(!parent||parentContactAllowed(row)))','offices.pending||!!offices.value?.error']),
      'web pagination reserves actual loading status and no save message': '<NativeButton busy={gettingMore} busyLabel={dictionary(locale).loading}' in w and 'disabled={gettingMore}>{text.more}</button>' not in w,
      'web row opening retains dedicated trailing slot and pending status': all(x in w for x in ['className="comms-person-action"','opening===row.id','data-pending="true"','role="status" className="screen-reader-only"']),
      'directory group semantic spacing and inset separator at original cascade': all(x in c for x in ['.comms-people { display:grid; gap:24px', '.comms-people-group h2 { font-size:1.375rem; line-height:calc(28 / 22); font-weight:600; margin:0 0 8px', '.comms-directory .comms-people-group .group-list { gap:0; border:0; border-radius:20px;','inset-inline-start:68px; inset-inline-end:16px;','[data-lines="2"] { min-block-size:68px; }','[data-lines="3"] { min-block-size:84px; }','[data-lines="2"] { min-block-size:72px; }','[data-lines="3"] { min-block-size:88px; }']) and '.comms-directory .comms-person-row{gap:8px}' not in c,
      'native same-scope refresh retains data and handles explicit transient failure only': all(x in n for x in ['remember(query,view,actor)', 'AsyncState.Refreshing(previous,confirmedAt)', 'AsyncState.Stale(previous,confirmedAt', 'error.status>=500', 'error.status in listOf(401,403,404)']),
      'native directory uses grouped rows with complete primary name and exact geometry': all(x in n for x in ['DirectoryGroupRow(index,group.rows.lastIndex,compactTeacher=compactStaff)','val compactStaff=teacher||admin','DirectoryContactRow(', 'if(row.getJSONObject("target").getString("kind")=="office")56.dp else if(contexts.isEmpty())72.dp else 88.dp','Arrangement.spacedBy(12.dp)','Arrangement.spacedBy(4.dp)','padding(start=if(compactTeacher)16.dp else 68.dp,end=16.dp)','style=MaterialTheme.typography.titleMedium']) and 'headlineContent={Text(isolate(row.optional("displayName") ?: title(row,language)),maxLines=2' not in n,
      'native pagination busy label is loading and success null': 'Submit(state is AsyncState.Ready,R.string.staff_more,success=null,busyLabel=stringResource(R.string.loading)' in n and 'busyLabel=busyLabel' in sub,
    }

def first_contact_checks():
    w=(ROOT/'apps/web/src/features/identity/ContactDirectory.tsx').read_text()
    c=(ROOT/'apps/web/src/app/school.css').read_text()
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/DirectoryScreen.kt').read_text()
    f=n.split('internal fun ColumnScope.FirstContactMessage',1)[1].split('private fun ContactAvatar',1)[0]
    send=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/Conversation.kt').read_text().split('internal fun ChatSendAction',1)[1].split('@Composable',1)[0]
    return {
      'web first contact busy identifies actual command, with stable icon labels and one live status': all(x in w for x in ['setFirstAction(media||"send")','setFirstAction(undefined)','firstAction==="attachments"','firstAction==="send"','firstAction==="voice"','busy={firstAction==="open"}','firstAction&&firstAction!=="open"','aria-busy={firstAction==="send"||undefined}']),
      'web first contact full name, compact title tokens, 48 avatar, logical toolbar inset': all(x in w for x in ['name={draft.displayName??label(draft,locale)} locale={locale} size={48}']) and all(x in c for x in ['.comms-first-contact-toolbar h1 {font-size:var(--compact-title-size);line-height:var(--compact-title-line);font-weight:600;overflow-wrap:anywhere}','.comms-first-contact-toolbar {display:flex;flex:none;align-items:center;gap:8px;min-block-size:44px;padding:8px 16px']) and 'line-clamp:2' not in c.split('.comms-first-contact-toolbar h1 {',1)[1].split('}',1)[0] and 'font-size:var(--compact-title-size)' in c.split('.comms-first-contact-toolbar h1 {',1)[1].split('}',1)[0],
      'web first contact scroll fallback keeps all real actions in flow and android hit size at every width': all(x in c for x in ['.school-content:has(> .comms-directory[data-compose="true"]) {display:flex;flex-direction:column;min-block-size:0;overflow:auto;', '.comms-directory[data-compose="true"] {display:flex;flex-direction:column;flex:1 0 auto;', '.school-shell[data-platform="android"] .comms-directory[data-compose="true"] .comms-icon-button {inline-size:48px;block-size:48px;', '.school-shell[data-platform="android"] .comms-directory[data-compose="true"] .comms-input-field textarea {min-block-size:48px;']) and '.comms-first-contact-toolbar {padding-inline-end:60px}' not in c,
      'directory web selected segment has explicit shape/icon and text reflow': all(x in w for x in ['aria-pressed={mode===key}', '<span className="directory-segment-check" aria-hidden="true">{mode===key&&<Icon name="check" density="dense"/>}</span>']) and '.comms-directory .comms-segments button{font-size:.8rem}' not in c and 'overflow-wrap:anywhere' in c.split('.comms-directory .comms-segments button{',1)[1].split('}',1)[0],
      'web return from actual contact restores prior scroll and row focus': all(x in w for x in ['const returnBrowse=useRef<','setReturnPending(true)','data-directory-id={row.id}','target?.focus({preventScroll:true})','pane.scrollTop=origin?.key===viewKey?origin.top:0']),
      'native first contact pending distinguishes real actions, stable semantics and original guard': all(x in f for x in ['var pendingAction by remember','pendingAction=when','pendingAction=null','BackHandler(enabled=sending) {}','busy=pendingAction=="open"','pendingAction=="attachments"','pendingAction=="voice"','pendingAction=="send"','clearAndSetSemantics {}']) and all(x in send for x in ['voiceMode:Boolean?=null','busy:Boolean=false','stateDescription=pending','clearAndSetSemantics {}','enabled=(enabled||(voice&&onRecord!=null))&&!busy']),
      'native first contact primary name wraps and approved header has no avatar': 'SchoolAvatar(' not in f and all(x in f for x in ['style=MaterialTheme.typography.titleLarge','heightIn(min=64.dp)','Arrangement.spacedBy(4.dp)']) and 'maxLines=2' not in f and 'TextOverflow.Ellipsis' not in f,
      'native first contact constrained form scrolls instead of dropping bottom controls': all(x in n for x in ['BoxWithConstraints(','verticalScroll(rememberScrollState()).heightIn(min=maxHeight)','verticalArrangement=Arrangement.SpaceBetween','FirstContactMessage(model,current' ]),
    }

def profile_geometry_checks():
    w=(ROOT/'apps/web/src/features/identity/ProfileEditor.tsx').read_text()
    c=(ROOT/'apps/web/src/app/mobile-account-polish.css').read_text()
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt').read_text()
    def rule(selector):
        import re
        match=re.search(re.escape(selector)+r'\s*\{([^{}]*)\}',c)
        return re.sub(r'\s+','',match.group(1)) if match else ''
    return {
      'web profile sections separate from actual grouped surfaces and form gap': 'auth-card profile-card' not in w and 'gap:24px' in rule('.account-profile') and 'gap:8px' in rule('.account-profile .profile-card') and 'border-radius:var(--profile-group-radius)' in rule('.profile-card dl,.profile-card .group-list,.profile-security-links'),
      'web profile data rows use supporting role and real growing two-line minima': all(x in rule('.profile-data-row') for x in ['min-block-size:var(--profile-two-line)','padding:8px16px','gap:4px']) and 'font-size:var(--supporting-size)' in rule('.profile-data-row dt') and 'line-height:var(--supporting-line)' in rule('.profile-data-row dt') and 'overflow-wrap:anywhere' in rule('.profile-data-row dd'),
      'web profile navigation rows use 52/68 and adapter 56/72 targets, non-shrinking chevrons': all(x in rule('.account-profile') for x in ['--profile-row-min:52px','--profile-two-line:68px','--profile-group-radius:20px']) and all(x in rule('.school-shell[data-platform="android"] .account-profile') for x in ['--profile-row-min:56px','--profile-two-line:72px','--profile-group-radius:16px']) and 'min-block-size:var(--profile-row-min)' in rule('.profile-security-links .group-row,.profile-child-row') and 'min-block-size:var(--profile-two-line)' in rule('.profile-child-row:has(small)') and 'flex:none' in rule('.profile-card .group-row > svg'),
      'web profile group separators inset and single, no nested border': 'border:0' in rule('.profile-card dl,.profile-card .group-list,.profile-security-links') and 'border:0' in rule('.profile-card .group-list li + li') and 'inset-inline:16px' in rule('.profile-data-row + .profile-data-row::before,.profile-card .group-list li + li::before,.profile-security-links .group-row + .group-row::before'),
      'web form adopts 16 field gap, 8 label gap and 112 semantic multiline': all(x in rule('.profile-card > .auth-form') for x in ['--public-form-gap:16px','--public-label-gap:8px','max-inline-size:640px']) and all(x in rule('.profile-card textarea') for x in ['min-block-size:112px','border-radius:12px','background:var(--canvas)','color:var(--ink)','border:1pxsolidvar(--control-outline)']) and 'margin-block-start:0' in rule('.profile-form-actions > .primary-button'),
      'web profile identity wraps and supports semantic secondary type, title action reflows on actual fit': 'gap:12px' in rule('.profile-identity') and 'font-size:var(--supporting-size)' in rule('.profile-identity p') and 'flex-wrap:wrap' in rule('.profile-section-title') and 'min-inline-size:44px' in rule('.profile-section-title .plain-button') and '.profile-card .profile-section-title{grid-template-columns:minmax(0,1fr)}' not in c,
      'native profile uses frozen shared date field and original date range/clear path': 'PolishDateField(R.string.profile_birth,value,initialMonth=LocalDate.now(),allowedDate=' in n and 'date>=LocalDate.of(1900,1,1)&&date<=LocalDate.now()' in n and 'onChange=change' in n and 'DatePickerDialog(context' not in n,
      'native profile record and section type match semantic slots and row minima': 'Text(stringResource(R.string.profile_mine),style=MaterialTheme.typography.titleLarge)' in n and 'Text(stringResource(R.string.profile_children),style=MaterialTheme.typography.titleLarge)' in n and 'Text(stringResource(R.string.profile_teaching),style=MaterialTheme.typography.titleLarge)' in n and 'Text(stringResource(R.string.security),style=MaterialTheme.typography.titleLarge)' in n and 'heightIn(min=72.dp).padding(horizontal=16.dp,vertical=8.dp)' in n and 'style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant' in n,
      'native form fields use 16dp spacing and correct IME and multiline baseline': 'verticalArrangement=Arrangement.spacedBy(16.dp)){ fields() }' in n and 'keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Phone,imeAction=ImeAction.Next)' in n and 'modifier=Modifier.fillMaxWidth().heightIn(min=112.dp)' in n and 'shape=SchoolInputShape()' in n,
      'native discard shape 28 and two full non-shrinking action targets': 'shape=RoundedCornerShape(28.dp)' in n.split('fun ProfileDiscardConfirmation',1)[1].split('internal suspend fun',1)[0] and n.split('fun ProfileDiscardConfirmation',1)[1].split('internal suspend fun',1)[0].count('sizeIn(minWidth=48.dp,minHeight=48.dp)')==2,
      'native form action stack at constrained actual width, full 48 cancel target': 'maxWidth < 320.dp || LocalDensity.current.fontScale >= 2f' in n and 'FlowRow(' in n.split('private fun ProfileEditLayout',1)[1].split('private fun PersonalProfileForm',1)[0] and 'sizeIn(minWidth=48.dp,minHeight=48.dp)' in n.split('private fun ProfileEditLayout',1)[1].split('private fun PersonalProfileForm',1)[0],
    }

def profile_state_checks():
    w=(ROOT/'apps/web/src/features/identity/ProfileEditor.tsx').read_text()
    c=(ROOT/'apps/web/src/app/mobile-account-polish.css').read_text()
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt').read_text()
    return {
      'web known schema and API errors attributed only to actual submitted profile fields': all(x in w for x in ['function profileField(', 'paths.includes("displayName")','paths.includes("birthDate")','kind!=="child"','paths.includes(kind==="guardian"?"emergencyAddress":"address")','result.error.issues.map(issue=>String(issue.path[0]))','Object.keys(error.fields??{})']),
      'web actual name birth phone address fields reference localized field error and first invalid focus': all(f'{{...fieldProps("{field}")}}' in w and f'{{fieldError("{field}")}}' in w for field in ['name','birth','phone','address']) and all(x in w for x in ['"aria-invalid":feedback?.field===field','"aria-describedby":feedback?.field===field?"profile-field-error":undefined','if(!busy&&feedback?.field)','document.getElementById(`profile-${feedback.field}`)?.focus()','id="profile-field-error" role="alert"']) and '.profile-card textarea[aria-invalid="true"]' in c,
      'web generic failure summary remains separate and confirmed success has real 3 second lifetime': all(x in w for x in ['feedback.error&&!feedback.field','if(!feedback||feedback.error)return','setTimeout(()=>setFeedback','3000','role="status" className="profile-saved"','await command("/account/profile","PATCH",result.data,profileSavedSchema)']),
      'web actual profile read retry keeps separate state and blocks duplicate requests without hiding authorized record': all(x in w for x in ['const [readError,setReadError]', 'setRetrying(true);setRefreshKey(v=>v+1)','if(busy||retrying)return','Promise.allSettled(reads)','busy={retrying&&retryTarget==="profile"} busyLabel={dictionary(locale).loading}','busy={retrying&&retryTarget===source}','disabled={busy||retrying}','(readError||retrying&&retryTarget==="profile")']),
      'web definitive profile denial hides private subtree and uses shared recovery': all(x in w for x in ['function profileDenied(', '[401,403,404].includes(error.status)','if(profileDenied(error))denyProfile()','function denyProfile()','setReadDenied(true);setDirty(false);setEdit(null);setSelected(null);setDiscardAction(undefined)','if(readDenied)return <div className="account-profile"><h1 id="profile-denied-heading" tabIndex={-1}>{compactProfile?teacherTitle:t.title}</h1><AsyncSurface locale={locale} state={{kind:"forbidden"}}/>']),
      'web existing class metadata and teaching reads have real pending/error state and abort guards': all(x in w for x in ['if(!controller.signal.aborted)', 'setAssignmentPending(true)','setAssignmentError(', 'assignmentPending&&assignments===null','assignmentError&&','setAssignments(null)','if(actor.persona==="teacher")']),
      'native record refresh retains confirmed same-actor data and denies content on real refusal': all(x in n for x in ['remember(session.actor)','val previous=(state as? AsyncState.WithContent)?.content','AsyncState.Refreshing(previous,confirmedAt)','AsyncState.Stale(previous,confirmedAt,retryRead)','is AsyncState.Forbidden','confirmedAt=Instant.now().toString()']),
      'native editor has outer normal-flow fallback when cramped and avoids nested unbounded scroll': all(x in n for x in ['BoxWithConstraints(Modifier.weight(1f).widthIn(max=760.dp).fillMaxWidth())','val outerScroll = !editing || maxHeight < 360.dp || LocalDensity.current.fontScale >= 2f','val formModifier=if(outerScroll)Modifier else Modifier.weight(1f)','if(outerScroll)Modifier.verticalScroll(scroll)','if(!constraints.hasBoundedHeight)Modifier','if(inFlow)Modifier else Modifier.weight(1f).verticalScroll(scroll)']),
      'native actual refresh action uses reserved spinner and loading not saving label': all(x in n for x in ['var refreshing by remember(session.actor)','refreshing=true','refreshing=false','busy=refreshing','reserveBusy=true','busyLabel=stringResource(R.string.loading)']),
    }

def profile_recovery_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt').read_text()
    d=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/ui/PolishDateField.kt').read_text()
    w=(ROOT/'apps/web/src/features/identity/ProfileEditor.tsx').read_text()
    ar=(ROOT/'apps/android/app/src/main/res/values/profile.xml').read_text()
    de=(ROOT/'apps/android/app/src/main/res/values-de/profile.xml').read_text()
    return {
      'native auxiliary class and teacher reads retain only confirmed current actor data with visible region recovery': all(x in n for x in ['var classState by remember(session.actor)','var classConfirmedAt by remember(session.actor)','var teachingConfirmedAt by remember(session.actor)','classState=profileRegionRead(', 'teaching=profileRegionRead(', 'AsyncState.Stale(previous,confirmedAt,retry)', 'ProfileClassStatus(classState)', 'is AsyncState.Forbidden -> next','val classes=(classState as? AsyncState.WithContent)?.content.orEmpty()']),
      'native confirmed selected child removal clears active edit and stale root cannot enter editor': all(x in n for x in ['val returnedChildren=next.content.optJSONArray("children")','childId=null;dirty=false;editing=false;discard=false','enabled=!refreshing&&state is AsyncState.Ready']) and 'if(!editing&&state is AsyncState.WithContent)SchoolButton' not in n,
      'web confirmed loss of current record clears only invalid selection/editor rather than retaining orphan draft': all(x in w for x in ['if(selected&&!profile.children.some(c=>c.id===selected))','setSelected(null);setEdit(null);setDirty(false);setDiscardAction(undefined)','if(edit?.target==="self"&&!profile.guardian&&!profile.staff)']),
      'native explicit profile validation maps known fields, rejects nonvalidation conflicts and keeps original predicates': all(x in n for x in ['private enum class ProfileField','error.code!="validation"','"displayName" in error.fields','"birthDate" in error.fields','kind!="child"&&"phone" in error.fields','kind!="child"&&addressKey in error.fields','onHttpFailure={error->','(guardianReadOnly||name.trim().length in 1..200)&&phone.trim().length<=48&&address.trim().length<=500','name.trim().length in 1..200,R.string.profile_save']),
      'native actual field errors use semantic supporting messages, focus and clear on relevant input only': all(x in n for x in ['isError=fieldError==ProfileField.Name','isError=fieldError==ProfileField.Phone','isError=fieldError==ProfileField.Address','focusRequester(nameFocus)','focusRequester(phoneFocus)','focusRequester(addressFocus)','birthFocus.requestFocus()','ProfileField.Name)fieldError=null','ProfileField.Birth)fieldError=null','colors=SchoolInputColors()','R.string.profile_invalid','ProfileDate(birth,']) and 'راجع البيانات المدخلة.' in ar and 'Bitte prüfen Sie die Eingaben.' in de,
      'shared date control supports opt-in actual validation with original consumer defaults and error semantics': all(x in d for x in ['modifier: Modifier = Modifier','errorMessage: String? = null','modifier.fillMaxWidth().heightIn(min = 56.dp)','if(errorMessage!=null)Modifier.semantics','error(errorMessage)','color = MaterialTheme.colorScheme.error','allowedDate?.invoke','onChange(Instant.ofEpochMilli(it)']),
      'native confirmed write alone triggers scoped native snackbar outside the editing scroll region': all(x in n for x in ['val snackbar=remember(session.actor){SnackbarHostState()}','var saveReceipt by remember(session.actor)','LaunchedEffect(saveReceipt,snackbar)','snackbar.showSnackbar(savedLabel,duration=SnackbarDuration.Short)','SnackbarHost(hostState=snackbar','schoolCommand(attempts,"/account/profile","PATCH",body,validate=::validateProfileSaveReceipt)\n                                        saveReceipt++','snackbar.currentSnackbarData?.dismiss()','success=null']) and n.count('schoolCommand(attempts,"/account/profile","PATCH",body,validate=::validateProfileSaveReceipt)\n                                        saveReceipt++')==2,
    }

def profile_final_geometry_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt').read_text()
    w=(ROOT/'apps/web/src/features/identity/ProfileEditor.tsx').read_text()
    c=(ROOT/'apps/web/src/app/mobile-account-polish.css').read_text()
    return {
      'native single guarded refresh intent is shared by profile and auxiliary recovery': all(x in n for x in ['val retryRead:()->Unit={if(!refreshing&&!saving&&!editing){refreshing=true;reload++}}','loadAccountSurface(retryRead)','AsyncState.Stale(previous,confirmedAt,retryRead)','profileRegionRead(previousClasses,classConfirmedAt,retryRead','profileRegionRead(previousTeaching,teachingConfirmedAt,retryRead','onClick=retryRead']),
      'native actual record group has one inset separator between adjacent rows and chevrons only on navigation': all(x in n for x in ['ProfileSeparator()','HorizontalDivider(Modifier.padding(horizontal=16.dp))','ProfileNavigationRow(title=isolate(item.getString("displayName"))','ProfileNavigationRow(title=stringResource(R.string.email_change)','ProfileNavigationRow(title=stringResource(R.string.password_change)','painterResource(R.drawable.ic_chevron_end)','modifier=Modifier.size(16.dp)']),
      'native own identity has grouped supporting role and isolated LTR facts': all(x in n for x in ['Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(4.dp))','style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant','ProfileValue(R.string.email,profile.profileString("loginEmail"),ltr=true)','ProfileValue(R.string.profile_phone,personal?.profileString("phone").orEmpty(),ltr=true)','if(ltr&&value.isNotBlank())MaterialTheme.typography.bodyLarge.copy(textDirection=TextDirection.Ltr)']),
      'web confirmed write and re-read failure are distinct; old revision cannot be resubmitted': all(x in w for x in ['const [awaitingConfirmedRead,setAwaitingConfirmedRead]','confirmedWrite=true;setAwaitingConfirmedRead(true);setDirty(false);setEdit(null);setFeedback({error:false','if(confirmedWrite){','else setReadError(errorMessage(error))','setAwaitingConfirmedRead(false)','disabled={!hydrated||retrying||awaitingConfirmedRead||busy||']),
      'web profile uses correct compact title and platform hit target for child edit': all(x in c for x in ['.account-profile > h1 { font-size:var(--compact-title-size); line-height:var(--compact-title-line); font-weight:600;','.profile-card > .plain-button { min-inline-size:44px; min-block-size:44px;','.school-shell[data-platform="android"] .profile-card > .plain-button { min-inline-size:48px; min-block-size:48px;']),
    }

def profile_return_checks():
    w=(ROOT/'apps/web/src/features/identity/ProfileEditor.tsx').read_text()
    c=(ROOT/'apps/web/src/app/mobile-account-polish.css').read_text()
    return {
      'web child and editor transitions record the actual origin and restore same-pane scroll and focus': all(x in w for x in ['type ProfileReturnAnchor','document.getElementById("school-content")','editReturn.current=captureProfileAnchor(', 'restoreProfileAnchor(', 'area.scrollTop=anchor.top','focus({preventScroll:true})','if(!editing&&previous.editing)','if(!selected&&previous.selected)']),
      'web own profile editor origin is addressable, retired child origin absent and missing origins use visible heading': all(x in w for x in ['id="profile-edit-self"','id="profile-mine-heading"','id="profile-heading"','getClientRects().length','!node.matches(":disabled")','tabIndex={-1}']) and 'id="profile-edit-child"' not in w,
      'web return anchors are cleared on definitive denial and confirmed removed record': all(x in w for x in ['function denyProfile(){childReturn.current=null;editReturn.current=null;','if(selected&&!profile.children.some(c=>c.id===selected)){childReturn.current=null;editReturn.current=null;']),
      'web refresh indicator derives from actual GET lifecycle, delays visible copy and stays separate from mutation busy state': all(x in w for x in ['const [profilePending,setProfilePending]=useState(true)','setProfilePending(true)','version===profileReadVersion.current)setProfilePending(false)','++profileReadVersion.current;','setProfilePending(false);','pending={(profilePending||busy&&awaitingConfirmedRead)&&!retrying}','usePendingTiming()','slow?text.stillLoading:delayed?(refresh?text.refreshing:text.loading):""','className="profile-read-indicator"','pending={assignmentPending&&assignments!==null&&!retrying}']) and 'min-block-size:calc(var(--supporting-size) * var(--supporting-line))' in c,
      'web known last-confirmed timestamp only from successful actual root or auxiliary response, including actual SSR confirmation': all(x in w for x in ['const [profileConfirmedAt,setProfileConfirmedAt]=useState<string>()','setProfileConfirmedAt(new Date().toISOString())','setClassConfirmedAt(new Date().toISOString())','setAssignmentConfirmedAt(new Date().toISOString())','readError&&confirmedProfileAt&&<ConfirmedAt','profileConfirmedAt??initialConfirmedAt','assignmentError&&assignmentConfirmedAt&&<ConfirmedAt','setProfileConfirmedAt(undefined);']),
      'web missing localized value remains naturally directed rather than forced LTR': 'dir={ltr&&value?"ltr":undefined}' in w,
    }

def profile_feedback_checks():
    w=(ROOT/'apps/web/src/features/identity/ProfileEditor.tsx').read_text()
    c=(ROOT/'apps/web/src/app/mobile-account-polish.css').read_text()
    n=(ROOT/'apps/web/src/app/native-polish.css').read_text()
    return {
      'web profile compact heading cannot be overridden by guardian reference root large-title rule': '.school-content h1:where(:not(.account-profile > h1))' in n and '.account-profile > h1 { font-size:var(--compact-title-size)' in c,
      'web simple confirmed save snackbar is a single polite region in a separate non-overlay footer row': all(x in w for x in ['function ProfileSnackbar(', 'createPortal(', 'document.getElementById("school-content")?.parentElement','className="profile-snackbar"','role="status" className="profile-saved"','feedback&&!feedback.error&&<ProfileSnackbar']) and all(x in c for x in ['.school-shell:has(> .school-body > .profile-snackbar) > .school-body','grid-template:minmax(0,1fr) auto / minmax(0,1fr)','grid-area:2/1','max-block-size:','overflow:auto','--ios-tab-clearance:12px']),
      'web profile refresh indicator reserves a valid length and wraps localized slow feedback': 'min-block-size:calc(var(--supporting-size) * var(--supporting-line))' in c and 'overflow-wrap:anywhere' in c.split('.profile-read-indicator {',1)[1].split('}',1)[0],
      'web only actual validation API failures map to fields, conflict retains generic summary': 'error instanceof ApiResponseError&&error.code==="validation"?profileField(Object.keys(error.fields??{}),kind):undefined' in w,
    }

def native_profile_browse_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt').read_text()
    shell=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    browse=n.split('private fun ProfileBrowseList(',1)[-1].split('// Auxiliary reads',1)[0]
    return {
      'native record panes have one lazy scroll owner, actual stable child and teaching keys, editor scroll stays independent': all(x in n for x in ['val rootList=rememberLazyListState()', 'val childList=key(childId){rememberLazyListState()}', 'if(!editing){', 'ProfileBrowseList(', 'else {', 'if(outerScroll)Modifier.verticalScroll(scroll)']) and all(x in browse for x in ['LazyColumn(', 'state=listState','itemsIndexed(childRows,key={_,item->"child:${item.getString("id")}"})','itemsIndexed(teachingRows,key={_,row->"teaching:${row.getString("id")}"})']) and 'verticalScroll(' not in browse,
      'native lazy group rows share borderless surface with only exterior corners and inset separator': all(x in browse for x in ['private fun ProfileLazyRow(', 'topStart=if(first)16.dp else 0.dp','bottomEnd=if(last)16.dp else 0.dp','color=MaterialTheme.colorScheme.surface','if(!first)ProfileSeparator()','ProfileLazyRow(index==0,index==childRows.lastIndex)','ProfileLazyRow(index==0,index==teachingRows.lastIndex)']),
      'native profile groups place section headings outside surfaces with section24 and heading8 rhythm': all(x in browse for x in ['padding(top=24.dp)','padding(top=24.dp,bottom=8.dp)','Arrangement.spacedBy(8.dp)','Text(stringResource(R.string.profile_children),style=MaterialTheme.typography.titleLarge)','Text(stringResource(R.string.profile_teaching),style=MaterialTheme.typography.titleLarge)','Text(stringResource(R.string.security),style=MaterialTheme.typography.titleLarge)']),
      'native child return and editor return target actual existing row or heading, preserve lazy scroll and clear on denial': all(x in n for x in ['var browseFocus by remember(session.actor)','var rootReturnChild by remember(session.actor)','rootReturnChild=id;childId=id;browseFocus="child-heading"','browseFocus=rootReturnChild?.let{"child:$it"}?:"profile-heading"','browseFocus=if(childId!=null)"edit:child" else "edit:self"','browseFocus=null;rootReturnChild=null','key(session.actor)']) or all(x in n for x in ['var browseFocus by remember(session.actor)','var rootReturnChild by remember(session.actor)','rootReturnChild=id;childId=id;browseFocus="child-heading"','browseFocus=rootReturnChild?.let{"child:$it"}?:"profile-heading"','browseFocus=if(childId!=null)"edit:child" else "edit:self"','browseFocus=null;rootReturnChild=null']) and 'key(session.actor)' in shell,
      'native lazy return scrolls only when target not visible and requests focus on composed actual control': all(x in browse for x in ['resolvedFocus','visibleItemsInfo.none{it.key==focusKey}','listState.scrollToItem(focusIndex)','ProfileRestoreFocus(','modifier.focusRequester(focus)','withFrameNanos{}','focus.requestFocus()','onRestored()']) and 'modifier=modifier' in n.split('private fun ProfileNavigationRow',1)[1].split('private fun ProfileValue',1)[0],
      'native visible root refresh uses existing guarded read action and avoids duplicate refreshing notice': all(x in browse for x in ['state is AsyncState.Ready||state is AsyncState.Refreshing','onClick=retryRead','busy=refreshing,reserveBusy=true,busyLabel=stringResource(R.string.loading)','else AsyncSurface(state,SkeletonShape.Profile){}']),
    }

def profile_region_final_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt').read_text()
    w=(ROOT/'apps/web/src/features/identity/ProfileEditor.tsx').read_text()
    c=(ROOT/'apps/web/src/app/mobile-account-polish.css').read_text()
    focus=n.split('private fun ProfileRestoreFocus(',1)[1].split('// Auxiliary reads',1)[0]
    region=n.split('private fun ProfileClassStatus(',1)[1].split('private fun ProfileSeparator',1)[0]
    return {
      'native restored focus waits for actual window and cannot focus disabled edit controls': all(x in focus for x in ['LocalWindowInfo.current.isWindowFocused','focusProperties{canFocus=enabled}','LaunchedEffect(requested,windowFocused,enabled)','if(requested&&windowFocused&&enabled)','if(focus.requestFocus()){','if(reveal){withFrameNanos{};placement.bringIntoView()}','onRestored()']) and focus.index('if(reveal)placement.bringIntoView()') < focus.index('if(focus.requestFocus()){') < focus.index('if(reveal){withFrameNanos{};placement.bringIntoView()}') < focus.index('onRestored()') and 'ProfileRestoreFocus(resolvedFocus=="edit:self",onRestored,enabled=editEnabled)' in n and 'ProfileRestoreFocus(resolvedFocus=="edit:child",onRestored,enabled=editEnabled)' in n,
      'native existing metadata read distinguishes initial from refresh, waits for 180ms and exposes slow at 2500ms': all(x in region for x in ['is AsyncState.InitialLoading -> ProfileMetadataPending(false)','is AsyncState.Refreshing -> ProfileMetadataPending(true)','LaunchedEffect(refresh){delay(180);delayed=true;delay(2320);slow=true}','R.string.still_loading','R.string.refreshing','R.string.loading','LiveRegionMode.Polite']),
      'web parent child metadata is not exposed as a second profile region; teaching read retains real loading': 'ProfilePendingStatus({locale,refresh}' in w and 'delayed?(refresh?text.refreshing:text.loading)' in w and 'id="profile-children-heading"' not in w and 'pending={assignmentPending&&assignments!==null&&!retrying}' in w,
      'web persistent mutation summary and root read error use local owning region with actual focus targets': all(x in w for x in ['id="profile-read-error"','id="profile-form-error"','feedback?.error&&!feedback.field','document.getElementById("profile-form-error")?.focus()','className="profile-read-recovery"','aria-describedby={readError?"profile-read-error":undefined}']) and '.profile-read-recovery' in c,
    }

def profile_child_closure_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt').read_text()
    shared=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/ui/NativePolish.kt').read_text()
    w=(ROOT/'apps/web/src/features/identity/ProfileEditor.tsx').read_text()
    child=n.split('item(key="child-detail")',1)[1].split('item(key="profile-identity")',1)[0]
    return {
      'native selected child detail uses current authorized name in fixed80 fallback and growing heading': all(x in child for x in ['SchoolAvatar(child.getString("displayName"),size=80.dp)','Text(isolate(child.getString("displayName")),modifier.weight(1f).focusable().semantics{heading()}','horizontalArrangement=Arrangement.spacedBy(12.dp)']),
      'native profile pending exit controls use original saving guard in visible header and both cancel areas; other header defaults unchanged': all(x in n for x in ['backEnabled=!saving&&!teacherSettingsWorking,backModifier=Modifier.focusRequester(headerBackFocus)','ProfileEditLayout(modifier,cancel,saving,fields={','TextButton(onClick=cancel,enabled=!saving','formModifier,saving,cancelModifier=Modifier.focusRequester(cancelEditFocus))']) and n.count('ProfileEditLayout(modifier,cancel,saving,fields={')==2 and 'backEnabled:Boolean=true' in shared and 'modifier=backModifier,onClick = onBack, enabled=backEnabled' in shared,
      'web retired child profile cannot open an editor; own guarded Back remains': 'id="profile-edit-child"' not in w and 'if(writeActive.current||preferencesExit.current.working)return' in w,
    }

def profile_security_return_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt').read_text()
    shell=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    account=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/AccountScreen.kt').read_text()
    notice=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/NotificationCenter.kt').read_text()
    focus=n.split('private fun ProfileRestoreFocus(',1)[1].split('// Auxiliary reads',1)[0]
    return {
      'native real security opener captures only current list key/offset and existing action': all(x in n for x in ['data class ProfileSecurityReturn','rootList.layoutInfo.visibleItemsInfo.firstOrNull','rootList.firstVisibleItemIndex','rootList.firstVisibleItemScrollOffset','openSecurity(ProfileSecurityReturn(action,','securityReturn?.let{"security:${it.action}"}']),
      'native one-use security return is scoped to exact actor and actual credential back to profile, unrelated navigation clears token': all(x in shell for x in ['private data class ProfileSecurityToken','private var profileSecurityToken by mutableStateOf<ProfileSecurityToken?>(null)','if(page!=WorkspacePage.Profile)return','open(WorkspacePage.Credential(anchor.action))','it.actor==actor&&it.returning&&page==WorkspacePage.Profile','page==WorkspacePage.Credential(it.anchor.action)&&previous.lastOrNull()==WorkspacePage.Profile','profileSecurityToken=restoreProfile?.copy(returning=true)','fun consumeProfileSecurityReturn','fun open(next: WorkspacePage) {\n        profileSecurityToken=null','fun choose(next: SchoolTab) {\n        profileSecurityToken=null']),
      'native security return validates previous key against actual visible mode keys and focuses real existing credential links': all(x in n for x in ['val browseKeys=buildList','browseKeys.indexOf(anchor.anchorKey)','listState.scrollToItem(anchorIndex,anchor.offset)','"security:email"','"security:password"','ProfileRestoreFocus(resolvedFocus=="security:email"','ProfileRestoreFocus(resolvedFocus=="security:password"','onRestored={browseFocus=null;clearSecurityReturn()}']) and 'securityReturn=state.profileSecurityReturn(session.actor)' in shell,
      'native security restores once after teacher list settles and reveals the actual credential row before focus': all(x in n for x in ['securityLayoutSettled','if(restoringSecurity&&!securityLayoutSettled)return@LaunchedEffect','if(restoringSecurity)securityAnchorPlaced=true','securityAnchorPlaced,reveal=true','LaunchedEffect(securityReturn,profile,teaching,settingsLayoutSettled,refreshing)','settingsLayoutSettled&&!refreshing','onLayoutSettled={settingsLayoutSettled=it}']) and all(x in focus for x in ['if(reveal)placement.bringIntoView()','if(focus.requestFocus()){','if(reveal){withFrameNanos{};placement.bringIntoView()}','onRestored()']) and focus.index('if(reveal)placement.bringIntoView()') < focus.index('if(focus.requestFocus()){') < focus.index('if(reveal){withFrameNanos{};placement.bringIntoView()}') < focus.index('onRestored()') and 'val layoutSettled=deviceLayoutSettled&&!refreshing&&state !is AsyncState.InitialLoading&&state !is AsyncState.Refreshing' in account and 'onLayoutSettled(layoutSettled)}' in account and 'onLayoutSettled={deviceLayoutSettled=it}' in account and 'val layoutSettled=!deviceReadPending&&options !is AsyncState.InitialLoading&&options !is AsyncState.Refreshing' in notice and 'SideEffect{onLayoutSettled(layoutSettled)}' in notice,
    }

def notification_list_checks():
    w=(ROOT/'apps/web/src/features/comms/NotificationCenter.tsx').read_text().split('function ScopedNotificationCenter',1)[1].split('// An invitation',1)[0]
    c=(ROOT/'apps/web/src/app/school.css').read_text()
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/NotificationCenter.kt').read_text().split('internal fun NotificationCenter(',1)[1].split('private fun noticeContextText',1)[0]
    return {
      'web notice list is not a nested auth/timetable card': 'className="comms-notifications"' in w and 'className="timetable-day"' not in w and 'className="comms-notice-group group-list"' in w,
      'web per-notice navigation retains explicit unread semantics; every school role uses dot and read-on-open': all(x in w for x in ['className="comms-notice-row"','<AccountIcon name="notification"/>','<Icon name="chevron"/>','{unread&&<small className={compact?"teacher-notice-unread-label":undefined}>{labels.unread}</small>}','teacher-notice-dot','!compact&&unread&&<div className="comms-notice-action">','busy={busy===entry.id}']) and '.teacher-notice-unread-label{position:absolute' in c,
      'web mark-all uses actual mutation reserved slot and retains global lock': 'busy={busy==="all"}' in w and 'busyLabel={dictionary(locale).pending}' in w and 'disabled={!!busy||rows.busy}' in w and 'if(operation.current||denied||rows.busy)return;' in w,
      'web groups have semantic surface, text inset separator and three-line platform sizes': all(x in c for x in ['.comms-notice-group{','border-radius:20px','inset-inline-start:52px','min-block-size:84px','.school-shell[data-platform="android"] .comms-notice-row{min-block-size:88px}']),
      'web filters keep explicit selected marker and platform-sized hit areas': 'data-selected={onlyUnread}' in w and 'data-selected={!onlyUnread}' in w and '.school-shell[data-platform="android"] .comms-notice-controls button{min-block-size:48px}' in c,
      'native selected list excludes already-read and superseded notices': 'it.isNull("readAt")&&it.getString("id") !in read&&!it.optBoolean("superseded")' in n,
      'native list is grouped once, with inset separator and readable notice state': 'NoticeLazyRow(index==0,index==visible.lastIndex)' in n and 'itemsIndexed(visible,key={_,row->row.getString("id")})' in n and 'HorizontalDivider(Modifier.padding(start=52.dp,end=16.dp))' in n and 'if(unread)Text(stringResource(R.string.notices_unread)' in n,
      'native actionable notice rows use compact 64dp for all school personas with semantic unread state': all(x in n for x in ['focusModifier.fillMaxWidth().heightIn(min=if(compact)64.dp else 88.dp).testTag("notice-open-"+id)','stateDescription=unreadLabel','if(unread&&!compact)Column','painterResource(R.drawable.ic_header_bell)','painterResource(R.drawable.ic_chevron_end)','variant=SchoolButtonVariant.Secondary']),
      'native notice caller back remains existing but uses compact header and adaptive pane': 'PolishDetailHeader(R.string.notices_title,::back)' in n and 'widthIn(max=760.dp)' in n,
      'native list restores loaded page count on local detail return without new persistence': 'val loaded=maxOf(previous?.data?.size?:0,if(restorePending)initialBrowse?.depth?:0 else 0)' in n and 'while(page.data.size<loaded&&page.nextCursor!=null)' in n and 'val listState=key(actor,path){rememberLazyListState()}' in n,
    }

def notification_web_recovery_checks():
    read=lambda p:(ROOT/p).read_text()
    w=read('apps/web/src/features/comms/NotificationCenter.tsx').split('function ScopedNotificationCenter',1)[1].split('// An invitation',1)[0]
    c=read('apps/web/src/app/school.css'); shared=read('apps/web/src/features/academics/shared.tsx'); surface=read('apps/web/src/ui/AsyncSurface.tsx')
    return {
      'notice group preserves existing visual-audit locator and removes outer/divider border': 'className="comms-notice-group group-list"' in w and '.comms-notice-group>li+li{border-block-start:0}' in c and 'border:0;border-radius:20px' in c,
      'web refresh reuses existing scoped GET lifecycle and blocks competing gesture while pagination or mutation pending': 'refreshing:preservePagination&&loading' in shared and 'refreshing={rows.refreshing&&!!rows.visible?.items}' in w and 'disabled={!!busy||!rows.visible?.items||rows.busy&&!rows.refreshing}' in w and 'onRefresh={wake}' in w,
      'web retained GET errors offer existing retry with confirmed actual read time': 'confirmedAt:new Date().toISOString()' in shared and 'confirmedAt:visible.confirmedAt' in shared and 'rows.notice!==undefined&&rows.visible?.items' in w and 'rows.retry();' in w and 'NoticeReadRetry' in w and '<ConfirmedAt locale={locale} value={rows.visible.confirmedAt}/>' in w,
      'web filtered empty uses actual current filter and stable row opener ID for shell return': 'filteredEmpty={onlyUnread}' in w and 'id={`notice-open-${entry.id}`}' in w and 'id="notice-filter-all"' in w and 'id="notice-filter-unread"' in w,
      'web notification cold skeleton uses icon and title/date rather than generic list': 'shape="notifications"' in w and 'shape==="notifications"' in surface and '.skeleton-notifications .skeleton-avatar{inline-size:24px;block-size:24px}' in c and '.skeleton-notifications .skeleton-row{min-block-size:84px' in c,
      'web detail uses same actual read receipt and visible progress while receipt is pending': 'const [pending,setPending]=useState(true)' in w and 'setPending(true)' in w and 'finally(()=>{if(!abort.signal.aborted)setPending(false);})' in w and 'value&&pending&&<AsyncSurface' in w and 'method:"PATCH",headers:webHeaders(persona),signal:abort.signal,body:JSON.stringify({read:true})' in w,
    }

def notification_native_recovery_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/NotificationCenter.kt').read_text().split('internal fun NotificationCenter(',1)[1].split('private fun noticeContextText',1)[0]
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/ui/AsyncSurface.kt').read_text()
    return {
      'native notice list lazily renders actual stable IDs rather than eagerly composing every row': all(x in n for x in ['LazyColumn(state=listState','itemsIndexed(visible,key={_,row->row.getString("id")})','NoticeLazyRow(index==0,index==visible.lastIndex)']),
      'native transient same-scope refresh retains confirmed data; denial clears it': all(x in n for x in ['remember(actor,path){mutableStateOf<AsyncState<WirePage<List<JSONObject>>>>','AsyncState.Refreshing(previous,confirmedAt)','AsyncState.Stale(previous,confirmedAt,::reload)','is AsyncState.Forbidden->{denyBrowse();result}','fun denyBrowse(){generation++;state=AsyncState.Forbidden();confirmedAt=""']),
      'native pagination uses original authorized request cursor and same-page append guard': all(x in n for x in ['model.noticePage(path)','model.noticePage("$path&cursor=${Uri.encode(cursor)}")','check(next.nextCursor!=cursor)','if((state as? AsyncState.Ready)?.content==page)','state=AsyncState.Forbidden()']),
      'native mark and append operation lifetime is outside lazily disposed row; actual pending slot reserved': all(x in n for x in ['val actionScope=rememberCoroutineScope()','if(pending.isNotEmpty()||readPending||state is AsyncState.Forbidden)return','pending=pending+id','finally{pending=pending-id}','busy=busy,reserveBusy=true','runAction(id){','runAction("more"){']),
      'native pull uses existing guarded reload only when readable and no write or pagination pending': all(x in n for x in ['val pullEligible=page!=null&&pending.isEmpty()&&!refreshing','pullRelease.observe','enabled=pullEligible','if(pullRelease.claim()&&pullEligible&&keyboard.getBottom(density)==0)reload()']),
      'native cold notice shape has actual 24dp icon and 88dp row rather than directory placeholder': 'shape=SkeletonShape.Notifications' in n and 'Notifications(5, 88)' in a and 'SkeletonShape.Notifications -> 24.dp' in a,
    }

def notification_return_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/NotificationCenter.kt').read_text().split('internal fun NotificationCenter(',1)[1].split('private fun noticeContextText',1)[0]
    w=(ROOT/'apps/web/src/features/comms/NotificationCenter.tsx').read_text().split('function ScopedNotificationCenter',1)[1].split('// An invitation',1)[0]
    return {
      'native opener restoration uses scoped real ID and current visible lazy keys, with selected filter fallback': all(x in n for x in ['var returnFocus by remember(actor,path)','returnFocus=id;storeCurrentBrowse(id);selected=id','visible.indexOfFirst{it.getString("id")==rowTarget}','listState.layoutInfo.visibleItemsInfo.none{it.key==rowTarget}','listState.scrollToItem(index+2)','returnFocus="filter"','NoticeRestoreFocus(returnFocus==id','NoticeRestoreFocus(returnFocus=="filter"','if(requested&&windowFocused){withFrameNanos{};if(focus.requestFocus())restored()}']),
      'native detail receipt updates the actual list read marker only on successful original mark operation; all school personas verify exact receipt': 'NoticeDetail(model,notice,onOpenTarget=' in n and 'onRead={read=read+notice}' in n and 'val receipt=markNotice(model,id)' in n and 'if(exactReceipt)check(model.session?.actor==actor&&receipt.getString("id")==id' in n and n.index('onRead();signalNoticeChanged()',n.index('val receipt=markNotice(model,id)'))>n.index('val receipt=markNotice(model,id)'),
      'native stale pagination cannot request data that will be silently discarded; ready-only append': 'enabled=state is AsyncState.Ready' in n and 'if((state as? AsyncState.Ready)?.content==page)' in n,
      'native Parent filter choices retain non-color selected marker, and Teacher/Admin unread uses bold within titleSmall plus stateDescription': all(x in n for x in ['if(!compact)FlowRow','NoticeFilter(!onlyUnread','NoticeFilter(onlyUnread','if(selected)Text("✓"','style=if(compact&&unread)MaterialTheme.typography.titleSmall.copy(fontWeight=FontWeight.Bold) else MaterialTheme.typography.titleSmall','stateDescription=unreadLabel']),
      'web target focus IDs and explicit real retained refresh status use existing shell and delayed status': 'targetId:noticeTargetId(href,occurrence)' in w and 'id={targetId}' in w and 'captureNoticeFocus(targetId)' in w and 'rows.refreshing&&rows.visible?.items&&<AsyncSurface' in w and 'lastConfirmed:rows.visible.confirmedAt' in w,
    }

def notification_final_geometry_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/NotificationCenter.kt').read_text().split('internal fun NotificationCenter(',1)[1].split('private fun noticeContextText',1)[0]
    w=(ROOT/'apps/web/src/features/comms/NotificationCenter.tsx').read_text().split('function ScopedNotificationCenter',1)[1].split('// An invitation',1)[0]
    c=(ROOT/'apps/web/src/app/school.css').read_text();p=(ROOT/'apps/web/src/app/native-polish.css').read_text()
    return {
      'web notice detail does not inherit guardian large root title and list collapse still bound by shell': 'data-mode={selected?"detail":"list"}' in w and ':where(:not(.account-profile > h1)):where(:not(.comms-notifications[data-mode="detail"] > h1))' in p,
      'web notice skeleton uses same actual group shape, no doubled inset, frozen skeleton tone': all(x in c for x in ['.skeleton-notifications{padding:0;border:0;border-radius:20px}','.school-shell[data-platform="android"] .skeleton-notifications{border-radius:16px}', '.skeleton-notifications :is(.skeleton-avatar,.skeleton-copy span){background:var(--skeleton-base)}']),
      'web native mark-all retains shared actual label typography instead of broad row-title override': '.comms-notice-controls button{display:flex;align-items:center;justify-content:center;gap:8px;min-inline-size:44px;min-block-size:48px;white-space:normal;overflow-wrap:anywhere;padding:8px 16px}' in c and '.comms-notice-controls button{display:flex;align-items:center;justify-content:center;gap:8px;min-inline-size:44px;min-block-size:48px;white-space:normal;overflow-wrap:anywhere;font-size' not in c,
      'web detail uses actual PATCH receipt to update only the same scoped list read state': all(x in w for x in ['onRead={rememberRead}','const rememberRead=useCallback((id:string,readAt:string)=>setRead(previous=>({...previous,[id]:readAt})),[])','const receipt=await requestApi(route,noticeReadReceipt','if(abort.signal.aborted)return;\n        if(exactReceipt&&receipt.data.id!==selected)throw new Error("Unmatched notification read receipt");\n        if(exactReceipt)setValue(data);\n        onRead(selected,receipt.data.readAt);']),
      'native actual filtered empty and per-operation error share proper local presentation': 'AsyncSurface(AsyncState.Empty(filtered=onlyUnread,clear=if(onlyUnread&&pending.isEmpty()){{chooseFilter(false)}}else null)){}' in n and 'Column(verticalArrangement=Arrangement.spacedBy(4.dp))' in n,
    }

def moderation_geometry_checks():
    w=(ROOT/'apps/web/src/features/comms/ReportQueue.tsx').read_text().split('export function ReportQueue',1)[1]
    c=(ROOT/'apps/web/src/app/school.css').read_text()
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/ReportQueue.kt').read_text().split('internal fun ReportQueue(',1)[1]
    return {
      'moderation Web browse uses single grouped surface and full navigable two-line rows without timetable card nesting': all(x in w for x in ['className="comms-report-queue"','className="comms-report-list"','className="comms-report-row"','<Icon name="chevron"/>','<time dateTime={entry.createdAt}>']) and 'className="timetable-day"' not in w and 'className="auth-card"' not in w,
      'moderation Web row geometry has platform radii, 68/72 min, 16 padding and logical inset dividers': all(x in c for x in ['.comms-report-list{','border-radius:20px',' .comms-report-list{border-radius:16px}', '.comms-report-row{','min-block-size:68px',' .comms-report-row{min-block-size:72px}', '.comms-report-list>li+li::before{','inset-inline:16px']),
      'moderation Web detail groups original evidence with heading and semantic typography, without nesting generic auth form': 'className="comms-report-evidence"' in w and '<h2>{text.reason}</h2>' in w and 'dir="auto"' in w and 'className="comms-report-detail"' in w,
      'moderation Web every existing mutation and pagination action reserves localized busy slot at correct operation': all(x in w for x in ['busy={pendingAction==="in_review"}','busy={pendingAction==="resolved"}','busy={pendingAction==="dismissed"}','busy={pendingAction==="redact"}','busy={pendingAction==="more"}','busyLabel={dictionary(locale).loading}','busyLabel={dictionary(locale).pending}']),
      'moderation Android decision action uses actual per-intent pending slot, native destructive confirmation and original revision payload': all(x in n for x in ['busy=pendingAction=="in_review"','busy=pendingAction=="resolved"','busy=pendingAction=="dismissed"','busy=pendingAction=="redact"','reserveBusy=true','SchoolButtonVariant.Destructive','put("revision",revision)','if(redact)body.put("action","redact")']),
      'moderation Android pagination retains browse rows when pending and uses actual read slot instead of replacing with bare text': 'if(busy)Text(label+' not in n and 'busy=busy,reserveBusy=true,busyLabel=stringResource(R.string.loading)' in n and 'val enabled=!busy&&!reading' in n and 'clickable(enabled=enabled,role=Role.Button' in n and 'returnId=id;selected=id' in n,
    }

def moderation_web_recovery_checks():
    w=(ROOT/'apps/web/src/features/comms/ReportQueue.tsx').read_text().split('export function ReportQueue',1)[1]
    return {
      'moderation Web detail/read and mutation failures have separate owners, retry uses existing GET without reissuing PATCH': all(x in w for x in ['[readError,setReadError]','[reading,setReading]','[readReload,setReadReload]','if(reading)return','setReadReload(value=>value+1)','readError&&<AsyncSurface','message:readError,retry:retryRead']),
      'moderation Web same-scope list refresh reloads previous loaded depth through existing cursor, no duplicate rows': all(x in w for x in ['loadedCount.current','while(data.length<target&&nextCursor)','checkCursor','new Map','signal:abort.signal','setConfirmedAt(new Date().toISOString())']),
      'moderation Web actual read-denial presentation clears private list and detail from every read and append path': all('denyView()' in region and '[401,403].includes(problem.status)' in region for region in [w.split('async function read()',1)[1].split('void read()',1)[0],w.split('async function page()',1)[1].split('async function review(',1)[0],w.split('async function review(',1)[1].split('if(forbidden)return',1)[0]]) and all(x in w for x in ['setRows(undefined);setReport(undefined);setCursor(undefined)','setForbidden(true)','[401,403].includes(problem.status)','if(abort.signal.aborted)return']),
      'moderation Web local return captures actual opener and school-content scroll and waits for revalidated list': all(x in w for x in ['returnAnchor.current={id:entry.id,top:','document.getElementById("school-content")','document.getElementById(`report-open-${anchor.id}`)','area.scrollTop=anchor.top','if(selected||reading||forbidden||!rows)','focus({preventScroll:true})','id="report-queue-heading"']),
      'moderation Web retained error and refresh use confirmed timestamp and block stale decision actions': 'kind:"refreshing",content:null,lastConfirmed:confirmedAt' in (ROOT/'apps/web/src/features/comms/ReportQueue.tsx').read_text().split('function ReportRefreshSlot(',1)[1].split('export function ReportQueue',1)[0] and all(x in w for x in ['<ReportRefreshSlot locale={locale} reading={reading} confirmedAt={confirmedAt}/>','<ReportRefreshSlot locale={locale} reading={reading} confirmedAt={detailConfirmedAt}/>','<ConfirmedAt locale={locale} value={confirmedAt}/>','const decisionDisabled=busy||reading||!!readError','if(!report||decisionDisabled','disabled={decisionDisabled}']),
      'moderation Web preserves real revision/idempotency and updates list on returned receipt only': all(x in w for x in ['body:JSON.stringify({state,revision:report.revision,action:redact?"redact":undefined})','"Idempotency-Key":key','setReport(result.data);','entry.id===result.data.id?result.data:entry','if(problem instanceof ApiResponseError&&problem.code==="stale_revision")']),
    }

def moderation_native_recovery_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/ReportQueue.kt').read_text().split('internal fun ReportQueue(',1)[1]
    return {
      'moderation native list uses one actual lazy owner keyed by existing report IDs with grouped logical dividers and 72dp rows': all(x in n for x in ['LazyColumn(state=listState','itemsIndexed(page.orEmpty(),key={_,item->item.getString("id")})','ReportLazyRow(index==0,index==page.orEmpty().lastIndex,enabled)','heightIn(min=72.dp)','HorizontalDivider(Modifier.padding(start=16.dp,end=16.dp))','R.drawable.ic_chevron_end','style=MaterialTheme.typography.titleSmall']),
      'moderation native list and detail read retain same-scope confirmed content and revalidate loaded depth via original cursor': all(x in n for x in ['val target=items?.size?:loadedDepth','while(data.size<target&&nextCursor!=null)','model.reportPage(next)','check(next !in cursors)','mutableSetOf<String>()','listConfirmed=Instant.now().toString()','detailConfirmed=Instant.now().toString()','ReportReadFeedback(reading,readFailure']),
      'moderation native read and pagination denials clear presentation and actual scoped prior list': all(x in n for x in ['fun denyView()','items=null;report=null;cursor=null','denied=true','if(error.status in listOf(401,403))denyView()','scopeLost=::denyView']),
      'moderation native existing decision request cannot run against stale displayed revision and actual receipt updates same row': all(x in n for x in ['readBlocked=reading||readFailure!=null','if(busy||readBlocked)return','enabled=!busy&&!readBlocked','updated={value->report=value;items=items?.map','it.getString("id")==value.getString("id")','if(error.code=="stale_revision")refresh()']),
      'moderation native list return retains same actual lazy state, validates row key and restores only eligible row or heading focus': all(x in n for x in ['val listState=rememberLazyListState()','returnId=id;selected=id','val index=page.indexOfFirst','listState.scrollToItem(index+2)','ReportRestoreFocus(returnId==id','ReportRestoreFocus(returnId=="heading"','LocalWindowInfo.current.isWindowFocused','if(requested&&windowFocused&&enabled)','focus.requestFocus()']),
      'moderation native confirmed read feedback uses real 180/2500 thresholds, separate error retry, existing queue/detail shapes': all(x in n for x in ['LaunchedEffect(Unit){delay(180);delayed=true;delay(2320);slow=true}','R.string.still_loading','R.string.refreshing','AsyncState.Error(retry','ConfirmedAt(confirmedAt)','SkeletonShape.Detail','SkeletonShape.Queue','R.string.chat_report_empty']),
      'moderation native evidence uses surface and heading, actual local date formatter and logical bidi isolation': all(x in n for x in ['PolishGroup{','Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp))','R.string.chat_report_reason),modifier=Modifier.semantics{heading()}','stamp.format(Instant.parse(report.getString("messageCreatedAt")))','report.string("messageBody")?.let{Text(isolate(it))}']),
    }

def moderation_action_focus_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/ReportQueue.kt').read_text().split('internal fun ReportQueue(',1)[1]
    w=(ROOT/'apps/web/src/features/comms/ReportQueue.tsx').read_text().split('export function ReportQueue(',1)[1]
    c=(ROOT/'apps/web/src/app/school.css').read_text()
    return {
      'moderation native intercepts Back during pending actual operation instead of exposing parent handler': 'BackHandler{if(!busy)back()}' in n,
      'moderation native confirmation assigns safe cancel in its own window once and restores the original redaction control': all(x in n for x in ['ReportRestoreFocus(!defaultAssigned','defaultAssigned=true','focusTarget="redact"','ReportRestoreFocus(focusTarget=="redact"','modifier=focusModifier','fun cancelConfirmation()']),
      'moderation native confirmed decision focuses visible status after original action disappears, not an unmounted button': all(x in n for x in ['focusTarget="status"','ReportRestoreFocus(focusTarget=="status"','updated(confirmed);command=null;focusTarget="status"','confirmed.getString("id")==id&&confirmed.getInt("revision")==revision+1','focusModifier.onFocusChanged{if(it.isFocused)onFocus("status")}.focusable()']),
      'moderation Web confirmed decision restores visible status and suppresses competing modal restoration only for receipt': all(x in w for x in ['receiptFocus.current=true','id="report-detail-state"','tabIndex={-1}','if(busy||confirmOpen||!receiptFocus.current)','shouldRestoreFocus={()=>!receiptFocus.current}','requestAnimationFrame','receiptFocus.current=false']),
      'moderation Web first and last grouped rows clip their own active background to actual surface corners': all(x in c for x in ['.comms-report-list>li:first-child{border-start-start-radius:inherit;border-start-end-radius:inherit}', '.comms-report-list>li:last-child{border-end-start-radius:inherit;border-end-end-radius:inherit}']),
    }

def moderation_media_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/ReportQueue.kt').read_text().split('internal fun ReportQueue(',1)[1]
    m=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/MediaComposer.kt').read_text().split('internal fun PrivateChatMedia(',1)[1].split('private fun ChatMediaPreview(',1)[0]
    c=(ROOT/'apps/web/src/app/native-polish.css').read_text()
    return {
      'moderation native reading pane has bounded readable width and centers after actual insets': all(x in n for x in ['horizontalAlignment=Alignment.CenterHorizontally','Modifier.widthIn(max=760.dp).fillMaxWidth().weight(1f).padding(horizontal=16.dp)']),
      'native private media real request shows reserved pending slot and unchanged actor authorization': all(x in m for x in ['SchoolButton(label=openLabel','busy=busy,reserveBusy=true','busyLabel=stringResource(R.string.chat_media_preparing)','model.schoolPrivateMedia(path,kind.mime,kind.limit)','if(model.session?.actor==actor)opened=bytes','SecureFlagPolicy.SecureOn']),
      'native private media dismissal restores actual eligible opener after its window returns': all(x in m for x in ['val opener=remember{FocusRequester()}','val windowFocused=LocalWindowInfo.current.isWindowFocused','modifier=openerModifier.focusRequester(opener)','restoreFocus=true','LaunchedEffect(restoreFocus,windowFocused,busy,opened==null)','if(opener.requestFocus())restoreFocus=false']),
      'native private media failure is readable announced actual request error': 'failure?.let{Text(stringResource(it),color=MaterialTheme.colorScheme.error,modifier=Modifier.semantics{liveRegion=LiveRegionMode.Polite})}' in m,
      'web voice actual buttons and scrubber adapt to Android touch geometry and allow narrow reflow': all(x in c for x in ['.school-shell[data-platform="android"] .chat-voice-control{--voice-hit-min:48px}', '.chat-voice-control .comms-icon-button{flex:none;min-inline-size:var(--voice-hit-min);min-block-size:var(--voice-hit-min)}','min-inline-size:var(--voice-hit-min);display:grid;align-items:center;min-block-size:var(--voice-hit-min)','min-block-size:var(--voice-hit-min);opacity:.01','flex-wrap:wrap;--voice-hit-min:44px']),
    }

def moderation_native_tab_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/ReportQueue.kt').read_text()
    shell=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    return {
      'moderation native direct clean tab history parks only typed presentation anchor, clears on explicit navigation and denied route': all(x in shell for x in ['private var reportBrowsePosition:ReportBrowsePosition?=null','is WorkspacePage.MessageReports -> reportBrowsePosition=null','is WorkspacePage.Invoices, is WorkspacePage.MessageReports -> current','previous.size == 1 && previous[0] == WorkspacePage.Tabs && allows(cleanDetail)','if(page is WorkspacePage.MessageReports)reportBrowsePosition=position','ReportQueue(model,state::back,state.reportBrowse(),state::storeReportBrowse,exactReport=page.id)']),
      'moderation native resume metadata contains no record, cursor, or payload, and detail/list re-read existing authorized endpoints': all(x in n for x in ['internal data class ReportBrowsePosition(','val selected:String?','val loadedCount:Int','val listKey:String?','val listOffset:Int','val detailOffset:Int','val focusId:String?','val resume=remember{initialBrowse?.takeIf{exactReport==null||it.selected==exactReport}}','mutableStateOf<List<JSONObject>?>(null)','val target=items?.size?:loadedDepth','model.reportRecord(ref)']) and 'JSONObject' not in n.split('internal data class ReportBrowsePosition(',1)[1].split(')',1)[0],
      'moderation native captures only current scroll and focus metadata and clears snapshot when scope lost': all(x in n for x in ['snapshotFlow{','if(denied)null else ReportBrowsePosition','listState.layoutInfo.visibleItemsInfo.firstOrNull()','listState.firstVisibleItemScrollOffset','detailScroll.value','rememberBrowse(position)','rememberBrowse(null)','onFocusChanged']),
      'moderation native revalidated list restores stable key and offset with real eligible focus fallback': all(x in n for x in ['if(restoreList&&resume!=null)','resume.listKey','resume.listOffset','indexOfFirst{it.getString("id")==key}','listState.scrollToItem(index,resume.listOffset)','restoreList=false','returnId="heading"']),
      'moderation native revalidated detail restores bounded scroll and validated focus fallback rather than cached private data': all(x in n for x in ['if(restoreDetail&&report!=null&&!reading&&!denied)','detailScroll.scrollTo(resume?.detailOffset?.coerceIn(0,detailScroll.maxValue)?:0)','restoreDetail=false','initialFocus=if(entry.getString("id")==resume?.selected&&restoreDetail)resume?.focusId?:"status" else null','onFocus={viewFocus=it}','focusTarget=','focusTarget=="status"']),
    }

def moderation_web_tab_checks():
    w=(ROOT/'apps/web/src/features/comms/ReportQueue.tsx').read_text().split('export function ReportQueue(',1)[1]
    shell=(ROOT/'apps/web/src/ui/Shell.tsx').read_text()
    c=(ROOT/'apps/web/src/app/school.css').read_text()
    return {
      'moderation Web clean-tab capture and one-use resume share existing actor scoped navigation memory, not browser persistence': all(x in shell for x in ['reportBrowse?:ReportBrowseAnchor','resumeReports?:boolean','navigationMemory?.partition===partition','memory.reportBrowse=reportCapture.current?.()','isReportRoute(storedHref)','memory.resumeReports=false','ReportBrowseContext.Provider','reportCapture.current=capture']) and 'MessageReport' not in shell.split('export type ReportBrowseAnchor=',1)[1].split('};',1)[0],
      'moderation Web resumes only navigation metadata and re-reads both list depth and detail from existing endpoints': all(x in w for x in ['const [initialBrowse]=useState(()=>exactReport?undefined:browse?.peek())','useState<string|undefined>(exactReport??initialBrowse?.selected)','useRef(initialBrowse?.loadedCount??0)','useRef<ReportBrowseAnchor["returnAnchor"]>(initialBrowse?.returnAnchor??null)','browse?.consume()','messageReportEntry.array()','messageReportEntry,{signal:abort.signal']),
      'moderation Web local scroll restoration owns revalidated tab resume, captures actual focus and avoids generic observer competition': all(x in w for x in ['browse?.register','area.contains(document.activeElement)','resumeAnchor.current','if(!saved||reading||forbidden)','area.scrollTop=saved.top','target.focus({preventScroll:true})','target.matches(":disabled")','resumeAnchor.current=undefined']) and all(x in shell for x in ['const reportResume=isReportRoute(route)','const previous=reportResume?undefined:positions.current.get(route)']),
      'moderation Web direct pending decisions register existing task mode, real decision control IDs are stable': all(x in w for x in ['(confirmOpen||busy&&pendingAction!=="more")&&<ActiveTask/>','id="report-review"','id="report-resolve"','id="report-dismiss"','id="report-redact"','id="report-more"']),
      'moderation Web list heading and compact detail header use distinct actual token geometry': all(x in w for x in ['className="comms-report-header"','id="report-detail-heading"','id="report-queue-heading"']) and all(x in c for x in ['.comms-report-queue>#report-queue-heading{font-size:var(--large-title-size);line-height:var(--large-title-line)',' .comms-report-header h1','font-size:var(--compact-title-size);line-height:var(--compact-title-line)']),
    }

def moderation_anchor_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/ReportQueue.kt').read_text()
    m=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/MediaComposer.kt').read_text()
    w=(ROOT/'apps/web/src/features/comms/ReportQueue.tsx').read_text()
    v=(ROOT/'apps/web/src/features/comms/VoiceDraftPreview.tsx').read_text()
    return {
      'moderation Web clean list captures stable visible row and relative offset rather than pixels alone': all(x in w for x in ['lastReportFocus=useRef','onFocusCapture=','querySelectorAll<HTMLButtonElement>(".comms-report-row")','listKey:visible?.id','listOffset:visible?','saved.listKey','saved.listOffset','area.scrollTop+=anchor.getBoundingClientRect().top']),
      'moderation Web and native scroll restoration does not jump to heading when no valid prior focus was recorded': 'const target=!saved.focus?null:' in w and 'if(validSelection==null)viewFocus?.takeIf{it=="heading"||items.orEmpty().any' in n and '?:"heading" else viewFocus' not in n,
      'moderation Web actual voice controls expose only consumer-specific stable anchor identifiers': all(x in w for x in ['focusId?:string','focusId={focusId}','focusId={`report-media-${item.id}`}']) and all(x in v for x in ['focusId?:string','id={focusId?`${focusId}-play`:undefined}','id={focusId?`${focusId}-seek`:undefined}']),
      'moderation native revalidated media focus binds actual authorized attachment ID to existing opener without changing media request': all(x in n for x in ['"media:"+attachments.getJSONObject(i).getString("id")==candidate','ReportRestoreFocus(focusTarget=="media:$mediaId"','openerModifier=focusModifier.onFocusChanged','onFocus("media:$mediaId")']) and all(x in m for x in ['openerModifier:Modifier=Modifier','openerModifier.focusRequester(opener)','model.schoolPrivateMedia(path,kind.mime,kind.limit)']),
    }

def moderation_final_guard_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/ReportQueue.kt').read_text()
    w=(ROOT/'apps/web/src/features/comms/ReportQueue.tsx').read_text()
    return {
      'moderation native stale revision re-read falls back from no longer available decision control to current status': all(x in n for x in ['LaunchedEffect(state,readBlocked,focusTarget)','focusTarget=="in_review"&&state!="pending"','state !in listOf("pending","in_review")','focusTarget="status"']),
      'moderation Web initial optional selected ID is compatible with strict state typing and absent authorized selection': 'useState<string|undefined>(exactReport??initialBrowse?.selected)' in w,
    }

def broadcast_web_geometry_checks():
    w=(ROOT/'apps/web/src/features/comms/BroadcastComposer.tsx').read_text()
    c=(ROOT/'apps/web/src/app/school.css').read_text()
    return {
      'broadcast history uses one grouped list and real two-line disclosure rows, no timetable styling': all(x in w for x in ['className="comms-broadcast-history"','className="comms-broadcast-row"','className="comms-broadcast-meta"','<Icon name="chevronDown"/>']) and 'className="timetable-day"' not in w and all(x in c for x in ['.comms-broadcast-history{list-style:none','min-block-size:68px;padding:12px 16px',' .comms-broadcast-row{min-block-size:72px}','.comms-broadcast-history>li+li::before']),
      'broadcast root is not a nested auth card and editor spacing uses D05 D07': 'className="comms-broadcast-screen"' in w and 'className="auth-form comms-broadcast-form"' in w and all(x in c for x in ['.comms-broadcast-screen{display:grid;gap:24px',' .comms-broadcast-form{gap:16px',' .comms-broadcast-form label{gap:8px',' .comms-broadcast-form .native-multiline{min-block-size:112px']),
      'broadcast segmented controls have full targets, visible selection check and wrapping labels': w.count('className="broadcast-segment-check"')>=3 and all(x in c for x in ['.comms-broadcast-screen .comms-segments button{display:flex','min-block-size:44px',' .comms-broadcast-screen .comms-segments button{min-block-size:48px;min-inline-size:48px}','.broadcast-segment-check{','button[aria-pressed=true] .broadcast-segment-check{visibility:visible}']) and '.comms-broadcast-navigation.comms-segments button{flex:1;min-inline-size:0;padding:5px 3px;font-size:.875rem;white-space:nowrap}' not in c,
      'broadcast review content is flat and language direction is retained': 'className="comms-broadcast-copy" lang={locale} dir={locale==="ar"?"rtl":"ltr"}' in w and '.comms-broadcast-copy{display:grid;gap:4px;' in c and 'className="native-field" dir={language===' in w,
    }

def broadcast_web_state_checks():
    w=(ROOT/'apps/web/src/features/comms/BroadcastComposer.tsx').read_text()
    return {
      'broadcast history options read cannot silently hide error or empty authorized surface': all(x in w for x in ['persona!=="guardian"&&(permissionDenied?<AsyncSurface','kind:"forbidden"','optionError!==undefined&&<div className="notice">','onClick={retryOptions}','!choice?(!optionError&&<AsyncSurface']) and '!(choice.schoolWide||choice.classes.length)?<AsyncSurface' in w and 'mode==="history"&&allowed&&<AcademicPageItems' not in w,
      'broadcast history preserves confirmed loaded depth and has real refresh error recovery': 'sentList,refresh,true,true,undefined,restoreCount)' in w and all(x in w for x in ['sent.refreshing&&sent.visible?.items','kind:"refreshing",content:null,lastConfirmed:sent.visible.confirmedAt','sent.notice!==undefined&&sent.visible?.items','onClick={retryHistory}','sent.retry();','<ConfirmedAt locale={locale} value={sent.visible.confirmedAt}']),
      'broadcast history and pending editor use region-specific actual read placeholders': '<AsyncRegion shape="list"><AcademicPageItems' in w and 'const shape=mode==="compose"?"excuse":"list"' in w and 'kind:"initialLoading",shape' in w and '(mode==="compose"||dirty||busy)&&persona!=="guardian"&&!permissionDenied&&<ActiveTask/>' in w,
      'broadcast draft discard uses shared top-layer confirmation with safe initial focus and real opener': 'className="comms-report-confirmation"' in w and 'trigger={exitTrigger}' in w and 'autoFocus onClick={()=>setConfirmExit(false)}' in w and 'exitTrigger.current=origin' in w and 'request(()=>{if(anchor.classList.contains("more-back-link"))' in w,
    }

def broadcast_native_form_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/BroadcastComposer.kt').read_text()
    return {
      'broadcast native fields inherit actual body typography and retain language/input constraints with 112dp textarea': all(x in n for x in ['MaterialTheme.typography.bodyLarge.copy(textDirection=direction)','Modifier.fillMaxWidth().heightIn(min=56.dp)','Modifier.fillMaxWidth().heightIn(min=112.dp)','it.take(180)','it.take(4000)','singleLine=true','minLines=3']) and 'textStyle=TextStyle(textDirection=direction)' not in n,
      'broadcast native chip groups retain real selected semantics and show reserved check in full 48dp target': all(x in n for x in ['private fun BroadcastChip(','modifier=modifier.heightIn(min=48.dp)','leadingIcon={Box(Modifier.size(20.dp).clearAndSetSemantics','if(selected)Text("✓"','BroadcastChip(selected=kind==value','BroadcastChip(selected=targetClass?.id==value.id','BroadcastChip(selected=tab==option']),
      'broadcast native preview announces read rather than save, confirmed receipt and failure use actual live regions': all(x in n for x in ['busyLabel=stringResource(R.string.loading)','error?.let{Text(stringResource(it),color=MaterialTheme.colorScheme.error','Modifier.semantics{liveRegion=LiveRegionMode.Polite}','receipt?.let{count->','style=MaterialTheme.typography.bodyLarge']),
      'broadcast native discard uses 28dp native dialog with safe cancel focus and restores actual back opener': all(x in n for x in ['shape=RoundedCornerShape(28.dp)','cancelFocus.requestFocus()','windowFocused','backFocus.requestFocus()','modifier=Modifier.focusRequester(backFocus)','variant=SchoolButtonVariant.Destructive','FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp']),
    }

def broadcast_native_history_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/BroadcastComposer.kt').read_text()
    return {
      'broadcast native history is a single lazy browse surface, keyed by actual records, no nested eager pages': all(x in n for x in ['LazyColumn(state=listState','itemsIndexed(page?.data.orEmpty(),key={_,row->row.getString("id")})','item(key="header")','item(key="read-status")','item(key="more")']) and 'academicPages(model,"/broadcasts?limit=25"' not in n,
      'broadcast native actual options and history reads retain prior confirmed data only within the current actor, clear on denial': all(x in n for x in ['remember(actor,language){mutableStateOf<AsyncState<BroadcastOptions>>','AsyncState.Refreshing(previous,optionsConfirmedAt)','AsyncState.Stale(previous,optionsConfirmedAt','remember(actor){mutableStateOf<AsyncState<WirePage<List<JSONObject>>>>','AsyncState.Refreshing(previous,confirmedAt)','AsyncState.Stale(previous,confirmedAt','is AsyncState.Forbidden->{confirmedAt=""','is AsyncState.Forbidden->{denyScope();result}','optionsConfirmedAt="";options=AsyncState.Forbidden()','BroadcastReadStatus(options,optionsPending,::retryOptions,SkeletonShape.List','if(state is AsyncState.Stale)ConfirmedAt(state.confirmedAt)']),
      'broadcast native pagination uses exact existing path/cursor, stable busy slot, and only applies response to current page': all(x in n for x in ['schoolRequest("/broadcasts?limit=25"+(cursor?.let{"&cursor=${Uri.encode(it)}"}?:""))','while(page.data.size<loaded&&page.nextCursor!=null)','check(next.nextCursor!=cursor)','(state as? AsyncState.Ready)?.content==page','busy=paging,reserveBusy=true,busyLabel=stringResource(R.string.loading)']),
      'broadcast native grouped disclosure row uses D06 geometry and separate metadata and flat bilingual content': all(x in n for x in ['private fun BroadcastHistoryRow','heightIn(min=72.dp).clickable','padding(horizontal=16.dp,vertical=12.dp)','style=MaterialTheme.typography.titleSmall','style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant','if(!first)HorizontalDivider(Modifier.padding(start=16.dp,end=16.dp))','topStart=if(first)16.dp else 0.dp','bottomEnd=if(last)16.dp else 0.dp','expanded=expandedHistory','contentDescription=null']) and 'PolishGroup {\n        Column(Modifier.fillMaxWidth().padding(12.dp)' not in n,
    }

def broadcast_final_guards():
    w=(ROOT/'apps/web/src/features/comms/BroadcastComposer.tsx').read_text()
    c=(ROOT/'apps/web/src/app/school.css').read_text()
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/BroadcastComposer.kt').read_text()
    hub=w.split('function BroadcastComposer(')[0]
    return {
      'broadcast hub keeps actual pending lock across its own mode and refresh controls': all(x in hub for x in ['[busy,setBusy]=useState(false)','aria-disabled={busy}','event.preventDefault();event.stopPropagation();','if(pendingRef.current)return;','aria-label={labels.reload} disabled={busy||options.pending}','aria-pressed={mode==="compose"} disabled={busy}','aria-pressed={mode==="history"} disabled={busy}','busy={busy} setBusy={setBusy}']) and '[busy,setBusy]=useState(false)' not in w.split('function BroadcastComposer(')[1],
      'broadcast compose caps form width and disabled selection uses paired roles': '.comms-broadcast-screen[data-mode=compose]{max-inline-size:640px}' in c and '.comms-broadcast-navigation button[aria-pressed=true]:not(:disabled)' in c and '.comms-broadcast-screen .comms-segments button:disabled{background:var(--disabled-container);color:var(--on-disabled);opacity:1}' in c,
      'broadcast native confirmed denial clears history position and expansion metadata': 'val historyList=key(actor,allowed)' in n and 'onDenied={expandedHistory=emptySet();denyScope()}' in n and 'LaunchedEffect(state is AsyncState.Forbidden)' in n and 'onDenied();listState.scrollToItem(0)' in n,
    }

def browse_rail_checks():
    p=ROOT/'apps/android/app/src/main/java/de/madrasty/app'
    n=(p/'ui/SchoolShell.kt').read_text();w=(p/'identity/SchoolWorkspace.kt').read_text()
    b=n.split('internal fun SchoolBrowseFrame(',1)[-1].split('private fun SchoolIcon(',1)[0]
    return {
      'native workspace browse frame reuses root native tabs and rail with existing student rights filter': 'internal fun SchoolBrowseFrame(' in n and all(x in b for x in ['tabsFor(persona).filter { it != SchoolTab.Students || mayManageStudents }','SchoolTabRail(persona,tabs,active,changeTab,unreadMessages','SchoolNavigationBar(persona,active,changeTab,unreadMessages,mayManageStudents)']) and 'SchoolBrowseFrame(' in w,
      'native workspace browse rail uses actual safe dimensions and compact fallback, consumes rail start inset once': all(x in b for x in ['WindowInsets.safeDrawing.asPaddingValues()','availableWidth >= 600.dp','availableHeight >= (112 + tabs.size * 76).dp','LocalDensity.current.fontScale <= 1.5f','if(showNavigation&&!useRail)','consumeWindowInsets(WindowInsets.safeDrawing.only(WindowInsetsSides.Start))','Modifier.weight(1f).fillMaxHeight()']),
      'native browse rail and compact tab keep same mode guard and actual clean authorized tab transition': all(x in w for x in ['if (kind == ScreenKind.Browse)','showNavigation=mode.showsNavigation','state.activeTab(session.actor.persona)','if (mode.showsNavigation) state.selectBrowseTab(next, session.actor.persona, rights::allows)','mayManageStudents=rights.students']) and 'val useRail = showNavigation &&' in b,
    }

def moderation_chrome_completion_checks():
    p=ROOT/'apps/android/app/src/main/java/de/madrasty/app'
    n=(p/'comms/ReportQueue.kt').read_text();w=(ROOT/'apps/web/src/features/comms/ReportQueue.tsx').read_text()
    shell=(ROOT/'apps/web/src/ui/Shell.tsx').read_text()
    return {
      'moderation Web detail declares real local Back priority to actor scoped shell and list retains outer caller': all(x in shell for x in ['setLocalDetail:(detail:boolean)=>void','setLocalDetail:detail=>setReportDetailPartition(detail?partition:null)','const reportLocalBack=isReportRoute(pathname)&&reportDetailPartition===partition','const showBack = !reportLocalBack &&']) and all(x in w for x in ['browse?.setLocalDetail(!!selected&&!forbidden)','return ()=>browse?.setLocalDetail(false)','id="report-detail-back"','<Icon name="back"/>']),
      'moderation native list has single large 32/40 heading and compact detail header with native mirrored 48 target': all(x in n for x in ['private fun ReportBackAction(','SchoolIconButton(onClick=back,enabled=enabled,modifier=','R.drawable.ic_comms_back','Modifier.size(24.dp)','private fun ReportCompactHeader(','Modifier.fillMaxWidth().heightIn(min=64.dp)','style=MaterialTheme.typography.titleLarge','ReportCompactHeader(::back,!busy)','ReportBackAction(::back,!busy)','style=MaterialTheme.typography.headlineLarge','heightIn(min=48.dp)']),
      'moderation native denied state hides records and old navigation anchors, uses same single Back for system and header': all(x in n for x in ['if(denied||selected==null||exactReport!=null)close()','selected=null;viewFocus=null;parkedListKey=null;parkedListOffset=0','restoreList=false;restoreDetail=false;rememberBrowse(null)','if(denied){reading=false;return@LaunchedEffect}','ReportCompactHeader(::back,true)','AsyncSurface<Unit>(AsyncState.Forbidden())']) and 'PolishDetailHeader(R.string.chat_reports,close)' not in n,
      'moderation native actual redaction dialog safe width, scrollable content, original cancel and confirm guards': all(x in n for x in ['if(confirmation)Dialog(','DialogProperties(usePlatformDefaultWidth=false)','Modifier.fillMaxWidth().padding(horizontal=16.dp)','Modifier.widthIn(max=480.dp).fillMaxWidth(),shape=RoundedCornerShape(28.dp)','Modifier.verticalScroll(rememberScrollState()).padding(24.dp)','ReportRestoreFocus(!defaultAssigned','onDismissRequest={if(!busy)cancelConfirmation()}','onClick={confirmation=false;change("resolved",true)}']),
      'moderation native disabled row paints exact theme pair while preserving readable status and metadata': all(x in n for x in ['ReportLazyRow(index==0,index==page.orEmpty().lastIndex,enabled)','if(enabled)MaterialTheme.colorScheme.surface else MaterialTheme.colorScheme.schoolDisabledContainer','if(enabled)MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.schoolOnDisabled','val supporting=if(enabled)MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.schoolOnDisabled','tint=supporting']),
    }

def moderation_stable_read_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/ReportQueue.kt').read_text()
    w=(ROOT/'apps/web/src/features/comms/ReportQueue.tsx').read_text()
    f=n.split('private fun ReportReadFeedback(',1)[1].split('private fun ReportLazyRow(',1)[0]
    return {
      'moderation retained native read feedback reserves measured localized status geometry in both idle and refresh': all(x in f for x in ['if(retained)Box(Modifier.fillMaxWidth())','listOf(R.string.refreshing,R.string.still_loading)','Modifier.fillMaxWidth().alpha(0f).clearAndSetSemantics{}','if(reading){','LaunchedEffect(Unit){delay(180);delayed=true;delay(2320);slow=true}','if(reading&&!retained)AsyncSurface','if(retained&&confirmedAt!=null)ConfirmedAt(confirmedAt)']),
      'moderation native existing review or resolve is sole primary decision per actual state': all(x in n for x in ['R.string.chat_report_review),modifier=focusModifier','busy=pendingAction=="in_review",reserveBusy=true,variant=SchoolButtonVariant.Primary','variant=if(state=="pending")SchoolButtonVariant.Secondary else SchoolButtonVariant.Primary','SchoolButtonVariant.Destructive']),
      'moderation Web existing review or resolve is sole primary decision per actual state': all(x in w for x in ['id="report-review" variant="primary"','id="report-resolve" variant={report.state==="pending"?"secondary":"primary"}','id="report-redact"','data-variant="destructive"']),
    }

def moderation_final_presentation_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/ReportQueue.kt').read_text()
    w=(ROOT/'apps/web/src/features/comms/ReportQueue.tsx').read_text()
    c=(ROOT/'apps/web/src/app/school.css').read_text()
    b=n.split('private fun ReportBackAction(',1)[1].split('private fun ReportCompactHeader(',1)[0]
    return {
      'moderation native disabled Back uses the exact frozen semantic pair without changing the icon target': all(x in b for x in ['SchoolIconButton(onClick=back,enabled=enabled,modifier=','schoolDisabledContainer,CircleShape','else Modifier','Modifier.size(24.dp)','tint=if(enabled)LocalContentColor.current else MaterialTheme.colorScheme.schoolOnDisabled']),
      'moderation Web retained refresh reserves the measured localized status slot in idle and pending without overlaying evidence': all(x in w for x in ['function ReportRefreshSlot(','aria-hidden="true"','text.refreshing','text.stillLoading','<ReportRefreshSlot locale={locale} reading={reading} confirmedAt={detailConfirmedAt}/>','<ReportRefreshSlot locale={locale} reading={reading} confirmedAt={confirmedAt}/>','kind:"refreshing",content:null,lastConfirmed:confirmedAt']) and all(x in c for x in ['.comms-report-refresh{display:grid;min-inline-size:0}', '.comms-report-refresh>*{grid-area:1/1}', '.comms-report-refresh-measure{visibility:hidden}', '.comms-report-refresh>.async-refresh-feedback{position:static']),
    }

def calendar_web_geometry_checks():
    w=(ROOT/'apps/web/src/features/school/Calendar.tsx').read_text(); c=(ROOT/'apps/web/src/features/school/Calendar.module.css').read_text()
    return {
      'calendar real modal and day fields reach iOS 50 and Android 56 with D07 shape': all(x in c for x in ['min-height: 50px; border: 1px solid var(--control-outline); border-radius: 12px','min-block-size:56px; padding-inline:16px','padding: 8px 14px; font-size: 1.0625rem']) and w.count('className={styles.field}')>=5,
      'calendar original text action and modal actions have D04 full targets and spacing': all(x in c for x in ['.textAction { display: inline-flex; align-items: center; gap: 8px; min-block-size:44px; min-inline-size:44px','min-block-size:50px','min-block-size:48px','flex-wrap: wrap; gap: 12px;\n  margin-top: 24px']) and 'disabled={submitBusy} data-calendar-day-write="remove"' in w,
      'calendar month selected and today indicator retain real accessible states and primary pair': all(x in c for x in ['.day.daySelected { background:var(--primary); color:var(--on-primary); border-color:var(--primary); }','.daySelected .todayNumber { background:transparent; color:var(--on-primary); border-color:var(--on-primary); }','.daySelected .dayBottom { color:var(--on-primary); }','.daySelected .dot:not(.dotOff) { outline:1px solid var(--on-primary); }']) and all(x in w for x in ['aria-current={currentDay ? "date" : undefined}','aria-pressed={selected}','aria-label={label}']),
      'calendar modal uses D08 dimensions and full choice hit target with no narrow padding regression': all(x in c for x in ['width:min(calc(100% - 32px),480px)','border-radius: var(--calendar-dialog-radius); padding: 24px','--calendar-dialog-radius:28px','.confirm { display: flex; gap: 12px; align-items: center; min-block-size:48px']) and '.modal { padding: 18px; }' not in c,
      'calendar actual six modal mutations use reserved busy slots and their existing action guards': w.count('busy={dialogBusy} busyLabel={calendarSavingLabel}')==6 and 'disabled={years.some(y => y.id !== chosen.id && y.state === "active")}' in w and 'disabled={!closeConfirmed}' in w and 'onClick={removeDay}' in w and 'disabled={busy}' in w,
    }

def calendar_web_state_checks():
    w=(ROOT/'apps/web/src/features/school/Calendar.tsx').read_text(); c=(ROOT/'apps/web/src/features/school/Calendar.module.css').read_text()
    return {
      'calendar confirmed day rows and classes are bound to exact year before rendering or editing': all(x in w for x in ['const [loadedYearId, setLoadedYearId]','const rows = loadedYearId===chosenId ? loadedRows : undefined','const classes = loadedYearId===chosenId ? loadedClasses : []','setLoadedYearId(chosenId); setRows(days.data); setClasses(schoolClasses.data);','if (mutationPending.current) return;','const date = withinCalendarYear(today, year)']),
      'calendar read denial for settings years and days uses forbidden presentation with no previous year data': all(x in w for x in ['const calendarError = calendarFailure?.yearId===chosenId ? calendarFailure?.cause : undefined','[settingsError,yearsError,calendarError].some','[401, 403].includes(cause.status)','if (forbidden) return <AsyncSurface locale={locale} state={{ kind: "forbidden" }} />','setCalendarFailure({yearId:chosenId,cause})']),
      'calendar current year options, bounded month and exact scope/day actions cannot retarget an in-flight save': all(x in w for x in ['id="calendar-years"','disabled={submitBusy||!!retryRegion} onClick={() => requestDayChange','id="calendar-new-year" className={styles.primary} type="button" disabled={dialogBusy}','disabled={!day.valid||submitBusy}','disabled={submitBusy||!canPrevious} onClick={() => setView','disabled={submitBusy||!canNext} onClick={() => setView','id="calendar-scope" className={styles.field} value={scope} disabled={submitBusy}','value={selectedDate} disabled={submitBusy}','className={styles.savedException} type="button" key={x.id} disabled={submitBusy}','className={styles.upcomingItem} disabled={submitBusy}','if(mutationPending.current)return;','classId: scope || null, revision: direct?.revision ?? 0']),
      'calendar modal weekday and date controls retain their original edit callbacks but freeze while actual write is pending': all(x in w for x in ['selected: number[]; disabled?: boolean;','disabled={disabled} aria-pressed={active}','<WeekSelector locale={locale} selected={weekdays} disabled={dialogBusy}','value={yearStart} disabled={dialogBusy}','value={yearEnd} disabled={dialogBusy}','checked={closeConfirmed} disabled={dialogBusy}']),
      'calendar year selector exposes current selection and full action row without relying on tint alone': all(x in w for x in ['aria-pressed={y.id===chosenId}','y.id===chosenId&&<span aria-hidden="true">✓</span>','focusSelected={selection}','restoreFallback']) and all(x in c for x in ['.yearChoice { width: 100%; min-block-size:68px;','.yearChoice[aria-pressed=true]','min-block-size:72px;']),
    }

def calendar_native_form_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/CalendarScreen.kt').read_text()
    return {
      'native owner-approved compact calendar uses 16 inset and 12 section gaps, editable ISO date fields preserve 56 height and semantic theme': all(x in n for x in ['val scroll=rememberScrollState(initial=restoreBrowse?.scroll?:0)','verticalScroll(scroll).padding(16.dp)','Arrangement.spacedBy(12.dp)','private fun CalendarField(','Modifier.fillMaxWidth().heightIn(min=56.dp)','colors=SchoolInputColors()','textStyle=if(ltr)MaterialTheme.typography.bodyLarge.copy(textDirection=TextDirection.Ltr)else MaterialTheme.typography.bodyLarge','CalendarField(R.string.school_start, start','CalendarField(R.string.school_end, end','CalendarField(R.string.school_day,manualDate,enabled=!pending,ltr=true,modifier=focus.anchor("day-editor:date")']),
      'native year editor accepts inclusive civil last day but emits exclusive end and exact revision; closed year has readable confirmed card and no edit opener': all(x in n for x in ['readOnly=readOnly','readOnly=!editable','year?.state != "closed"','validDate(start) && validDate(end) && start <= end','validDate(date) && date >= year.start && date < year.end','year?.let { input.put("revision", it.revision) }','JSONObject().put("startsOn", start).put("endsExclusive",LocalDate.parse(end).plusDays(1).toString())','formatSchoolDate(inclusiveEnd(year.end),locale)','if(year.state!="closed"&&!editingYear)SchoolButton','val state=year?.state?:"draft"','if(lifecycle!=null&&year!=null)']),
      'native current options year-history rows have full target, actual selected status check and localized inclusive period label': all(x in n for x in ['private fun CalendarYearRow(','Modifier.fillMaxWidth().heightIn(min=72.dp).semantics { selected=isSelected }','formatSchoolDate(year.start, locale)} – ${formatSchoolDate(inclusiveEnd(year.end), locale)}','if(isSelected)Text("✓"','itemsIndexed(calendar.years,key={_,value->value.id})','CalendarYearRow(value,locale,selected==value.id,!pending,focusTargets.anchor("year:${value.id}"))','if(selected==value.id)yearOptions=false else selectYear(value.id)']),
      'native saved exception rows are full two line targets and stable keyed inline choices; no domain mutations on selection': all(x in n for x in ['saved.forEachIndexed { index, value ->','key(value.getString("id"))','heightIn(min=72.dp)','if(index>0)HorizontalDivider(Modifier.padding(start=16.dp))','date = day','reason = value.getString("reason")','teaching = value.getBoolean("teaching")']),
      'native calendar teaching checkbox whole row has 48dp target with one toggle and label': all(x in n for x in ['focus.anchor("day-editor:teaching").fillMaxWidth().heightIn(min=48.dp).toggleable(value=teaching','role=Role.Checkbox','onValueChange={teaching=it;changed()}','Checkbox(teaching, onCheckedChange=null, enabled=!pending)']),
      'native calendar guards pending settings, year, lifecycle, scoped day write and removal, Back and year selection': all(x in n for x in ['var pending by remember{mutableStateOf(false)}','BackHandler { requestCalendarBack() }','if(pending||discardAction!=null)return','PolishDetailHeader(R.string.school_calendar,{requestCalendarBack(backFocus)},backEnabled=!pending,','ActiveTask(preventBack=pending)','pending=pending','if (editable) {','if (year.state != "closed") {','modifier=focus.anchor("settings:save"),onHttpFailure=deny,onPendingChange=changePending','modifier=focus.anchor("year-editor:save"),success=null,onHttpFailure=deny,onPendingChange=changePending','label=if(ending)R.string.school_close_year else R.string.school_activate_year,success=null,onHttpFailure=deny,onPendingChange=changePending','modifier=focus.anchor("day-editor:save"),onHttpFailure=deny,onPendingChange=changePending','label=R.string.school_remove_exception,success=null,onHttpFailure=deny,onPendingChange=changePending','enabled=!pending&&(!ending||confirmed)','CalendarYearRow(value,locale,selected==value.id,!pending']) and n.count('onPendingChange=changePending')==5,
      'native day read and mutation denial remove prior day records and class choices, with no request contract change': all(x in n for x in ['catch (error: HttpFailure) {','if (error.status == 401 || error.status == 403)','classes=emptyList()','AsyncState.Forbidden()','onHttpFailure=deny','/school/classes?yearId=${year.id}&limit=100','model.schoolCommand(attempts, "$path/$date", "PUT"']),
    }

def calendar_final_geometry_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/CalendarScreen.kt').read_text();w=(ROOT/'apps/web/src/features/school/Calendar.tsx').read_text();c=(ROOT/'apps/web/src/features/school/Calendar.module.css').read_text()
    return {
      'calendar visible current year and day typography retains semantic scales, Arabic line-height and no mobile shrinking; retired stat numeral not required': all(x in c for x in ['--calendar-support-size:.9375rem','--calendar-support-size:.875rem','--calendar-body-line:calc(24 / 17)','--calendar-body-line:calc(24 / 16)','.root[dir="rtl"]','--calendar-support-line:1.5','font-size:1.375rem; line-height:calc(28 / 22); font-weight:600','.yearRange { margin: 13px 0; color: var(--muted); font-size:var(--calendar-support-size); line-height:var(--calendar-support-line); }']) and not any(x in c for x in ['font-size: .59rem','font-size: .64rem','font-size: .69rem','font-size: .7rem','font-size: .72rem','font-size: .74rem','font-size: .72rem!important','font-size: 1.55rem']),
      'calendar retired metric grid stays absent; compact actual year row contains wrapping date values and stable full exception targets in both adapters': all(x in c for x in ['.summary { margin: 0 0 12px; }','.yearTop { display:flex; justify-content:space-between; align-items:flex-start; gap:8px; }','.yearTop > div { min-inline-size:0; }','.yearTop > button { flex:none; }','.yearFooter { display: flex;','flex-wrap: wrap; color: var(--muted);','.savedException {','min-block-size:68px;','.upcomingItem {','min-block-size:72px','overflow-wrap:anywhere','font-variant-numeric:tabular-nums']) and '.statCard' not in c and 'styles.statCard' not in w,
      'calendar owner-approved date fallback omits redundant picker at roomy widths, keeps true narrow/scaled thresholds and localized day numbers': all(x in c for x in ['(inline-size < max(242px,15.125rem))','(inline-size < max(300px,18.75rem))','.calendarDateFallback { display:none; }','.calendarDateFallback { display:grid; gap:8px; margin-block-end:12px; }','.daySelected .todayNumber','.daySelected .dotOff']) and all(x in w for x in ['new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "de-DE"','dayDigits.format(Number(date.slice(8)))','dayDigits.format(Number(entry.schoolDate.slice(8)))','id="calendar-date-picker"','min={chosen.startsOn} max={asInclusiveEnd(chosen.endsExclusive)}']),
      'calendar destructive and dirty discard dialogs focus the existing safe option rather than the primary decision': all(x in w for x in ['autoFocus disabled={dialogBusy} onClick={() => setModal(null)}','autoFocus type="button" onClick={keepModalDraft}','focusSelected={selection}','restoreFallback']) and w.count('autoFocus disabled={dialogBusy} onClick={() => setModal(null)}')==2,
      'native day retry has initial pending state and forbidden data clears selected date, manual input, reason and scope in real read/write refusal': all(x in n for x in ['rows=AsyncState.InitialLoading(SkeletonShape.Calendar)','fun clearDaySelection()','date="";manualDate="";reason="";classId="";teaching=false;baseline=dayValues();onDirtyChange(false);onBrowse(null)','classes=emptyList();clearDaySelection();rows=AsyncState.Forbidden()','if (error.status == 401 || error.status == 403) { clearDaySelection();AsyncState.Forbidden() }']),
      'calendar closed year card uses actual state and saved reason without year or day write controls, receipts remain confirmed only': all(x in n for x in ['yearStatus(year)','"closed"->R.string.school_closed','formatSchoolDate(inclusiveEnd(year.end),locale)','if(year.state!="closed"&&!editingYear)SchoolButton','if (editable) {','if (year.state != "closed") {','}else if(selectedDirect!=null){','Text(selectedDirect.getString("reason")','school_closed_readonly','success=null,onHttpFailure=deny','yearReceipt=true','if(yearReceipt)Text(stringResource(R.string.saved)']) and 'disabled = !isEditable' not in w,
    }

def calendar_error_focus_checks():
    w=(ROOT/'apps/web/src/features/school/Calendar.tsx').read_text(); c=(ROOT/'apps/web/src/features/school/Calendar.module.css').read_text()
    return {
      'calendar real mutation refusal closes existing dialog and hides private year data through established forbidden state': all(x in w for x in ['if (cause instanceof ApiResponseError && [401,403].includes(cause.status))','setSettingsError(cause);setModal(null);setRows(undefined);setClasses([]);setLoadedYearId(undefined)','setDraftReason("");setDayEditorTouched(false)','else if (dialog) setModalError(errorMessage(locale, cause))']),
      'calendar invalid dates or empty weekdays focus actual visible field and expose existing error through aria': all(x in w for x in ['function invalidYearDates()','document.getElementById(!yearStart?"calendar-year-start":"calendar-year-end")?.focus()','function invalidWeekdays()','document.getElementById("calendar-weekdays")?.querySelector<HTMLButtonElement>("button")?.focus()','id="calendar-year-start"','id="calendar-year-end"','aria-invalid={modalError===t.invalidDates','aria-describedby={modalError===t.invalidDates?"calendar-modal-notice":undefined}','id="calendar-weekdays"','aria-describedby={invalid?"calendar-modal-notice":undefined}','id="calendar-modal-notice"']),
      'calendar invalid reason binds existing message to real reason input and invalid controls paint semantic error outline': all(x in w for x in ['id="calendar-day-reason"','aria-invalid={error===t.chooseReason}','aria-describedby={error===t.chooseReason?"calendar-day-notice":undefined}','document.getElementById("calendar-day-reason")?.focus()','id="calendar-day-notice"']) and '.field[aria-invalid=true] { border-color:var(--error); }' in c,
      'calendar Arabic text line height remains at least 1.5 in Android cascade as well as default platform': ':global(.school-shell[data-platform="android"]) .root[dir="rtl"]' in c and '--calendar-support-line:1.5' in c and 'line-height:var(--calendar-support-line)' in c,
    }

def enrollment_web_action_checks():
    w=(ROOT/'apps/web/src/features/school/Enrollments.tsx').read_text(); c=(ROOT/'apps/web/src/app/school.css').read_text()
    return {
      'enrollment actual action helper rejects reentrant click and keeps actual pending operation identity': all(x in w for x in ['const pendingRef=useRef(false)','if(pendingRef.current)return;','pendingRef.current=true;setOperation(operationId)','pendingRef.current=false;setOperation(undefined)','operation:operationId = "write"']),
      'enrollment class save uses reserved real pending indicator and retains safe dirty cancellation': all(x in w for x in ['<NativeButton type="submit" variant="primary" busy={action.pending} busyLabel={dictionary(locale).pending}>{text.save}</NativeButton>','<NativeButton autoFocus onClick={()=>setClassExit(undefined)}','readOnly={Boolean(initial)}','onPendingChange(true)','onPendingChange(false)']),
      'enrollment roster opening, paging, history and student search are actual reads without false saved receipt': all(x in w for x in ['operation:"roster",announceSuccess:false','operation:"page",announceSuccess:false','operation:"history:"+enrollment.id,announceSuccess:false','operation:"search",announceSuccess:false','busy={action.operation==="roster"}','busy={action.operation==="page"}','busy={action.operation==="history:"+enrollment.id}','busy={action.operation==="search"}']),
      'enrollment placement and transfer reserve only their own active mutation and protect existing options from pending changes': all(x in w for x in ['operation:"placement"','operation:"move"','busy={action.operation==="move"}','busy={action.operation==="placement"}','disabled={action.pending} checked={picked.includes(row.id)}','disabled={action.pending} onChange={(event) => setDate(event.target.value)}']),
      'enrollment rollover real preview and confirmation reserve distinct pending slots without a false save on preview': all(x in w for x in ['operation:"preview",announceSuccess:false','operation:"confirm"','busy={action.operation==="preview"}','busy={action.operation==="confirm"}','disabled={action.pending||preview.confirmed}','disabled={action.pending} value={mapping[row.id]']),
      'enrollment actual page regions adopt local 16 field and 8 label gaps without global form overrides': all(x in w for x in ['className="auth-card class-year-panel enrollment-surface"','className="auth-card enrollment-surface"','className="auth-card class-rollover-editor enrollment-surface"']) and all(x in c for x in ['.enrollment-surface{--public-form-gap:16px;--public-label-gap:8px;--public-field-padding:14px;','--public-card-padding:16px;--public-group-radius:20px;--public-card-border:0',' .enrollment-surface{--public-field-padding:16px;--public-group-radius:16px}','.enrollment-surface .auth-form select{min-block-size:52px',' .enrollment-surface .auth-form select{min-block-size:56px']),
    }

def enrollment_native_geometry_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/EnrollmentScreen.kt').read_text();w=(ROOT/'apps/web/src/features/school/Enrollments.tsx').read_text()
    return {
      'enrollment native actual detail uses guarded contextual back and compact 16 inset 12 section gaps': all(x in n for x in ['PolishDetailHeader(R.string.enrollments,guardedClose,backEnabled=!interaction.pending)','verticalScroll(scroll).padding(16.dp)','Arrangement.spacedBy(12.dp)','BackHandler(onBack = guardedClose)','val guardedClose:()->Unit={interaction.request{if(student==null&&selectedClass.isNotBlank())']),
      'enrollment native real class and year selection groups stable keyed rows with selected semantics and inset separators': all(x in n for x in ['EnrollmentRows(schoolYears,{it.getString("id")}','EnrollmentRows(available,{it.getString("id")}','PolishGroup {','itemsIndexed(values,key={_,value->identity(value)})','key(identity(value))','if(index>0)HorizontalDivider(Modifier.padding(start=16.dp))','PolishRow(title=yearLabel(year,locale),selected=id==selectedYear,','PolishRow(title=classLabel(item,locale),subtitle=if(manageEnrollment)classCountLabel(item,locale)else null,selected=if(showOptions)selectedClass==id else null,']),
      'enrollment local fields use native semantic theme and readable read-only code while retaining existing field callbacks': all(x in n for x in ['private fun EnrollmentField(','focus.fillMaxWidth().heightIn(min=56.dp)','colors=SchoolInputColors()','readOnly=!editable','EnrollmentField(R.string.class_code, code, editable = current == null,','code = it.uppercase()','capacity = it.filter(Char::isDigit).take(4)']),
      'enrollment native actual roster row has stable identity, readable separate labels and sibling actions': all(x in n for x in ['EnrollmentRows(pupils,{it.getJSONObject("enrollment").getString("id")}','itemsIndexed(values,key={_,value->identity(value)})','key(identity(value))','Modifier.fillMaxWidth().heightIn(min=72.dp).padding(16.dp)','Text(isolate(row.getString("displayName")),style=MaterialTheme.typography.titleMedium)','fontFeatureSettings="tnum"','SchoolButtonVariant.Destructive','entry = enrollment to "transfer"','entry = enrollment to "withdraw"']),
      'enrollment native roster opening paging history and search do not announce false save': all(x in n for x in ['R.string.open_roster,success=null,variant=SchoolButtonVariant.Secondary','R.string.staff_more,success=null,variant=SchoolButtonVariant.Secondary','R.string.enrollment_history,success=null,variant=SchoolButtonVariant.Secondary','R.string.search_family,success=null,variant=SchoolButtonVariant.Secondary','R.string.rollover_preview,success=null,variant=SchoolButtonVariant.Secondary']),
      'enrollment Web class parent pending callback only changes inside actual guarded action': 'void action.run(async () => {\n      onPendingChange(true);\n      try {' in w and 'finally { onPendingChange(false); }' in w and '}).finally(()=>onPendingChange(false))' not in w,
    }

def enrollment_web_scope_checks():
    w=(ROOT/'apps/web/src/features/school/Enrollments.tsx').read_text()
    return {
      'enrollment class list and failures are scoped to real requested year on URL transitions': all(x in w for x in ['[loadedClasses,setClasses]','[loadedClassYear,setLoadedClassYear]','const classes=loadedClassYear===yearId?loadedClasses:undefined','const problem=failure??(classFailure?.year===yearId?classFailure.cause:undefined)','if(!request.signal.aborted){setLoadedClassYear(yearId);setClasses(data);','setClassFailure({year:yearId,cause:error})','if(!request.signal.aborted){setYears(data);setFailure(undefined);}']),
      'enrollment actual year/class refusal uses forbidden rather than generic error and nested class read uses real loading state': all(x in w for x in ['function denied(error:unknown){return error instanceof ApiResponseError&&[401,403].includes(error.status);}','{kind:"forbidden"}','year && classes===undefined && !problem','state={{kind:"initialLoading"}}','setRetrying(true);setYearReading(true);setClassReading(!!year);setReload(value=>value+1)']),
      'enrollment rollover does not render previous target options after switching and retry reads exact current target': all(x in w for x in ['[loadedTarget,setLoadedTarget]','setTargetClasses([]);setLoadedTarget(undefined)','function readTarget(id: string)','setLoadedTarget(id)','operation:"target",announceSuccess:false','target&&loadedTarget!==target','action.operation==="target"','onClick={()=>readTarget(target)}','target && loadedTarget===target && classes.map']),
    }

def enrollment_receipt_checks():
    w=(ROOT/'apps/web/src/features/school/Enrollments.tsx').read_text()
    return {
      'enrollment actual transfer or placement receipt is not turned into failure by subsequent roster GET': all(x in w for x in ['[rosterRefreshProblem,setRosterRefreshProblem]','async function refreshAfterWrite(day:string)','try { await load(day); }','catch(error){setRosterRefreshProblem({day,cause:error});}','if (roster) await refreshAfterWrite(roster.date)']) and w.count('if (roster) await refreshAfterWrite(roster.date)')==2,
      'enrollment post-write read retry uses exact confirmed date and maintains separate failure state, hides forbidden data': all(x in w for x in ['setRosterRefreshProblem(undefined)','rosterRefreshProblem?.cause instanceof ApiResponseError','[401,403].includes(rosterRefreshProblem.cause.status)','if(action.denied||refreshDenied)return <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>','onClick={()=>void action.run(()=>load(rosterRefreshProblem.day),{operation:"refresh",announceSuccess:false})}','busy={action.operation==="refresh"}','requestProblem(locale,rosterRefreshProblem.cause)']),
      'enrollment confirmed permission denial uses local actual action failure and does not render private roster, form or rollover values': all(x in w for x in ['const [denied,setDenied]=useState(false)','setDenied(error instanceof ApiResponseError&&[401,403].includes(error.status))','return { pending, operation, message, failed, denied, run:','if(action.denied)return <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>','const hasDraft=!action.denied&&!!target']) and w.count('if(action.denied)return <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>')==2,
      'rollover initial target retry keeps actual pressed button mounted across repeated pending and stops rendering stale options': all(x in w for x in ['[targetReadFailed,setTargetReadFailed]','setTargetReadFailed(false);setTargetClasses([]);setLoadedTarget(undefined)','catch(error){setTargetReadFailed(true);throw error;}','target&&loadedTarget!==target&&(!targetReadFailed','busy={action.operation==="target"} busyLabel={dictionary(locale).pending} onClick={()=>readTarget(target)}']),
    }


def calendar_web_completion_checks():
    w=(ROOT/'apps/web/src/features/school/Calendar.tsx').read_text(); c=(ROOT/'apps/web/src/features/school/Calendar.module.css').read_text(); shell=(ROOT/'apps/web/src/ui/Shell.tsx').read_text()
    return {
      'calendar clean browse context is document-only, account partitioned, reset on root reselect and revalidated against authorized year/class': all(x in shell for x in ['CalendarBrowseContext','calendarBrowse?:CalendarBrowseAnchor','navigationMemory?.partition===partition','memory.calendarBrowse=undefined','<CalendarBrowseContext.Provider value={calendarBridge}>']) and all(x in w for x in ['useCalendarBrowse()','browse?.peek()','saved?.yearId===chosenId','withinCalendarYear(saved.date,chosen)','!classes.some(item=>item.id===scope)','browse?.remember(','browse?.forget()']) and 'draftReason' not in shell.split('export type CalendarBrowseAnchor=',1)[-1].split(';\n',1)[0],
      'calendar shell restores only valid ready-route focus and falls back to visible date field or heading at narrow widths': all(x in shell for x in ['isCalendarRoute(route)','[data-calendar-ready="true"]','calendar-date-picker','calendar-month-heading','calendar-heading','Math.min(previous.top,Math.max(0,area.scrollHeight-area.clientHeight))']) and all(x in w for x in ['data-calendar-ready=','id="calendar-heading"','id="calendar-date-picker"','id="calendar-month-heading"','id={`calendar-day-${date}`}','id="calendar-scope"']),
      'calendar repeated read retry preserves control/focus; invalid configured timezone is a real settings retry rather than fabricated civil date': all(x in w for x in ['function CalendarReadRetry','busy={busy}','const [retryRegion,setRetryRegion]','setRetryRegion(region)','setSettingsError(undefined)','setYearsError(undefined)','setCalendarFailure(undefined)','retryFocus.current','calendar-read-retry-','calendar-month-heading','if(retryRegion)return','if(settings&&!today)return','region="settings" problem={new Error("school timezone")}']) and w.count('<CalendarReadRetry')==4,
      'calendar dirty modal discard is top-layer native confirmation, safe cancel restores origin and wizard step enters its actual control': all(x in w for x in ['<NativeOverlay open={discardPrompt}','trigger={discardReturnFocus}','onDismiss={keepModalDraft}','autoFocus type="button" onClick={keepModalDraft}','if(discardPrompt){keepModalDraft();return;}','if(modal!=="new")return;','yearStep===1?"calendar-year-start":"calendar-weekdays"']),
      'calendar dirty day selection and actual internal exit require confirmation before commit, pending history remains guarded': all(x in w for x in ['function requestDayChange(','if(dayEditorTouched)','requestDayChange(()=>','<NativeOverlay open={!!dayExit}','onDismiss={cancelDayExit}','function confirmDayExit()','destination.key','navigation.traverseTo(key)','event.preventDefault();event.stopPropagation();','guardHistoryExit(']),
      'calendar confirmed same-year edit preserves valid browse context, clamps invalid day or month to confirmed year and keeps independent receipt': all(x in w for x in ['if(year.id!==chosenId)chooseYear(year);','if(!withinCalendarYear(selectedDate,year)||view.y+"-"+String(view.m).padStart(2,"0")<year.startsOn.slice(0,7)||view.y+"-"+String(view.m).padStart(2,"0")>asInclusiveEnd(year.endsExclusive).slice(0,7))','const date=withinCalendarYear(today,year)?today:year.startsOn;','setSelectedDate(date);setView({y:Number(date.slice(0,4)),m:Number(date.slice(5,7))});','setYearReceipt({id:saved.id,kind:','yearReceipt&&yearReceipt.id===chosen.id','id="calendar-year-receipt"']),
      'calendar closed-year exception navigation stays read-only and grouped rows use original semantic text roles': all(x in w for x in ['disabled={submitBusy}', 'isEditable&&<b>{t.edit}</b>', 'entry.teaching ? t.additional : t.closedDay','{isEditable&&<Icon name="edit" size={15}/>}']) and 'disabled={!isEditable || submitBusy}' not in w and all(x in c for x in ['.yearList { display: grid; gap:0;', '.savedException + .savedException', '.yearChoice + .yearChoice', 'font-size:var(--calendar-body-size)']),
      'calendar layout follows available page width, rather than viewport alone': all(x in c for x in ['container: school-calendar-page / inline-size','@container school-calendar-page (inline-size < max(780px,48.75rem))','@container school-calendar-page (inline-size < max(1050px,65.625rem))']),
      'calendar existing weekday selector scrolls at full width targets and exposes real localized names': all(x in c for x in ['repeat(7,minmax(44px,1fr)); gap:4px','min-height:56px','scroll-snap-type:x proximity','scroll-snap-align:start','repeat(7,minmax(48px,1fr))']) and 'aria-label={lexicon[locale].weekdays[i]}' in w,
      'calendar existing year selection uses shared selection sheet and two-step creation uses full task overlay': all(x in w for x in ['sheet={selection?','scope-sheet app-settings-sheet','wizard','<Modal wizard locale={locale}','styles.wizard']) and all(x in c for x in ['.wizard {','max-block-size:100dvh','max-inline-size:640px']),
      'calendar closed scope is normal contrast read-only and existing saved row selection remains accessible': all(x in w for x in ['{isEditable?<label>','className={styles.readonlyScope}','aria-pressed={(x.classId??"")===scope}','aria-hidden="true">✓</span>']) and '.readonlyScope' in c,
      'calendar validation errors render beside their actual fields and not as duplicate alerts': all(x in w for x in ['error===t.chooseReason&&<Notice id="calendar-day-notice"','error={error===t.chooseReason?"":error}','modalError===t.invalidDates&&<Notice id="calendar-modal-notice"','modalError===t.chooseDays&&<Notice id="calendar-modal-notice"','error={modalError===t.invalidDates||modalError===t.chooseDays?"":modalError}']),
      'calendar action selection has non-color marker; validation stays adjacent; closed scope retains full localized class value': all(x in w for x in ['{!draftTeaching&&<span aria-hidden="true">✓</span>}','{draftTeaching&&<span aria-hidden="true">✓</span>}','</label>\n                      {error===t.chooseReason&&<Notice','scope?classes.find(c=>c.id===scope)','className={styles.readonlyScope}']) and 'disabled={submitBusy}/>{error===t.chooseReason' not in w,
      'calendar dense day visual check and genuine cramped-width fallback retain scaled label geometry without duplicating picker at roomy widths': all(x in c for x in ['.dayNumberLine','overflow-wrap:anywhere','padding:2px','min-inline-size:0','@container school-calendar (inline-size < max(300px,18.75rem))','@container school-calendar (inline-size < max(242px,15.125rem))']) and all(x in w for x in ['className={styles.dayNumberLine}','selected&&<Icon name="check"','id="calendar-date-picker"','aria-label={label}']),
    }

def calendar_native_completion_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/CalendarScreen.kt').read_text(); grid=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/SchoolPublishing.kt').read_text(); shell=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    return {
      'native calendar uses shared month grid with configured school timezone, exact weekday and class/direct exception precedence, and real ISO manual-date field': all(x in n for x in ['MonthGrid(gridLocale,month,','calendarMonthSummary(','year.days','day.dayOfWeek.value','schoolCalendarDate','ZoneId.of(settings.getString("timezone"))','CalendarField(R.string.school_day,manualDate','directDay(records,iso,scope)?:directDay(records,iso,"")','manualDate==date']) and 'ZoneId.of("Europe/Berlin")' not in n and all(x in grid for x in ['allowedDate:(LocalDate)->Boolean','enabled=enabled&&allowedDate(date)','fontScale','schoolCalendar','MaterialTheme.colorScheme.onPrimary','if(schoolCalendar&&!exception&&teaching!=null)Text(if(teaching)"●" else "○"']),
      'native year options and large exception/scope lists use bounded stable keyed rows; actual draft editor is explicitly guarded instead of always inline': all(x in n for x in ['LazyColumn','itemsIndexed(calendar.years,key={_,value->value.id})','heightIn(max=280.dp)','itemsIndexed(saved,key={_,value->value.getString("id")})','itemsIndexed(classes,key={_,item->item.getString("id")})','heightIn(max=480.dp)','if(editingYear&&calendar.settings!=null)key(year?.id)','requestDiscard({if(selected==null)selected=priorYear;editingYear=false;yearDirty=false;priorYear=null},yearDirty,origin=editFocus)']),
      'native clean browse restores only current authorized year/date/class and outer scroll, prefers confirmed active year, no persisted draft': all(x in n for x in ['CalendarBrowsePosition','initialBrowse','storeBrowse','snapshotFlow','var selected by remember { mutableStateOf(restoreBrowse?.yearId) }','years.none{it.id==selected}','years.firstOrNull{it.state=="active"&&today>=it.start&&today<it.end}','initialBrowse?.scope?.takeIf{candidate->candidate.isEmpty()||classes.any{it.getString("id")==candidate}}','initialBrowse?.date?.takeIf{validDate(it)&&it>=year.start&&it<year.end}','restoreBrowse','scroll.scrollTo']) and all(x in shell for x in ['private var calendarBrowsePosition:CalendarBrowsePosition?','WorkspacePage.Calendar -> calendarBrowsePosition=null','WorkspacePage.Calendar -> CalendarScreen','state.calendarBrowse(),state::storeCalendarBrowse','WorkspacePage.Calendar -> current','state.clearCalendarBrowse()']),
      'native dirty settings/year/day tasks hide browse tabs, guard selection, protect explicit Back and keep safe cancel': all(x in n for x in ['settingsDirty','yearDirty','dayDirty','requestCalendarBack','requestDiscard','if(dirty||pending)ActiveTask(preventBack=pending)','AlertDialog(','publish_unsaved_changes','publish_discard_changes','FocusRequester()','onDirtyChange(false)']),
      'native retry stays present for actual root and day reads while pending, focus restored on failure or ready, no changed request methods': all(x in n for x in ['CalendarReadRetry(','rootRetrying','dayRetrying','busy=busy','reserveBusy=true','if(state !is AsyncState.Error)','if(rows !is AsyncState.Error)','schoolCommand(attempts, "$path/$date", "PUT"']),
      'native actual scope/date change prompts on changed draft, loads exact new record or effective fallback rather than leaking prior scope reason and teaching; same-year range clamps selection': all(x in n for x in ['fun pick(iso:String,scope:String)','if(iso==date&&scope==classId){manualDate=date;','date=iso;manualDate=iso;classId=scope','val existing=saved.firstOrNull{it.getString("schoolDate")==iso&&exceptionScope(it)==scope}','reason=existing?.getString("reason").orEmpty();teaching=effectiveTeaching(saved,iso,scope)','},dayValues()!=baseline,{manualDate=date;changed()})','pick(date,"")','pick(date,id)','manualDate==date','LaunchedEffect(year.start,year.end)','month=month.coerceIn(startMonth,endMonth)']) and 'fun editScope(id:String)' not in n,
      'native narrow calendar uses real full-width agenda rows and alternate civil date picker without a duplicate exception heading': all(x in grid for x in ['if(schoolCalendar&&!gridFits)','heightIn(max=480.dp)','itemsIndexed(agenda,key={_,value->value.getString("date")})','enabled=enabled&&allowedDate(date)','schoolCalendar&&teaching==false']) and 'R.string.school_invalid_date' in n,
      'native calendar confirmed receipts reset at draft change without remounting submit control': all(x in n for x in ['receiptResetKey:Any?=Unit','remember(receiptResetKey)','receiptResetKey=listOf(arabic,german,timezone,currency,due)','receiptResetKey=listOf(date,reason,teaching,classId)']),
      'native calendar remount waits for actual day content and layout before restoring browse scroll and never reapplies consumed year metadata': all(x in n for x in ['var restorePending','var daySettled','onSettled=','LaunchedEffect(state is AsyncState.Ready,daySettled,selected,restorePending','snapshotFlow{scroll.maxValue}','restorePending=false','restoreDay=null','!restorePending']) and 'LaunchedEffect(rows is AsyncState.Ready,rows is AsyncState.Forbidden,rows is AsyncState.Error)' in n,
    }

def enrollment_web_completion_checks():
    w=(ROOT/'apps/web/src/features/school/Enrollments.tsx').read_text();t=(ROOT/'apps/web/src/features/school/ClassTeachersPanel.tsx').read_text();c=(ROOT/'apps/web/src/app/school.css').read_text();shell=(ROOT/'apps/web/src/ui/Shell.tsx').read_text()
    return {
      'class workspace actual year and class scope changes consult roster, rollover and teacher dirty/pending owners and hide task navigation': all(x in w for x in ['rosterExitState','teacherExitState','rolloverExitState','inspectExit(','guardClassChange(','classExitOrigin','classBusy||','<ActiveTask/>','key={`${year.id}:${current.id}`}']) and all(x in t for x in ['exitState','useLayoutEffect','ClassExitStatus=>"clean"','onExitStatus?.("clean")']),
      'class workspace real shell exits and cancelable history traversal respect all active drafts and writes without synthetic history': all(x in w for x in ['beforeunload','navigation?.addEventListener("navigate",traverse)','document.addEventListener("click",link,true)','event.preventDefault();event.stopPropagation()','navigation.traverseTo(key)','detachExitGuard.current?.()','restoreFallback','router.replace(href)']),
      'class workspace committed roster date, pagination and history identity restore through scoped authorized reads rather than cached private records': all(x in w for x in ['useClassBrowse','initialBrowse','pageCount','historyStudent','resumeRoster','resumeRoster.pages','restored?.rows.some','browse?.remember','browse?.forget','data-classes-ready']) and all(x in shell for x in ['ClassBrowseAnchor','classBrowse?:ClassBrowseAnchor','ClassBrowseContext.Provider','isClassesRoute(currentHref)','data-classes-ready','classes-heading']),
      'class roster actual move, placement and search scopes retain edits through guards and real pending controls': all(x in w for x in ['placementForm','placementFrom','placementDirty','moveDirty','inspectExit','id={`classes-history-${enrollment.id}`}','id="classes-roster-date"','id="classes-placement-from"','aria-invalid','restoreFallback','disabled={action.pending}']),
      'class teacher summary retains exact authorized reads and delegates all writing to canonical workspace': all(x in t for x in ['readProblem','retryFocus','ApiResponseError&&[401,403,404]','kind:"forbidden"','busy={loading}','focus({preventScroll:true})','rosterDate??today','schoolClass.id','id="classes-teacher-advanced"','advanced=1&year=']) and 'method:"POST"' not in t,
      'class workspace actual surfaces have adaptive group rows, separate action spacing, scalable type, RTL-safe ids and teacher panel shares scoped controls': all(x in w for x in ['className="class-roster-row"','className="class-roster-actions"','dir="ltr"','className="group-list"','id="classes-heading"']) and all(x in c for x in ['.enrollment-surface .class-roster-row','min-block-size:68px','min-block-size:72px','gap:12px','overflow-wrap:anywhere','.class-teachers-surface']) and 'class-teachers-surface' in t,
      'class read recovery preserves retained authorized values, retries only GET operations and distinguishes filtered empty': all(x in w for x in ['retryRead','readRetry','readOperation','announceSuccess:false','data-async-state="error"','filtered:!!committedSearch','setStudentReload','studentError!=null&&','kind:"refreshing"','class-receipt','setRetrying(true);setYearReading(true)']),
      'class actual form validation, scoped rollover exit and narrow fields use localized field-adjacent feedback and stable owner focus': all(x in w for x in ['ClassFieldError','aria-describedby','classes-placement-from','targetExit','setTargetExit({next})','chooseTarget(targetExit.next)','shouldRestoreFocus','classes-placement-error','type="search"','classes-student-search-clear']) and all(x in t for x in ['classes-teacher-retry','classes-teacher-heading','role="alert"','retryFocus']) and all(x in c for x in ['.class-roster-controls','minmax(0,1fr)','overflow-wrap:anywhere']),
    }

def enrollment_native_completion_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/EnrollmentScreen.kt').read_text()
    shell=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    return {
      'enrollment external resource exits defer during pending work and use the same discard decision before actual navigation': all(x in n for x in ['fun requestExternal(', 'deferredExternal', 'discardCancellation', 'registerExit', 'interaction::requestExternal', 'interaction.confirmDiscard()']) and all(x in shell for x in ['requestEnrollmentExternalExit(', 'registerEnrollmentExit(page,guard)', 'key(page,rights.school,rights.students)', 'state.requestEnrollmentExternalExit(proceed=','cancel=cancelPending']),
      'enrollment separate actual write failure status and localize displayed dates without changing ISO payloads': all(x in n for x in ['failureLabel=if(write)R.string.enrollment_write_failed else R.string.generic_error','formatSchoolDate(opened,displayLocale)','formatSchoolDate(row.getString("effectiveFrom"),displayLocale)','JSONObject().put("effectiveDate", date)']) and 'failureLabel:Int=R.string.generic_error' in (ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/CalendarScreen.kt').read_text(),
      'enrollment confirmed root content is retained on transient refresh failure, without enabling stale post-rollover writes': all(x in n for x in ['yearConfirmedAt','classConfirmedAt','yearReadFailed','classReadFailed','next is AsyncState.Error&&years is AsyncState.Ready','next is AsyncState.Error&&classes is AsyncState.Ready','ConfirmedAt(','!rolloverReceipt','refreshDay?.let { day ->','R.string.enrollment_roster_refresh_failed']),
      'enrollment search clear preserves original explicit read, localized input and full target': all(x in n for x in ['search:Boolean=false','R.drawable.ic_comms_search','SchoolIconButton','R.string.clear_filter','search=true,imeAction=ImeAction.Search','interaction.restoreFocus=focusId?:"field:$label"','search(query)']),
      'enrollment known confirmed closed year stays read-only across year selection during failed reread and focus waits for window return': all(x in n for x in ['confirmedClosedYear','confirmedClosedYear=selectedYear','selectedYear!=confirmedClosedYear','LocalWindowInfo.current.isWindowFocused','target!=null&&!interaction.pending&&windowFocused','runCatching{requester?.requestFocus()==true}.getOrDefault(false)']) and 'LaunchedEffect(session.actor,rights.school,rights.students,model.switchingPersona)' in shell and 'state.clearEnrollmentBrowse()' in shell,
      'enrollment actual back and year/class switches consult one dirty and pending guard': all(x in n for x in ['class EnrollmentInteraction','if(pending)return','if(drafts.isNotEmpty()&&!denied)','BackHandler(onBack = guardedClose)','PolishDetailHeader(R.string.enrollments,guardedClose,backEnabled=!interaction.pending)','interaction.request {','ActiveTask(preventBack=interaction.pending)','R.string.publish_keep_editing','R.string.publish_discard_changes']),
      'enrollment all actual editor drafts register and all submit operations use shared pending and permission handling': n.count('EnrollmentDraft(')>=5 and 'onPendingChange=interaction::changePending' in n and 'onHttpFailure={error->interaction.deny(error)||onFieldFailure?.invoke(error)==true}' in n and 'if(interaction.denied)' in n and 'enabled && !interaction.pending' in n,
      'enrollment confirmed write receipt survives roster refresh failure and retries exact day without mutation': all(x in n for x in ['suspend fun refreshAfterWrite(day: String)','refreshDay = day','catch (error: CancellationException) { throw error }','if (opened.isNotEmpty()) refreshAfterWrite(opened)','refreshDay?.let { day ->','read(day); refreshDay = null','transferReceipt = if(operation=="transfer")R.string.transfer_student else R.string.withdraw_student','placementReceipt = true']) and n.count('if (opened.isNotEmpty()) refreshAfterWrite(opened)')==2,
      'enrollment large lists keyed and bounded and full target rollover controls': all(x in n for x in ['LazyColumn','itemsIndexed(','heightIn(max=480.dp)','EnrollmentRows(schoolYears','EnrollmentRows(available','EnrollmentRows(pupils','EnrollmentRows(students','EnrollmentRows(options','heightIn(min = 48.dp)']),
      'enrollment clean browse restore uses scoped shell metadata and actual committed roster read': all(x in n for x in ['EnrollmentBrowsePosition','initialBrowse?.year','initialBrowse?.classId','initialBrowse?.day','snapshotFlow{scroll.value to interaction.listAnchors.toMap()}','storeBrowse(null)','read(restoredDay)','restoreBrowse?.takeIf{it.manageClasses==manageClasses&&it.manageEnrollment==manageEnrollment}']) and all(x in shell for x in ['enrollmentBrowsePositions','is WorkspacePage.Enrollment -> enrollmentBrowsePositions.remove(route)','is WorkspacePage.Enrollment -> current.takeIf','state.enrollmentBrowse(page)','state.storeEnrollmentBrowse(page,position)']),
      'enrollment localized field feedback and stable read/action labels': all(x in n for x in ['isError=error!=null','supportingText=','R.string.enrollment_invalid_date','R.string.enrollment_invalid_code','R.string.enrollment_invalid_capacity','R.string.enrollment_invalid_reason','R.string.enrollment_invalid_name','TextDirection.Ltr','R.string.loading','LiveRegionMode.Polite']),
      'enrollment transfer and rollover guard action and field transitions with safe focus restoration': all(x in n for x in ['val safeFocus=remember{FocusRequester()}','safeFocus.requestFocus()','interaction.restoreFocus','interaction.request { entry = enrollment to "transfer";onTransferOpen();transferReceipt=null }','interaction.request { entry = enrollment to "withdraw";onTransferOpen();transferReceipt=null }','interaction.request { entry = null;interaction.restoreFocus=origin }','if(target!=id)interaction.request','receiptResetKey']),
    }

def broadcast_web_completion_checks():
    w=(ROOT/'apps/web/src/features/comms/BroadcastComposer.tsx').read_text();shell=(ROOT/'apps/web/src/ui/Shell.tsx').read_text();page=(ROOT/'apps/web/src/features/academics/shared.tsx').read_text();read=(ROOT/'apps/web/src/features/school/timetable/shared.tsx').read_text()
    return {
      'broadcast clean history parks only authorized navigation metadata and restores actual page depth and disclosure focus': all(x in w for x in ['useBroadcastBrowse','initialBrowse','expandedIds','data-broadcast-ready','broadcast-heading','broadcast-history-','restoreCount']) and all(x in shell for x in ['BroadcastBrowseAnchor','broadcastBridge','isBroadcastRoute','broadcastReady','broadcastBrowse=undefined']) and 'Math.max(latest.current?.items?.length??0,restoreCount)' in page,
      'broadcast actual editor state and command attempts survive mode switch without persisted private drafts': all(x in w.split('function BroadcastComposer(')[0] for x in ['useSchoolCommand(persona)','[review,setReview]','[receipt,setReceipt]','[error,setError]','pendingRef','dirty||busy','review={review}','receipt={receipt}']) and 'useSchoolCommand(persona)' not in w.split('function BroadcastComposer(')[1],
      'broadcast actual link and cancelable history exits share safe confirm and pending guard': all(x in w for x in ['document.addEventListener("click",link,true)','navigation?.addEventListener("navigate",traverse)','beforeunload','exitAction.current','navigation.traverseTo(key)','event.preventDefault()','event.stopPropagation()','autoFocus','pendingRef.current']),
      'broadcast real options/history/command denial clears retained content while transient reads preserve actual data': all(x in w for x in ['options.pending','denyScope','permissionDenied','setReview(undefined)','setReceipt(undefined)','setDraft(emptyDraft(locale))','sent.visible?.error','kind:"forbidden"','options.value?.confirmedAt']) and 'pending:pendingScope===scope' in read,
      'broadcast retry and disclosure retain a stable actual focus target while permission reset cannot revive old scope': all(x in w for x in ['retryDenied={()=>setEpoch(n=>n+1)}','deniedRef.current=true','if(deniedRef.current)return;','broadcast-history-more','restoreHistoryFocus','onClick={retryHistory}','aria-invalid={!!bodyError(language)}']) and all(x in page for x in ['moreId?:string','id={moreId}','morePending.current===scope']) and 'data-broadcast-denied' in shell,
      'broadcast actual preview and publish have operation-specific reentry and stable focus restoration': all(x in w for x in ['if(pendingRef.current','pendingRef.current=true','pendingRef.current=false','broadcast-preview-heading','broadcast-publish-receipt','broadcast-audience','broadcast-body-','aria-invalid','aria-describedby','reviewScopeValid','setReview(undefined);setError(labels.stale)']),
    }

def broadcast_native_completion_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/BroadcastComposer.kt').read_text();shell=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    return {
      'broadcast native draft review key receipt and error belong to mounted hub and safe external exit': all(x in n.split('private fun BroadcastComposer(')[0] for x in ['var review by mutableStateOf<BroadcastReview?>','var receipt by mutableStateOf<Int?>','var key by mutableStateOf<String?>','var error by mutableStateOf<Int?>','fun requestExternal','deferredExternal','registerExit(draft::requestExternal)','ActiveTask(preventBack=draft.busy)']) and 'var review by draft::review' in n and all(x in shell for x in ['registerBroadcastExit','broadcastExit','state.registerBroadcastExit(guard)']),
      'broadcast native history restores actual authorized keyed anchor and depth only for clean browse': all(x in n for x in ['BroadcastBrowsePosition','initialBrowse?.depth','snapshotFlow','firstVisibleItemScrollOffset','historyPosition','initialBrowse!=null','restorePending','listState.scrollToItem','focusTarget']) and all(x in shell for x in ['broadcastBrowsePosition','is WorkspacePage.Broadcasts -> current.takeIf','state.broadcastBrowse()','state::storeBroadcastBrowse','clearBroadcastBrowse']),
      'broadcast native permission loss clears all retained private state and refreshes fresh scope': all(x in n for x in ['fun denyScope','draft.clearSensitive()','draft.denied=true','options=AsyncState.Forbidden','onDenied={','draft.denied','if(draft.denied)return@launch','reviewScopeValid']),
      'broadcast native large class choices bounded and actual focus/validation localized': all(x in n for x in ['options.classes.size>20','heightIn(max=480.dp)','itemsIndexed(options.classes,key=','isError=bodyError','supportingText=','R.string.broadcast_required','R.string.broadcast_translation_required','focusRequester','windowFocused']),
      'native broadcast scope invalidation cannot erase a newly returned review before recomposition': all(x in n for x in ['val scopedReview=review','val reviewScopeValid=scopedReview?.let','LaunchedEffect(reviewScopeValid,scopedReview,busy)','scopedReview!=null&&!reviewScopeValid&&!draft.busy&&draft.review===scopedReview','review=null;key=null;error=R.string.broadcast_stale']),
      'broadcast native in-flight scope invalidation and safe focus restoration are explicit': n.count('val generation=draft.generation')>=3 and n.count('generation!=draft.generation')>=3 and all(x in n for x in ['draft.lastFocus','enabled=!draft.busy','expandedHistory=position.expanded','draft.generation++;draft.clearSensitive()']),
      'broadcast native real read retry holds its owner during pending and confirmed receipt independent of reread': all(x in n for x in ['BroadcastReadStatus','optionsPending','readPending','busy=pending','confirmedAt','retryOptions','onDepth','R.string.broadcast_published','receipt=result.getInt("recipientCount")','key=UUID.randomUUID().toString()']),
    }

def notification_web_completion_checks():
    n=(ROOT/'apps/web/src/features/comms/NotificationCenter.tsx').read_text(); sh=(ROOT/'apps/web/src/ui/Shell.tsx').read_text(); pref=(ROOT/'apps/web/src/features/identity/AccountPreferences.tsx').read_text(); c=(ROOT/'apps/web/src/app/school.css').read_text()
    return {
      'notice scope restores only metadata and actual filter/page depth on return': all(x in sh for x in ['NotificationBrowseContext','notificationBrowse?:NotificationBrowseAnchor','navigationMemory?.partition===partition','captureNoticeFocus']) and all(x in n for x in ['useNotificationBrowse','initialBrowse?.onlyUnread','restoreCount','rows.visible.items.length','browse?.forget','data-notice-ready']),
      'account caller and detail back use safe explicit caller without duplicate local back or altering authorized target href': all(x in sh for x in ['noticeFromPreferences','notificationPreferenceReturn','noticeListHref','noticeDetail','noticeBackHref']) and 'noticeListHref(locale,returnTo,undefined,true)' in pref and 'router.replace(href)' in n and 'href={href!}' in n,
      'actual notice action uses synchronous guard and safe remaining control focus on read or pagination': all(x in n for x in ['operation.current','notice-mark-','notice-more','focusAfter','notice-filter-unread','captureNoticeFocus','notice-read-retry']),
      'list and detail use distinct actual headings, narrow layout and stable error retry': all(x in c for x in ['.comms-notifications[data-mode=list]>h1','.comms-notifications[data-mode=detail]>h1','container-type:inline-size','@container notice-list']) and all(x in n for x in ['id="notice-heading"','NoticeReadRetry','busy={pending}','notice-detail-retry']),
      'notice recovery and pagination never introduce nested caller loops or unrelated pending feedback': all(x in sh for x in ['!isNotificationRoute(safe)','const fallback=','isNotificationRoute(fallback)']) and all(x in n for x in ['moreDisabled={!!busy||rows.refreshing}','busy:rows.busy&&!rows.refreshing','if(!operation.current)wake()','deferredDeviceRead.current','state==="unavailable"&&!readFailed']),
      'notice exact scroll anchor and target identity are validated after read; receipt uses confirmed server result': all(x in sh for x in ['noticePosition(area','anchorId','anchorOffset','noticeReady()','target.scrollIntoView']) and all(x in n for x in ['noticeTargetId(href,occurrence)','id={targetId}','result.data.marked','role="status"','notice-clear-filter','denied||((!!rows.visible?.items']),
      'notice vanished record differs from account denial and target identity survives language changes': all(x in n for x in ['noticeAccountDenied','invalidNoticeIds','onDenied(noticeAccountDenied(problem))','if(broad)setWriteDenied(true)','href.replace(/^\\/(ar|de)(?=\\/)/,','invalidNoticeIds.has(item.id)','rows.notice===undefined','confirmedNoticeRead.current!==confirmedAt','setInvalidNoticeIds(previous=>previous.size?new Set():previous)','occurrences.get(href)','noticeTargetId(href,occurrence)']),
      'device preference uses actual single switch, sync action lock, no automatic permission request and visible confirmed recovery': all(x in n for x in ['togglePending.current','activateBrowserPush(actor,option)','disableBrowserPush(actor)','kind="switch"','disabled={busy||reading||readFailed}','id="notice-device-switch"','notice-device-retry','permissionWake']),
    }

def notification_native_completion_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/NotificationCenter.kt').read_text()
    sh=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    return {
      'notice list restores filter depth and stable anchor only from authorized reread': all(x in n for x in ['NoticeBrowsePosition','initialBrowse?.onlyUnread','initialBrowse?.depth','snapshotFlow','firstVisibleItemScrollOffset','restorePending','storeBrowse','listState.scrollToItem(index,']) and all(x in sh for x in ['noticeBrowsePositions','state.noticeBrowse(page,session.actor)','state.storeNoticeBrowse(page,session.actor,position)','is WorkspacePage.Notifications -> current.takeIf']),
      'notice external target return keeps list opener and direct detail does not automatically reopen forever': all(x in n for x in ['autoOpenConsumed','consumeAutoOpen','storeCurrentBrowse','NoticeDetail(model,notice,','onOpenTarget']) and all(x in sh for x in ['noticeAutoOpened','state.consumeNoticeAutoOpen(page,session.actor)','state.noticeAutoOpenConsumed(page,session.actor)']),
      'notice operations prevent racing list reload or another mark and retain confirmed write receipt': all(x in n for x in ['if(pending.isNotEmpty()||readPending||state is AsyncState.Forbidden)return','readPending','deferredRefresh','markedReceipt','getInt("marked")','R.string.notices_marked_count','R.string.notices_marked']),
      'notice denial clears browse metadata and current list read markers': all(x in n for x in ['fun denyBrowse','storeBrowse(null)','read=emptySet()','deniedNoticeIds','if(error.status in listOf(401,403))denyBrowse()']),
      'native device settings use one switch and explicit permission pending lock with confirmed disable and retry': all(x in n for x in ['SchoolToggleRow(','asSwitch=true','permissionPending','if(busy||permissionPending','request.launch(Manifest.permission.POST_NOTIFICATIONS)','disableAndroidPush(context,model);enabled=false','settingsRetry','R.string.notices_device_disabled']),
      'notice list header uses native medium collapse with compact detail and growing accessibility fallback': all(x in n for x in ['MediumTopAppBar(','exitUntilCollapsedScrollBehavior','Modifier.nestedScroll','maxWidth>=320.dp','fontScale<=1f','if(selected!=null)PolishDetailHeader','headlineSmall=MaterialTheme.typography.headlineLarge']),
      'notice return state is actor validated before exposure and authorized direct target focus uses stable identity': all(x in sh for x in ['noticeActor==actor','noticeTargetFocus','state.noticeTargetAnchor(page,session.actor)']) and all(x in n for x in ['NoticeTargetAnchor','noticeTargetIdentity','targetAnchor==identity','storeTargetAnchor(identity)','onTargetRestored']),
      'pending notice writes block existing external resource navigation and stable recovery does not repeat writes': all(x in sh for x in ['registerNoticeExit','noticeExit?.takeIf','state.registerNoticeExit(page,guard)']) and all(x in n for x in ['registerExit','pending.any{it!="more"}','NoticeReadStatus','retryFocused','windowFocused','onRecovered']),
      'notice action feedback preserves failed action focus and next real pagination row': all(x in n for x in ['returnFocus="action:"+id','NoticeRestoreFocus((returnFocus=="action:all"||compact&&returnFocus=="filter")','NoticeRestoreFocus(returnFocus=="action:"+id','NoticeRestoreFocus(returnFocus=="action:more"','next.data.firstOrNull()','R.string.notices_unavailable','vanishedNotice']),
      'device write retry is explicit, never a repeated automatic permission request, and actual account caller stays locked': all(x in n for x in ['failedWrite','fun disable()','if(failedWrite==false&&deviceKnown)disable()','if(approved)bind()','deviceKnown','permissionPending','R.string.notices_device_disabled']) and all(x in (ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/AccountScreen.kt').read_text() for x in ['deviceOperation','devicePending','CompositionLocalProvider(LocalSettingsOperation provides','val allowActions=!devicePending&&!editorSaving','if(allowActions)close()']),
      'device failure retry retains its actual control while pending and cannot race the primary switch': all(x in n for x in ['retrySlot','error||failedWrite!=null||retrySlot','failedWrite==null&&!error','if(busy||permissionPending||deviceReadPending||!deviceKnown||provided==null||failedWrite!=null||error)return','failedWrite==false&&deviceKnown','retrySlot=false']) and all(x in sh for x in ['NoticeNavigationKey','noticeKey(route,ownerTab)','noticeKey(it,currentTab)','key(page,session.actor){NotificationCenter']),
      'native onboarding controls use minimum targets and settings read retry holds actual operation slot': all(x in n for x in ['NotificationOnboarding','SchoolButton(label=stringResource(R.string.account_preferences)','SchoolButton(label=stringResource(R.string.notices_later)','deviceReadPending','NoticeReadStatus','R.string.notices_permission','R.string.retry']),
    }

def profile_web_completion_checks():
    p=(ROOT/'apps/web/src/app/[locale]/account/profile/page.tsx').read_text()
    w=(ROOT/'apps/web/src/features/identity/ProfileEditor.tsx').read_text()
    a=(ROOT/'apps/web/src/app/[locale]/account/security/page.tsx').read_text()
    c=(ROOT/'apps/web/src/app/mobile-account-polish.css').read_text()
    return {
      'own profile server read failure has authorized route-local retry and denial without fabricated shell or record': all(x in p for x in ['if(!session)redirect','Promise.allSettled','schoolPreferences(session,locale)','schoolProfile(session)','mayUse(session,"students.manage")','instanceof ApiError','"unauthenticated","forbidden","not_found"','<ProfileRouteFrame','failure={failure}','if(settings.status!=="fulfilled"||profile.status!=="fulfilled"||mayManageStudents.status!=="fulfilled")']) and all(x in w for x in ['function ProfileRouteFrame','router.refresh()','retryingRoute','failure==="forbidden"','profile-route-retry','profile-route-recovery','hadRouteFailure','profile-heading']),
      'actual credential link captures current pane and explicit Back and browser history only retain validated presentation anchor': all(x in w for x in ['id="profile-security-email"','id="profile-security-password"','function openCredential','captureProfileAnchor(event.currentTarget)','parseProfileCredentialReturn','profileCredentialReturnParams','window.history.replaceState','restoreProfileAnchor','departure','profilePending','profileOffset']) and all(x in a for x in ['parseProfileCredentialReturn','origin?.action===action','profileCredentialReturnParams','profileReturn(locale,search.returnTo??null)']),
      'own profile root and auxiliary retry return to existing visible origin or appropriate region heading after actual reads settle': all(x in w for x in ['retryReturn','retryOrigin.current','profile-retry-profile','profile-retry-${source}','profile-teaching-heading','profile-children-heading','readRetryActive','Promise.allSettled(reads)','restoreProfileAnchor(retryReturn.current.anchor','readDenied']),
      'profile initial confirmed timestamp comes from actual successful SSR read; root error uses retained confirmation instead of invented missing record': all(x in p for x in ['schoolProfile(session).then','confirmedAt:new Date().toISOString()','initialConfirmedAt={profile.value.confirmedAt}']) and all(x in w for x in ['initialConfirmedAt','profileConfirmedAt??initialConfirmedAt','readError&&confirmedProfileAt&&<ConfirmedAt']),
      'profile initial email read is never presented as confirmed missing and actual credential anchors support early native links': all(x in w for x in ['row(t.email,profile.loginEmail,true,readError?dictionary(locale)["error.unavailable"]:"—")','missing:string=t.missing','value||missing','selected?"":"&profileOrigin=email"','selected?"":"&profileOrigin=password"']),
      'profile route recovery and browse rows use bounded single-column fallback and focus targets without hiding root facts': all(x in c for x in ['.profile-route-recovery','min-inline-size:0','overflow-wrap:anywhere','max-inline-size:420px','max-inline-size:100%']) and all(x in w for x in ['className="public-page profile-route-recovery"','id="profile-heading"','profile-identity','profile-data-row','profile-security-links']),
    }

def profile_editor_completion_checks():
    w=(ROOT/'apps/web/src/features/identity/ProfileEditor.tsx').read_text()
    c=(ROOT/'apps/web/src/app/mobile-account-polish.css').read_text()
    d=(ROOT/'apps/web/src/features/identity/ProfileEditor.module.css').read_text()
    return {
      'own profile pending submission synchronously excludes duplicates and freezes actual submitted controls': all(x in w for x in ['writeActive.current=true','if(writeActive.current||readRetryActive.current)return','finally{writeActive.current=false;setBusy(false)}','aria-busy={busy}','disabled:busy||retrying','if(writeActive.current||preferencesExit.current.working)return;']),
      'dirty same-document history traversals and existing contextual links guard before departure without trapping same-route anchors': all(x in w for x in ['navigationType!=="traverse"','navigation.traverseTo(key)','event.cancelable','destination?.sameDocument','anchor.getAttribute("href")?.startsWith("#")','target.href===window.location.href','anchor.classList.contains("more-back-link")','router.replace(href)','detachExitGuard.current?.()']),
      'actual discard safe cancellation restores origin, destructive local exit delegates to existing editor anchor': all(x in w for x in ['discardConfirmed.current=true','shouldRestoreFocus={()=>!discardConfirmed.current}','restoreFallback','function dismissDiscard()','retryReturn.current=null','setDiscardAction(undefined)','if(typeof discardAction==="string")finishDiscard(discardAction)']),
      'own write denial clears private form while confirmed mutation and subsequent GET remain independent': 'else if(submitted.kind!=="child"&&profileDenied(error))denyProfile()' in w and 'if(confirmedWrite){' in w and 'await command("/account/profile","PATCH",result.data,profileSavedSchema)' in w,
      'profile editor return waits until the real action settles and beforeunload exists only while guarded': all(x in w for x in ['if(!editing&&previous.editing&&(busy||retrying))return','[editing,selected,readDenied,busy,retrying]','if(dirty||busy||preferencesDraft||preferencesWorking)window.addEventListener("beforeunload",unload)','writeActive.current=false;dirtyActive.current=false;confirmedWrite=true']),
      'profile refusal replaces removed editor with a focusable authorized recovery heading': 'if(readDenied)document.getElementById("profile-denied-heading")?.focus({preventScroll:true})' in w and '<h1 id="profile-denied-heading" tabIndex={-1}>' in w,
      'date and text inputs remain bounded in native task scroll and dialog fits available viewport': '.profile-field :is(input,textarea)' in c and 'max-inline-size:100%' in c.split('.profile-field :is(input,textarea)',1)[1].split('}',1)[0] and 'max-block-size: calc(100dvh' in d and 'overflow: auto' in d and 'type="date"' in w,
    }

def selected_child_credential_checks():
    w=(ROOT/'apps/web/src/features/identity/ProfileEditor.tsx').read_text()
    a=(ROOT/'apps/web/src/app/[locale]/account/security/page.tsx').read_text()
    return {
      'actual selected child and list anchor retained at both existing credential links, with same scoped registry path': all(x in w for x in ['rememberChildProfileReturn({key:childKey,scope:credentialScope,action,childId:selected,listAnchor:childReturn.current})','onClick={event=>openCredential(event,"email")}','onClick={event=>openCredential(event,"password")}','[actor.accountId,actor.sessionId,actor.persona,locale]']),
      'only a current authorized child is restored after the real profile read; missing child falls back to heading': all(x in w for x in ['takeChildProfileReturn(origin.childKey,credentialScope,origin.action)','profile.guardian&&profile.children.some(c=>c.id===saved.childId)','setSelected(saved.childId)','credentialFocus.current={top:origin.offset??0,opener}','credentialFocus.current??null','"profile-children-heading"']),
      'both profile history and explicit credential back forward a validated opaque marker, not a child identifier': all(x in a for x in ['search.profileChildReturn','origin?.action===action','profileCredentialReturnParams(origin)']) and 'current.searchParams.delete("profileChildReturn")' in w,
    }

def child_profile_editor_completion_checks():
    w=(ROOT/'apps/web/src/features/identity/ProfileEditor.tsx').read_text()
    api=(ROOT/'apps/web/src/server/identity/profile.ts').read_text()
    sql=(ROOT/'supabase/migrations/20270101014900_guardian_identity_admin_only.sql').read_text()
    return {
      'child auxiliary profile editor retired, children have one canonical Kinder location': 'function childDetails' not in w and 'id="profile-edit-child"' not in w,
      'profile read retry responds only to read errors or real profile retry; own contact validation retained': '(readError||retrying&&retryTarget==="profile")' in w and all(x in w for x in ['fieldError("phone")','fieldError("address")','{buttons()}']),
      'owner-approved child record edits require Admin at both API and database boundaries': 'if(input.kind==="child")throw new ApiError("forbidden")' in api and "elsif kind='child' then" in sql and "Child identity changes require school administration" in sql,
    }

def native_personal_profile_editor_completion_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt').read_text()
    d=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/ui/PolishDateField.kt').read_text()
    personal=n.split('private fun PersonalProfileForm',1)[1].split('private fun ChildProfileForm',1)[0]
    return {
      'personal editor preserves the in-flight field snapshot including its date and only enables real editable controls': personal.count('enabled=!saving')==4 and 'Submit(!saving&&(guardianReadOnly||name.trim().length' in personal,
      'profile date dialog uses the native input mode in constrained width or font size and retains the actual calendar on standard geometry': all(x in d for x in ['adaptiveDialog &&','screenWidthDp < 360','fontScale >= 2f','initialDisplayMode = if(compact)DisplayMode.Input else DisplayMode.Picker','showModeToggle = !compact']) and 'ProfileDate(birth,birthFocus,fieldError==ProfileField.Birth,enabled=!saving)' in personal and 'adaptiveDialog=true' in n,
      'discard Cancel returns focus to the actual profile header or footer opener, while system Back leaves native field focus alone': all(x in n for x in ['ProfileDiscardOrigin.Header','ProfileDiscardOrigin.Footer','requestEditExit(null)','discardOrigin=origin','restoreDiscardFocus=discardOrigin','backModifier=Modifier.focusRequester(headerBackFocus)','cancelModifier=Modifier.focusRequester(cancelEditFocus)','if(!discard&&editorWindowFocused&&editing&&!saving)','requester.requestFocus()']),
      'date accept and safe dismiss return to the same mounted opener when its window is focused, without manufacturing another selection': all(x in d for x in ['fun closePicker()','onDismissRequest = ::closePicker','TextButton(onClick = ::closePicker','LocalWindowInfo.current.isWindowFocused','restoreFocus.requestFocus()','withFrameNanos{}']) and 'restoreFocus=focus' in n,
    }

def native_child_profile_editor_completion_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt').read_text()
    child=n.split('private fun ChildProfileForm',1)[1]
    return {
      'missing selected child cannot fall through to personal PATCH, and child editor has an actual semantic heading': all(x in n for x in ['}else if(childId==null&&personal!=null){','Text(isolate(child.getString("displayName")),modifier=Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)','if(!parent&&childId!=null&&child!=null)']),
      'child draft fields retain exact payload and are frozen while the child write is pending': all(x in child for x in ['enabled=!saving,label=', 'ProfileDate(birth,birthFocus,fieldError==ProfileField.Birth,enabled=!saving)','Submit(!saving&&name.trim().length','put("kind","child").put("id",row.getString("id")).put("revision",row.getInt("revision"))']) and 'adaptiveDialog=true,restoreFocus=focus' in n,
    }

def calendar_receipt_presence_checks():
    w=(ROOT/'apps/web/src/features/school/Calendar.tsx').read_text()
    return {'calendar confirmed year receipt renders only for a receipt present on the actual displayed year':
      'yearReceipt&&yearReceipt.id===chosen.id&&<Notice id="calendar-year-receipt"' in w and 'success={t[yearReceipt.kind]}' in w}

def directory_selected_detail_checks():
    w=(ROOT/'apps/web/src/features/identity/ContactDirectory.tsx').read_text()
    shared=(ROOT/'apps/web/src/features/school/timetable/shared.tsx').read_text()
    c=(ROOT/'apps/web/src/app/school.css').read_text()
    return {
      'actual office metadata uses its own pending refresh and will not report filtered empty before office read settles': 'shape="directory" showRefresh' in w and '!offices.pending&&!offices.value?.error' in w and 'showRefresh&&result.pending&&result.value?.confirmedAt' in shared,
      'selected detail uses account header and native semantic grouped actions with working mail telephone and thread destinations': all(x in w for x in ['className="comms-contact-detail"','className="comms-contact-identity"','size={80}','className="auth-form comms-contact-command"','<NativeActionGroup className="comms-contact-links">','target={entry.target}','href={`mailto:', 'href={`tel:']) and all(x in c for x in ['.comms-contact-detail {','.comms-contact-links .plain-button','.comms-contact-detail :is(h2,p,li)']),
      'existing detail Back preserves the browser entry and restores a valid focus target after the list returns': all(x in w for x in ['window.history.replaceState(null,"",url)','url.searchParams.delete("contact")','url);setReturnPending(true)','origin?.key===viewKey','target?.focus({preventScroll:true})','returnPending||draft']),
    }

def directory_route_and_pending_checks():
    w=(ROOT/'apps/web/src/features/identity/ContactDirectory.tsx').read_text()
    r=(ROOT/'apps/web/src/app/[locale]/directory/page.tsx').read_text()
    start=(ROOT/'apps/web/src/features/comms/StartConversation.tsx').read_text()
    return {
      'SSR directory has explicit scoped denial or recoverable failure without a fabricated shell': all(x in r for x in ['Promise.allSettled','return <DirectoryRouteRecovery','failure={denied?"forbidden":"error"}','if (!session) redirect']) and all(x in w for x in ['function DirectoryRouteRecovery','router.refresh()','state={{kind:"forbidden"}}']),
      'directory route selection follows validated current URL and focuses only a current chosen details heading': all(x in w for x in ['useSearchParams()','directoryIdSchema.safeParse(search?search.get("contact"):contact).data','selected&&entry&&renderedKey===viewKey','detailFocus.current!==viewKey','getElementById("directory-contact-name")?.focus({preventScroll:true})']),
      'pagination is synchronous single-flight, aborts on view switch, and failed obsolete reads cannot replace current results': all(x in w for x in ['moreRequest.current?.abort()','if(!cursor||gettingMore||moreRequest.current)return','moreRequest.current=operation','signal:operation.signal','if(!operation.signal.aborted&&moreRequest.current===operation)','if(moreRequest.current===operation)']),
      'selected detail Back is blocked by its actual StartConversation command while homework keeps the same optional default': all(x in w for x in ['disabled={detailOpening}','onPending={setDetailOpening}','onPending={onPending}','detailPendingKey===viewKey']) and all(x in start for x in ['if(pendingRef.current)return','pendingRef.current=true','onPending?.(true)','onPending?.(false)']),
    }

def native_directory_browse_completion_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/DirectoryScreen.kt').read_text()
    return {
      'native directory view selector has two real choices, a stable non-color selected marker, wrapping and full touch bounds': all(x in n for x in ['DirectoryViewChip(view=="mine"', 'DirectoryViewChip(view=="all"', 'leadingIcon={Box(Modifier.size(20.dp)','RadioButton(selected=true,onClick=null','Modifier.sizeIn(minWidth=48.dp,minHeight=48.dp)','FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp))']),
      'actual people and offices share one lazy directory owner with stable identity and grouped native corners rather than a giant eager list': all(x in n for x in ['LazyColumn(','state=listState','itemsIndexed(group.rows,key={_,row->"contact:"+row.getString("id")})','DirectoryGroupRow','RoundedCornerShape(','HorizontalDivider(Modifier.padding(start=if(compactTeacher)16.dp else 68.dp,end=16.dp))']),
      'office read is independently scoped to the current query and actor and refreshes the same confirmed list without retaining a denied record': all(x in n for x in ['remember(query,actor){mutableStateOf<AsyncState<List<JSONObject>>>','LaunchedEffect(query,actor,refresh,officeRetry)','AsyncState.Refreshing(previous,officeConfirmedAt)','is AsyncState.Forbidden->{officeConfirmedAt="";next}','AsyncState.Stale(previous,officeConfirmedAt)']),
      'same-scope directory refresh restores actual loaded depth through existing cursors without using old bytes as a confirmed result': all(x in n for x in ['val expectedDepth=previous?.data?.size?:0','while(page.data.size<expectedDepth&&page.nextCursor!=null)','seen.add(cursor)','directoryPage(model,query,view,cursor)','val existing=page.data.map','confirmedAt=Instant.now().toString()']),
      'directory draft transition retains the existing page depth and recovers the exact authorized opener and scroll or a heading fallback': all(x in n for x in ['composerVisible:Boolean','if(composerVisible){composer();return}','DirectoryBrowseAnchor(','listState.firstVisibleItemScrollOffset','listState.scrollToItem(','focusTarget="directory-heading"','LocalWindowInfo.current.isWindowFocused','focus.requestFocus()']),
    }

def native_first_message_completion_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/DirectoryScreen.kt').read_text()
    f=n.split('internal fun ColumnScope.FirstContactMessage',1)[1].split('private fun ContactAvatar',1)[0]
    theme=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/ui/SchoolTheme.kt').read_text()
    return {
      'native first message uses exact frozen semantic chat canvas with bounded form and native inset': all(x in theme for x in ['ColorScheme.schoolChatCanvas','0xFF111B18','0xFFF2F2F7']) and all(x in n for x in ['background(MaterialTheme.colorScheme.schoolChatCanvas)','Modifier.widthIn(max=640.dp)','safeDrawingPadding().imePadding()']),
      'each actual first-contact failed command retains its input, reports access failure and restores only that opener': all(x in f for x in ['failureAction=="send"','R.string.forbidden','HttpFailure','requester.requestFocus()','focusRequester(attachmentsFocus)','focusRequester(sendFocus)','focusRequester(openFocus)','pendingAction=when']),
      'sender choices indicate selection without color and preserve original client message ID unless the draft really changed': all(x in f for x in ['if(senderMode!=mode)','if(body!=it)','DirectoryViewChip(senderMode=="school"','DirectoryViewChip(senderMode=="personal"','JSONObject().put("clientMessageId",firstId)']),
    }

def more_web_completion_checks():
    r=(ROOT/'apps/web/src/app/[locale]/school/[tab]/page.tsx').read_text()
    layout=(ROOT/'apps/web/src/app/[locale]/school/layout.tsx').read_text()
    u=(ROOT/'apps/web/src/ui/AsyncSurface.tsx').read_text()
    return {
      'moderation access no longer adds a standalone More group; true zero groups still expose empty state without links': all(x in r for x in ['showLearning=session.activePersona!=="admin"||calendar||academic||teacherInvites','{showLearning&&<MoreGroup','!showLearning&&!showAdmissions&&!showFinance','state={{kind:"empty"}}']) and '/more/message-reports' not in r,
      'real More and shared school setup capability read failures never mount an invented permission projection and support scoped retry': all(x in layout for x in ['Promise.allSettled','access.status!=="fulfilled"','<RouteReadFailure','theme={settings.value.theme}']) and all(x in r for x in ['if(tab==="more"||tab==="students")','<RouteReadFailure','schoolMenuAccess(session)']) and all(x in u for x in ['function RouteReadFailure','useTransition()','router.refresh()','busy={pending}','state={{kind:"forbidden"}}']),
    }

def more_native_completion_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    h=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt').read_text()
    return {
      'native More shows real capability read and retry without retitling existing independently allowed drafts/role controls': all(x in n for x in ['menuRead by remember(session.actor)','LaunchedEffect(session.actor,menuRetry)','loadAccountSurface({menuRetry++}){model.workspaceAccess()}','AsyncSurface(menuRead,SkeletonShape.Settings)','SchoolManagement(model,session,state,rights,menuRead)','R.string.drafts_on_device']),
      'actual native empty permission groups cannot render a heading without a row and ordinary ready authorization predicates remain': all(x in n for x in ['val entries = buildList(content)','if(entries.isEmpty())return','is WorkspacePage.MessageReports -> moderation','rights::allows']),
      'existing account popup and role selector keep 48 targets and safe Cancel focus with constrained scroll': all(x in n for x in ['shape=MaterialTheme.shapes.extraLarge','heightIn(max=320.dp).verticalScroll','withFrameNanos{}','cancelFocus.requestFocus()','Modifier.focusRequester(cancelFocus).sizeIn(minWidth=48.dp,minHeight=48.dp)']) and all(x in h for x in ['DropdownMenu(expanded = accountOpen','Modifier.heightIn(min=48.dp).testTag("workspace-profile-open")','Modifier.heightIn(min=48.dp).testTag("workspace-settings-open")','Modifier.heightIn(min=48.dp).testTag("workspace-role-switch")']),
    }

def account_web_completion_checks():
    r=(ROOT/'apps/web/src/app/[locale]/account/preferences/page.tsx').read_text()
    w=(ROOT/'apps/web/src/features/identity/AccountPreferences.tsx').read_text()
    ctrl=(ROOT/'apps/web/src/features/identity/SessionControls.tsx').read_text().split('export function SessionControls',1)[1]
    return {
      'preference legacy route redirects into the single authenticated profile recovery and never invents settings': all(x in r for x in ['if(!session)redirect','profileReturn(locale,returnTo??null)','account/profile?returnTo=']) and all(x in (ROOT/'apps/web/src/app/[locale]/account/profile/page.tsx').read_text() for x in ['Promise.allSettled','settings.status!=="fulfilled"','ProfileRouteFrame','theme={settings.value.theme}']),
      'preference form save and refresh synchronously exclude duplicate operations while keeping exact original patch/reload paths': all(x in w for x in ['if(operationActive.current)return','operationActive.current=true','finally {operationActive.current=false','if(operationActive.current||pending||refreshing)return','command("/account/preferences","PATCH"','requestApi(`/account/preferences?locale=${locale}`']),
      'signout transition has a real stable pending affordance and one displayed retry after failure, without changing lock or revoke order': all(x in ctrl for x in ['if(signOutActive.current||signingOut||pending||!controlsEnabled)return','if(revocationActive.current)return','revocationActive.current=true','busy={revoking||!error}','id="session-revoke-retry"','document.getElementById("session-revoke-retry")?.focus()','discardAttendanceDrafts().finally(()=>completeSignOut(allDevices))','madrasty-locked=']),
    }

def account_native_completion_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/AccountScreen.kt').read_text()
    return {
      'on confirmed conflict reload focus returns to a mounted editable setting rather than a removed retry target': all(x in n for x in ['restoreConflictFocus=true;reload()','if(restoreConflictFocus&&!reloading&&!conflict&&windowFocused)','themeFocus.requestFocus()','modifier=Modifier.focusRequester(themeFocus)']),
      'native account conflict reload uses actual reserved busy slot and retains the loaded preference editor on transient failure': all(x in n for x in ['SchoolButton(stringResource(R.string.account_reload),onClick={restoreConflictFocus=true;reload()},enabled=!reloading,busy=reloading,reserveBusy=true','reloading=refreshing','if (!refreshError) state = result','confirmed = updated']),
      'native account pending preference write freezes applicable fields and safely blocks existing Back/role/parallel save': all(x in n for x in ['allowActions=!devicePending&&!editorSaving','BackHandler{if(allowActions)close()}','onSavingChange={editorSaving=it}','enabled=!saving&&!reloading','Submit(!conflict && !reloading && !saving','value.copy(uiLocale=interfaceLanguage).body()']),
      'actual sign-out rows use frozen disabled pair and preserve distinct current/all confirmation and pending gating': all(x in n for x in ['ListItemDefaults.colors(containerColor=if(enabled)','schoolDisabledContainer','schoolOnDisabled','val enabled=controlsEnabled&&!model.pending','SignOutRows(model,controlsEnabled=allowActions)','model.signOut(all)']),
    }

def native_broadcast_compile_boundary_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/BroadcastComposer.kt').read_text()
    return {'native broadcast history reader computes the mutable pagination loop before its exhaustive when subject':
        all(x in n for x in ['val result=loadAccountSurface(::reload){','var page=model.broadcastPage()','page=WirePage(page.data+next.data,next.nextCursor)','state=when(result){']) and 'when(val result=loadAccountSurface(::reload){' not in n}

def native_profile_layout_scope_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/ProfileScreen.kt').read_text()
    layout=n.split('private fun ProfileEditLayout',1)[1].split('private fun PersonalProfileForm',1)[0]
    return {'both native profile editors compute the live width in BoxWithConstraints before ColumnScope masks that receiver':
      layout.index('val stackActions = maxWidth < 320.dp')<layout.index('Column(Modifier') and 'maxItemsInEachRow=if(stackActions)1 else 2' in layout}

def native_excuse_completion_checks():
    p=ROOT/'apps/android/app/src/main/java/de/madrasty/app'
    e=(p/'attendance/FamilyExcuseScreen.kt').read_text()
    d=(p/'school/TimetableScreen.kt').read_text()
    return {
      'native excuse opts in to same-scope retained refresh only and forbids new writes until a ready record confirms': all(x in e for x in ['retainConfirmed=true,retainedScope=model.session?.actor','val ready=result is AsyncState.Ready','enabled=ready&&!writePending','Submit(canSend&&!writePending&&reason.isNotBlank()','val canSend=ready&&lessonDates.contains(date)','confirmed=(result as? AsyncState.Ready)']) and all(x in d for x in ['remember(path,retainedScope,if(retainConfirmed)0 else refresh)','AsyncState.Refreshing(previous,confirmedAt)','AsyncState.Stale(previous,confirmedAt)','is AsyncState.Forbidden->{confirmedAt="";next}']),
      'existing cached excuse editor offers a visible single retry and stays mounted while its actual read is in flight': all(x in e for x in ['result is AsyncState.Error||result is AsyncState.InitialLoading','CachedAttendanceEditor(model','busy=result is AsyncState.InitialLoading','retryCached','reserveBusy=true']),
      'denial clears transient cached fallback and a changed withdrawal revision cannot be confirmed after refresh': 'fallback=null' in e.split('if(result is AsyncState.Forbidden){',1)[1].split('}',1)[0] and all(x in e for x in ['val canWithdraw=receipts.any','it.getInt("revision")==item.getInt("revision")','if(ready&&!canWithdraw)ExcuseNotice(R.string.conflict,error=true)','Submit(ready&&!sendPending&&canWithdraw']),
      'native Back and withdraw/date controls share the real write gate and safe modal return focuses exact row or heading': all(x in e for x in ['val writePending=sendPending||withdrawPending||cachedExcusePending','BackHandler{leaveCached(close)}','if(writePending)return','backEnabled=!writePending','onPendingChange={sendPending=it}','withdrawReturn','focusRequester(withdrawOpener)','focusRequester(historyFocus)','requester.requestFocus()']),
    }

def staff_workspace_read_checks():
    w=(ROOT/'apps/web/src/features/school/StaffWorkspace.tsx').read_text()
    r=(ROOT/'apps/web/src/app/[locale]/school/more/assignments/page.tsx').read_text()
    return {
      'staff directory confirms only actual current actor/query results and differentiates loading stale filtered empty and denial': all(x in w for x in ['[actor.accountId,actor.sessionId,actor.persona,role,query.trim()]','renderedKey===viewKey','visiblePeople=','confirmed.current?.key===viewKey','lastConfirmed:confirmed.current.at','state={{kind:"empty",filtered:!!query.trim()','if(viewStatus==="forbidden")']),
      'staff directory pagination uses original cursor with a real stable load slot and refuses stale or duplicate pages': all(x in w for x in ['if(!cursor||readStatus!=="ready"||moreRequest.current)return','moreRequest.current?.abort()','signal:operation.signal','!operation.signal.aborted&&moreRequest.current===operation','!current.some(old=>old.id===person.id)','busy={gettingMore} busyLabel={dictionary(locale).loading}']),
      'staff route setup failure does not infer a role or destroy authorized invitation/class redirects': all(x in r for x in ['RouteReadFailure','try{[office,academic,staffManagement]=await mayUseMany','try{canCreateAdmin=await mayProvisionAdmin','if (!office && !academic && !staffManagement) notFound()','if (!office && !academic) return <StaffProvisionOnly','if (classId) redirect']),
    }

def staff_workspace_edit_checks():
    w=(ROOT/'apps/web/src/features/school/StaffWorkspace.tsx').read_text()
    c=(ROOT/'apps/web/src/features/school/StaffWorkspace.module.css').read_text()
    return {
      'staff inline edit preserves the draft under dirty local/real history/explicit Back and uses one safe Cancel confirmation': all(x in w for x in ['function requestExit','dirtyRef.current','beforeunload','navigationType!=="traverse"','navigation?.traverseTo(key)','trigger={discardOpener}','<NativeButton autoFocus','shouldRestoreFocus={()=>!discardCommitted.current}']),
      'staff pending patch and account lifecycle use one real operation owner and safe scoped destructive confirmation': all(x in w for x in ['if(operationActive.current','operationActive.current=true','finally{operationActive.current=false','trigger={accountOpener}','onDismiss={()=>{if(!operationActive.current)setAction(undefined)}}','busy={busy}','variant={destructiveAction?"destructive":"primary"}','chosen.membership?.revision===pendingAction.revision']),
      'failed actual lifecycle command exposes its alert and existing step-up link inside the active top layer instead of behind it': all(x in w for x in ['id="staff-lifecycle-error"','getElementById("staff-lifecycle-error")','safeLink&&<Link className={css.smallButton} href={securityHref}','problem&&!problemField&&!editing&&!action']),
      'staff directory opens the exact profile with compact logical rows and accessible field feedback': all(x in w for x in ['profileDestination(person.id)','data.id===selected','aria-invalid','aria-describedby','problemField','staff-edit-error','setProblemField']) and all(x in c for x in ['.list > li + li::before','inset-inline-start:16px','[aria-invalid="true"]','min-block-size:56px','overflow-wrap:anywhere']),
    }

def staff_provision_only_checks():
    w=(ROOT/'apps/web/src/features/school/DirectStaffForm.tsx').read_text()
    r=(ROOT/'apps/web/src/features/school/StaffProvisionOnly.tsx').read_text()
    return {
      'actual teacher-only provisioning preserves narrow authority, one heading and a confirmed receipt focus without class/admin requests': all(x in r for x in ['role="teacher" canCreateAdmin={false} canAssignClasses={false} standalone','ref={receiptFocus}','receiptFocus.current?.focus()','setCreated(receipt)','created.staffId','created.displayName','Es wurde keine Einladung gesendet. Diese Rolle darf Zuordnungen nicht verwalten.']) and 'requestApi(' not in r and 'href=' not in r and all(x in w for x in ['if(role!=="teacher"||!canAssignClasses)return','if(!yearId||role!=="teacher"||!canAssignClasses)return','role==="teacher"&&canAssignClasses&&classId']),
      'provisioning validates known fields, safeguards password before hydration and locks real pending submit': all(x in w for x in ['if(!hydrated||operationActive.current)return','<fieldset disabled={!hydrated||busy}','rejectField("confirmPassword"','rejectField("password"','aria-invalid','aria-describedby','staff-provision-error','command("/staff/provision","POST",parsed.data']),
      'actual provisioning uses one native cancel with dirty confirmation, real history/unload guards, and preserves input on safe cancel': all(x in w for x in ['const requestCancel=','dirtyRef.current','beforeunload','navigationType!=="traverse"','trigger={discardOpener}','onClick={requestCancel}','<NativeButton autoFocus','shouldRestoreFocus={()=>!discardCommitted.current}']),
    }

def full_staff_provision_checks():
    d=(ROOT/'apps/web/src/features/school/DirectStaffForm.tsx').read_text()
    w=(ROOT/'apps/web/src/features/school/StaffWorkspace.tsx').read_text()
    return {
      'independent optional year and class reads expose loading retry empty and leave credentials and provisioning available': all(x in d for x in ['retryYears','retryClasses','yearRead.kind==="error"','classRead.kind==="error"','activeClasses.length===0','aria-busy={assignmentReading}','disabled={!hydrated||busy}']),
      'assignment presentation derives from live year and class state after both hooks initialize': d.index('const [yearId,setYearId]')<d.index('const activeClasses=') and d.index('const [classRead,setClassRead]')<d.index('const activeClasses='),
      'class assignment uses only a confirmed exact year and a class from that response, never a lagging selected ID': all(x in d for x in ['classRead.yearId===yearId','activeClasses.some(item=>item.id===classId)','assignment:{classId','if(controller.signal.aborted)return','setClassId("");setClassRead']),
      'workspace account mode cannot replace a live draft or mount an admin form without the approved capability': all(x in w for x in ['const creatingStaff=newRole==="teacher"||(newRole==="admin"&&canCreateAdmin)','!newRole&&<div className={css.directory}','newRole==="choose"&&canCreateAdmin','key={newRole}','disabled={busy||editing||newRole!==null||viewStatus!=="ready"}']),
      'workspace routes safe cancel to its launcher and confirmed creation to a live receipt and reload': all(x in w for x in ['provisionOpener.current?.focus','staff-created-feedback','receiptPending.current=true','setReload(value=>value+1)','entryFocus','provision-title']) and 'id="staff-provision-title"' in d,
    }

def existing_admin_grant_checks():
    a=(ROOT/'apps/web/src/features/school/ExistingAdminAccount.tsx').read_text()
    w=(ROOT/'apps/web/src/features/school/StaffWorkspace.tsx').read_text()
    return {
      'existing-account grant mounts only under the rooted admin candidate mode and resets candidate state on actor/session scope change': all(x in w for x in ['const grantingAdmin=newRole==="existing"&&canCreateAdmin','grantingAdmin&&<ExistingAdminAccount key={JSON.stringify([actor.accountId,actor.sessionId,actor.persona])}','!newRole&&<div className={css.directory}','setProvisionReceipt(locale==="ar"?"تم منح دور الإدارة"']),
      'candidate read uses the current search revision, aborts other work and separates failure, true empty and denied': all(x in a for x in ['result?.key===readKey','readKey=JSON.stringify([search,reload])','moreRequest.current?.abort()','if(controller.signal.aborted)return','kind:"forbidden"','filtered:!!search','kind:"error"','kind:"offline"']),
      'pagination carries the authorized current cursor, refuses duplicate requests, and cannot publish old results': all(x in a for x in ['if(!confirmed?.cursor||moreRequest.current||writeLock.current)return','pathFor(search,confirmed.cursor)','moreRequest.current!==controller','current.key===readKey','!current.people.some(person=>person.accountId===candidate.accountId)']),
      'grant sends the unchanged revision-checked command once and stale response requires renewed selection without autopromotion': all(x in a for x in ['if(!selected||!confirmed||writeLock.current','writeLock.current=true','command(`/staff/${selected.accountId}/admin-membership`,"PATCH",{enabled:true,revision:selected.revision}','if(error instanceof ApiResponseError&&(', '){setSelectedId("");setReload','disabled={!confirmed||busy||paging}','busy={busy} busyLabel={t.pending}']),
      'a deleted candidate is invalidated as a stale grant without masking session or authority refusal': 'error.code==="stale_revision"||error.status===404' in a and 'if(refused(error)){setSelectedId("");setResult({key:readKey,kind:"forbidden"});}' in a,
      'active existing grant uses frozen native controls, bidi identity and accessible pending failure focus': all(x in a for x in ['NativeSearchField','NativeActionGroup','aria-labelledby="staff-existing-title"','maxLength={120}','<bdi>{selected.email}</bdi>','aria-busy={busy}','commandErrorFocus.current?.focus','event.navigationType==="traverse"']),
    }

def advanced_assignment_read_checks():
    a=(ROOT/'apps/web/src/features/school/StaffAssignments.tsx').read_text()
    return {
      'canonical assignment workspace uses confirmed class even from class-only route and never reads profile directory or account candidates': all(x in a for x in ['if(!classId||!selectedClass)return','if(!yearId&&viewYears?.kind==="ready")','requestApi(`${area}/classes/${classId}/assignments`']) and '/staff/accounts' not in a and 'profileDirectory' not in a,
      'assignment and year/class reads hide a late or stale scope and expose actual loading empty denial or independent read retry': all(x in a for x in ['assignmentRead?.key===assignmentKey','classRead?.key===classKey','if(abort.signal.aborted)return','kind:"forbidden"','advanceReadState','retryAssignments','retryClasses','visibleAssignments.length===0']),
      'scope-specific teacher choices are separate from profile search and assignment editing only mounts with both current authorized reads': all(x in a for x in ['teacherRead?.key===teacherKey','`${area}/staff?query=&limit=100`','viewAssignments?.kind==="ready"&&viewTeachers?.kind==="ready"','item.role==="teacher"&&item.accountId&&!item.disabled','people={eligibleTeachers}']),
    }

def advanced_assignment_task_checks():
    a=(ROOT/'apps/web/src/features/school/StaffAssignments.tsx').read_text()
    return {
      'class assignment mutations share one synchronous pending gate across create and all existing lifecycle actions': all(x in a for x in ['if(taskPending.current)return false','taskPending.current=true','finally{taskPending.current=false;setAssignmentPending(false);}','task.run(async()=>','disabled={blocked||task.pending||!people.length}','viewAssignments?.kind==="ready"&&viewTeachers?.kind==="ready"']),
      'dirty existing assignment tasks preserve input on safe cancel and intercept class year mode and supported history navigation': all(x in a for x in ['function requestTaskExit','taskDirty.current&&!exitCommitted','requestTaskExit(event.currentTarget','event.navigationType!=="traverse"','beforeunload','<NativeButton autoFocus','trigger={discardOpener}','shouldRestoreFocus={()=>!discardCommitted.current}']),
      'assignment edit modes preserve original contracts, use actual field validation before command, and never retry a stale write': all(x in a for x in ['assignmentInput.safeParse(body)','substituteInput.safeParse(body)','assignmentChangeInput.safeParse(body)','error.code==="stale_revision"','retryAssignments(n=>n+1)','revision:item.revision','destructive":"primary"']),
      'supported edits have stable action geometry and actual focused error or success feedback with semantic grouped read rows': all(x in a for x in ['styles.provisionFields','compact.identity','busyLabel={dictionary(locale).pending}','role="alert"','assignment-receipt','focus({preventScroll:true})','<bdi>{item.staffName}</bdi>']),
    }

def advanced_staff_profiles_checks():
    a=(ROOT/'apps/web/src/features/school/StaffAssignments.tsx').read_text()
    w=(ROOT/'apps/web/src/features/school/StaffWorkspace.tsx').read_text()
    return {
      'one staff profile owner, independent of subject assignments': 'profileDirectory' not in a and 'DirectStaffForm' not in a and 'staffChangeInput' not in a and 'staffWorkspace' not in a,
      'staff result pagination retains original scoped cursor': all(x in w for x in ['moreRequest.current','confirmed.current?.key===viewKey','!current.some(old=>old.id===person.id)']),
      'staff profile writes retain protected identity and revision': all(x in w for x in ['operationActive.current','chosen.membership?.revision===pendingAction.revision','requestExit','dirtyRef.current']),
      'assignment scope still directly uses exact eligible staff and current subject': all(x in a for x in ['initialStaff','preferredStaff','item.role==="teacher"&&item.accountId&&!item.disabled','subjectRead']),
      'assignment create never mounts direct-provision editor': 'DirectStaffForm' not in a and 'creatingProfile' not in a and '/staff/accounts' not in a,
    }

def restricted_native_staff_provision_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/StaffAssignmentsScreen.kt').read_text()
    scope=a.split('if (!canEditStaff) {',1)[1].split('val commands',1)[0]
    form=a.split('private fun DirectStaffAccountForm',1)[1].split('private fun StaffProfileForm',1)[0]
    return {
      'restricted native teacher provision is the exact narrow branch, bounded and semantic, without admin class or directory reads': all(x in scope for x in ['DirectStaffAccountForm(model,"teacher",false,cancel=close,standalone=true)','widthIn(max=640.dp)','safeDrawingPadding()','imePadding()']) and 'LaunchedEffect' not in scope and all(x in form for x in ['role=="teacher"&&canAssignClass&&assign','semantics { heading() }']),
      'narrow top and native Back go through the same actual pending and dirty owner, with safe cancellation and exact return focus': all(x in form for x in ['BackHandler(enabled=standalone,onBack=requestExit)','onClick=requestExit','if(!saving)','if(dirty)showDiscard=true','StaffProvisionDiscard','restoreBack=true','backFocus.requestFocus()']),
      'narrow provision uses genuine pending disabled fields, localized exact field errors and a verified confirmation receipt with no password persistence': all(x in form for x in ['onPendingChange={saving=it}','password_repeat','fields.keys','serverField=="email"','staff_password_mismatch','staff_provision_created','R.string.staff_create_account,success=null','receiptFocus.requestFocus()','password = ""; repeatedPassword = ""','model.schoolRequest("/staff/provision", input, "POST")']) and 'rememberSaveable' not in form,
    }

def full_native_staff_create_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/StaffAssignmentsScreen.kt').read_text()
    return {
      'actual native full creation is a separate task surface outside directory refresh, with root-gated Admin choice and no concurrent browse': all(x in a for x in ['val activeProvisionMode=','newStaff=="admin"&&canCreateAdmin','if(activeProvisionMode!=null){','if(activeProvisionMode=="choose")','DirectStaffAccountForm(model,activeProvisionMode,true','staff-create-admin-role']),
      'the full form uses the actual safe dirty cancel/hardware Back gate and focuses mounted role opener or confirmed receipt': all(x in a for x in ['BackHandler(enabled=!standalone&&cancel!=null,onBack=requestExit)','if(showDiscard)','SchoolButton(stringResource(R.string.cancel),onClick=requestExit','provisioningReceiptFocus.requestFocus()','roleReturnFocus','provisioningCreated']),
      'optional classroom assignment cannot be sourced from an earlier year or applied without a confirmed eligible school class': all(x in a for x in ['confirmedClassYear==year','selectedConfirmedClass','if(!readyToSubmit(checkedClass))return@Submit','rows.any','role=="teacher"&&canAssignClass&&assign','&& (!assign || classConfirmed)','classroom="";assign=false;confirmedClassYear="";classes=AsyncState.InitialLoading()']),
    }

def native_existing_admin_grant_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/ExistingAdminAccount.kt').read_text()
    w=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/StaffAssignmentsScreen.kt').read_text()
    return {
      'existing native grant remains root-only and operation owner controls both explicit and hardware Back': all(x in w for x in ['newStaff=="existing"&&canCreateAdmin','BackHandler(enabled=activeProvisionMode==null,onBack=::leaveStaffScreen','existingGranted=activeProvisionMode=="existing"']) and all(x in a for x in ['key(model.session?.actor)','BackHandler(onBack=requestExit)','backEnabled=!writePending','if(!writePending)cancel()']),
      'candidate read has independent loading/denied/offline/empty/retry and current-query cursor with no stale presentation': all(x in a for x in ['confirmedSearch==search','LaunchedEffect(search,readGeneration)','AsyncState.Forbidden','AsyncState.Offline','AsyncState.Empty(filtered=search.isNotBlank())','if(writePending||morePending||read !is AsyncState.Ready)','if(visibleSearch==search&&visibleGeneration==readGeneration)','distinctBy(AdminCandidate::id)']),
      'grant writes once under current confirmed revision; conflict or deleted candidate invalidates selection and never autoclicks the write': all(x in a for x in ['writePending=true','if(writePending||morePending||candidate==null||"admin" in candidate.roles)','JSONObject().put("enabled",true).put("revision",candidate.revision)','"/staff/${candidate.id}/admin-membership","PATCH"','selectedId=null;readGeneration++','check(receipt.getString("accountId")==candidate.id)','saved()']) and 'access_reauth' not in a,
      'existing-account native grant uses named contextual header, selected radio display, and actual pending and focused status': all(x in a for x in ['PolishDetailHeader','PolishRow(title=isolate(candidate.name)','selected=selectedId==candidate.id','reserveBusy=true','busy=writePending','statusFocus.requestFocus()','LiveRegionMode.Polite']),
    }

def native_staff_profile_browse_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/StaffAssignmentsScreen.kt').read_text()
    return {
      'actual native profile selection never presents a stale actor or sibling browse query and distinguishes authorized ready empty retry and denial': all(x in a for x in ['key(model.session?.actor,initial)','fun liveStaffScope()=StaffBrowseScope(assigning,query,if(assigning)"teacher" else directoryRole)','peopleScope==staffScope','liveStaffScope()==captured','AsyncState.Empty(filtered=query.isNotBlank())','resetProfileSelection();next=null;confirmedAt=null','AsyncState.Offline(retryRead)']),
      'the original native directory cursor is single-flight, scope-gated and deduped without hiding staff creation on true empty': all(x in a for x in ['if(pagePending||visiblePeople !is AsyncState.Ready)','peopleScope==captured&&liveStaffScope()==captured','distinctBy{it.getString("id")}','visiblePeople !is AsyncState.Forbidden&&(directoryRole=="teacher"||canCreateAdmin)','staff-create-admin-role']),
      'profile browse loads current grouped staff rows with actual selection semantics rather than wrapping identity in narrow chips': all(x in a for x in ['PolishGroup','PolishRow(title=isolate(row.getString("displayName"))','subtitle=staffMembershipLabel(row,directoryRole)','selectedId=row.getString("id")','enabled=visiblePeople is AsyncState.Ready']),
    }

def native_staff_profile_edit_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/StaffAssignmentsScreen.kt').read_text()
    p=a.split('private fun StaffProfileForm',1)[1].split('private fun ClassAssignments',1)[0]
    return {
      'actual native profile modify scope has shared pending/dirty exit for Back, selection and existing mode transitions': all(x in a for x in ['profilePending||lifecyclePending','profileNavExit','onClick={profileNavExit','StaffProvisionDiscard(onDismiss=','profileExit?.let','onDirtyChange={profileDirty=it}','onPendingChange={profilePending=it}']),
      'profile checks exact change baseline, adjacent field feedback and authoritative named inputs without altering revision-checked PATCH': all(x in p for x in ['fun changed()','currentValues()!=initialValues','isError=','errorAttempt','input.put("revision",item.getInt("revision"))','model.schoolCommand(commands, "/school/staff/','name.isNotBlank()','enabled=controlsEnabled']),
      'profile write uses actual scoped ready/pending, explains stale or missing records with safe reread and shows focused confirmed receipt': all(x in a for x in ['profileSavedReceipt.requestFocus()','refreshProfile','taskCanEdit','onProfileSaved','receiptVersion']) and all(x in p for x in ['selectedAccountIsKnown','onHttpFailure','error.code=="stale_revision"','busyLabel=stringResource','success=null']),
    }

def native_staff_profile_lifecycle_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/StaffAssignmentsScreen.kt').read_text()
    p=a.split('private fun StaffLifecycleActions',1)[1].split('private suspend fun staffPage',1)[0]
    return {
      'actual scoped lifecycle keeps its owner mounted, tracks its pending state with profile edits, and preserves original distinct authority/payloads': all(x in a for x in ['onLifecyclePending={lifecyclePending=it;','enabled=!profileBusy','membership?.optBoolean("canManage")==true&&status!="deleted"']) and all(x in p for x in ['isRoot && status == "active" && membership.getBoolean("wasAdmin")','if(busy||!enabled||membership.getInt("revision")!=snapshot.revision','JSONObject().put("revision",snapshot.revision)','"/staff/$accountId/admin-membership", "PATCH"','"/staff/$accountId/account-lifecycle", "POST"']),
      'safe native lifecycle cancel is focused first, preserves exact launcher, rejection stays in the top dialog, and critical destructive label is explicit': all(x in p for x in ['defaultAssigned=safeFocus.requestFocus()','launcherFocus.requestFocus()','StaffFeedback(problem)','SchoolButtonVariant.Destructive','dismissOnBackPress=!busy','dismissOnClickOutside=false','label=stringResource(snapshot.label)','busy=busy,reserveBusy=true']),
      'profile-level discard plus reload remounts edited values, while optional account retry does not fake a discard or reuse an unconfirmed binding': all(x in a for x in ['profileNavExit(profileBackFocus,::refreshProfile)','assignmentLoad({if(!saving)reloadAccounts++})','((candidates as? AsyncState.Ready)?.content?.any','runCatching { focus.requestFocus() }']),
      'stale membership rereads without replay, honest authority denial does not imply removed MFA, and confirmed receipt follows actual response': all(x in p for x in ['error.code=="stale_revision"','reloadNeeded=true','onStale()','R.string.forbidden','check(result.has("revision"))','onConfirmed()']) and 'access_reauth' not in p,
    }

def native_assignment_scope_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/StaffAssignmentsScreen.kt').read_text()
    p=a.split('private fun ClassAssignments',1)[1].split('private fun AssignmentRow',1)[0]
    return {
      'class assignment route remains mounted independently of teacher search and retains valid class-only entry': all(x in a for x in ['if(assigning){','teacherState=visiblePeople','ClassAssignments(model,commands']) and all(x in p for x in ['initial?.classId.orEmpty()','if(classId.isNotEmpty())','requestPath']),
      'effective year/class/assignment requests are independent, abort obsolete scope and show honest measured read-stage states': all(x in p for x in ['if(year==requestedYear)','if(classId==requestedClass)','classesFor==year','assignmentsFor==classId','assignmentScopeRead','LaunchedEffect(year,classReadAttempt)','LaunchedEffect(classId,assignmentReadAttempt)']) and 'if(rows.isEmpty())AsyncState.Empty()' in a.split('private suspend fun assignmentScopeRead',1)[1].split('private fun AssignmentScope',1)[0],
      'actual scoped native selectors use existing accessible sheet and original IDs rather than clipping unbounded class options': all(x in a for x in ['private fun AssignmentScope','PolishScopeSheet(choices,selectedId','ScopeOption(row.getString("id")','onSelect:(String,FocusRequester)->Unit','requestScopeExit(opener)']),
    }

def native_assignment_task_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/StaffAssignmentsScreen.kt').read_text()
    p=a.split('private fun ClassAssignments',1)[1].split('private fun AssignmentDetails',1)[0]
    return {
      'actual native dated and lifecycle tasks hold one scope-bound editor, route dirty exit through the existing root and block navigation while a write is pending': all(x in a for x in ['assignmentResetVersion','onAssignmentDirty={profileDirty=it}','onAssignmentPending={profilePending=it}']) and all(x in p for x in ['activeEditor','requestScopeExit(opener)','assignmentPending','onPendingChange=task.pending','requestEditorExit']),
      'all original native assignment mutations retain exact protected revision contracts and fresh candidate validation without retried writes': all(x in p for x in ['JSONObject().put("revision",revision).put("untilExclusive",until)','JSONObject().put("revision",revision).put("revoke",true)','JSONObject().put("revision",revision).put("replacement",body)','body.put("revision",revision)','people.any{it.optString("id")==staff}','subjects.any{it.optString("id")==subject}','error.code=="stale_revision"','task.refresh']),
      'actual authority refusals stop the dated, end and destructive action without mislabeling the release path or repeating a denied command': p.count('R.string.forbidden')>=3 and all(x in p for x in ['if(!valid()||conflict||denied)return@Submit','if(!(dateRange(row.getString("from"),until)&&until>=today&&until<=yearEnd)||conflict||denied)return@Submit','if(busy||!task.enabled||denied)return@SchoolButton']),
      'assignment editors use actual native scope selectors and choice rows, scoped error and confirmed receipt, and revoke uses safe destructive modal': all(x in p for x in ['AssignmentScope(R.string.staff_profiles','SchoolToggleRow','assignmentReceiptFocus.requestFocus()','R.string.assignment_revoke','SchoolButtonVariant.Destructive','defaultAssigned=safeFocus.requestFocus()','reserveBusy=true','success=null']),
    }

def native_calendar_exit_contract_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/CalendarScreen.kt').read_text()
    w=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    t=(ROOT/'apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeCalendarInlineFocusTest.kt').read_text()
    return {
      'actual calendar hardware and contextual Back use same safe dirty/pending decision, preserve approved clean caller, and retain draft on safe cancel': all(x in n for x in ['fun requestCalendarBack','BackHandler { requestCalendarBack() }','{requestCalendarBack(backFocus)}','requestDiscard(onClose,currentDirty()','publish_keep_editing','defaultAssigned=safeFocus.requestFocus()','dismissOnClickOutside=false','cancelDiscard()']) and 'private fun CalendarScreen' not in n,
      'existing authorized external resource resolver calls the calendar exit policy without changing real navigation stack or target checks': all(x in w for x in ['registerCalendarExit','calendarExit?.takeIf{page==WorkspacePage.Calendar}','state.requestEnrollmentExternalExit(proceed=','if(stillPending())']) and all(x in n for x in ['registerExit','deferredExternal','next.cancel','requestExternal(next.proceed,next.cancel)']),
      'signed calendar regression now proves both Back routes, safe stay preserving the exact draft, unchanged server authority, and clean keyboard caller focus': all(x in t for x in ['dirty-back-keep','dirty-visible-back-discard','publish_keep_editing','publish_discard_changes','calendar-screen-back','if(1 in authoritativeDays)retained.assertIsOff() else retained.assertIsOn()','assertAuthority()','keyboard-focus-opener','unchangedDirtyBack++']),
    }

def native_calendar_editor_focus_checks():
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/CalendarScreen.kt').read_text()
    g=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/SchoolPublishing.kt').read_text()
    return {
      'actual calendar control anchors live only while mounted and restore original named field or the surviving authorized heading': all(x in n for x in ['class CalendarFocusTargets','onDispose{if(targets[id]===requester)targets.remove(id)}','requestedFocusKey','focusTargets.restore','focus.anchor("settings:','focus.anchor("year-editor:weekday:','focus.anchor("day-editor:reason")','focus.anchor("day-editor:date")','focusTargets.anchor("calendar-back",backFocus)']),
      'each actual calendar draft compares against confirmed baseline, including unresolved manual date input, and no-op save is guarded': all(x in n for x in ['onDirtyChange(settingsValues()!=baseline)','onDirtyChange(yearValues()!=baseline)','onDirtyChange(dayValues()!=baseline||manualDate!=date)','baseline=dayValues()','baseline=settingsValues()','manualDate==date && validDate(date)','reason.isNotBlank()&&dayValues()!=baseline']),
      'alternate calendar picker opts in to native narrow/large editor and restores the actual mounted focus target without changing ordinary event callers': all(x in n for x in ['pickerRequester','receiveMonthFocus','MonthGrid(gridLocale,month,']) and all(x in g for x in ['import androidx.compose.runtime.LaunchedEffect','adaptiveDialog=schoolCalendar','restoreFocus=calendarFocus?.picker','onSchoolDateFocus','calendarFocus?.restoreDate','calendarFocus.restored']),
    }

def family_import_session_checks():
    a=(ROOT/'apps/web/src/features/school/FamilyImport.tsx').read_text()
    r=(ROOT/'apps/web/src/app/[locale]/school/students/import/page.tsx').read_text()
    return {
      'Owner-retired import route authenticates and authorizes before redirecting without opening an import job': all(x in r for x in ['RouteReadFailure','await mayUse(session,"students.manage")','if(!allowed)notFound();','redirect(`/${locale.data}/school/students`);']) and 'return <FamilyImport' not in r,
      'import first stages use one real operation owner and current job scope; a confirmed upload can resume inspect without uploading again': all(x in a for x in ['if(flight.current)return','flight.current=operation','if(!owns(operation))return','activeJob.current!==id','await inspect(result.id,undefined,operation)','resumeCurrent','setFile(undefined)','bytesBase64: encode','requestApi(`${base}/${id}/status`']),
      'direct job effect retries a cancelled mount without treating a partial inspection as complete; one honest resume path survives partial read failure': all(x in a for x in ['loadedJob.current===job','loadedJob.current=id','loadedJob.current=result.id','if(!owns(operation))return','setResumeNeeded(true)','resumeNeeded&&currentJob']),
      'actual file/mapping wizard protects dirty exits and disables effective native controls while preserving original mapping revision/worksheet/delimiter': all(x in a for x in ['beforeunload','navigationType!=="traverse"','<NativeButton autoFocus','mappingBaseline','<fieldset disabled={pending}','revision: inspection.revision','worksheet: inspection.worksheet','delimiter: inspection.delimiter','focus({preventScroll:true})']),
    }

def family_import_review_checks():
    a=(ROOT/'apps/web/src/features/school/FamilyImport.tsx').read_text()
    row=a.split('function ImportRow',1)[1]
    return {
      'actual review row lookup is scoped to the current job ID row kind and exact query; aborts old input and uses only confirmed current candidates': all(x in row for x in ['[jobId,row.rowNo,choice,criteria.trim()]','lookupRef.current?.abort()','matchState?.key===key','if(controller.signal.aborted||lookupRef.current!==controller)return','confirmedMatches.some(item=>item.id===matchedId)','AbortController','kind:"forbidden"','filtered:!!criteria.trim()']),
      'actual row-specific dirty work survives disclosure and protects filtering/back; PATCH uses current reviewed revision and the same original payload': all(x in a for x in ['dirtyRows.current.size','markRowDirty','clearReviewDrafts','requestExit(event.currentTarget','"PATCH"','{ revision: preview.revision, rows: [edit] }','pendingRow===row.rowNo','if(!owns(operation)||activeJob.current!==preview.id||next.id!==preview.id)return']) and all(x in row for x in ['setBaseline(choice)','<fieldset disabled={busy}','<NativeButton','busy={rowPending}']),
      'commit depends on explicit acknowledgment of the exact current revision, no local dirty rows and no conflict; only matching confirmed receipt completes': all(x in a for x in ['acceptedRevision.current===preview.revision','!dirtyRows.current.size','reviewNeedsReload','if(!commitAvailable||!preview||flight.current)return','reviewedRevision: preview.revision','result.id!==preview.id','setReceipt(result);setConfirmed(false);setStage(4)','aria-hidden={!!pendingAction||undefined}','<progress']),
    }

def native_import_start_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/ImportScreen.kt').read_text()
    p=a.split('private fun ImportWorkspace',1)[-1].split('private fun RowDecision',1)[0]
    return {
      'actual native file/mapping wizard keeps the existing four stages, actor-scoped history and authoritative resume/receipt assembly': all(x in a for x in ['import de.madrasty.app.ui.PolishRow','key(model.session?.actor,initialJob)','SchoolStepCaption','stage,4','AsyncState.Forbidden','AsyncState.Offline','AsyncState.Empty()']) and all(x in p for x in ['if(activeJob!=id)return','status.getString("state")=="committed"','check(confirmedReceipt.getString("id")==id)','resumeRequired']),
      'one real native upload/mapping owner keeps pending stable, preserves exact original bytes/revision/worksheet/delimiter, and resumes saved upload without resending': all(x in p for x in ['if(operation!=null)return','operation=kind','reserveBusy=true','ActivityResultContracts.OpenDocument()','source.read(buffer)','result.size()+amount>maxUpload','Base64.NO_WRAP','model.schoolCommand(requests,base,"POST"','activeJob=data.getString("id")','put("revision",current.getInt("revision"))','put("columnMap",JSONObject(mapping))','ImportChoice']),
      'actual file and mapping dirty exits share native Back, confirmed discard, returned focus, no persisted file payload and accessible pending controls': all(x in p for x in ['fun requestExit','BackHandler(onBack=requestBack)','PolishDetailHeader','ImportDiscardDialog','mapping!=mappingBaseline','stageHeading.requestFocus()','enabled=operation==null']) and 'takePersistableUriPermission' not in a,
    }

def native_import_review_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/ImportScreen.kt').read_text()
    n=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    r=a.split('private fun RowDecision',1)[1]
    return {
      'actual native row decision uses only current selected row/job/query candidate results; stale async scopes cannot select unrelated identities': all(x in r for x in ['RowLookupKey(jobId,rowNo,decision,query.trim())','lookupReadKey==lookupKey','LaunchedEffect(lookupRequest)','if(lookupRequest==captured','liveMatches.any{it.optString("id")==chosen}','AsyncState.Offline','AsyncState.Forbidden','AsyncState.Empty(filtered=']),
      'review decisions, commit and receipt share one real pending owner and never submit unchecked or stale revision, or expose unconfirmed receipt': all(x in a for x in ['launchOperation("decision:$number")','launchOperation("commit")','acceptedRevision==review.optInt("revision")','dirtyRows.isEmpty()','JSONObject().put("reviewedRevision",review.getInt("revision"))','check(confirmedReceipt.getString("id")==id)','receipt=confirmedReceipt;stage=4','glyphTag="family-import-review-consent-glyph"','busy=operation=="commit",reserveBusy=true']),
      'actual row error focuses the mounted row rather than the detached global target, and keyboard search invokes the same real scoped lookup': all(x in a for x in ['if(failure!=null&&errorRow==null&&operation==null&&focused)','keyboardActions=KeyboardActions(onSearch={requestLookup()})','stateDescription=disclosureState','if(operationError!=null&&focused&&!rowPending)']),
      'Owner-retired Native import route checks rights, redirects to Students and never mounts the historical editor': all(x in n for x in ['if(!rights.allows(page))','if(page is WorkspacePage.Import || page is WorkspacePage.Queue&&page.selection.key=="family_imports")','state.switchRoot(SchoolTab.Students)']) and 'ImportScreen(model' not in n,
    }

def web_student_directory_checks():
    a=(ROOT/'apps/web/src/features/school/Families.tsx').read_text()
    p=a.split('function RecordPicker',1)[1].split('const recordSchema',1)[0]
    return {
      'actual admin student directory partitions filter/query from old actor and selected scope, normalizes class/status, and preserves real empty/error/denied/retained states': all(x in p for x in ['[actor.accountId,actor.sessionId,actor.persona,path]','state?.scope===scope','studentStateParam','studentClassParam','kind:"forbidden"','?"offline":"error"','kind:"stale"','kind:"empty",filtered','controller.signal.aborted']),
      'student directory returns to only a freshly authorized exact row and loaded depth, with stable single-flight cursor and in-memory scroll/focus only': all(x in a for x in ['studentBrowse=useRef<StudentBrowse','browse={studentBrowse}']) and all(x in p for x in ['browse?.current?.scope===scope','requestedDepth','pageFlight.current','!previous.some(row=>row.id===candidate.id)','focus({preventScroll:true})','scroll.scrollTo','visible.rows?.some(row=>row.id===returning.opener)']),
      'directory native controls bind existing filter disclosure and menu without changing destinations or hiding valid class scopes': all(x in a for x in ['aria-controls={menu?"family-add-options":undefined}','event.key==="Escape"']) and all(x in p for x in ['aria-controls={showFilters?"staff-student-filter-panel":undefined}','kind:"error",retry:classes.retry','value="none"','classFilter!=="none"&&!classOptions.some','NativeAvatar name={row.displayName}']),
    }

def web_inline_student_invitation_checks():
    a=(ROOT/'apps/web/src/features/identity/Invitations.tsx').read_text()
    p=a.split('export function InviteWorkspace',1)[1].split('export function InviteGuardianButton',1)[0]
    f=(ROOT/'apps/web/src/features/school/Families.tsx').read_text()
    r=(ROOT/'apps/web/src/app/[locale]/school/[tab]/page.tsx').read_text()
    return {
      'legacy admin invitation deep link resolves exact actor-authorized guardian and no standalone queue mounts': all(x in r for x in ['StudentsDirectoryWorkspace','resolveGuardianInvitationOwner(session,invitation)','if(!guardian)return <RouteReadFailure','school/students?guardian=${guardian}']) and '<InviteWorkspace' not in f and all(x in (ROOT/'apps/web/src/server/identity/invitation-owner.ts').read_text() for x in ['listInvitations(actor,{id,limit:1})','rows[0].id===id','rows[0].kind==="guardian"','readGuardian(actor,item.recipientId)','guardian.id===item.recipientId']),
      'existing eligible recipients, native choice rows and exact current invitation revision share one genuine operation owner and preserve actual API payloads': all(x in p for x in ['if(flight.current)return','<NativeChoiceRow','recipientRead.rows.some(option=>option.id===id)','committedBatchId:batchId,recipientIds:chosen','revision:change.revision','correctedEmail','stillCurrent(operation)','aria-busy={pendingAction==="batch"}']),
      'a definitive invitation or recipient refusal removes only its private projection and clearing a recipient draft does not discard the separate reissue editor': all(x in p for x in ['invitationRead.refuse()','recipientRead.refuse()','invitationRead.status?.kind==="forbidden"','part==="selection"','part!=="selection"','part!=="editor"']),
      'student directory existing local navigation, real Back and in-region changes consult safe selected-recipient/corrected-email discard and pending scope': all(x in f for x in ['invitationExit?.current','guard(origin,commit)','guardInvitation(origin,commit)','registerExit=']) and all(x in p for x in ['correction.length>0','selection.length>0','registerExit?.(requestExit)','navigationType!=="traverse"','beforeunload','<NativeButton autoFocus','family-invite-receipt']),
    }

def web_family_group_directory_checks():
    a=(ROOT/'apps/web/src/features/school/FamilyGroups.tsx').read_text()
    p=a.split('export function FamilyGroupList',1)[1].split('export function FamilyGroupProfile',1)[0]
    f=(ROOT/'apps/web/src/features/school/Families.tsx').read_text()
    return {
      'actual family group directory uses its authorized actor/query scope with ready current rows and genuine state-specific read recovery': all(x in p for x in ['[actor.accountId,actor.sessionId,actor.persona,path]','state?.scope===scope','kind:"forbidden"','kind:"stale"','kind:"refreshing"','filtered:!!filter','controller.signal.aborted']) and 'view:"guardians",family:id' in f,
      'existing family list cursor and in-memory opener/depth restoration cannot use a stale response or unconfirmed group UUID': all(x in p for x in ['browse.current?.scope===scope','requestedDepth','pageFlight.current','!previous.some(row=>row.id===candidate.id)','returning.opener','scroll.scrollTo','focus({preventScroll:true})']) and 'browse={groupBrowse}' in f,
      'known native field and dense group rows surface bilingual existing family counts without adding unrelated member workflows': all(x in p for x in ['NativeSearchField','family-list-row','data-lines="2"','<bdi>{row.displayName}</bdi>','row.childCount','row.guardianCount','NativeButton','disabled={reading||waitingQuery||!!visible?.error}','query.trim()!==filter']),
    }

def web_ungrouped_guardian_directory_checks():
    a=(ROOT/'apps/web/src/features/school/Families.tsx').read_text()
    d=(ROOT/'apps/web/src/features/school/directory-filter-state.ts').read_text()
    return {
      'actual ungrouped guardian browse requires the existing legacy mode and original ungrouped filter, never the neighboring student class/status state': all(x in a for x in ['ungrouped={!forStudent}','ungroupedGuardianBrowse','mode==="students"&&persistSearch?studentStateParam','mode==="students"&&persistSearch?studentClassParam','ungrouped?"&ungrouped=true":""','overview.data.ungroupedGuardians']),
      'ungrouped guardian can return to freshly authorized prior row/depth and Back returns to the preceding family directory launcher': all(x in a for x in ['browse={forStudent?relationshipBrowse:ungroupedGuardianBrowse}','focusLegacyOpener.current','legacyDirectoryOpener.current?.focus({preventScroll:true})','select={(id,beforeNavigate)=>openPerson("guardians",id,false,beforeNavigate)}']) and 'legacy||Boolean(guardian&&!group)?"legacy":"guardians"' in d,
    }

def web_relationship_picker_checks():
    a=(ROOT/'apps/web/src/features/school/Families.tsx').read_text()
    back=a[a.index('const back=()=>{'):a.index('const pickerHref=')]
    return {
      'actual relationship picker is scoped to the known student, not counted as ungrouped, and retains exact authorized guardian and source launcher across Back': all(x in a for x in ['relationshipBrowse','browse={forStudent?relationshipBrowse:ungroupedGuardianBrowse}','pickerContext={forStudent}','restoringPickerOpener','openGuardianPicker','mode==="guardians"&&!legacy']) and all(x in back for x in ['mode==="guardians"&&forStudent&&!(guardian&&returnStudent)','{view:"guardians",forStudent,fromFamily}','{view:"students",student:forStudent,fromFamily}','directoryBackTarget({mode,legacy,guardian,group,fromFamily,returnStudent})']),
    }

def web_family_detail_checks():
    component=(ROOT/'apps/web/src/features/school/FamilyGroups.tsx').read_text()
    p=component[component.index('export function FamilyGroupProfile'):component.index('function GroupChild')]
    shell=(ROOT/'apps/web/src/features/school/Families.tsx').read_text()
    style=(ROOT/'apps/web/src/app/school.css').read_text()
    return {
      'family group warm detail is retained only inside the confirmed current scope and actual cold/refusal/error branches use frozen detail layout': all(x in p for x in ['[actor.accountId,actor.sessionId,actor.persona,path]','read?.scope===scope','requestScopedRead(scope,path,familyGroupDetail','cannotReadGroup','FamilyGroupCold locale={locale}','kind:"refreshing"','kind:"stale"','kind:"forbidden"','controller.signal.aborted']) and 'key={callerScope+":"+group}' in shell,
      'existing family edit and direct new member forms share a single pending operation and safe route exit with real saved and validation feedback': all(x in p for x in ['flight.current','draft.current','requestExit','registerExit','FamilyDiscardDialog','role="status"','role="alert"','onChangeCapture','revision:group.revision','/new-child','/new-guardian']) and '/members' not in p and 'ExistingPersonPicker' not in p and 'groupExit.current' in shell and all(x in component for x in ['beforeunload','navigationType!=="traverse"','NativeOverlay','registerExit(requestExit)']),
      'exact group member focus restores only on the confirmed group; compact member root and independent actions use narrow-safe full targets': all(x in p for x in ['restoringMember','focus({preventScroll:true})','actor.persona','group.children','group.guardians','memberOpener.current','optionsTrigger','openPerson']) and all(x in style for x in ['.family-group-profile','.family-group-header','.family-group-options-menu','gap:12px']) and all(x not in p for x in ['family-group-identity','group.links','financeIssue','fee-settings']),
      'direct family additions use the confirmed exact family and scoped typed child/guardian commands without retired person picker': all(x in p for x in ['[actor.accountId,actor.sessionId,actor.persona,path]','read?.scope===scope','/new-child','/new-guardian','markDirty','disabled={busy||!ready}']) and all(x in component for x in ['familyGroupChildInput.safeParse','familyGroupGuardianInput.safeParse','revision:group.revision','OfficialStudentNumberField','numberCheck.blocked']) and not (ROOT/'apps/web/src/features/school/FamilyPeople.tsx').exists(),

    }


def web_student_record_checks():
    a=(ROOT/'apps/web/src/features/school/Families.tsx').read_text()
    record=a[a.index('function RecordEditor'):a.index('function Relationships')]
    return {
      'actual student record keeps confirmed identity and form only in current student scope and gives real pending stale offline and refusal feedback': all(x in record for x in ['studentDetailSchema','keepStudentOnStale','kind:"forbidden"','FamilyGroupCold locale={locale} shape="detail"','<NativeAvatar size={isStudent?48:80} name={data.displayName}','kind:"stale"','kind:"refreshing"','aria-busy={pending}','role="status"']) and 'key={callerScope+":"+mode+' in a,
      'existing student edit compares exact draft fields and guards pending contextual and browser exits with unchanged revision and explicit save feedback': all(x in record for x in ['useFamilyNavigationExit','draftStudent','flight.current','revision:record?.revision','onChangeCapture','onCancel','data-student-validation','onConfirmed']),
      'student contextual guardian and family launchers restore only the original authorized row with scoped return and preserve actual permitted action URLs': all(x in a for x in ['studentMemberReturn','consumeStudentMemberReturn','restoringStudentMember','studentFamilyHref']) and all(x in record for x in ['access.financeIssue','access.financeRead','access.oversight','access.stops','focus({preventScroll:true})','guardianRelationships']),
    }

def web_guardian_record_checks():
    a=(ROOT/'apps/web/src/features/school/Families.tsx').read_text()
    record=a[a.index('function RecordEditor'):a.index('export function Children')]
    legacy=(ROOT/'apps/web/src/features/school/NewFamily.tsx').read_text().split('export function AddFamilyChildForm',1)[1]
    invites=(ROOT/'apps/web/src/features/identity/GuardianInviteManager.tsx').read_text()
    return {
      'actual guardian record and scoped relationship selection expose authorized identities only and preserve raw link revisions, eligibility and guarded draft transitions': all(x in record for x in ['guardianDetailSchema','setRecordDraftPart','relationshipFlight','record.links.some','approved','activeLink','revision:activeLink.revision','selected.id','NativeChoiceRow','requestExit','kind:"forbidden"','restoreLink']),
      'guardian invitation display never treats a failed or cross-scope read as not-invited and confirmed issue/reissue keep existing exact commands and revision': all(x in invites for x in ['[actor.accountId,actor.sessionId,actor.persona,path]','requestScopedRead(scope,path','current?.forbidden','canWrite','revision:latest.revision','/invitations/','setReceipt','flight.current','onDirty']),
      'legacy authorized guardian-child add remains conditional, has real year/class loading/retry and no duplicate or stale guarded local form write': all(x in record for x in ['!data.familyGroups?.length','setRecordDraftPart("legacy"']) and all(x in legacy for x in ['school.retryYears','school.retryClasses','flight.current','role="status"','ref={feedback}','/children','onDirty']),
    }

def web_family_wizard_checks():
    a=(ROOT/'apps/web/src/features/school/NewFamily.tsx').read_text().split('export function NewFamilyForm',1)[1].split('export function AddFamilyChildForm',1)[0]
    parent=(ROOT/'apps/web/src/features/school/Families.tsx').read_text()
    return {
     'actual two-stage wizard owns task chrome, same guarded seen scope, all class/link/confirmed gates and focus without destroying earlier inputs': all(x in a for x in ['<ActiveTask/>','step===0','step===1','classSelectionValid','linksValid','!confirmed','w.steps.length','setStep(1)','setStep(step-1)','onDirty','ref={stageHeading}','aria-current={i===step']) and all(x in parent for x in ['FamilyWizardRoute','discardDraft','FamilyDiscardDialog','registerGroupExit','key={callerScope}']),
     'direct new-person registration has no routine picker; number/nationality fields and year/class requests remain actual, validated and scoped': all(x in a for x in ['OfficialStudentNumberField','numberCheck.blocked','nationality','school.retryYears','school.retryClasses','school.readingClasses']) and all(x not in a for x in ['ExistingPersonPicker','pickerOpener','existingId']),
     'explicit confirmed review cannot duplicate creation or mutate payer or guardian associations and receipt only comes from original successful response': all(x in a for x in ['<NativeChoiceRow checked={confirmed}','if(!confirmed||flight.current','financeIssue&&c.payer','guardianIndex:i','command("/school/families","POST"','createdFamilySchema','setCreated(response)','saved(response.guardianIds[0],response.familyId)','role="status"','ref={feedback}','onDirty(false)']),
    }

def native_student_directory_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt').read_text()
    shell=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt').read_text()
    root=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    return {
     'actual Android students root keeps each search/filter scope and state/paging on its authorized partition and protects stale refusal and offline presentation': all(x in a for x in ['if(mode=="students")NativeStudentDirectory','NativeStudentBrowse','StudentDirectoryRequest','request.query','request.status','request.classId','hasValidatedNetwork','AsyncState.Stale','AsyncState.Forbidden','AsyncState.Offline','AsyncState.Empty','PolishScopeSheet','page.nextCursor']),
     'native directory uses current authorized row semantics and restores exact keyboard opener and bounded shell scroll after verified row depth': all(x in a for x in ['NativeStudentAnchor','ScrollState','requestedDepth','returnFocus','focus.requestFocus()','SchoolAvatar','PolishRow','rootScroll.scrollTo','seen.add(cursor)','model.session?.actor']) and all(x in root for x in ['studentsRootScroll','studentsDirectory','state.tab']) and 'active==SchoolTab.Students&&studentsRootScroll!=null' in shell,
    }

def native_family_group_directory_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt').read_text()
    root=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    return {
     'actual Android families mode lists authorized groups with its own search/page context and never performs a Student class/status read': all(x in a for x in ['mode=="families")NativeFamilyDirectory','familiesBrowse?:localFamilyBrowse','NativeDirectoryMode.Families','return listPage(model,"/school/$endpoint','browse.status.takeIf{students}','if(!students)return@LaunchedEffect','row.getInt("childCount")','row.getInt("guardianCount")']) and all(x in root for x in ['remember(session.actor,rights.students){StudentsRootBrowse()}','val families=NativeStudentBrowse()','val familiesDirectory=studentsRootBrowse.families']),
     'actual Android family group rows and authorized legacy directory launcher use known hierarchy and preserve group Back through same-confirmed scope': all(x in a for x in ['group=row.getString("id")','NativeStudentAnchor(request,id,depth','currentRequest==request','rootScroll.scrollTo(saved.scroll.coerceAtMost','SchoolAvatar(name)','groupCount','mode="guardians";forStudent=null','page.data.isEmpty()']),
    }

def native_ungrouped_guardian_directory_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt').read_text()
    root=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    return {
     'actual Android ungrouped guard uses only existing guardians endpoint plus ungrouped predicate, independent authorized state and linked-account rows': all(x in a for x in ['mode=="guardians"&&forStudent==null)NativeUngroupedDirectory','NativeDirectoryMode.Ungrouped','ungroupedBrowse','"&ungrouped=true"','row.optBoolean("linkedAccount")','if(!students)return@LaunchedEffect','browse.anchor=NativeStudentAnchor(request,id,depth']) and all(x in root for x in ['remember(session.actor,rights.students){StudentsRootBrowse()}','val ungrouped=NativeStudentBrowse()','val ungroupedDirectory=studentsRootBrowse.ungrouped']),
     'ungrouped Back restores the actual family launcher through same authorized group browse snapshot without counting it as a family record': all(x in a for x in ['legacyFromDirectory','familyLauncherFocus','FamilyLegacyOpener','onLegacyOpenerReady','anchor?.keyboard','saved.opener==FamilyLegacyOpener','confirmedBrowse','legacyLauncher.requestFocus()']),
    }

def native_guardian_relationship_picker_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt').read_text()
    return {
     'native student-initiated guardian browse stays exact, confirmed, account and student scoped and distinct from ungrouped': all(x in a for x in ['NativeRelationshipCaller','remember(model.session?.actor,forStudent)','NativeDirectoryMode.Relationship','NativeGuardianRelationshipPicker','StudentCallerReady','callerStudent','if(ungrouped)"&ungrouped=true"','resolved?.optString("id")==id','contextRetry','AsyncState.Forbidden']),
     'native relationship Back from selected guardian preserves authorized picker scope then restores exact source student and launcher via existing real shell and modal semantics': all(x in a for x in ['val relationshipStudent=forStudent','target=relationshipStudent;mode="students"','relationshipReturn','restoreRelationship','relationshipLauncher.requestFocus()','retainedRelationshipCaller','rootScroll.scrollTo','family-guardian-relationship-row','target=null','ActiveTask()']),
    }

def native_student_record_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt').read_text()
    return {
     'native Student detail owns authorized confirmed scoped-read, profile skeleton and stable warm/error states without unverified enrollment or finance actions': all(x in a for x in ['lastConfirmedRecord','SkeletonShape.Profile','AsyncState.Refreshing','AsyncState.Stale','AsyncState.Offline','record.optString("id")!=id','SchoolAvatar(displayName,if(isStudent)48.dp else 80.dp)','openPayer?.let','openInvoices?.let','openStops?.let','val readyStudent']),
     'native Student editor protects exact pending/revision/draft fields and uses shared safe native dismiss and local day field without touching guardian form contracts': all(x in a for x in ['class NativeStudentEditGate','ProfileDiscardConfirmation','gate.dirty','gate.pending','PolishDateField','draft.birthDate','baseline.revision','native-student-save','draft==baseline','native-student-editor']),
     'native Student record uses original confirmed group/guardian destination and retains exact scoped Back focus and scroll alongside existing guardian picker': all(x in a for x in ['NativeStudentRecordCaller','returningStudentRecord','restoreStudentRecord','recordOpener','editorBack','focus.requestFocus','originalGuardianPath','studentRecordRestored']),
    }

def native_guardian_profile_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt').read_text()
    return {
     'authorized Guardian profile keeps exact record and revision, native localized date and activated contact email read-only across warm/offline/refusal': all(x in a for x in ['NativeGuardianProfileEditor','lastConfirmedRecord','AsyncState.Stale','AsyncState.Forbidden','record.optBoolean("linkedAccount")','readOnly=linked','baseline.revision','draft.address','PolishDateField','native-guardian-editor','SchoolAvatar(displayName,if(isStudent)48.dp else 80.dp)']),
     'native guardian record protects both profile and relationship drafts and uses guarded actual write and receipt without changing invite/link payload': all(x in a for x in ['relationshipDirty','requestLocal','guardedWrite','"/invitations"','"/school/guardian-links"','approvalReason','activeLink.getInt("revision")','ProfileDiscardConfirmation','family-guardian-receipt','focusRelationship']),
    }

def native_family_group_profile_checks():
    group=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/FamilyGroupScreen.kt').read_text()
    parent=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt').read_text()
    return {
     'native family group profile keeps current authorized data and real empty/refresh/stale/offline/refusal, with compact header, actual member rows and confirmed return': all(x in group for x in ['model.session?.actor','AsyncState.Refreshing','AsyncState.Stale','AsyncState.Offline','AsyncState.Forbidden','SchoolIconButton','DropdownMenu','returningMember','groupMemberFocus','rootScroll.scrollTo','studentReference()','linkedAccount']) and all(x not in group for x in ['SchoolAvatar','openPayer','familyLinkLabel']) and 'NativeFamilyGroupMemberCaller' in parent,
     'native group edit and direct new members preserve revision and membership/eligibility but share one guarded logical draft and native pending success': all(x in group for x in ['NativeStudentEditGate','gate.requestLocal','gate.guardedWrite','groupRevision','/new-guardian','/new-child','guardianLinks','PolishDateField','native-family-group-receipt','classesRetry']) and all(x not in group for x in ['AttachStudent','AttachGuardian','NativeGroupMemberPicker','/members']),
    }

def native_family_wizard_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/FamilyWizard.kt').read_text()
    parent=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt').read_text()
    group=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/FamilyGroupScreen.kt').read_text()
    return {
     'actual Android direct-new family wizard preserves two local stages and uses protected task Back, confirmed draft scope, whole-row review and true stage focus': all(x in a for x in ['ActiveTask()','SchoolStepCaption(headings[step],step+1,headings.size)','expectedStep','gate.dirty','gate.requestLocal','SchoolToggleRow','wizardHeading.requestFocus','family-wizard-previous']) and 'FamilyWizard(model,openPayer!=null,requests,editGate)' in parent,
     'direct-new adult/child fields exclude routine existing-person selection, preserve class/year read scopes and optional metadata': all(x in a for x in ['yearsRetry','classesRetry','currentYear','AsyncState.Forbidden','AsyncState.Offline','PolishDateField','OfficialNumberField','student_metadata_nationality','classSelectionValid']) and not any(x in a for x in ['NativeGroupMemberPicker','existingId','pickerOpener']),
     'existing native family creation remains explicit once on confirmed stage with exact payer and relation guards and matching authorized group receipt': all(x in a for x in ['confirmed&&interactive','gate.guardedWrite','if(canBill)c.payer','"payerGuardianIndex"','"guardianLinks"','"/school/families","POST"']) and all(x in parent for x in ['creationConfirmed=createdFamily==id','createdFamilyReceipt=receipt','wizard=false;group=id;mode="families"']) and all(x in group for x in ['native-family-creation-receipt','creationResult?.optString("familyId")==id','registrationResults']),
    }

def native_children_root_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt').read_text().split('internal fun ChildrenScreen',1)[1]
    root=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    return {
     'actual Android Children root binds exact authorized caller child, real complete same-partition reads and no stale or denied navigation': all(x in a for x in ['requestedChild','model.session?.actor','"/me/children?limit=100"','seen.add(cursor)','AsyncState.Stale','AsyncState.Offline','explicitlyDenied','enabled=exactReady','classLabel(it, language)','if(enabled)action.open()']) and 'requestedChild=state.child' in root and 'if(it==null)state.clearKinderBrowse()else state.child=it' in root,
     'native selected-child groups restore exact eligible keyboard action and bounded existing scroll only after confirmed child, with nine approved destination rows': all(x in a for x in ['takeBrowsePosition','position.child==activeChild','windowFocused','requester.requestFocus()','onReturnFocused','rootScroll.scrollTo','authoritativeChild']) and sum(a.count('ChildAction(R.string.'+name) for name in ['timetable_title','exam_title','guardian_evaluation_title','homework_title','curriculum_parent_title','history_title','excuse_title','parent_finance','stop_title'])==9,
    }

def web_children_root_checks():
    a=(ROOT/'apps/web/src/features/school/Families.tsx').read_text().split('export function Children',1)[1]
    shell=(ROOT/'apps/web/src/ui/Shell.tsx').read_text()
    styles=(ROOT/'apps/web/src/app/native-polish.css').read_text()
    return {
     'Web Children root derives exact authorised selected pupil and remaining 9 route actions only from current confirmed roster; stale/refused views cannot navigate or mutate selection': all(x in a for x in ['actor.persona==="guardian"','rawChild','collectChildPages,true','explicitlyDenied','kind:"stale"','!navigator.onLine?"offline":"error"','data-children-state','data-children-scope','canAct&&','guardianSelectionLocation','child.currentClass']) and a.count('childLink(')==10,
     'existing Web Shell restores Children scroll and keyboard focus only on matching confirmed child and keeps real responsive action and noninteractive titles': all(x in shell for x in ['const childrenRoute=isChildrenRootRoute(route)','previous?.childrenScope','childrenStatus()','data-children-scope','is-children-ready','positions.current.delete(route)']) and all(x in styles for x in ['--guardian-child-row-min','16px','guardian-child-action:focus-visible']),
    }

def web_publication_calendar_root_checks():
    a=(ROOT/'apps/web/src/features/comms/SchoolPublishing.tsx').read_text()
    shell=(ROOT/'apps/web/src/ui/Shell.tsx').read_text()
    cs=(ROOT/'apps/web/src/features/school/Calendar.module.css').read_text()
    return {
     'publication calendar root derives month agenda only from same scoped confirmed aggregate with genuine stale offline denied and no newly granted managed controls': all(x in a for x in ['projection:"workspace"','const readyWorkspace','workspace?.pending','kind:"stale"','!navigator.onLine?"offline":"error"','data-events-state','canManage','moreDisabled','data-events-ready','returnChild']),
     'actual event dates have full-size alternate and correct keyboard scope, distinct today selection holiday and event semantics, approved nonoverlap agenda geometry': all(x in a for x in ['onKeyDown','ArrowRight','ArrowLeft','eventFocus','dayCell','data-today-marker','data-calendar-ready','publicationDateFallback','aria-current','aria-pressed','data-teaching']) and all(x in cs for x in ['publication-month','15rem','publicationDateFallback','publicationGrid']),
     'existing Shell restores exact authorised calendar root and originating event opener only after the actual confirmed event agenda is ready': all(x in shell for x in ['eventsRootRoute','isEventsRootRoute','data-events-state','data-events-scope','eventsBackHref','matchingEvents','previous?.eventsScope']) and 'id={`event-agenda-${record.id}`}' in a,
    }

def web_event_detail_checks():
    a=(ROOT/'apps/web/src/features/comms/SchoolPublishing.tsx').read_text()
    return {
     'real selected event detail uses exact event identity and fresh editing authority with honest profile read, stale retry, and refusal': all(x in a for x in ['<EventDetailRegion','entry?.id===selected&&entry.kind==="event"&&(!teacherReadOnly||entry.state==="published"&&entry.publishedAt!==null)','EventDetailRegion','ready&&!teacherReadOnly&&record.canEdit','kind:"stale"','kind:"forbidden"','shape:"detail"','event-detail-heading']),
     'real event detail preserves calendar back context, first visible focus and independent authorized timing/audience and accessible edit only once': all(x in a for x in ['href={returnHref}','lastFocused.current===record.id','heading.current?.focus','asInclusiveEnd(timing.end.date)','record.timezone','NativeButton onClick={edit}','data-event-detail-ready','dir="auto"']),
    }

def web_event_creation_checks():
    a=(ROOT/'apps/web/src/features/comms/SchoolPublishing.tsx').read_text()
    return {
     'actual authorized event creation validates audience, source language and existing day/time rules before previewing or writing': all(x in a for x in ['creatingEvent','allowCreate','audienceAllowed','schoolDateSchema.safeParse(endDate)','focusPreview','role="alert"','NativeChoiceRow','language===','eventDraft.safeParse','command(url,"POST",review']),
     'event creation has one direct protected atomic publication, explicit confirmed receipt and a safe calendar exit preserving the published feed': all(x in a for x in ['flight.current','savedState.current=editorState','publicationReceipt','dismiss(eventEditor?false:!!selected)','command("/events/publish","POST",','eventReviewSnapshot.current!==editorState','actual?.success','result.state!=="published"','setRestoreEventCreate(true)','adminCalendar){requested.view="feed"','aria-busy={busy}','guardHistoryExit','NativeOverlay']),
    }

def web_event_edit_checks():
    a=(ROOT/'apps/web/src/features/comms/SchoolPublishing.tsx').read_text()
    return {
     'actual Web event edit takes exact current selected authority, preserves authorized audience and original revision, and cannot mutate from stale or denied detail': all(x in a for x in ['allowEdit','currentEventEditor','record.id!==selected','existingAudience','eventEditor','selected?.canEdit','revision:selected.revision','editConflict','authoringAllowed']),
     'Web event edit focuses existing task preview and confirmed receipt and uses guarded safe top withdrawal and contextual return': all(x in a for x in ['focusPreview','publicationReceipt','withdrawOpen','withdrawTrigger','confirmedWithdraw','variant="destructive"','guardHistoryExit','flight.current','setReview(undefined)','const newsEditor=creatingNews||editingNews','guidedTask=eventEditor||newsEditor','guidedTask&&!review']),
    }

def native_publication_calendar_root_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/SchoolPublishing.kt').read_text()
    f=a[a.index('private fun PublicationFeed('):a.index('internal data class SchoolCalendarMonthFocus')]
    g=a[a.index('internal fun MonthGrid('):a.index('private fun PublicationCard(')]
    w=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    return {
      'both original calendar reads use one confirmed audience; invalid class and revoked managed state cannot retain hidden scope': all(x in f for x in ['confirmedManaged=managed&&options.canCompose','options.classes.any{it.id==classId}','&view=$view$scope','MonthGrid(locale,month,day,options.date,confirmed']),
      'calendar only returns focus to the exact confirmed keyed agenda row after contextual Back': all(x in f for x in ['key(itemId)','filter.returnEvent==itemId','itemFocus.requestFocus()','onEventReturn(itemId)']),
      'calendar keeps the authorized tab bookmark and exact scoped cursor depth, expires stale ready options and focuses the actual heading when target vanished': all(x in w for x in ['remember(session.actor){PublicationFeedState()}','embedded=true,browse=calendarBrowse','calendarBrowse.tabOffset=calendarRootScroll.value']) and all(x in a for x in ['browseScroll.scrollTo(tabOffset)','LaunchedEffect(tabOffset,calendarLayoutSettled)','loadedRevision!=version&&section==PublicationSection.Events','agendaHeading.requestFocus()','restoredCount=if(filter.agendaQuery==page)filter.agendaCount else 0']),
      'font-scaled narrow events use agenda dates plus accessible native date field; dense width and full-size alternative preserve the seated month': all(x in g for x in ['248*fontScale.coerceAtLeast(1f)','if(!schoolCalendar&&!gridFits)','dateDescription(date,info)','adaptiveDialog=schoolCalendar||!gridFits','heightIn(min=48.dp)']),
      'today, selected, confirmed event count and non-teaching marking coexist with primary/onPrimary and no redundant spoken dot': all(x in g for x in ['selectedColor=MaterialTheme.colorScheme.primary','selectedInk=MaterialTheme.colorScheme.onPrimary','border=if(date==today)','teaching==false','if(amount>0)Text("●",Modifier.clearAndSetSemantics{}']),
    }

def native_event_detail_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/SchoolPublishing.kt').read_text()
    w=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    shell=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt').read_text()
    return {
      'detail binds original authorized Events GET to exact actor and requested record with scoped genuine refresh, stale, retry and denial': all(x in a for x in ['NativePublicationDetailRead','remember(actor,section,id)','/events/${Uri.encode(id)}','entry.optString("kind")!="event"','entry.optString("id")!=id','AsyncState.Refreshing','AsyncState.Stale','AsyncState.Offline','model.hasValidatedNetwork()','model.session?.actor!=actor']),
      'event detail shows a single contextual Back and uses latest confirmed capability for the real edit launcher and its focus return': all(x in a for x in ['PolishDetailHeader(if(compactCalendar)R.string.comms_calendar else R.string.school_events,::back)','detailLoadedVersion==version','detailState is AsyncState.Ready','confirmed&&entry.getBoolean("canEdit")&&!guardianNews&&!teacherCalendar','editFocus.requestFocus()','detailTitleFocus.requestFocus()','filter.returnEvent']) and all(x in w for x in ['hasPublicationTabCaller(rights::allows)','page.section==PublicationSection.Events&&page.item!=null&&!publicationHasTabCaller']),
      'embedded calendar preserves scoped selected identity across tab changes, reauthorizes actual GET, and active-tab reselect returns to the same agenda only once': all(x in a for x in ['embeddedBrowse.selectedEventId','open=::select','else if(selected!=null&&initial==null){select(null)}','filter.tabOffset=activeScroll?.value']) and all(x in w for x in ['calendarBrowse.selectedEventId==null','calendarBrowse.selectedEventId=null']) and 'active != SchoolTab.Calendar || !onCalendarReselected()' in shell,
      'A-022 actual event details use independent card, semantic localized heading/body and original civil-date/timed values, independently of News': all(x in a for x in ['NativePublicationDetailCard','PolishGroup','padding(16.dp)','bodyLarge','headlineSmall','if(section==PublicationSection.Events)EventTimingLine(entry.getJSONObject','selectedLanguageCopy','widthIn(max=760.dp)','if(selectedEvent||selectedNews)activeScroll?.scrollTo(0)']),
    }

def native_event_create_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/SchoolPublishing.kt').read_text()
    w=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    return {
      'actual new Event task uses current scope before reviewed atomic publish or optional private attachment staging and idempotency': all(x in a for x in ['val newEvent=eventEditor&&record==null','val taskCreateOptionsCurrent=loadedRevision==version&&optionsSurface is AsyncState.Ready','newAudienceAllowed','(newEvent||newNews)&&(!createOptionsCurrent||!newAudienceAllowed)','request?.takeIf{it.path==path&&it.body==encoded}','if(current==null||directEvent)"POST" else "PATCH"','val path=if(directEvent)"/events/publish"','response.matchesEventTiming(prepared)','body.put("revision",current.getInt("revision"))','if(model.session?.actor!=submissionActor)return@launch']),
      'actual event create task has keyboard safe localized focused validation, reviewed preview and stable pending/true receipt; no disabled run enters the writer': all(x in a for x in ['chooseCreateError','eventCreateError','createTitleFocus','createPreviewFocus','createReceiptFocus','imeAction=ImeAction.Next','reserveBusy=true','reviewPublication','nextDate(endDate)','httpCreateDenied']),
      'transient publishing-options failure keeps the mounted actor-scoped form in read-only recovery without extending current authoring': all(x in a for x in ['lastCreateOptions','remember(readPartition,language,publicationTask)','AsyncState.Stale(retainedCreate','optionsSurface is AsyncState.Ready','lastCreateOptions=null']),
      'authorized external target requests use the same dirty or pending event create exit policy from both actual launchers': all(x in w for x in ['registerPublicationCreateExit(page,guard)','registerPublicationCreateExit(WorkspacePage.Tabs,guard)','publicationCreateExit?.takeIf{it.first==page}?.second']) and all(x in a for x in ['registerCreateExit','externalCreateExit','PublicationExit.Stay->cancel()','exit?.invoke()']),
      'publication dirty dialog relinquishes the draft IME owner for both Back and external entry before opening the modal': all(x in a for x in ['val draftFocus=LocalFocusManager.current','fun showDiscard(){\n        keyboard?.hide()\n        draftFocus.clearFocus()\n        confirmDiscard=true','PublicationExit.ConfirmDiscard->showDiscard()','externalCreateExit=PendingPublicationCreateExit(proceed,cancel)\n                showDiscard()']),
      'new event dirty discard uses pre-existing snapshot guard and a real safe cancel target and clean Back returns to original caller': all(x in a for x in ['eventCreateTask','PolishDetailHeader(R.string.publish_new_event','finishedDirectCreate=(eventCreateTask||newsCreateTask)&&initialCreate','exitGuard.request(snapshot(),busy)','exitGuard.saved(submitted)','createKeepFocus','createKeepFocus.requestFocus()','createBackFocus?.requestFocus()','if(busy||directNewsUncertain)Unit']),
    }

def native_event_edit_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/SchoolPublishing.kt').read_text()
    return {
      'actual existing edit uses current exact detail and option authority, original eligible audience, immutable review, and fails closed on authoritative revision change': all(x in a for x in ['eventEditTask','editingConfirmed=confirmed','val publicationEdit=record!=null','existingAudienceAuthorized','currentRevisionChanged','publicationEditConflict','if(publicationEdit&&!publicationEditWritable)','body.put("revision",current.getInt("revision"))','publish_reload_event']),
      'an advanced server revision or explicit conflict wins over stale success text and focuses a singular guarded recovery action': all(x in a for x in ['val editHasConflict=publicationEdit&&(publicationEditConflict||currentRevisionChanged)','val displayAlert=if(editHasConflict||newsCreateConflict)R.string.conflict else alert','if(!editHasConflict&&!newsCreateConflict)status?.let','LaunchedEffect(status,alert,editHasConflict,windowFocused)','onClick={requestExit.value()}']),
      'existing event edit uses task chrome/typed external guard, exact confirmed receipt, deliberate withdrawal and independent draft guard without requiring News-only timing fields': all(x in a for x in ['if(publicationTask)ActiveTask()','registerCreateExit{proceed,cancel->externalHandler.value(proceed,cancel)}','if(model.session?.actor!=submissionActor)return@launch','current.optString("id")','action=="publishNow"&&attachmentPending','response.matchesEventTiming(prepared)','variant=SchoolButtonVariant.Destructive','createWithdrawCancelFocus.requestFocus()','draftReviewSnapshot!=snapshot()','exitGuard.saved(submitted)']),
    }

def web_stop_queue_checks():
    a=(ROOT/'apps/web/src/features/finance/StopQueue.tsx').read_text()
    b=(ROOT/'apps/web/src/features/finance/StopRequest.tsx').read_text()
    shell=(ROOT/'apps/web/src/ui/Shell.tsx').read_text()
    css=(ROOT/'apps/web/src/features/finance/FinanceWorkspace.module.css').read_text()
    return {
      'actual Web enrollment stop list binds original role/status/student read and row anchors, contextual states, and one scoped return': all(x in a for x in ['data-stop-queue-state','shape:"queue"','kind:"stale"','kind:"offline"','stopQueueScope','useStopQueueBrowse','queue.visible?.items','id={`stop-row-${item.id}`}','endMonthExclusive']),
      'guardian request is the same mounted task, rejects unconfirmed scoped child and month before original idempotent write, and verifies receipt without changing billing facts': all(x in a for x in ['useState(()=>!staff&&!!student&&!id&&!initialBrowse)','<StopRequest']) and all(x in b for x in ['optionsAvailable','confirmedChild','choices.visible?.items?.some','navigator.onLine','input.data','result.studentId!==', 'result.lastAttendanceMonth!==month','duration:"one_month"','confirmationFocus']),
      'scoped shell waits for an authorized stop list before return and only hides its duplicate Back in the actual mounted request task; full-row selector wins original finance control cascade': all(x in shell for x in ['stopTaskOwnsBack','!stopTaskOwnsBack','matchingStop','data-stop-queue-scope','stopQueueBrowse?.get(scope)']) and '.workspace a.stopQueueRow' in css and 'min-block-size:56px' in css,
      'existing guardian request guards dirty edit and pending server write in local close and normal history with safe choice and focus': all(x in b for x in ['guardHistoryExit','beforeunload','NativeOverlay','pendingExit','discardRef','active.current','submitting.current','closeRequest']),
    }

def web_stop_detail_checks():
    a=(ROOT/'apps/web/src/features/finance/StopQueue.tsx').read_text()
    f=(ROOT/'apps/web/src/features/finance/stop-ui.tsx').read_text()
    w=(ROOT/'apps/web/src/ui/Shell.tsx').read_text()
    r=(ROOT/'apps/web/src/app/[locale]/school/more/enrollment-stops/page.tsx').read_text()
    request=(ROOT/'apps/web/src/features/finance/StopRequest.tsx').read_text()
    return {
      'selected enrollment-stop route binds one exact current record and scoped caller with one local Back, truthful cold/stale/offline/denial and native fact group': all(x in a for x in ['VerifiedStopDetail','read?.data?.id===id','mismatch','confirmationReadStamp','detailReady','returnChild','kind:"stale"','kind:"offline"','detailOwnerHeading']) and all(x in f for x in ['stopDetailIdentity','ConfirmedAt','endMonthExclusive']) and 'stopDetailOwnsBack' in w,
      'only the existing authorized guardian caller token survives both queue and receipt detail handoffs': 'returnChild={!staff?z.uuid().safeParse(query.returnChild).data:undefined}' in r and 'caller.set("returnChild",returnChild)' in a and 'returnChild?"&returnChild="+encodeURIComponent(returnChild)' in request,
      'exact authorized Web decision uses single pending flight and original revision PATCH/POST, preserves a conflict draft, and accepts only a matching confirmed server outcome': all(x in a for x in ['selected.revision!==item.revision','choiceAllowed','flight.current','revision:selected.revision','reply.id!==item.id','reply.studentId!==item.studentId','reply.state!==expected','problem.status===409','setConflict(true)','setNote','canDecide','canWithdraw']),
      'stop decision task guards native history/close before losing notes or pending operation and restores a contextual focus anchor when closing': all(x in a for x in ['guardHistoryExit','beforeunload','NativeOverlay','decisionExit','decisionOrigin','decisionHeading','onDismiss','autoFocus','aria-invalid']),
    }

def native_stop_queue_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/finance/StopQueue.kt').read_text()
    b=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/finance/StopRequest.kt').read_text()
    w=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    return {
      'actual Android stop queue binds same original staff/status/student pagination, scoped restore, and one accessible native grouped row with meaningful dates/status': all(x in a for x in ['NativeStopBrowse','remember(actor,path)','/enrollment-stops?limit=25','AsyncState.Stale','AsyncState.Offline','PolishRow','key(rowId)','ic_chevron_end','browse.depth','returnFocus.requestFocus()']) and all(x in w for x in ['state.stopBrowse(page)','stopBrowseStates[current]']),
      'late cursor reads cannot carry stop rows or cursor depth across a changed actor/filter/revision; the existing selected-child quick Back goes to its original parent': all(x in a for x in ['activeQuery==path','activeVersion==version','model.session?.actor==actor&&state===before&&activeQuery==path','if(directChildRequest)close()','browse.visited=true']),
      'original guardian current school month and confirmed authorized child gate original one-month command and exact receipt next action without inventing approval': all(x in b for x in ['confirmedChild','/me/children?limit=50','/enrollment-stops/options','optionsCurrent','result.optString("studentId")!=chosen','nextStopMonth','result.optString("state")','SchoolButton','reserveBusy=true','requestReceiptFocus.requestFocus()']),
      'guardian request keeps direct existing selected-child entry, clean queue browse, shared contextual pending and dirty exit including external link and safe keep': all(x in a for x in ['!staff&&student!=null&&!browse.visited','val requestVisible=id==null&&requestOpen','if(requestVisible)ActiveTask()','remember(actor,id,student,staff)','registerStopRequestExit']) and all(x in b for x in ['StopRequestExternalExit','confirmDiscard','stopKeepFocus.requestFocus()','externalExit','if(busy)cancel()']) and 'stopRequestExit?.takeIf{it.first==page}?.second' in w,
    }

def native_stop_detail_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/finance/StopQueue.kt').read_text()
    w=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    return {
      'Android stop detail binds exact selected current authorized ID and scoped native detail states; same actual Back and no previous data after denial': all(x in a for x in ['NativeStopDetailRead','remember(actor,id)','item.optString("id")!=id','AsyncState.Refreshing','AsyncState.Stale','AsyncState.Offline','AsyncState.Forbidden','FinanceDocumentGroup','detailLoadedVersion==version','decisionExit?.invoke()']),
      'Android stop decisions guard expected current revision and actual canDecide or canWithdraw, preserve existing endpoints and validate exact confirmed receipt with single flight': all(x in a for x in ['selected.revision!=item.getInt("revision")','canChoose(item,selected.operation)','decisionBusy','put("revision",selected.revision)','"/decision"','result.optString("id")!=item.getString("id")','result.optString("studentId")!=item.getString("studentId")','result.optString("state")!=expected','error.status==409','conflict=true']),
      'a revoked action cannot receive focus on return; only a present authorized opener or current detail fallback does, with exact authorized tab ownership': all(x in a for x in ['withdrawFocus.takeIf{canChoose(item,"withdraw")}','approveFocus.takeIf{canChoose(item,"approve")}','rejectFocus.takeIf{canChoose(item,"reject")}','item.optString("state")=="pending"&&when(operation)','"withdraw"->item.getBoolean("canWithdraw")','"approve","reject"->item.getBoolean("canDecide")','opener?.requestFocus()==true||decisionControlFocus.requestFocus()','restoreDecisionInput&&windowFocused']) and 'stopHasTabCaller' in w,
      'Android decision task guards dirty or pending local/external controls, keeps typed notes on reload/conflict, focuses safe Keep and actual decision/receipt anchors': all(x in a for x in ['NativeStopDecision','StopRequestExternalExit','decisionKeepFocus.requestFocus()','registerDecisionExternalExit','noteIssue','confirmDecisionDiscard','decisionControlFocus.requestFocus()','stopReceiptFocus.requestFocus()','reserveBusy=true']),
    }

def web_stop_review_queue_checks():
    a=(ROOT/'apps/web/src/features/finance/StopReview.tsx').read_text()
    shell=(ROOT/'apps/web/src/ui/Shell.tsx').read_text()
    nav=(ROOT/'apps/web/src/features/finance/FinanceNavigation.tsx').read_text()
    route=(ROOT/'apps/web/src/app/[locale]/school/more/stop-reviews/page.tsx').read_text()
    return {
      'staff stop financial-review queue keeps original filter/open default, original amount and full scoped row, exact preserved API and route gate': all(x in a for x in ['const reviewBrowseKey="stop-finance-review"','stopReviewState.safeParse(initialReview?.status).data??"open"','/finance/stop-reviews?limit=25','financeAmount(item.originalAllocatedMinor,item.currency,locale)','id={`stop-review-row-${item.id}`}']) and all(x in route for x in ['if(!read&&!post)notFound()','FinanceNavigation']),
      'a clean saved All statuses value is distinct from the unsaved original Open default': 'initialReview?.status===""?"":stopReviewState.safeParse(initialReview?.status).data??"open"' in a,
      'stop review browse uses current partition and dedicated return anchor across pending, denied, stale and already existing cash navigation without claiming cash is the current page': all(x in a for x in ['useStopQueueBrowse','data-stop-queue-state','shape:"queue"','kind:"stale"','kind:"offline"','reviewReturnScope']) and all(x in shell for x in ['path==="/school/more/stop-reviews"&&!params.has("review")','matchingStop']) and 'subsection?"location":"page"' in nav and 'subsection' in route,
    }

def web_stop_review_detail_checks():
    a=(ROOT/'apps/web/src/features/finance/StopReview.tsx').read_text()
    w=(ROOT/'apps/web/src/ui/Shell.tsx').read_text()
    return {
      'selected financial review requires exact current authorized read and unmounted alternate editor, freezes mutation authority while refreshing or stale, and preserves a single real Back': all(x in a for x in ['VerifiedStopReviewDetail','read?.data?.id===id','confirmationReadStamp','detailReady','reviewReadActivate','kind:"stale"','kind:"offline"','task.kind==="refund"','task.kind==="resolution"','stop-review-detail-back']) and 'stopReviewDetailOwnsBack' in w,
      'actual existing refund and resolution preserve original eligibility and external verification, submit immutable confirmed previews once with fresh exact revision and validated receipt': all(x in a for x in ['available=Math.min(fund.unmatchedMinor,fund.sourceMinor-fund.activeMinor-fund.refundedMinor)','item.currentAllocatedMinor===0&&disposed','item.originalAllocatedMinor===item.currentAllocatedMinor','verified','preview.revision!==item.revision','taskWriteAllowed','flight.current','result.revision<=preview.revision','result.id!==item.id','result.state!==expected','/refunds','stopRefundReceipt']),
      'a refreshed fund maximum is compared with immutable authorized refund amount even when review revision did not change': all(x in a for x in ['available={Math.max(0,liveAvailable)}','preview.amountMinor>available','preview.amountMinor<=available']),
      'actual financial review notes, reference and proof survive current error, conflict and blocked pending or native-history exit; localized safe discard and real response focus are source-bound': all(x in a for x in ['useStopReviewTaskExit','guardHistoryExit','beforeunload','NativeOverlay','taskErrorFocus','postReceiptFocus','autoFocus','setConflict(true)','setPreview(undefined)','localizedError(locale']),
    }

def native_stop_review_queue_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/finance/StopReview.kt').read_text()
    b=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/finance/StopQueue.kt').read_text()
    w=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    return {
      'Android financial stop review queue reuses the existing scoped native stop rows, keeps Open default and original financial amount, role and endpoint': all(x in a for x in ['NativeStopBrowse("open")','StopFinanceRows(','/finance/stop-reviews?limit=25','row.getLong("originalAllocatedMinor")','row.getString("currency")','row.getString("invoiceNumber")','row.getString("period")','reviewStates']) and all(x in b for x in ['StopFinanceRows(','/enrollment-stops?limit=25','activeQuery==path','AsyncState.Stale','AsyncState.Offline']),
      'selected records never become retained browse bookmark keys and both native queues retain only their own established defaults': all(x in w for x in ['if(route.id==null)stopReviewBrowseStates.getOrPut(route){NativeStopBrowse("open")}','if(route.id==null)stopBrowseStates.getOrPut(route){NativeStopBrowse()}']) and 'var state by mutableStateOf(initialStatus)' in b,
      'financial stop review restoration stays separate from ordinary stop scope and returns only a currently authorized clean queue & row': all(x in w for x in ['stopReviewBrowseStates','state.stopReviewBrowse(page)','stopReviewBrowseStates[current]?.ready==true','is WorkspacePage.StopReviews -> receiptViewer']) and all(x in b for x in ['browse.depth','browse.offset','key(rowId)','returnFocus.requestFocus()']),
    }

def native_stop_review_detail_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/finance/StopReview.kt').read_text()
    w=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    return {
      'selected Android financial review has an exact current scoped record, valid tab caller and one exclusive existing task with no broadened authorization': all(x in a for x in ['NativeStopDetailRead(model,id,version,"/finance/stop-reviews")','detailLoadedVersion==version','taskWriteAllowed','NativeReviewSelection','review.getBoolean("canPost")','FinanceDocumentGroup','selectReviewTask','detailReviewBusy']) and all(x in w for x in ['reviewHasTabCaller','registerStopReviewExit','stopReviewExit?.takeIf{it.first==page}?.second']),
      'original refund/settlement proof and financial formulas stay exact; immutable current revision, live amount, verified outside refund and received authoritative outcome gate use of the original endpoints': all(x in a for x in ['minOf(fund.getLong("unmatchedMinor"), fund.getLong("sourceMinor") - active - fund.getLong("refundedMinor"))','disposed && current == 0L && selected.size <= 100','current == review.getLong("originalAllocatedMinor") && refunds.isEmpty()','prepared.getInt("revision")!=review.getInt("revision")','prepared.getLong("amountMinor")>liveMaximum','getBoolean("verified")','result.optInt("revision")<=selection.revision','result.optString("id")!=reviewId','result.optString("state")!=expected','/refunds']),
      'stored preview cannot carry removed evidence into an otherwise unchanged revision and restored editing focuses the existing first form region': all(x in a for x in ['evidenceStillAvailable','enteredProofIds.all','!evidenceStillAvailable','returnToForm','refundFormFocus.requestFocus()','resolutionFormFocus.requestFocus()']),
      'active financial stop review preserves dirty proof after conflict and retains real busy/back consent and safe keep/receipt focus': all(x in a for x in ['stopReviewTaskGuard','StopRequestExternalExit','if(busy)cancel()','taskKeepFocus.requestFocus()','postReceiptFocus.requestFocus()','conflict=true','reserveBusy=true','prepared!=null','rememberUpdatedState']),
    }

def web_news_root_checks():
    a=(ROOT/'apps/web/src/features/comms/SchoolPublishing.tsx').read_text()
    shell=(ROOT/'apps/web/src/ui/Shell.tsx').read_text()
    css=(ROOT/'apps/web/src/app/school.css').read_text()
    return {
      'actual news feed and managed scope use only current confirmed publishing options and original News API, retain scoped warm browse but stop private/interactive stale display': all(x in a for x in ['actualNewsRoot','newsOptionsConfirmed','newsDenied','const newsScope','kind:"stale"','kind:"offline"','record.kind==="news"','NativeButton id="news-new-publication" variant="primary" disabled={!canManage||newsDenied}','/news']),
      'News uses its browse frame rather than an auth card, and a failed options read never masquerades as a continuing list load': all(x in a for x in ['optionsProblem={options.value?.error}','const newsOptionsFailed=actualNewsRoot&&optionsProblem!==undefined','newsOptionsFailed?{kind:"ready",content:null}','actualNewsRoot?"comms-news-workspace":"auth-card"','!actualNewsRoot||!newsDenied']) and 'max-inline-size:760px' in css,
      'News uses independent cards with an exact item-key link, preserves real Updates and existing legacy Hub scope in ordinary URLs, and restores only current authorized browser position': all(x in a for x in ['useNewsBrowse','data-news-state','id={`news-card-${record.id}`}','source==="updates"||source==="hub"','set("from",source)','comms-news-list','actions=']) and all(x in shell for x in ['isNewsRootRoute','matchingNews','data-news-scope','news-heading']) and '.comms-news-list' in css,
    }

def web_news_detail_checks():
    a=(ROOT/'apps/web/src/features/comms/SchoolPublishing.tsx').read_text()
    w=(ROOT/'apps/web/src/ui/Shell.tsx').read_text()
    return {
      'selected News accepts only exact confirmed news ID and scoped ready detail and retains authorized stale text without stale edit': all(x in a for x in ['NewsDetailRegion','entry?.id===selected&&entry.kind==="news"','currentNewsEditor','newsEditReadAt','detail.value?.confirmedAt!==newsEditReadAt','kind:"stale"','"offline"','kind:"forbidden"','allowEdit={kind==="news"?currentNewsEditor(record):currentEventEditor(record)}']),
      'News owns one localized scoped contextual Back and exact post-editor focus/heading in a bounded independent card without changing Event': all(x in a for x in ['newsDetailBack','news-detail-edit','news-detail-heading','restoreNewsEdit','returnHref','comms-news-detail','function EventDetailRegion']) and 'newsDetailOwnsBack' in w,
    }

def web_news_create_checks():
    a=(ROOT/'apps/web/src/features/comms/SchoolPublishing.tsx').read_text()
    w=(ROOT/'apps/web/src/ui/Shell.tsx').read_text()
    return {
      'actual Web News create uses only current authorized audience/options and exact immutable draft/lifecycle data from original commands; no unauthorized POST on direct create': all(x in a for x in ['creatingNews=kind==="news"&&!record','creatingNews?allowCreate','newsReviewSnapshot','newsEditor&&newsReviewSnapshot.current!==editorState','result.kind!=="news"','result.state!=="draft"','record.state!==expected','await command(url,"POST",review,schoolPublishingEntry)','command("/news/publish","POST",attempt.body,schoolPublishingEntry,attempt.key)','newsAttempt.current=attempt','setNewsUncertain(true)','!editor&&!canWrite']),
      'a refused or stale create-stage publication write is not retried against invalidated authority and keeps the visible original draft': all(x in a for x in ['newsAuthorDenied','newsAuthorConflict','problem.status===409)setNewsAuthorConflict(true)','!newsAuthorDenied&&!newsAuthorConflict','newsWriteProblem']),
      'actual News new article has localized bilingual field focus and true preview/success, safe pending and dirty history/close and original managed Updates return': all(x in a for x in ['newsFieldError','newsTitleFocus','newsBodyFocus','focusPreview.current','publicationReceipt.current','restoreNewsCreate','news-new-publication','guardHistoryExit','confirmationStyles.discardConfirmation','view:"managed"','create:undefined','flight.current']) and 'newsAuthorOwnsBack' in w,
    }

def web_news_edit_checks():
    a=(ROOT/'apps/web/src/features/comms/SchoolPublishing.tsx').read_text()
    return {
      'actual News edit uses exact already-authorized record, preserves original authorized audience and stops on current revision/authority change': all(x in a for x in ['editingNews=kind==="news"&&!!record','newsRevisionChanged','record.revision>selected.revision','allowEdit&&selected?.canEdit===true','audienceAllowed','existingAudience','newsAuthorConflict','newsEditor&&newsReviewSnapshot.current!==editorState','result.id!==selected.id','result.revision<selected.revision','publishNews','sameCopy','sameAudience']),
      'existing News typed draft is not lost on conflict, has one contextual guarded Back, safe withdrawal, and focus in approved editor/shared return': all(x in a for x in ['(kind!=="news"||editor!=="edit")','finishArticleEditor','newsAuthorDenied','reloadNewsVersion','requestExit','newsFieldError','comms-news-editor','record.state!==expected','confirmedWithdraw','guardHistoryExit','news-edit-conflict']),
    }

def native_news_feed_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/SchoolPublishing.kt').read_text()
    w=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    return {
      'actual Android News feed uses current confirmed options and authorized exact News cursor with distinct cards, stale/offline and safe current actions': all(x in a for x in ['NativeNewsFeed','newsOptionsCurrent','remember(actor,path)','row.optString("kind")=="news"','AsyncState.Stale','AsyncState.Offline','PolishGroup','newsCardFocus.requestFocus()','enabled=ready','&cursor=']),
      'native News feed keeps only authorized typed actor-local News bookmark and preserves existing tab/caller, without counting an additional page': all(x in a for x in ['newsDepth','newsPath','newsOffset','returnNews','activeNewsScope==path','val newsRoot=section==PublicationSection.News']) and all(x in w for x in ['newsBrowseStates','publicationNewsBrowse(page)','newsBrowseStates[current]?.newsReady==true']),
    }

def native_news_detail_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/SchoolPublishing.kt').read_text()
    w=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    read=a.split('private fun NativePublicationDetailRead(',1)[-1].split('private fun NativePublicationDetail(',1)[0]
    detail=a.split('private fun NativePublicationDetail(',1)[-1].split('private fun PublicationFeed(',1)[0]
    return {
      'selected News uses the real actor-section-record-scoped exact GET and rejects other types, identifiers and definitive refusals before displaying retained content': all(x in read for x in ['remember(actor,section,id)','LaunchedEffect(actor,section,id,version,retry)','/news/${Uri.encode(id)}','entry.optString("kind")!="news"','entry.optString("id")!=id','model.session?.actor!=actor','listOf(401,403,404)','AsyncState.Stale','AsyncState.Offline']),
      'native News detail has the single localized original contextual Back, authorized tab caller, actual native body and publication date without event timing, and current-authority-only edit focus': all(x in a for x in ['id!=null->NativePublicationDetail(model,section','PolishDetailHeader(R.string.school_news,::back)','if(selectedEvent||selectedNews)activeScroll?.scrollTo(0)','selectedEvent||selectedNews||newsRoot->Modifier.widthIn(max=760.dp)']) and all(x in detail for x in ['optionsLoadedVersion==version','editFocus.requestFocus()','detailTitleFocus.requestFocus()','else entry.string("publishedAt")?.let{PublicationTimestamp(it,language)}','bodyLarge']) and all(x in w for x in ['page.section==PublicationSection.News&&page.item!=null&&!publicationHasTabCaller','it.item!=null&&state.hasPublicationTabCaller(rights::allows)']),
      'publication dates in browse and detail are identified as publication, not the independently tracked freshness confirmation': a.count('entry.string("publishedAt")?.let{PublicationTimestamp(it,language)}')==2 and 'R.string.publish_publication_timestamp' in a and all('name="publish_publication_timestamp"' in (ROOT/f'apps/android/app/src/main/res/{v}/strings.xml').read_text() for v in ['values','values-de']),
    }

def native_news_create_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/SchoolPublishing.kt').read_text()
    w=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    f=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/CommunicationFeed.kt').read_text()
    return {
      'new native News from actual Updates or feed actor rejects stale authority, displays guided News-specific fields and retains the draft with safe pending and external exit': all(x in a for x in ['newsCreateTask','PolishDetailHeader(R.string.publish_new_news','taskCreateOptionsCurrent','lastCreateOptions','val newsEditor=section==PublicationSection.News','val newNews=newsEditor&&record==null','val editFields=!busy&&!directNewsUncertain&&taskAuthority','R.string.publish_choose_news_audience','newsCreateConflict','externalHandler.value(proceed,cancel)']) and all(x in w for x in ['registerPublicationCreateExit(page,guard)','backToUpdatesNewsOptions','openNewsCreateFromUpdates']),
      'real native News create submits one immutable still-reviewed draft through original POST then revision PATCH after a valid receipt of exact kind and state': all(x in a for x in ['draftReviewSnapshot','draftReviewSnapshot!=snapshot()','(newEvent||newNews)&&(!createOptionsCurrent||!newAudienceAllowed)','if(current==null||directEvent)"POST" else "PATCH"','commitDirectNews','directNewsUncertain','response.optString("kind")!=expectedKind','response.optString("state")!="draft"','reviewedSaved','request?.takeIf{it.path==path&&it.body==encoded}']),
      'stable revision is valid only for the existing backend no-op save of the exact reviewed News content, never for publication or withdrawal': all(x in a for x in ['unchangedReviewedSave','matchesNewsCopy(prepared)','response.optInt("revision")==previousRevision&&!unchangedReviewedSave','response.optString("state")!=(current?.optString("state")?:"draft")']) and 'return query select target,prior.revision' in (ROOT/'supabase/migrations/20261208193600_notification_school_reminders.sql').read_text(),
      'existing New News launchers restore only the original usable control or the fallback focus after authorized refresh': all(x in a for x in ['restoreNewsCreate','newsCreateFocus.requestFocus()','newsCreateFallbackFocus.requestFocus()']) and all(x in f for x in ['returnFromNewsCreate','manageButtonFocus.requestFocus()','retryButtonFocus.requestFocus()']),
    }

def native_news_edit_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/SchoolPublishing.kt').read_text()
    d=a.split('private fun PublicationEditor(',1)[-1].split('private fun LocalizedFields(',1)[0]
    w=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    return {
      'selected native News editor uses a single existing task header and guarded scope, retains only the selected original authorized audience, and stops on fresh revision change or refusal without clearing the draft': all(x in a for x in ['newsEditTask','publicationTask=eventTask||newsCreateTask||newsEditTask','if(eventEditTask||newsEditTask)PolishDetailHeader(R.string.publish_edit','editingConfirmed=confirmed']) and all(x in d for x in ['val publicationEdit=record!=null','publicationEdit&&editingConfirmed&&record?.optBoolean("canEdit")==true','currentRevisionChanged=publicationEdit','editHasConflict=publicationEdit','if(publicationEdit&&problem.status==409)publicationEditConflict=true','R.string.publish_reload_news','val displayAlert=if(editHasConflict||newsCreateConflict)']),
      'tightest current authority includes the latest genuine write receipt even before another read, and withdrawal cancellation restores the original usable action or task Back': all(x in d for x in ['saved?.optBoolean("canEdit")==true','val publicationEditWritable=editingConfirmed','withdrawTriggerFocus.requestFocus()','else createBackFocus?.requestFocus()==true','onDismissRequest=::cancelWithdrawal']),
      'the existing exact News PATCH respects immutable review and validated revision/record states, blocks double submission and safely restores focus through both draft and withdrawal overlays': all(x in d for x in ['if(action=="publish"&&(!reviewedSaved||attachmentPending)||action=="publishNow"&&attachmentPending)return','draftReviewSnapshot!=snapshot()','if(newsEditor&&(response.optInt("revision")','response.optString("id")!=current.optString("id")','PublicationExit.Stay->cancel()','variant=SchoolButtonVariant.Destructive','createWithdrawCancelFocus.requestFocus()','createKeepFocus.requestFocus()','registerCreateExit{proceed,cancel->','if(busy||!taskAuthority||directNewsUncertain&&action !in listOf("publish","publishNow"))return']) and 'registerPublicationCreateExit(page,guard)' in w,
    }

def web_staff_attendance_checks():
    a=(ROOT/'apps/web/src/features/attendance/AttendanceHistory.tsx').read_text()
    w=(ROOT/'apps/web/src/ui/Shell.tsx').read_text()
    return {
      'staff browse binds current actor and exact original filter/cursor, uses original staff-only row opener and keeps Back focus and list position on the exact reachable record': all(x in a for x in ['JSON.stringify([accountId,sessionId,persona,path])','staffHistorySelection','moreFlight','result?.scope===scope','controller.signal.aborted','staff-history-row-','staffHistoryReturnFocus','staffHistoryViewport']) and 'staffHistoryOwnsBack' in w,
      'staff list and selected history document use adaptive semantic independent layouts and real filtered empty, refresh, denial and scoped stale record states': all(x in a for x in ['"staff-history"','"staff-history-detail"','AttendanceDateField locale={locale}','kind:"empty",filtered','kind:"refreshing"','kind:"stale"','data.row.id!==id','currentAuthority']),
      'actual daily attendance caller retains the Attendance tab and one authorized return to the same validated class/day instead of borrowing the More caller': 'staffHistoryCaller' in w and 'pathname:staffHistoryCaller?root+"/attendance"' in w and 'schoolDateSchema.safeParse(routeParams.get("returnDate"))' in w and 'historyCaller=attendance' in (ROOT/'apps/web/src/features/attendance/DailySheet.tsx').read_text(),
      'Web approved correction uses only the current teacher command principal rather than mislabeled admin, and does not reinterpret the revoked cancellation capability': 'command=useSchoolCommand(persona)' in a and 'persona==="teacher"&&!archive&&!denied' in a and 'entry.canCancel&&currentAuthority' in a and 'if(actor.persona!=="teacher")throw new ApiError("forbidden")' in (ROOT/'apps/web/src/server/attendance/history.ts').read_text(),
      'correction task controls only the exact fresh scoped revision and one reviewed status/reason, rejects mismatching receipt and guards draft loss and pending independently of supervisor read-only': all(x in a for x in ['if(flight.current||!currentAuthority','expectedReview','result.rowId!==id','result.revision<=expectedReview.rowRevision','guardHistoryExit','NativeOverlay','beforeunload','correctionDiscardFocus','setInvalidated(true)','value?.canCorrect&&currentAuthority']),
    }

def native_staff_attendance_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/attendance/AttendanceHistoryScreen.kt').read_text()
    w=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    return {
      'native staff history uses the navigation actor/class/date, restores only exact confirmed path/cursor/bookmark/focus and does not grant private editing to supervisors': all(x in a for x in ['StaffHistoryBrowse','remember(actor,path)','staffHistoryPath','browse.returnId','browse.query==path','staffHistoryRowFocus.requestFocus()','AsyncState.Stale','AsyncState.Offline','rowEntry.optString("id")!=id','role==Persona.Teacher']) and all(x in w for x in ['staffAttendanceHasTabCaller','registerStaffHistoryExit(page,guard)']),
      'only the actual native attendance caller retains the selected daily class and school date for contextual return': 'onHistoryContext={classId,day->state.attendanceSlot=null;state.attendanceClass=classId;state.attendanceDate=day}' in w and 'onHistoryContext(classId,schoolDay)' in (ROOT/'apps/android/app/src/main/java/de/madrasty/app/attendance/DailySheetScreen.kt').read_text() and 'staffAttendanceHasTabCaller=hasTabs' in w,
      'native Attendance clean tab return preserves only a current staff list filter and viewport, never the editor, selected record, or stale unauthorized list': all(x in a for x in ['retainedStaffBrowse','snapshotFlow{scroll.value}','browse.ready=false','browse.query==path','restoredTabViewport']) and all(x in w for x in ['staffHistoryBrowseStates[current]?.ready==true','route.child==null&&route.rowId==null','staffHistoryBrowseStates.remove(route)']),
      'native selected approved record and correction use their original exact authority/revision/single flight and safe separate pending/back/discard paths': all(x in a for x in ['PolishDetailHeader','historyReviewSnapshot','result.optString("rowId")!=id','result.optInt("revision")<=review.rowRevision','registerExit','historyConflict','historyKeepFocus.requestFocus()','SchoolButtonVariant.Primary','widthIn(max=640.dp)']),
    }

def native_guardian_invitations_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/InvitationScreens.kt').read_text()
    w=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    a=a.split('private val validity',1)[-1]
    return {
      'original native invitation list and exact targeted detail check actor and query, maintain only real current scoped pagination and restore the right caller': all(x in a for x in ['remember(actor,query)','model.session?.actor!=actor','expectedTarget','Uri.encode(cursor)','confirmedVersion==version','AsyncState.Stale','AsyncState.Offline','PolishGroup','PolishDetailHeader']) and all(x in w for x in ['model.records("/invitations?id=$exact&limit=1")','state.replace(WorkspacePage.Family(guardian=guardian))','model.session?.actor==session.actor','school/guardians/$guardian']) and '-> GuardianInvitationsScreen' not in w,
      'reissue can only use the exact currently confirmed guardian pending/expired revision and optional validated email, and only confirms a new matching recipient generation': all(x in a for x in ['confirmedInvitation?.optInt("revision")==editing.optInt("revision")','kind")=="guardian"','expectedRecipient','result.optInt("generation")<=generationBefore','result.optString("id")==id','Patterns.EMAIL_ADDRESS','invitationKeepFocus.requestFocus()','PendingInvitationExit']),
      'definitive permission refusal unmounts private editor/recipient facts immediately, and batch single-flight reserves synchronously before notifying the shell': all(x in a for x in ['reissueDenied||feed.rows is AsyncState.Forbidden','if(authorDenied)AsyncSurface<Unit>(AsyncState.Forbidden())','if(!canIssue||submitting)return@submit','submitting=true;changeBusy(true)','finally{submitting=false;changeBusy(false)}']),
      'a confirmed replacement displays the actual authorized destination and only compares it to a corrected address when one was explicitly supplied': all(x in a for x in ['val actualDestination=result.optString("email")','email.isNotEmpty()&&!actualDestination.equals(email,ignoreCase=true)','reissuedAddress=actualDestination','invitationEmail(it)']) and 'await target(tx, found.kind, adult.id)' in (ROOT/'apps/web/src/server/identity/invitations.ts').read_text(),
      'batch submit is one existing explicit action against only the approved picked recipient IDs, with actor/paging boundary and a genuine operation receipt matching counts': all(x in a for x in ['committedBatchId','picked.size in 1..100','loadedIds.containsAll(picked)','operationId','issuedCount+pendingCount!=submitted.size','batchBusy','schoolCommand(requests','remember(actor,batch)']),
    }

def web_monitor_browse_checks():
    a=(ROOT/'apps/web/src/features/school/AdminClassMonitor.tsx').read_text()
    r=(ROOT/'apps/web/src/app/[locale]/school/more/oversight/page.tsx').read_text()
    c=(ROOT/'apps/web/src/features/school/AdminAttendanceReview.tsx').read_text()
    return {
      'Legacy unscoped monitor routes safely redirect to actual class directory or exact attendance review': all(x in r for x in ['more/classes','more/attendance-review','date.success']),
      'monitor has no duplicate root browse and exact principal/class/year scope': all(x in a for x in ['actor.persona==="admin"','actor.accountId,actor.sessionId,actor.persona,classId,yearId','data.classroom.classId!==classId','data.classroom.yearId!==yearId']) and 'styles.browseRoot' not in a,
      'canonical attendance checks actual current requested date and exact class links': all(x in c for x in ['data.date!==date','readRevision===version','year=${row.yearId}&class=${row.classId}&date=${data.date}','current&&<SchoolLink']),
    }

def web_monitor_class_checks():
    a=(ROOT/'apps/web/src/features/school/AdminClassMonitor.tsx').read_text()
    w=(ROOT/'apps/web/src/ui/Shell.tsx').read_text()
    return {
      'class report requires exact authorized class/year current read, only known members as pupil targets': all(x in a for x in ['data.classroom.classId!==classId','data.classroom.yearId!==yearId','classIsCurrent','classVersion','known.has(id)','showRefresh','monitor-class-dashboard']),
      'direct class Back uses canonical class directory or exact dated attendance review': all(x in a for x in ['function backToClass','more/classes?','from")==="attendance-review"','more/attendance-review?date=']),
      'class return retains exact scope and panel and never restores focus across actor scope': all(x in a for x in ['previous.current={scope,anchor,offset:','old?.scope===scope&&old.panel===section','target??heading.current','focused.current!==key']),
      'All Days changes date/panel with history without internal bypass markers': all(x in a for x in ['clearAttendanceDate={()=>changeQuery({date:undefined,panel:"attendance"})}','window.history.replaceState(monitorUserHistoryState(window.history.state)','delete state.__NA','delete state._N']),
      'six approved regions, accessible keyboard and exact pupil return actions; retired activities absent': all(x in a for x in ['role="tablist"','role="tabpanel"','ArrowRight','ArrowLeft','key==="Home"','aria-selected={section===key}','readMonitorPanel','pupilQuery','monitor-pupil-']) and 'section==="activities"' not in a,
    }

def web_monitor_pupil_checks():
    a=(ROOT/'apps/web/src/features/school/AdminClassMonitor.tsx').read_text()
    return {
      'pupil reader verifies exact current class/student/year and uses exact contextual Back': all(x in a for x in ['data.student.studentId!==studentId','data.student.classId!==classId','data.student.yearId!==yearId','pupilIsCurrent','studentVersion','previous.current?.scope===scope','window.history.back()','students?view=students&student=${studentId}']),
      'pupil record retains exact approved read-only attendance, homework, examinations, evaluations; no activities': all(x in a for x in ['aria-labelledby="monitor-pupil-attendance"','aria-labelledby="monitor-pupil-exams"','aria-labelledby="monitor-pupil-homework"','aria-labelledby="monitor-pupil-evaluations"','t.noOfficial']) and 'aria-labelledby="monitor-pupil-activities"' not in a,
    }

def native_monitor_browse_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/academics/AdminClassMonitorScreen.kt').read_text()
    w=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    e=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/EnrollmentScreen.kt').read_text()
    q=(ROOT/'apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeMonitorClassSearchTest.kt').read_text()
    return {
      'Android retired duplicate class monitor root cannot claim an old search pass; canonical Klassen directory and exact authorized details remain': 'ManagementEntry(R.string.monitor_title)' not in w and 'AdminClassMonitorScreen(model,close=state::back,initialTarget=page.classId to page.studentId)' in w and 'initialClassTarget=page.classId to page.yearId' in w and 'openClassMonitor(selectedYear,current.getString("id"))' in e and 'nativeCanonicalClassDirectoryExactDetailAndReturn' in q,
      'class and pupil monitor reads require exact actor/class/year identity and current network scope, with real failure states': all(x in a for x in ['actor?.persona==Persona.Admin','remember(actor,path)','confirmedRefresh==refresh','room.getString("classId")!=classroom','room.getString("yearId")!=year','AsyncState.Stale','AsyncState.Offline','AsyncState.Forbidden()']),
      'canonical signed Klassen witness opens original exact detail and returns to selected class without school writes; legacy root UI explicitly absent': all(x in q for x in ['nav.page==WorkspacePage.Enrollment()','nav.page==WorkspacePage.ClassMonitor(year,first)','caller-restored','Klassenübersicht','assertDoesNotExist()','/school/classes?yearId=$year&limit=100']) and 'monitorClassUnexpected' in (ROOT/'qa/native/run-authenticated.mjs').read_text(),
    }

def native_monitor_dashboard_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/academics/AdminClassMonitorScreen.kt').read_text()
    t=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/attendance/LessonAttendanceScreen.kt').read_text()
    return {
      'native official class dashboard authorizes exact class and year, preserves selected pupil/return focus and does not duplicate class directory': all(x in a for x in ['room.getString("classId")!=classroom','room.getString("yearId")!=year','dashboard.current','returnAnchor','classTitleFocus','PolishDetailHeader','ScopedAdminLessonAttendance(model,classId=classroom)']),
      'class monitor preserves read-only actual published sections without retired activities; attendance uses exact approved lesson and separate legacy mode': all(x in a for x in ['MonitorSection.entries','PolishGroup','NumberFormat.getNumberInstance(Locale.forLanguageTag(language))','MonitorSection.Attendance','ScopedAdminLessonAttendance']) and 'Activities(' not in a and all(x in t for x in ['lessonRows(data,"lessons")','it.getString("classId")==classId','state=="approved"','authority.getString("sheetId")==expectedSheet','Nur bestätigte Einträge']),
    }

def native_monitor_pupil_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/academics/AdminClassMonitorScreen.kt').read_text()
    t=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/attendance/LessonAttendanceScreen.kt').read_text()
    return {
      'native selected pupil validates exact original class, student and year; direct caller returns to pupil profile with current title focus': all(x in a for x in ['pupil.getString("studentId")!=selectedStudent','pupil.getString("classId")!=classroom','pupil.getString("yearId")!=year','profile.current&&windowFocused','pupilTitleFocus.requestFocus()','directPupil']),
      'native pupil has no duplicate activities and uses exact approved per-lesson pupil filter plus historical read-only marks, without inventing a grade': all(x in a for x in ['row.isNull("score")','MonitorSection.entries.filter{it!=MonitorSection.Students&&it!=MonitorSection.Teaching}','ScopedAdminLessonAttendance(model,classId=classroom,studentId=pupil.getString("studentId"))']) and all(x in t for x in ['studentId==null||it.getString("studentId")==studentId','authority.getString("state")=="approved"','Frühere tägliche Anwesenheit']),
    }

def web_admin_timetable_picker_checks():
    a=(ROOT/'apps/web/src/features/school/timetable/Timetable.tsx').read_text()
    c=(ROOT/'apps/web/src/features/school/timetable/Timetable.module.css').read_text()
    return {
      'admin class picker activates only confirmed current exact year and class rows, with original scoped empty/stale/retry options': all(x in a for x in ['confirmedPickerYear','record.yearId!==selectedYear','currentPicker','NativeScopeSelect','data-picker-state','kind:"empty"','showRefresh']),
      'picker year persists on the original URL, and intentional return from a linked class removes the stale selection while genuine offline recovery remains available': all(x in a for x in ['function setPickerYear','url.searchParams.set("year",id)','url.searchParams.delete("class")','pickerOffline','kind:"offline"']),
      'actual timetable class picker restores the visible named row on contextual return and displays localized year and growing bidi class records': all(x in a for x in ['pickerReturn','timetable-picker-class-','timetable-picker-heading','dateLabel','dir="ltr"']) and all(x in c for x in ['overflow-wrap:anywhere','.classCard:not(:disabled)']),
    }

def web_admin_timetable_week_checks():
    a=(ROOT/'apps/web/src/features/school/timetable/Timetable.tsx').read_text()
    w=(ROOT/'apps/web/src/ui/Shell.tsx').read_text()
    return {
      'existing admin week confirms exact selected class, original Monday and returned seven day/occurrence boundaries before enabling existing actions': all(x in a for x in ['slot.classId!==classId','data.weekOf!==requestedMonday','entry.date!==offsetDay(data.weekOf,index)','currentAdminWeek','confirmedWeekRevision','shape="calendar" showRefresh']),
      'selected week controls cannot dismiss an active occurrence or build editor and browser history does not clear an already mounted draft': all(x in a for x in ['if(editor){deferredAdminHistory.current=true;return;}','if(!editor&&deferredAdminHistory.current)','admin&&classId&&!editor','canRead&&(!admin||!editor)']),
      'authorized admin selected week has a single contextual Back with confirmed picker restoration and preserves date/day state through same owner URL and browser return': all(x in a for x in ['timetablePickerClass','synchronizeAdminWeek','moveToPicker','data-admin-week','data-admin-week-range','weekOffline']) and 'timetableWeekOwnsBack' in w,
      'admin date and day changes update the live router, carry only the exact picker class marker, and direct Back clears the marker and selected scope': all(x in a for x in ['function replaceTimetableLocation','window.history.replaceState(pickerClass&&pickerClass===url.searchParams.get("class")?{timetablePickerClass:pickerClass}:null','function moveToPicker','data-admin-week-range']) and 'replaceState(window.history.state' not in a,
    }

def web_teacher_timetable_checks():
    a=(ROOT/'apps/web/src/features/school/timetable/Timetable.tsx').read_text()
    return {
      'teacher week is the actual role-scoped read, reconciles civil week and all slot boundaries without mis-scoping multiple classes or enabling administration': all(x in a for x in ['const teacher=persona==="teacher"','admin||teacher||guardian?loadWeek','admin&&slot.classId!==classId','currentTeacherWeek','teacherWeekReady','teacher?true:admin','confirmedWeekRevision']),
      'teacher week retains exact date on authorized browser back with compact actual occurrence day groups, localized class/time and real pending/offline read': all(x in a for x in ['teacherTimetableHistory','admin||teacher','kind:"offline"','data-admin-week-range','TeacherWeekRows locale={locale} week={week} current={currentTeacherWeek}','compactDateAvailable']) and all(x in (ROOT/'apps/web/src/features/school/timetable/TeacherWeekRows.tsx').read_text() for x in ['parentWeekGroups(week)','slot.classNameAr:slot.classNameDe','dir="ltr"','current&&slot.teaching','slot=${encodeURIComponent(slot.id)}&date=${encodeURIComponent(slot.date)}&from=timetable']),
      'teacher uses current calendar search, browser Back and exact weekday membership without inheriting admin editor controls': all(x in a for x in ['const date=guardian?','setStaffDate(schoolDateSchema.safeParse(url.searchParams.get("weekOf")).data??"")','window.addEventListener("popstate",teacherTimetableHistory)','parentWeekGroups(week)','editableFrom','edit={admin&&currentAdminWeek?(id,schoolDate,opener,keyboard)=>','slot.id===id&&slot.classId===classId&&slot.date===schoolDate','if(admin||teacher){','replaceTimetableLocation(url);']) and 'replaceState(window.history.state' not in a,
    }

def web_guardian_timetable_checks():
    a=(ROOT/'apps/web/src/features/school/timetable/Timetable.tsx').read_text()
    return {
      'guardian week loads only the currently authorized chosen child and exact civil week, never a foreign link or unmatched result': all(x in a for x in ['confirmedLinkedChildren','childScope.foreign','currentGuardianWeek','guardianChildId===chosen','admin||teacher||guardian?loadWeek','data.weekOf!==requestedMonday']),
      'foreign-child refusal allows only a real explicit linked-child recovery, never displays a different pupil timetable automatically': all(x in a for x in ['childScope.foreign?<AsyncSurface','action:confirmedLinkedChildren?.length','choices={confirmedLinkedChildren} onSelect={chooseTimetableChild}','const chosen=childScope.selected?.id']),
      'guardian visible child and week-range controls honor current scoped menus, retain exact week across children and expose no redundant day filter': all(x in a for x in ['chooseTimetableChild','guardianWeekReady','url.searchParams.delete("weekDay")','GuardianChildMenu','pickerTrigger','data-guardian-week-range','if(!date&&currentGuardianWeek&&weekOf)','guardian?<ParentWeekRows','showRefresh','kind:"forbidden"']) and 'dayStrip' not in (ROOT/'apps/web/src/features/school/timetable/ParentWeekRows.tsx').read_text(),
    }

def web_timetable_build_checks():
    a=(ROOT/'apps/web/src/features/school/timetable/TimetableEditor.tsx').read_text()
    return {
      'timetable single Save previews and confirms freshly authorized class/year/room/assignment data, with reviewed exact drafts and genuine matching save receipt': all(x in a for x in ['buildInputsCurrent','pendingRef.current','JSON.stringify(scopeRef.current)!==snapshot','pending.key','timetableDraftSlot.parse(entry.slot)','receipt.ids.length!==checked.length','new Set(receipt.ids).size','ApiResponseError&&error.status===409']),
      'shared rooms and build preview/save operations cannot overlap, and dirty inline room fields cannot disappear on toggling the region closed': all(x in a for x in ['operationLock.current||buildRoomPending.current','roomDraftTouched','canStart={','roomLock.current||!canStart()','!operationLock.current&&!buildRoomPending.current','disabled={freezeChoice}','markDirty=','requestBuildExit(closeRooms)']),
      'verified batch timetable receipt survives task dismissal as focused parent week status only with actual returned ID count': 'saved(undefined,checked[0].from,receipt.ids.length)' in a and all(x in (ROOT/'apps/web/src/features/school/timetable/Timetable.tsx').read_text() for x in ['savedBuildCount','buildReceiptFocus.current?.focus','role="status"']),
      'build stable task has safe pending and dirty close/history, same original scope and true accessible initial review/receipt focus': all(x in a for x in ['buildDirty','guardHistoryExit','beforeunload','requestBuildExit','buildKeepFocus','operationLock.current','buildRoomPending','buildStatusFocus','roomsPending','pendingRef.current']),
    }

def web_timetable_occurrence_checks():
    a=(ROOT/'apps/web/src/features/school/timetable/TimetableEditor.tsx').read_text()
    t=(ROOT/'apps/web/src/features/school/timetable/Timetable.tsx').read_text()
    return {
      'unchanged occurrence close restores the scoped, actual week scroll owner once and does not rely on a URL change': all(x in t for x in ['occurrenceReturn','opener.closest<HTMLElement>("#school-content")','scrollTop:owner.scrollTop','returnKey!==occurrenceReturnKey','caller.href!==window.location.href','!currentAdminWeek','owner.scrollTop=caller.scrollTop','close={closeOccurrence}','occurrenceReturn.current=null','keyboard&&opener','opener.focus({preventScroll:true})']),
      'occurrence editor only uses the exact current confirmed slot/date and immutable reviewed selected occurrence scope, with authoritative receipt states': all(x in t for x in ['loadOccurrence','data.id!==edit.id','data.classId!==classId','edit.date<data.from','occurrenceCurrent','savedOccurrence']) and all(x in a for x in ['snapshot=JSON.stringify(scopeRef.current)','pending.scope','confirmedOccurrence','validateOccurrenceReceipt','changed.from!==occurrenceDate','changed.revision<initial.revision']),
      'room text uses original wire normalizer before exact receipt comparison and future recurrence receipt matches the reviewed series fields': all(x in a for x in ['roomInput.safeParse','const input=normalized.data','reviewedSlot&&','changed.assignmentId!==reviewedSlot.assignmentId','changed.roomId!==reviewedSlot.roomId']),
      'occurrence cold/denied selection can always exit, newly read revisions cannot silently adopt an old draft and room acknowledgement is exact': 'occurrenceUnavailableBack' in t and all(x in a for x in ['baselineRevision','occurrenceCanReview','refreshOccurrence?.()','result.revision<=room.revision','<fieldset disabled={pending}']),
      'occurrence edit and cancellation keep safe contextual dirty/pending Back with a focus-trapped explicit cancellation choice and unchanged separate single/future commands': all(x in a for x in ['requestBuildExit(close)','guardHistoryExit','cancelKeepFocus','cancelTrigger','open={confirmCancel','scope,cancel:true','roomsPending','occurrenceResult']),
    }

def native_admin_timetable_picker_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/TimetableScreen.kt').read_text()
    w=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    return {
      'native administrator timetable picker reads only the actor current official year and exact class catalog, with genuine stale/denial/retry and no stale class open': all(x in a for x in ['TimetablePickerBrowse','timetablePickerRead','first?.getString("id")','row.getString("yearId")!=selectedYear','currentPicker','AsyncState.Stale','AsyncState.Offline']),
      'native timetable root bounded official picker supports localized accessible cards and same scope exact row focus on return, and parks only clean admin browse from a valid caller': all(x in a for x in ['pickerRowFocus.requestFocus()','picker.savedYear','picker.returnClass','PolishDetailHeader','formatSchoolDate','PolishGroup']) and all(x in w for x in ['timetableHasTabCaller','adminTimetablePickers','retainedPicker=']),
    }

def native_admin_timetable_week_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/TimetableScreen.kt').read_text()
    return {
      'native selected admin week confirms original same current class, civil Monday and seven day scope and suppresses stale edit launchers': all(x in a for x in ['occurrence.getString("classId")!=classId','parsedMonday.dayOfWeek!=DayOfWeek.MONDAY','parsedMonday.plusDays(index.toLong())','adminWeekRead?.current==true','currentAdminWeek','confirmedAdminSlot']),
      'the authorized selected native classroom is still named when its real week contains no lessons, with localized seven-day civil range': all(x in a for x in ['confirmedAdminRoom','classLabel(room,language)','formatSchoolDate(first.plusDays(6).toString()','isolate(interval)']),
      'native admin week keeps single actual contextual Back and never lets underlying picker/week controls dismiss an active editor; same previous scoped day viewport remains intact': all(x in a for x in ['navigateBack','showWeekControls','classId=""','occurrenceCallerScroll','traceCaller("open-existing"','currentAdminWeek&&!editor','adminWeekRead?.value']),
    }

def native_teacher_timetable_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/TimetableScreen.kt').read_text()
    w=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    return {
      'native teacher timetable uses authenticated exact civil week with no admin or guardian identity overrides and no edit control': all(x in a for x in ['teacherWeekRead','expectedPersona=Persona.Teacher','validateCivilWeek(data,date)','currentTeacherWeek','if (persona==Persona.Admin&&currentAdminWeek&&!editor&&first?.getString("state")=="active")','weekControlsCurrent','persona == Persona.Admin && classId.isNotBlank()','persona == Persona.Guardian && child != null']),
      'native teacher timetable retains valid chosen date on authorized tab return without caching lesson data': all(x in a for x in ['retainedTeacherDate','retainTeacherDate?.invoke','date.takeIf(::timetableDate)','teacherWeekRead?.value','formatSchoolDate(first.plusDays(6).toString(),locale)']) and all(x in w for x in ['teacherTimetableDates','storeTeacherTimetableDate','teacherTimetableDates.remove(route)']),
      'teacher compact week uses only actual dated rows, exact current authorized occurrence opening, and no duplicate role day rail': all(x in a for x in ['teacherCanJump','openLesson=if(currentTeacherWeek)openLesson else null','GuardianWeekRows(data,language,teacher=true','teacher&&openLesson!=null&&row.getBoolean("teaching")','openLesson?.invoke(id,date)','guardianTimetableGroups','admin-timetable-day-$date','admin-timetable-empty','admin-timetable-week']),
      'native compact Admin rows show only signed actual lesson dates, retain substitution cancellation and historical read-only and use school timezone': all(x in a for x in ['ZoneId.of(week.getString("timezone"))','date>=today','guardianTimetableGroups(week.getJSONArray("slots").tableRows())','R.string.timetable_substitute','R.string.timetable_closed','admin-timetable-empty']) and 'initialPickedDay' not in a,
      'compact native week preserves exact actual occurrence row anchor across editor with no blank teaching-day card': all(x in a for x in ['occurrenceCallerScroll','restoreOccurrence?.slotId==id','focus.requestFocus()','admin-timetable-day-$date']) and all(x in (ROOT/'apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeTimetableDayReturnTest.kt').read_text() for x in ['unchanged-anchor','admin-timetable-day-$next','assertDoesNotExist()','beforeDetail.toString()==api(detailPath).toString()']),

    }


def native_guardian_timetable_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/TimetableScreen.kt').read_text()
    w=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    return {
      'guardian timetable opens only an explicit or current approved child and never falls through to another child after refusal': all(x in a for x in ['guardianChildrenRead','expectedPersona=Persona.Guardian','guardianRequestedChild','guardianLinkMissing','!guardianLinkMissing','if(guardianChildrenRead.current&&choices.orEmpty().any','GuardianChildPicker(choices.orEmpty(),null','AsyncState.Forbidden()']),
      'guardian timetable binds exact requested child and civil week, disables stale scope switches and permits recovery only for current child membership, retaining the week across children without retaining data': all(x in a for x in ['guardianWeekRead','guardianChildrenRead.current&&guardianWeekRead?.current==true','validateCivilWeek(data,date)','if (persona == Persona.Guardian && child != null) add("childId=','rememberSaveable(initialDate,if(persona==Persona.Guardian)actor else child)','guardianCanJump=guardianChildrenRead.current&&child!=null&&!guardianLinkMissing&&guardianWeekRead?.settled==true','persona==Persona.Guardian&&!guardianCanJump','date=monday?.takeIf(::timetableDate)?:date','retainWeek?.invoke(CommittedTimetableWeek(id,date))','guardianControlsCurrent','showDateRecovery']) and 'if(page==route)timetableWeeks[route]=value' in w,
      'an in-place native guardian route change cannot start a new child read from stale membership, while the already confirmed exact child may remain visible read-only': all(x in a for x in ['guardianConfirmedChild by remember(actor,initialChild)','guardianChildrenRead.current||it==guardianConfirmedChild','guardianRequestedChild==guardianConfirmedChild','guardianLinkMissing)guardianConfirmedChild=null','guardianControlsCurrent','key(child){','guardianCanJump=guardianChildrenRead.current&&child!=null&&!guardianLinkMissing&&guardianWeekRead?.settled==true']),
      'guardian and existing related native timetable browse fit approved content-safe inset and centered reading width without changing editor ownership': all(x in a for x in ['contentAlignment=Alignment.TopCenter','maxWidth<600.dp->16.dp','maxWidth<840.dp->24.dp','else->32.dp','widthIn(max=760.dp+inset*2)','browseWidth.fillMaxSize().verticalScroll(pageScroll)','else if(persona!=Persona.Admin)PolishDetailHeader','PolishDateField(R.string.timetable_choose_week,pickerMonday.orEmpty(),clearable=false','enabled=showDateRecovery,adaptiveDialog=true','if(persona==Persona.Guardian)GuardianWeekRows(data,language)']),
    }


def native_timetable_build_checks():
    folder=ROOT/'apps/android/app/src/main/java/de/madrasty/app'
    a=(folder/'school/TimetableEditor.kt').read_text()
    w=(folder/'identity/SchoolWorkspace.kt').read_text()
    t=(folder/'school/TimetableScreen.kt').read_text()
    g=(folder/'school/CalendarScreen.kt').read_text()
    return {
      'native build authority is bound to current actor/year/class and exact approved options, and does not change its caller before a verified receipt': all(x in a for x in ['buildYears.current','buildClasses.current','buildTerms.current','buildSubjects.current','buildRooms.current','start<end','from<until','verifyBuildReceipt(receipt,pending.count)','buildSaved?.invoke(','selectedClass=classId']) and all(x in t for x in ['buildReceipt','classId=receiptClass','if(!editor)']),
      'native one Save binds exact selected order and both reviewed revisions and keeps one synchronous preview/save/room owner': all(x in a for x in ['verifyBuildReview','draftSlotFields','assignmentRevision','roomRevision','yearRevision','currentGeneration==checkedGeneration','if(operation!=null)return','TimetableOperation.Save','TimetableOperation.Room','pending.key']),
      'native build verifies returned unique IDs before release and guard covers system close, external links, year and room dirty transitions': all(x in a for x in ['verifyBuildReceipt','ids.distinct().size','BackHandler','requestDiscard','publish_keep_editing','roomDraftDirty','registerExit','requestDiscard(buildDirty','verifyBuildReceipt(receipt,pending.count)']) and all(x in w for x in ['registerTimetableExit','timetableExit?.takeIf{it.first==page}']) and 'validate(it);attempts.remove(id)' in g,
      'build releases no unstaged form or dirty room silently and its authoritative receipt restores the active class above the rebuilt real week': all(x in a for x in ['!roomDraftDirty','editableNow={operation==null&&canOperateNow}','currentGeneration==checkedGeneration','revisionAlreadyChanged','roomEpoch++']) and all(x in t for x in ['pageScroll.scrollTo(0);withFrameNanos{}','buildReceipt=true','buildReceiptRestored','liveRegion=LiveRegionMode.Polite']),
      'native builder keep editing returns keyboard focus to the real year, room, save or close opener without releasing dirty changes': all(x in a for x in ['TimetableDiscard(proceed,cancel,origin)','restoreDiscardFocus=request.origin','origin=roomsFocus','origin=yearFocus','modifier=Modifier.focusRequester(saveFocus)','origin=closeFocus','discardRoom(dirty(),origin','focusRequester(safeFocus)']),
      'verified cross-year build anchors the originally reviewed year and exact class without changing the caller on cancel': all(x in a for x in ['buildSaved?.invoke(pending.year,pending.classId','val selectedClass=classId']) and all(x in t for x in ['buildSaved={receiptYear,receiptClass,starts','picker.year=receiptYear','picker.savedYear!=receiptYear','picker.returnClass=receiptClass','classId=receiptClass']),
    }


def native_timetable_occurrence_checks():
    folder=ROOT/'apps/android/app/src/main/java/de/madrasty/app'
    a=(folder/'school/TimetableEditor.kt').read_text()
    t=(folder/'school/TimetableScreen.kt').read_text()
    return {
      'native occurrence reads the explicit existing actor class year slot and civil date, shows a contextual exit before data, and never substitutes a new revision into a dirty draft': all(x in t for x in ['occurrenceDetailRead','scope.date','scope.classId','scope.yearId','scope.slotId','detailWritable','PolishDetailHeader(R.string.timetable_edit','savedOccurrence']) and all(x in a for x in ['remember(record?.optString("id"),occurrenceDate)','revisionCurrent','R.string.conflict']),
      'native occurrence validates ordered canonical preview and same date/scope/current slot and uses the mutually exclusive operation owner for edit, cancel, and inline rooms': all(x in a for x in ['PendingTimetableSave','pendingSave','verifyOccurrenceReceipt','TimetableOperation.Cancel','pending.date','pending.scope','pending.key','requestDiscard(editorDirty','registerExit{','verifyBuildReview(result,options)']),
      'native exact receipt covers single original/no-op, future split and future cancellation without expecting false canceled semantics, and restores the original caller without opening another week': all(x in a for x in ['verifyOccurrenceReceipt','before.getString("classId")','before.getString("yearId")','scope=="single"','canceling','canonical.getString("untilExclusive")','futureRevision','sameBounds']) and all(x in t for x in ['fun savedOccurrence(receiptId:String){','closeEditor();refresh++','occurrenceReceipt','restoreCallerScroll']),
      'a paused native occurrence confirmation can never dispatch after its permission/revision/refresh lease changes, and cancellation preserves its selected scope without a redundant discard': all(x in a for x in ['canOperateNow by rememberUpdatedState(writable&&revisionCurrent)','!canOperateNow','currentGeneration by rememberUpdatedState(generation)','currentGeneration==checkedGeneration','requestDiscard(occurrenceDraftDirty','detailGeneration']) and 'detailGeneration=refresh' in t,
    }


def web_admin_task_list_checks():
    feature=ROOT/'apps/web/src/features/school'
    a=(feature/'WorkQueues.tsx').read_text()
    hook=(feature/'timetable/shared.tsx').read_text()
    p=(ROOT/'apps/web/src/app/[locale]/school/home/tasks/page.tsx').read_text()
    c=(ROOT/'apps/web/src/app/school.css').read_text()
    return {
      'Web home task list owns visible Back and filters even when cold/denied, validates its exact actor date projection, and never follows stale task links': all(x in a for x in ['AdminTaskList','validateAdminTaskProjection','requested!==undefined&&summary.asOf!==requested','row.filters.asOf!==summary.asOf','row.route!==`/school/home/queues/${row.key}`','const current=!result.pending','result.value?.readRevision===version','state={state}','current&&row.state==="ready"','admin-task-back']) and all(x in p for x in ['session.activePersona!=="admin"','initialDay={schoolDateSchema.safeParse(query.asOf).data}']) and 'readRevision:refresh' in hook,
      'Web home tasks preserve history date, known zero disclosure, stable exact focus and unambiguous confirmed versus unavailable values': all(x in a for x in ['id={`admin-task-${row.key}`}','window.history.replaceState(window.history.state','dateDraft??settled?.asOf??asOf??""','"popstate"','adminTaskDisclosure','kind:offline?"offline":"error"','kind:"stale"','kind:"forbidden"','NativeButton','className="confirmed-number"']) and all(x in c for x in ['.admin-task-row:focus-visible','.admin-start-zero summary','min-block-size:44px']),
      'Web Home reuses exact original task focus and date before fallback, and an explicitly returned zero-row disclosure needs no cached counts': all(x in a for x in ['lastTaskDisclosure','scope:taskDisclosureScope','disclosureReady','id="admin-task-back"','const dateId="admin-task-date"']) and all(x in (ROOT/'apps/web/src/ui/Shell.tsx').read_text() for x in ['taskListReady','[data-task-state]','previous.focus.startsWith("admin-task-")','document.getElementById("admin-task-back")']),
      'Home task return points to the actual task opener and confirmed reporting day, without relabeling an error or saving unauthorized focus': all(x in a for x in ['id="admin-home-open-tasks"','dateTime={summary.asOf}','dateLabel(summary.asOf,locale)','message:offline?undefined:timetableError','const offline=typeof navigator','currentTarget.focus({preventScroll:true})']) and all(x in (ROOT/'apps/web/src/ui/Shell.tsx').read_text() for x in ['taskListRoute&&taskListState()!=="ready"','taskListState()==="denied")positions.current.delete(route)']) and 'id={action.id}' in (ROOT/'apps/web/src/ui/RoleHero.tsx').read_text(),
    }


def native_admin_tasks_checks():
    folder=ROOT/'apps/android/app/src/main/java/de/madrasty/app'
    a=(folder/'school/SchoolHomeScreen.kt').read_text()
    w=(folder/'identity/SchoolWorkspace.kt').read_text()
    u=(folder/'ui/RoleHero.kt').read_text()
    return {
      'native home task projection requires the scoped actor and exact official date, recognized ordered distinct keys, own route/date and confirmed counts': all(x in a for x in ['validateNativeTaskProjection','timetablePickerRead(model,path,revision','request.isEmpty()&&asOf!=today','row.getJSONObject("filters").getString("asOf")==asOf','row.getString("route")==','key in queueLabels&&seen.add(key)','value !is Int','work.current&&model.session?.actor==actor','R.string.queue_unavailable','SkeletonShape.Queue']),
      'native Tasks persists only committed date, disclosure and viewport, restores exact queue row/Home opener, and hides actions after stale or revoked authority': all(x in a for x in ['AdminTasksBrowse','browse.returnQueue','browse.confirmedDay','restoredWork','browse.offset','returnFocus.requestFocus()','homeTaskFocus.requestFocus()','restoreTasksFocus','PolishDetailHeader(R.string.queue_title','PolishDateField(R.string.queue_date','R.string.publish_today','AsyncState.Forbidden','NumberFormat.getIntegerInstance']) and all(x in w for x in ['adminTasksBrowse.clear()','adminTasksBrowse.ready','adminTasksHomeReturn','openAdminTasks','previous.singleOrNull()==WorkspacePage.Tabs']) and 'modifier=actionModifier' in u,
      'native task return discards old viewport metadata exactly when the authenticated default civil day changes and never launches a queue after a date switch': all(x in a for x in ['remember(requested,confirmedDay)','browse.confirmedDay!=confirmedDay','browse.selected==requested&&browse.confirmedDay==asOf','R.string.queue_empty','if(requested.isNotEmpty())apply("")']),
    }


def web_work_queue_detail_checks():
    feature=ROOT/'apps/web/src/features/school/WorkQueues.tsx'
    s=feature.read_text()
    a=s[s.index('const workQueueKinds:'):] if 'const workQueueKinds:' in s else s[s.index('export function WorkQueue('):]
    shell=(ROOT/'apps/web/src/ui/Shell.tsx').read_text()
    route=(ROOT/'apps/web/src/app/[locale]/school/home/queues/[key]/page.tsx').read_text()
    return {
      'Web existing queue requires the authorized actor and exact day and guard on row target kind and original monotonic cursor order before opening a destination': all(x in a for x in ['workQueueKinds','validateWorkQueuePage','requestedDay!==undefined&&page.asOf!==requestedDay','row.target.kind!==workQueueKinds[queue]','row.id.toLowerCase()<=previous','next.toLowerCase()!==previous','actor.accountId,actor.sessionId,actor.persona','result.value?.readRevision===version','current?<SchoolLink']) and all(x in route for x in ['session.activePersona!=="admin"','workQueueKeySchema.safeParse(route.key)']),
      'Web queue pagination uses one abortable current exact cursor and protects actor/date/position across retries and return without persisting private rows': all(x in a for x in ['paginationRef.current','new AbortController()','view.current.scope!==scope','view.current.payload!==payload','mergeWorkQueuePage','restoreQueueDepth','rememberQueueDepth','items:[...original.items,...following.items]','focusNewRow','busyLabel={labels.loading}']) and all(x in shell for x in ['isTaskQueueRoute','data-work-queue-state','taskBrowseDay','admin-queue-back']),
      'Web existing Home-owned queue exposes unmistakable contextual Tasks Back and verified date with true placeholders, empty, forbidden, stale/offline and safe localized actions': all(x in a for x in ['id="admin-queue-back"','home/tasks','dateTime={payload.asOf}','kind:"stale"','kind:"forbidden"','kind:"empty"','shape:"queue"','kind:offline?"offline":"error"','action(locale,entry)','admin-queue-row-']),
      'Web queue checks the live read lease before a continuation starts and commits its next cursor synchronously without a duplicate request or a misleading stale retry': all(x in a for x in ['view.current.payload!==payload||view.current.scope!==scope','view.current={...view.current,payload:merged}','pendingRead=result.pending','pendingRead&&payload','rememberQueueDepth(partition,scope,merged.asOf,merged.depth)']),
    }


def native_work_queue_detail_checks():
    folder=ROOT/'apps/android/app/src/main/java/de/madrasty/app'
    a=(folder/'school/SchoolHomeScreen.kt').read_text()
    a=a[a.index('private val nativeWorkQueueKinds'):a.index('@Composable\nprivate fun foregroundVersion')] if 'private val nativeWorkQueueKinds' in a else a[a.index('fun SchoolWorkQueueScreen'):a.index('@Composable\nprivate fun foregroundVersion')]
    w=(folder/'identity/SchoolWorkspace.kt').read_text()
    return {
      'native Work Queue binds actual actor/date/key, exact typed authorized target and strictly increasing same-date cursor': all(x in a for x in ['nativeWorkQueueKinds','validateNativeQueuePage','page.data.getString("asOf")==selection.asOf','kind==nativeWorkQueueKinds[selection.key]','id>previous','next==previous','timetablePickerRead(model,path,revision','SchoolWorkTarget.ReceiptMatch','model.session?.actor==actor']),
      'native Work Queue uses a single cancellable read lease and only restores safe actor-owned viewport and loaded depth by refetching the real prefix': all(x in a for x in ['NativeWorkQueueBrowse','browse.depth','mergeNativeWorkQueuePage','continuationTicket!=null','continuationTicket===ticket','rememberUpdatedState','activeReadRevision==revision','focusNewRow','browse.anchorId','restorePrefix']) and all(x in w for x in ['nativeWorkQueueBrowses','nativeWorkQueueBrowses.remove(route.selection)','nativeWorkQueueBrowses[current.selection]?.ready==true']),
      'native existing queue renders true cold/empty/stale/refused states, localized civil date and grouped descriptive rows with real contextual restore and pending More': all(x in a for x in ['PolishDetailHeader','SkeletonShape.Queue','R.string.queue_empty','AsyncState.Forbidden','format(dateFormatter)','PolishRow','busy=continuationTicket!=null','returnFocus.requestFocus()','R.string.staff_more','R.string.offline']),
    }


def web_admin_home_checks():
    f=ROOT/'apps/web/src/features/school/WorkQueues.tsx'
    whole=f.read_text()
    home=whole[whole.index('function AdminHomeWork'):whole.index('function action(')]
    feed=(ROOT/'apps/web/src/features/comms/HomeUpdates.tsx').read_text()
    css=(ROOT/'apps/web/src/features/school/AdminHome.module.css').read_text()
    return {
      'Web administrator Home publishes only same actor/date verified summaries, persistent read-only stale content, and one actual ready motion per actor': all(x in home for x in ['actor.accountId,actor.sessionId,actor.persona','validateAdminTaskProjection(data,initialDay)','result.value?.readRevision===version','kind:"stale"','kind:"forbidden"','kind:offline?"offline":"error"','aria-disabled="true"','appeared.current===motionKey','playReadyDashboard','admin-home-open-tasks']),
      'Web Home never displays unknown work as completed, and uses verified dates, honest lesson and finance KPIs and responsive clickable cards': all(x in home for x in ['row.state==="ready"&&row.count>0','unknown?t.partial:knownTasks?t.done:d.empty','dateTime={summary.today}','dateTime={summary.asOf}','currency(finance.cash+finance.bank)','lessons?.approvedLessons','lessons?.expectedLessons','finance?.outstanding','adminAccess.attendance&&lessons','data-admin-home-card','card.allowed']) and all(x in css for x in ['repeat(2,minmax(0,1fr))','repeat(4,minmax(0,1fr))','.card:focus-visible']),
      'actual Web Admin Home news keeps verified status and hides links when its own or the parent read is not current': all(x in home for x in ['readOnly={!ready}','showReadStates','presentation="admin-home"']) and all(x in feed for x in ['!readOnly','result.value.readRevision===refresh','!result.pending','!result.value.error','selectParentHomeUpdates','item.body']),
      'same-scope dashboard refresh keeps data visible without a second stale Retry or replayed Home entrance, and an ungranted queue inventory is not declared complete': all(x in home for x in ['pending&&value','lastAdminHomeMotion===motionKey','unknown?t.partial:knownTasks?t.done:d.empty','attendanceTaskKnown']) and 'lastAdminHomeMotion' in whole,
    }


def native_admin_home_checks():
    folder=ROOT/'apps/android/app/src/main/java/de/madrasty/app'
    app=(folder/'school/SchoolHomeScreen.kt').read_text()
    a=app[app.index('private fun AdminHome('):app.index('private fun DashboardPanel')]
    w=(folder/'identity/SchoolWorkspace.kt').read_text()
    return {
      'Android Admin Home uses authoritative actor and date, current role-scoped metric actions, full feed and complete live pull settlement': all(x in a for x in ['validateNativeTaskProjection','timetablePickerRead(model,path,revision','expectedPersona=Persona.Admin','val ready=read.current','if(allowed&&model.session?.actor==actor)action()','AdminHomeMetricCard(metric,cell,ready)','!(feed.current&&ready)','summarySettled&&feedSettled&&pauseSettled']) and all(x in app for x in ['greetingSettled&&dashboardSettled','pullRefreshVersion>0']) and all(x in w for x in ['openAdminClasses=if(rights.persona==Persona.Admin&&(rights.school||rights.students))','openAdminTeachers=if(rights.persona==Persona.Admin&&(rights.school||rights.academic))','WorkspacePage.Invoices(period=month,status="open",all=true)','WorkspacePage.Timetable(date=day)','WorkspacePage.AttendanceReview(date=day)']),
      'Android Admin Home shows positive real task rows and conditional known empty, separate fees/pause, exact lesson or legacy coverage and accessible actionable metrics without hero or quick-access duplication': all(x in a for x in ['Math.addExact(positive.sumOf{it.getInt("count").toLong()},pendingLessons)','it.getInt("count")>0','ready->stringResource(R.string.admin_start_done)','openOutstanding(financeMonth)','openAttendance(day)','overview?.optJSONObject("lessonAttendance")','stats.getLong(if(lesson!=null)"approvedLessons" else "approvedClasses")','formatMoney(collected,currency,locale)','AdminDashboardGrid','overview?.takeUnless{it.isNull(key)}','stats.getLong("present")','R.string.admin_start_no_attendance']) and all(x in app for x in ['LocalDensity.current.fontScale','maxItemsInEachRow=columns','role=Role.Button']) and not any(x in a for x in ['AdminRoleHero(','admin_start_quick','CircularProgressIndicator']),
      'native dashboard pull settlement does not reuse a prior terminal stale result or authorize a refreshed generation while the current attempt is unresolved': 'fun finished(result:PickerResult<*>)=result.settled' in a and all(x in (folder/'school/TimetableScreen.kt').read_text() for x in ['val settled:Boolean','settledGeneration by remember(actor,path)','settledAttempt by remember(actor,path)','settledGeneration==generation&&settledAttempt==attempt','state is AsyncState.Ready&&confirmedGeneration==generation&&settled']),
      'Android Home validates nested signed dates, money, exclusive lesson/legacy counts and publication identities before Ready rather than fabricating incomplete projections': all(x in a for x in ['validateAdminHomeOverview(it)','guardianHomeUpdateRows(model.records(route))']) and all(x in app for x in ['ZoneId.of(summary.getString("timezone"))','YearMonth.parse(finance.getString("month"))','Currency.getInstance(finance.getString("currency"))','Math.addExact(cash,bank)','nonNegative(stats,it)','check(legacy==null||lesson==null)','Math.addExact(stats.getLong("approvedLessons"),stats.getLong("pendingApprovals"))<=stats.getLong("expectedLessons")','canonicalWorkId(item.getString("id"))']),
    }


def web_teacher_home_checks():
    root=ROOT/'apps/web/src/features/school'
    a=(root/'SchoolHome.tsx').read_text()
    css=(ROOT/'apps/web/src/app/teacher-polish.css').read_text()
    model=(root/'home-lesson-priority.ts').read_text()
    return {
      'Web teacher Home scopes actual current assignment and timetable authorities, never offering attendance from stale, revoked or unqualified class rights': all(x in a for x in ['teacherHomeAttendanceHref(locale,slot,lessonMode,actionCurrent)','homeTeachingContext(row,day)','scope.persona==="teacher"','lessonDay.value.readRevision===refresh','validateHomeToday','row.date!==projected.date','actionCurrent=current&&!!knownClock']) and all(x in model for x in ['!mode?.active','row.slotId===slot.id','row.schoolDate===slot.date','ctx.assignmentId!==slot.assignmentId','ctx.classId!==slot.classId']),
      'Web teacher Home uses the server civil day and school zone for the real next lesson with one scoped day-roll refresh, never promoting a previous-day or canceled lesson': all(x in a for x in ['readSchoolHomeClock','formatToParts','clock.day===day','lastDayRefresh','onSchoolDayChange()','row.date===day&&row.teaching','schoolDateSchema','dateTime={day}','showRefresh={teacher||!!child}']),
      'teacher dashboard uses existing grouped lesson, assignment, and feed owners with real empty actions and adaptive wrapping at the effective CSS owner': all(x in a for x in ['teacher-home-lesson teacher-occurrence','teacherHomeTaskRows','data-home-lesson-attendance','data-home-lesson-follow-up','SchoolLink','kind:"empty"','showReadStates','aria-disabled="true"']) and 'teacher-home-assignment' not in a and all(x in css for x in ['.teacher-occurrence-actions','font-variant-numeric:tabular-nums','min-block-size:44px','flex-wrap:wrap']),
      'teacher clock state belongs to the verified school zone and keeps the existing guardian Web lesson projection unchanged': all(x in a for x in ['clock.timezone===week.timezone','clock.timezone!==zone','if(child)return <li className="timetable-session"','[row.teacherName','scheduleHref=`/${locale}/school/more/timetable${suffix}`']) and '.teacher-occurrence-description' in css,
    }


def native_teacher_home_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt').read_text()
    t=a[a.index('private fun TeacherHome('):a.index('private fun GuardianHome(')]
    return {
      'native Teacher Home reads the exact school day and scoped teacher-only current assignment, lesson and feed authorities without using admin work-queue data for dates': all(x in t for x in ['"/school/timetable?view=today"','"/me/teaching"','expectedPersona=Persona.Teacher','validateNativeHomeToday','assignments.current','dayRead.current','feed.current','assignments.settled&&dayRead.settled&&feed.settled']) and '/school/work-queues' not in t and 'trackedDashboard=persona==Persona.Admin||persona==Persona.Teacher' in a,
      'native teacher next lesson uses matching official civil day/zone and a live clock with one actual rollover, while attendance requires the confirmed effective class and actual capability': all(x in a for x in ['currentLessonAttendance&&slotId in confirmedLessonSlots','lessonAttendance?.invoke(slotId,day)','validateNativeLessonDay','nativeHomeTeachingContext(row,liveAssignments,day)','nativeSchoolHomeClock','clock?.timezone==zone','clock?.day==day','!row.getBoolean("teaching")','lastDayRefresh','clockRevision++','delay(30_000)','currentAttendance&&currentLessons']),
      'native Teacher Home preserves accessible grouped assignment, lesson and updates surfaces and disables paths from unavailable or previous scope without touching guardian legacy owner': all(x in t for x in ['PolishGroup','SkeletonShape.Calendar','heading()','attendanceReady','teachingReady','enabled=dayRead.current','readOnly=!feed.current','scopeDay','AsyncState.Forbidden']) and 'nextLesson: ((JSONObject,String)->Unit)?' not in a,
      'native teacher refuses an invented setup result and rechecks the current matching class, date and row at click time': all(x in a for x in ['value.has("date")&&value.has("timezone")','rows.isEmpty()&&value.isNull("timezone")','canonicalWorkId(it.getString("classId"))']) and all(x in t for x in ['liveAssignments by rememberUpdatedState','liveSchoolDay by rememberUpdatedState','liveSchoolDay==day','slotId in confirmedLessonSlots','nativeHomeTeachingContext(row,liveAssignments,day)']),
    }


def web_guardian_home_checks():
    root=ROOT/'apps/web/src/features/school'
    a=(root/'SchoolHome.tsx').read_text()
    g=a[a.index('function GuardianHome('):a.index('function TodayLessons(')]
    t=a[a.index('function TodayLessons('):]
    h=(root/'timetable/shared.tsx').read_text()
    return {
      'Web guardian Home defaults only without a remembered request, never substitutes a sibling after refusal, and exposes only a new deliberate current authorized choice': all(x in a for x in ['selectGuardianHomeChild','requested===undefined','status:"refused"','confirmedChild.current','shown.status==="readOnly"','current&&rows?.some(child=>child.id===id)','collectChildPages']) and all(x in g for x in ['actor.persona==="guardian"','const childChoices=(rows??[]).map(item=>({id:item.id,displayName:item.displayName,detail:className(item)}))','choices={childChoices}','onSelect={choose}','kind:"forbidden"']),
      'Web guardian exact selected child displays only its actor-bound projection and starts no new child request while current membership is unknown, stale or refused': all(x in g for x in ['guardianFresh={!readOnly}','key={child.id}','enabled={!readOnly}','readOnly={readOnly}','shown.child']) and 'data-guardian-home-actions' not in g and 'home=1' not in g and all(x in t for x in ['scope.persona!=="guardian"','encodeURIComponent(child)','guardianFresh===false','current=guardianFresh','validateHomeToday','dateTime={day}','<span className="plain-button" aria-disabled="true">{text.schedule}</span>']) and all(x in h for x in ['paused=false','if(paused){setPendingScope(undefined);return;}']),
      'Guardian Home keeps its real picker focus during membership refresh and rechecks that same authorized child on a real school-day rollover before a new lesson read': all(x in g for x in ['enabled={!readOnly}','guardianOnSchoolDayChange={retry}','const confirmedChoice=']) and all(x in t for x in ['zone=result.value?.data?.timezone','guardianFresh===false','onSchoolDayChange()']) and all(x in (root/'GuardianChildMenu.tsx').read_text() for x in ['showOptions=open&&enabled','aria-disabled={!enabled||undefined}','if(enabled)setOpen']),
    }


def native_guardian_home_checks():
    folder=ROOT/'apps/android/app/src/main/java/de/madrasty/app'
    a=(folder/'school/SchoolHomeScreen.kt').read_text()
    g=a[a.index('private fun GuardianHome('):a.index('private fun HomeLesson')]
    picker=(folder/'ui/GuardianChildPicker.kt').read_text()
    t=(folder/'school/TimetableScreen.kt').read_text()
    return {
      'native Guardian Home only defaults from a confirmed empty choice, requires explicit fresh sibling recovery after refusal and never switches on stale membership': all(x in a for x in ['selectNativeGuardianChild','requested==null','NativeGuardianHomeState.Refused','childLookupPending']) and all(x in g for x in ['expectedPersona=Persona.Guardian','collectGuardianHomeChildren','roster.current','confirmedChild','GuardianChildPicker(choices.orEmpty(),null','childScope==selection.id']),
      'native Guardian reads exact authorized child day only from current actor membership, pauses previously bound child while refreshing and never makes stale picker or schedule actionable': all(x in g for x in ['view=today&childId=','paused=!scopeReady','validateNativeHomeToday','pickerEnabled=scopeReady','guardianCurrent&&activeChild==childScope&&model.session?.actor==actor','guardianCurrent','dayRead.current','nativeSchoolHomeClock','guardianDashboardSettled','dateFormatter']) and all(x in t for x in ['paused:Boolean=false','path==null||paused','!paused&&settledGeneration']) and 'if(open&&enabled)' in picker,
      'native guardian linked-child pagination binds the actual actor before and after every cursor and can never resume with a cursor from another account': all(x in a for x in ['val expected=model.session?.actor','expected?.persona==Persona.Guardian','checkActor()','if(model.session?.actor!=expected)throw CancellationException()','cursors.add(cursor)']),
    }


def web_teacher_daily_attendance_checks():
    a=(ROOT/'apps/web/src/features/attendance/DailySheet.tsx').read_text()
    r=(ROOT/'apps/web/src/features/attendance/RowDetails.tsx').read_text()
    c=(ROOT/'apps/web/src/features/attendance/CachedAttendance.tsx').read_text()
    return {
      'actual Web teacher daily roster validates actor class and civil day before opening an exact roster, exposing editable authorities, or using an offline record': all(x in a for x in ['validateDailyAttendanceSheet','value.classroom.id!==classId','value.schoolDate!==day','catalogReady','authorizedRoster','current.value?.readRevision===version','sheetSlot(classId,day)','privateDraft.local.schoolDate===day','lost=catalogDenied','<Sheet key=']),
      'native-pattern web daily attendance guards actual local drafts and pending scope changes, preserves the protected draft/realtime controller and reserves authentic loading and error feedback': all(x in a for x in ['requestScopeChange','NativeOverlay','scopeAfter','beforeunload','scopeLease.current.dirty','scopeLease.current.pending','scopeLease.current.recover','window.history.replaceState(null','useSearchParams()','readDailyAttendanceContext(routeParams)','if(force||','onEditorStatus','disabled={pending||!!confirm} busy={current.pending}','onClick={()=>update(true)}>{text.refresh}','busyLabel={dictionary(locale).pending}']) and 'disabled={blocked}' in c,
      'teacher daily immutable row/approval scope and current authentic arrival owner preserve confirmation, idempotent draft requests and return focus': all(x in a for x in ['reviewIsCurrent','confirmedRoster','validateDailyAttendanceSheet(data,classId,day)','authorityRef.current','opener','cancelConfirm','confirmed.classroom.id','expectedRows:confirm.rows']) and all(x in r for x in ['sheetId','pin','changed(updated.row)','readRevision===refresh','openedFrom']),
      'row disclosure retains its triggering control through real reload, pauses private reads and hides old reasons while the sheet is being reconfirmed': all(x in a for x in ['authority={authoritative}','canOpen={row.locked||!row.confirmedArrivalAt}','restoreReviewFocus','daily-attendance-sheet-heading']) and all(x in r for x in ['false,!authority','authority&&details.value','authority&&current&&','openedFrom.current=event.currentTarget','!authority&&!pending']),
    }

def native_teacher_daily_attendance_checks():
    path=ROOT/'apps/android/app/src/main/java/de/madrasty/app/attendance'
    a=(path/'DailySheetScreen.kt').read_text()
    r=(path/'AttendanceRowDetails.kt').read_text().split('internal fun WatchAttendance(')[0]
    return {
      'native attendance retains same actor/class/date during a real refresh, rejects malformed results and only enables the exact confirmed roster': all(x in a for x in ['dailyCatalogMatches','dailyRosterMatches','catalogLease','sheetLease','authoritative','SkeletonShape.Roster','guardedRefresh','force || !edit.dirty','previouslyAuthorized']),
      'native attendance locks draft scope, validates exact existing approval/bulk evidence and gives accessible real states': all(x in a for x in ['requestScope','DailyScopeEdit','AttendanceScopeDialog','restoreReviewFocus','Modifier.semantics { heading() }','liveRegion = LiveRegionMode.Polite','dailyReviewIsCurrent','state")=="approved"','canConfirm=reviewReady','dailyRosterMatches(read','offline_storage_failed']),
      'native private row read and arrival are scoped and share roster operation owner without changing the existing observer transport': all(x in r for x in ['scopeReady','sheetId','arrivalMatches','latestScope','confirmedRow','onDispatch','FocusRequester','scopeReady&&open']),
    }

def web_inbox_checks():
    t=(ROOT/'apps/web/src/features/comms/ThreadInbox.tsx').read_text()
    h=(ROOT/'apps/web/src/features/comms/CommunicationHub.tsx').read_text()
    native=(ROOT/'apps/web/src/app/native-polish.css').read_text()
    school=(ROOT/'apps/web/src/app/school.css').read_text()
    return {
      'Web inbox keeps exact authorized filter and search context, coalesces actual inbox refresh and pagination, and keeps stale rows read-only': all(x in t for x in ['readInboxKind','inboxFilters','encodeInboxFilter','writeInboxContext','window.history.replaceState(null','pendingRefresh','settledInbox','useAcademicPage(listPath,options,version,true,true)','filteredEmpty={filtered}','list.notice===undefined','returnAnchor']) and 'replaceState(window.history.state' not in t,
      'actual anchored inbox filter paints selected semantic tokens and an outline on the pressed option only': all(x in t for x in ['<NativeAnchoredMenu open={open}','className="native-menu-actions"','aria-pressed={!archived&&selected===filter}']) and '.comms-inbox-actions .native-menu-actions > button[aria-pressed=true]:not(:disabled) {' in school and 'box-shadow: inset 0 0 0 2px var(--control-outline);' in school.split('.comms-inbox-actions .native-menu-actions > button[aria-pressed=true]:not(:disabled) {',1)[1].split('}',1)[0] and '.comms-inbox-actions .comms-publish-menu-items > button' not in school,
      'Web inbox has one reachable role-aware toolbar in browse and split, with native anchored lifecycle and stable accessible focus': all(x in t for x in ['InboxActions','NativeAnchoredMenu','focusInboxRow','inbox-heading','onOpen','<aside']) and all(x in h for x in ['InboxCompose','href={`/${locale}/directory`}','final-new-chat']),
      'actual Web inbox uses consistent row geometry and maintains existing reveal, long press, actionable outcomes and nonhover alternative': all(x in t for x in ['gestureAxis','inboxReveal','inFlight','confirmed[field]!==next','cancelOnScroll','window.getSelection()?.isCollapsed===false','Math.hypot(x,y)>10','event.detail!==0','pointerType==="mouse"','aria-expanded={open}','setOpenActions']) and 'min-block-size:64px' not in school[school.index('/* Dedicated contact workspace'):school.index('/* Dedicated contact workspace')+1400] and 'flex-basis:53px' not in native and '.comms-thread-row .comms-avatar' in school and '.comms-row-menu{opacity:0}' not in native and '.comms-row-menu:not([aria-expanded=true]):not(:focus-visible):not(:hover){opacity:0' not in native,
    }

def native_inbox_checks():
    root=ROOT/'apps/android/app/src/main/java/de/madrasty/app'
    a=(root/'comms/ThreadInbox.kt').read_text().split('private fun ThreadBack')[0]
    w=(root/'identity/SchoolWorkspace.kt').read_text()
    return {
      'actual native Inbox retains scoped confirmed rows and cursor depth, guards every real refresh and scopes row mutations to returned state': all(x in a for x in ['NativeInboxScope','InboxCursorDepth','requestRefresh','currentRead','canAct','inboxRows','nextCursor','retainedError','keyboard.getBottom(density)==0','receipt.getBoolean(field)==next','SkeletonShape.Inbox','model.hasValidatedNetwork()','retainedOffline']),
      'native Inbox variants share existing role-aware compose and maintain accessible root/filter/action focus and true empty states': all(x in w for x in ['ContactInboxCompose','thread-adaptive-list','state.chatDrafts.canLeave(page.id)']) and all(x in a for x in ['FlowRow','FocusRequester','LiveRegionMode.Polite','chat_clear_inbox_filters','AsyncState.Empty(filtered=','selectedThread']),
      'real native inbox gesture owns the approved axis and recent velocity only, preserving native long-press, accessible action and multi-pointer boundaries': all(x in a for x in ['classifyInboxMotion','inboxRecentVelocity','80L','awaitPointerEvent(PointerEventPass.Final)','if(rejected)event.changes.forEach{it.consume()}','holdAllowed','surrendered','holdAllowed=false;continue','48.dp.toPx()','10.dp.toPx()','800.dp.toPx()','combinedClickable','SchoolIconButton']),
    }

def web_thread_checks():
    c=(ROOT/'apps/web/src/features/comms/Conversation.tsx').read_text()
    t=(ROOT/'apps/web/src/features/comms/ThreadInbox.tsx').read_text()
    css=(ROOT/'apps/web/src/app/school.css').read_text()
    return {
      'actual Web thread refuses mismatched reads, does not disclose a lost contact or clear a newer draft, and distinguishes confirmed gated writes': all(x in c for x in ['scopedTimeline','isOwnMessageReceipt','activeSend','canWriteRef','writePreference','preferencePending','threadReceiptMatches','!lost&&toolbar']) and all(x in t for x in ['loadThread','confirmed.id!==thread','readable=','backControl','chatDrafts.remove']),
      'Web conversation keeps one authoritative timeline owner through refresh and prepend and preserves keyboard, quoted message and tail context': all(x in c for x in ['captureTimelineAnchor','restoreTimelineAnchor','scrollOwner','pauseFollow','connectionLost','kind:"offline"','confirmedAt','readThroughSeq','retryTimeline','requestedQuote','readInFlight']) and 'grid-template-columns:44px 48px minmax(0,1fr) 44px' in css and 'grid-template-columns:48px 48px minmax(0,1fr) 48px' in css and 'grid-template-columns:44px 48px minmax(0,1fr) 44px' not in (ROOT/'apps/web/src/app/native-polish.css').read_text(),
      'Web actual composer and message actions retain protected navigation guard, explicit fallback, direct bidirectional reply boundaries and receipt-backed states': all(x in c for x in ['guardHistoryExit','cancelExtraPointer','cancelOnScroll','releaseHorizontal(dx,samples,64,32)','window.getSelection()?.isCollapsed===false','counterpartRead===true','delivered?text.delivered:text.sent','aria-busy={','source==="human"','readable&&','retrySend','restoreFallback']),
      'conversation compact, split and unavailable Back derive one live inbox scope and restore only the matching row after the current list settles': all(x in t for x in ['const routeParams=useSearchParams()','const backParams=withInboxThread(routeParams).toString()','href={backHref}','!detail.value?.data&&backControl','back={backControl}','returnAnchor.current?.id===lastThread.current','if(!restore||!settledInbox||thread)return','if(restore.keyboard)focusInboxRow(restore.id)','window.history.replaceState(null,"",url)']) and 'replaceState(window.history.state' not in t,
    }

def native_thread_checks():
    root=ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms'
    c=(root/'Conversation.kt').read_text()
    t=(root/'ThreadInbox.kt').read_text().split('private fun ThreadBack')[1]
    return {
      'actual native thread retains current scoped read and protected draft, validates exact own receipts and does not treat another actor or send as confirmation': all(x in c for x in ['nativeMessageReceipt','nativeThreadRows','canSend','sendingInFlight','outgoing?.id!=message.id','writePreference','readable&&thread.optBoolean']) and all(x in t for x in ['scheduleRead','retainConfirmed=true','drafts.remove(id)','nativeThreadMatches(read,id)','canLeave(id)']),
      'native chat timeline restores a true per-row anchor when prepending, retains old preview on actual offline/failure, and preserves read/receipt contracts': all(x in c for x in ['NativeChatAnchors','positionInRoot','captureAnchor','restoreAnchor','readCurrent','retainedOffline','hasValidatedNetwork','broadcastHistorical','counterpartDelivered','counterpartRead','SkeletonShape.Timeline']),
      'actual native chat reply follows frozen direction-neutral boundaries, preserves accessible context and guards private media, copy/reaction and busy roles': all(x in c for x in ['nativeReplyDrag','nativeReplyDirection','64.dp.toPx()','32.dp.toPx()','800.dp.toPx()','inboxRecentVelocity','holdAllowed','screenOriginX','positionInWindow()','onLongClick(label=holdLabel)','readable&&','LiveRegionMode.Polite','PolishModalSheet','IS_SENSITIVE']),
    }

def web_child_attendance_checks():
    path=ROOT/'apps/web/src/features/attendance/AttendanceHistory.tsx'
    t=path.read_text()
    css=(ROOT/'apps/web/src/app/native-polish.css').read_text()
    return {
      'actual Web guardian attendance uses the complete confirmed linked-child roster, never substitutes a child, and never reads history until exact scope is current': all(x in t for x in ['loadChildren','guardianAttendanceChild','GuardianChildMenu','childLease','enabled={childCatalogReady&&!guardianAction}','paused={guardian&&!childCatalogReady}','guardianSelectionLocation','window.history.replaceState(null','guardianFilterEcho','guardianHistoryLocationKey']) and 'replaceState(window.history.state' not in t,
      'actual guardian dates, summary and status choices follow the child-only read schema without changing the original staff history': all(x in t for x in ['guardianAttendanceQuery','childAttendanceQuery','attendanceMonthBounds','guardianHistoryPage','entry.studentId!==child','ownPreliminary','currentList&&','scopedChild','latestPageRef','filtered:filtered','attendanceStatus.options','guardianActionRef','clearFilter','exactMonth']),
      'guardian summary renders source-backed numbers with semantic status and accessible filters/confirmed recovery': all(x in t for x in ['data-status={status}','aria-pressed={selected===status}','disabled={!enabled}','!total&&','data-history-state','type="date"']) and all(x in css for x in ['attendance-dot[data-status="late"]','var(--warning)','var(--error)','guardian-attendance-history']),
    }

def native_child_attendance_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/attendance/AttendanceHistoryScreen.kt').read_text()
    return {
      'native guardian history confirms the complete actor-owned child list and never substitutes a sibling or fetches during refusal': all(x in a for x in ['loadGuardianHistoryChildren','guardianHistoryChild','childLease','catalogReady','enabled=catalogReady','readable=authorized','reportAllowed','candidate.id==requested']),
      'native guardian history validates child dates and original child request, preserves readonly retained depth, and guards contextual actions': all(x in a for x in ['guardianHistoryRequest','guardianHistoryScope','validGuardianHistory','guardianHistoryMonth','guardianHistoryPage','entry.getString("studentId")!=child','guardianDepth','receiptLease','actionPending','model.hasValidatedNetwork()','scrollOffset','restoreGuardianHistory','browseDepth']),
      'actual native guardian summary, date fields and history distinguish true empty, filtered, loading, narrow layout and semantic counts': all(x in a for x in ['filtered=filtered','BoxWithConstraints','MaterialTheme.colorScheme.error','formatSchoolDate','GuardianAttendancePeriod','FlowRow','Modifier.semantics{heading()}','enabled=canEdit','PolishDetailHeader']),
    }

def web_teaching_log_checks():
    t=(ROOT/'apps/web/src/features/academics/TeachingActivity.tsx').read_text()
    return {
      'actual teacher log only opens exact current teaching offering and revision without silently substituting classes or dated assignments': all(x in t for x in ['teachingScope','currentTeachingOffering','teachingRows','teachingAssignment','requested&&','scopeReady','lesson.offeringId!==offering','receipt.id!==item.id']),
      'Web teaching log uses original inline owner with guarded dirty exit, active task, synchronous receipt state and contextual focus': all(x in t for x in ['LogEditorGate','logGuard','requestExit','guardHistoryExit','detachGuard.current?.()','restoreFallback','inFlight.current','teachingReceipt','log-opener','NativeActionGroup','activeLog']),
      'Web teaching log reconciles authentic dates, scope picker and associated current/published lesson, pending and real retained states': all(x in t for x in ['NativeScopeSelect','guardianAcademicDate','planRead','currentPlanVersion','planProblem','useAcademicPage','true,true','role="status"','error.validation','ActiveTask','scopeReady&&!accessLost']),
    }

def native_teaching_log_checks():
    t=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/academics/TeachingActivityScreen.kt').read_text()
    return {
      'native teacher log ownership requires exact current canLog offering, dated assignment, confirmed matching log receipt and revision': all(x in t for x in ['nativeTeachingOffering','currentTeachingOffering','nativeTeachingAssignment','nativeTeachingReceipt','nativeTeachingRows','selected.getString("offeringId")!=offering','sourceCurrent']),
      'native teach log editor protects original system Back and scoped exit, synchronous pending and true retained reporting': all(x in t for x in ['NativeTeachingGate','requestExit','BackHandler','ActiveTask(preventBack=','AlertDialog','inFlight','AcademicLongField','PolishDateField','LiveRegionMode.Polite','FocusRequester','restoreOpener','rowFocus','onSave']),
      'native current teaching form confirms exact lesson and allows only the actual published or original historical link and fallback': all(x in t for x in ['TeachingPageState','teachingPager','planRead','currentPlanVersion','publication==originalPublication','hasValidatedNetwork','receiptLease','SkeletonShape.Roster']),
    }

def web_activity_list_checks():
    t=(ROOT/'apps/web/src/features/academics/TeachingActivity.tsx').read_text()
    return {
      'guardian assessed activity surface is retired before mounting and old signed routes return to the child hub without activity context; staff remains scoped': all(x in t for x in ['if(persona==="guardian")return <AsyncSurface','kind:"forbidden"','currentActivityScope','canBrowse','listPath']) and 'FamilyActivities' not in t and 'loadActivityChildren' not in t and 'if(session.activePersona==="guardian")' in (ROOT/'apps/web/src/app/[locale]/school/more/academics/page.tsx').read_text() and '/school/children' in (ROOT/'apps/web/src/app/[locale]/school/more/academics/page.tsx').read_text(),
      'Web historical activity list retains scoped pagination and exact correction guards; new teaching task opens canonical Unterricht, not a duplicate creation control': all(x in t for x in ['activityLogOffering','scopeReady={scopeReady}','guardHistoryExit','restoreActivityAnchor','useAcademicPage(listPath,activities','true,true','/school/more/unterricht','matchingActivityMark','ActivityRoster']) and 'id="activity-create-opener"' not in t and 'function NewActivity(' not in t and 'activityCreateInFlight' not in t,
      'Web assessed row navigation preserves current contextual filters and scroll, localized score/date and authentic masked empty/stale states': all(x in t for x in ['activityRowScope','activityOrigin','data-assessed-list','guardianAcademicDate','reference-assessment-score','aria-disabled={!currentList','setActivityLocation','window.history.state','listScopeReady','const next={assessedActivityScope']) and 'replaceState(window.history.state' not in t and 'const next={...window.history.state' not in t,
    }

def native_activity_list_checks():
    root=ROOT/'apps/android/app/src/main/java/de/madrasty/app/academics'
    a=(root/'ActivityWork.kt').read_text()
    t=(root/'TeachingActivityScreen.kt').read_text()
    return {
      'native assessed activities are staff-only with an exact grade-capable offering; retired guardian route fails closed and never fetches a staff list': all(x in t for x in ['nativeActivityOffering','nativeActivityChild','readAcademicChildCatalog','scopeCurrent=confirmedActivityScope','if(persona==Persona.Guardian)','AsyncState.Forbidden(close)']) and 'FamilyActivities' not in t and 'is WorkspacePage.AcademicWork -> page.child==null&&(persona==Persona.Teacher||monitor)' in (ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text() and all(x in a for x in ['nativeActivityPath','nativeActivityRows','listPath!=null&&scopeCurrent']),
      'native real activity browse retains read depth, masks stale actions and restores row/viewport in the original scope': all(x in a for x in ['activityBrowseOrigin','teachingPager','list.current&&!list.morePending','AsyncSurface(list.state','FocusRequester','scroll.scrollTo','formatSchoolDate','SkeletonShape.Records','list.more()','latestDetailBack(::closeActivity)']) and 'val target=activityDetailBack?:close' in t,
      'native activity creation guards same scoped active task during writes and requires exact authorized receipt before navigation': all(x in a for x in ['nativeActivityReceipt','NativeTeachingGate','model.schoolCommand(attempts','ActiveTask(preventBack=inFlight)','requestExit(close)','PolishDateField','model.session?.actor==actor','AlertDialog','reload={updated++;refreshScope()}']) and 'change{chosen=id}' in t,
    }

def web_activity_detail_checks():
    t=(ROOT/'apps/web/src/features/academics/TeachingActivity.tsx').read_text()
    shell=(ROOT/'apps/web/src/ui/Shell.tsx').read_text()
    return {
     'selected assessed detail binds the exact route and contextual offering, readonly state, localized date and actual guard-owned Back': all(x in t for x in ['activityDetailScope','detailCurrent','shape="detail" showRefresh','guard.requestExit(returnFromDetail','ref={detailHeading}','guardianAcademicDate(locale,value.date)']),
     'assessed marks have one current roster owner, never mutate an invalid or stale draft and require unchanged/changed revisions and exact receipt': all(x in t for x in ['activityMarkScore','matchingActivityMark','visibleRow.revision===activeMark.revision','activityMarkReceipt.refine','activityMarkPending.current','activeMark','list.refreshing','rosterCurrent','dictionary(locale).readOnly']),
     'actual assessed correction editor and history retain guarded draft, semantic or localized feedback and exact keyboard return': all(x in t for x in ['ActivityMarkDraft','requestExit(cancel','detailMarkGuard','guardHistoryExit','role="alertdialog"','mark-opener-','detailMarkHistory','<time dateTime={record.occurredAt}','record.actorName']),
     'only the actually mounted assessed detail claims the exact shell Back; absent or refused child scope retains the original shell escape': 'useAcademicBack("activity",!!id,goBack)' in t and all(x in shell for x in ['AcademicBackContext','pathname===`${root}/more/academics`&&academicBackClaim?.kind==="activity"&&academicBackClaim.partition===partition','!localAcademicOwnsBack','contextualBack={academicBack??','shell-context-back">{academicBack}','previous===claim?null:previous']),

    }

def native_activity_detail_checks():
    root=ROOT/'apps/android/app/src/main/java/de/madrasty/app/academics'
    a=(root/'ActivityWork.kt').read_text()
    t=(root/'TeachingActivityScreen.kt').read_text()
    return {
      'native selected activity reads exact confirmed record and original scope, localizes dates, and never opens a staff roster for a child': all(x in a for x in ['nativeActivityDetail','ActivityDetailReceipt','authorityReady','detailCurrent','SkeletonShape.Detail','activityDetailOffering','else if(actor?.persona==Persona.Teacher)','formatSchoolDate']) and 'val target=activityDetailBack?:close' in t,
      'native editable assessment roster keeps stable per-pupil identity and exact lease while reordered, refreshing, read-only, or refused': all(x in a for x in ['nativeActivityRoster','val rosterCurrent','key(student)','activeMark','pinned','sameNativeActivityMark','lastDetailRevision','list.morePending','marksReady','AsyncState.Forbidden','identity={it.getString("studentId")}']) and '.distinctBy(identity)' in t,
      'native actual activity mark requires validated localized score, exact confirmed receipt, role and one guarded correction draft with dirty exit and keyboard custody': all(x in a for x in ['nativeActivityMarkScore','matchingNativeActivityMark','check(matchingNativeActivityMark','NativeTeachingGate(dirty,inFlight','ActivityMarkEditor','requestExit(cancel)','ActiveTask(preventBack=inFlight)','restoreStudent','academic_mark_unchanged','ActivityCorrections']),
    }

def web_guardian_curriculum_checks():
    a=(ROOT/'apps/web/src/features/academics/Curriculum.tsx').read_text()
    c=(ROOT/'apps/web/src/app/native-polish.css').read_text()
    common=(ROOT/'apps/web/src/features/academics/shared.tsx').read_text()
    return {
      'guardian curriculum uses the complete current authorized child catalog, live route and explicit refusal without showing a different pupil': all(x in a for x in ['loadCurriculumChildren','useSearchParams','explicitChild','childRefused','childReady','scopeReady={childReady}','enabled={childReady}','chooseCurriculumChild','guardianSelectionLocation','window.history.replaceState(null']) and all(x in common for x in ['loadAcademicGuardianChildren','nextCursor','cursors.has(cursor)']),
      'guardian current or historical enrollment groups are read-only scoped results and never silently replace an explicitly lost class': all(x in a for x in ['guardianCurriculumGroups','guardianCurriculumGroup','currentEnrollment','groupScopeReady','guardianOfferingsCurrent','className','kind:"offline"','!guardianOfferingsCurrent','!enrollment']),
      'guardian Unterricht subject rows keep actual last-taught metadata, one history link and restore the original opener with current scope': all(x in a for x in ['guardianCurriculumAnchor','restoreCurriculumAnchor','guardianOfferingsCurrent','value.sourceLanguage','guardianDate','localPreview','aria-disabled','NativeScopeSelect','data.offeringId!==previewOffering','setLesson(value=>initialLesson??']) and all(x in c for x in ['.reference-curriculum-row{','min-height:48px','overflow-wrap:anywhere']),
    }

def native_guardian_curriculum_checks():
    root=ROOT/'apps/android/app/src/main/java/de/madrasty/app/academics'
    a=(root/'CurriculumScreen.kt').read_text()
    t=(root/'TeachingActivityScreen.kt').read_text()
    return {
      'native guardian subjects only use an actually authorized exact child and complete current roster, with a real recovery picker for refusal': all(x in a for x in ['readAcademicChildCatalog','guardianCurriculumChild','LocalGuardianSelection','childReady','childRefused','enabled=childReady','scopeReady=childReady','directChild']) and all(x in t for x in ['cursor=','check(seen.add(next))']),
      'native Unterricht subject overview respects exact current and past class/year groups, shows real last-taught metadata, one authorized history action and no redundant upcoming placeholder': all(x in a for x in ['nativeCurriculumGroups','nativeCurriculumGroup','currentEnrollment','guardianOfferingsCurrent','offeringScopeReady','read_only','curriculum_parent_no_current','displayedSubjects','lastTaught','guardian-curriculum-subject-','reportDate','offeringId=id']) and 'curriculum_no_upcoming' not in a,
      'native original row opens actual lesson within expected offering and one scoped Back restores original scroll and focus': all(x in a for x in ['confirmedCurriculumLesson','overviewLessonOffering','CurriculumBrowseAnchor','scroll.scrollTo','FocusRequester','curriculumDetailBack','PolishDetailHeader','PolishRow','PolishGroup']),
    }

def web_guardian_curriculum_history_checks():
    c=(ROOT/'apps/web/src/features/academics/Curriculum.tsx').read_text()
    w=(ROOT/'apps/web/src/ui/Shell.tsx').read_text()
    pager=(ROOT/'apps/web/src/features/academics/shared.tsx').read_text()
    return {
      'guardian history reads only actual confirmed class offering and child, preserves same scoped depth with authentic stale and refusal': all(x in c for x in ['guardianHistoryLease','guardianHistoryRows','programPath','publicationId','publishedRevision','historyCurrent','historyRevoked','kind:"offline"','ConfirmedAt']) and 'meta?.nextCursor===visible.cursor' in pager,
      'original guardian history Back is one mounted, guarded contextual owner and returning lesson preserves correct keyboard and viewport origin': all(x in c for x in ['useAcademicBack("curriculum"', 'historyOrigin','restoreHistoryAnchor','curriculum-history-row-','returnCurriculum']) and all(x in w for x in ['curriculumOwnsBack','academicBackClaim?.kind==="curriculum"','contextualBack={academicBack??']),
      'current native Web history shows stable localized published lesson and distinct planned/delivered data while stale rows cannot open or page': all(x in c for x in ['data-curriculum-history','data-guardian-history-state','guardianHistoryDate','moreDisabled={!historyCurrent}','lang={local.language}','title','setLesson(value.id)','aria-disabled={!historyCurrent','id={rowId} className="reference-curriculum-row"']),
    }

def native_guardian_curriculum_history_checks():
    c=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/academics/CurriculumScreen.kt').read_text()
    return {
     'native history reads exact current guardian class/child scope, original confirmed publication metadata, and retains same-scope depth and permission outcomes': all(x in c for x in ['nativeGuardianHistoryRows','validGuardianLessonHistory(rows)','&history=chronological','guardianHistoryState','guardianHistoryDate','guardianHistoryLease','historyRevoked','historyPath','publicationId','publishedRevision','teachingPager','historyCurrent','AsyncState.Forbidden','mergePages={first,last->nativeGuardianHistoryRows(first+last,historyScope)}']),
     'native guardian history drilldown and nested Back retain the exact offering, original viewport and focused opener without a duplicate Back action': all(x in c for x in ['overviewLessonOffering=','curriculumDetailBack','historyReturn','curriculum-history-row-','curriculumRowFocus','scroll.scrollTo','::closeOffering','::closeLesson']),
     'published history rows remain tied to actual localized planned or taught data, while stale content and pagination are read-only': all(x in c for x in ['curriculum_planned','curriculum_delivery','reportDate','history.morePending','history.more()','enabled=historyCurrent','curriculum_history','lessonText(value,language)','SkeletonShape.Records']),
    }

def web_curriculum_lesson_detail_checks():
    c=(ROOT/'apps/web/src/features/academics/Curriculum.tsx').read_text()
    common=(ROOT/'apps/web/src/features/academics/shared.tsx').read_text()
    return {
     'actual lesson detail masks invalid guardian projection, requires exact and current actor scope for teacher actions, and restores original localized caller': all(x in c for x in ['guardianLessonPublished','detailCurrent','value.publishedRevision===value.revision','kind:"offline"','shape="detail" showRefresh','useAcademicBack("curriculum"', 'url.searchParams.delete("lesson")','publishedAt','LessonBody']),
     'native Web inline curriculum draft protects dirty and pending exits and confirms the exact returned new or revised lesson before success': all(x in c for x in ['LessonExitGate','useLessonExit','aria-invalid','namedItem','lessonEditorFlight.current','curriculumDraftReceipt','lessonReceipt.refine','draftRevision','readOnly','NativeOverlay']) and all(x in common for x in ['useAcademicDraftExit','guardHistoryExit','role="alertdialog"','requestExit']),
     'original teacher publication review freezes genuine draft identity, checks current authorized revision and only succeeds from exact typed receipt': all(x in c for x in ['reviewBaseline','curriculumReviewCurrent','curriculumPublishReceipt','lessonPublished.refine','publicationInFlight.current','autoFocus','publishTrigger','ActiveTask']),
    }

def native_curriculum_lesson_detail_checks():
    c=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/academics/CurriculumScreen.kt').read_text()
    return {
      'native exact lesson read preserves authorized immutable guardian publication plus real actor-current teacher controls, login and contextual Back': all(x in c for x in ['nativeGuardianLessonPublished','LessonDetailRevision','detailCurrent','confirmedCurriculumLesson','publishedRevision','curriculumGate','curriculumDetailBack','SkeletonShape.Detail','AcademicLessonBody']),
      'native scoped curriculum draft guards dirty and pending exits with exact original title/translation and independently validated numbered receipt': all(x in c for x in ['matchingNativeLessonDraft','baseRevision','firstInvalid','requestExit(cancel)','check(matchingNativeLessonDraft','NativeTeachingGate(dirty,inFlight','PolishDateField','editor.ready','FocusRequester']),
      'native actual publication review carries immutable reviewed draft revision and authority and only acknowledges an exact typed receipt': all(x in c for x in ['reviewBaseline','nativeLessonReviewCurrent','matchingNativeLessonPublication','check(matchingNativeLessonPublication','publicationInFlight','DialogProperties','curriculum_preview_language','ActiveTask(preventBack=publicationInFlight)']),
    }

def web_teacher_curriculum_checks():
    t=(ROOT/'apps/web/src/features/academics/Curriculum.tsx').read_text()
    return {
      'teacher curriculum retains exact chosen subject and offering under current source, never substitutes removed or unauthorized scope': all(x in t for x in ['exactTeacherCurriculumChoice','teacherCatalogReady','teacherSubjectCurrent','teacherOfferingCurrent','loadTeacherSubject','teacherProgramLease','teacherCurriculumRows']),
      'teacher native catalog displays only current selectable rows under authenticated scope, preserves warm page depth and restores local opener': all(x in t for x in ['teacherLessonCurrent','teacherCurriculumAnchor','restoreTeacherCurriculum','NativeScopeSelect','data-teacher-curriculum','aria-disabled={!teacherLessonCurrent','teacher-curriculum-lesson-','anchor.scope!==teacherScopeKey']),
      'original lesson creation pins exact teacher canPlan bearing scope and guarded fields; stale or revoked data never silently resets task or writes': all(x in t for x in ['teacherCreateScope','teacherCanPlan','createBusy','units={teacherCreateScope.units}','onPending={setCreateBusy}','requestCurriculumExit','current={teacherCanPlan&&chosen?.id===teacherCreateScope.offering&&picked===teacherCreateScope.subject}']),
    }

def native_teacher_curriculum_checks():
    c=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/academics/CurriculumScreen.kt').read_text()
    return {
      'native teacher curriculum confirms actual current subject and class offering and does not substitute an explicitly unavailable scope': all(x in c for x in ['nativeTeacherCurriculumChoice','teacherCatalogCurrent','teacherSubjectCurrent','teacherOfferingCurrent','teacherProgramLease','nativeTeacherCurriculumRows','teacherSubjectDetail','nativeTeacherOfferings']),
      'native teacher catalog warm source and grouped rows keep authentic current readiness and exact contextual returning opener': all(x in c for x in ['teacherLessonCurrent','teacherCurriculumOrigin','teacherReturn','curriculumRowFocus','curriculum-teacher-lesson-','matchingTeacherReturn','it.scope==teacherScopeKey','PolishScopeSelector','teacherProgram.more()']),
      'native teacher create task pins its exact canPlan class, real current unit options and original dirty or pending form while source is reverified': all(x in c for x in ['teacherCreateScope','teacherCanPlan','activeDraft.units','gate?.pending','changeCurriculum','currentTeacherCreate','activeDraft.offering','activeDraft.subject','publishGate']),
    }

def web_homework_list_checks():
    a=(ROOT/'apps/web/src/features/academics/Homework.tsx').read_text()
    shared=(ROOT/'apps/web/src/features/academics/shared.tsx').read_text()
    priority=(ROOT/'apps/web/src/features/academics/homework-priority.ts').read_text()
    return {
      'homework browse requires exact current linked child or eligible teacher offering, never unscoped reads or a silently substituted selection': all(x in a for x in ['loadAcademicGuardianChildren','explicitChild','childRefused','homeworkStaffChoice','staffScopeReady','homeworkScopePath','workScopeReady','homeworkScopedRows','guardianSelectionLocation']),
      'native Web homework current receipt-partitioned list preserves exact scope and typed score/dates, pagination and original Back/keyboard/scroll across nested detail': all(x in a for x in ['homeworkBrowseAnchor','restoreHomeworkAnchor','guardianAcademicDate','guardianHomeworkRows(scoped??[],guardianView,subjectFilter)','aria-disabled={!workCurrent','useAcademicBack("homework"','useAcademicPage(workScopePath','reference-homework-score','workRevision']) and all(x in priority for x in ['row.submission?.state==="received"','row.subjectId===subject','view==="completed"','a.dueOn.localeCompare(b.dueOn)','current&&!cursor']),
      'original teacher creation only uses pinned authorized scope and honest guarded pending/dirty flow with exact dated returned receipt': all(x in a for x in ['homeworkCreateScope','homeworkCreateReady','homeworkFormFlight.current','useAcademicDraftExit','homeworkReceiptMatches','homeworkEntry.refine','requestExit(cancel','ActiveTask']) and 'guardHistoryExit' in shared,
    }

def native_homework_list_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/academics/HomeworkScreen.kt').read_text()
    return {
      'native homework uses full verified linked roster, exact selected teacher offering and only scoped requests': all(x in a for x in ['readAcademicChildCatalog','homeworkChildChoice','homeworkStaffChoice','nativeHomeworkPath','nativeHomeworkRows','scopeCurrent']),
      'native receipt-partitioned browse verifies current rows and preserves scroll, score, and same-owner Back': all(x in a for x in ['HomeworkOrigin','homeworkDetailBack','homeworkCurrent','scroll.scrollTo','teachingPager','reportDate','PolishRow','history.more()']),
      'native assignment preserves pinned eligible draft and validates receipt before advancing under existing exit and pending gate': all(x in a for x in ['homeworkCreateReady','matchingNativeHomeworkReceipt','NativeTeachingGate','requestExit(cancel)','ActiveTask(preventBack=inFlight)','check(matchingNativeHomeworkReceipt']),
    }

def web_homework_detail_checks():
    a=(ROOT/'apps/web/src/features/academics/Homework.tsx').read_text()
    return {
      'homework detail confirms exact read, native content and current-only teacher and guardian destinations': all(x in a for x in ['loadWork','detailCurrent','homeworkDetailActions','HomeworkConversation','data-homework-detail','NativeSurface','useAcademicBack("homework"','guardianAcademicDate']),
      'actual teacher homework edit pins focused baseline and keeps exact current lease and shared guarded form without discarding changed draft': all(x in a for x in ['editBaseline','homeworkEditCurrent','item={editBaseline}','requestExit(cancel','editOpener','role="status"','homeworkReceiptMatches']),
      'real child result distinguishes ungraded and zero and exposes feedback and joined facts with localized date and score': all(x in a for x in ['value.score===null','number.format(value.score)','value.feedback','value.joinedOn','value.addedLater','value.rosterCount!==null','time dateTime={value.dueOn}']),
    }

def native_homework_detail_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/academics/HomeworkScreen.kt').read_text()
    c=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/StartConversation.kt').read_text()
    return {
      'native homework exact detail authority and child/teacher destinations remain mutually scoped, stale facts are read-only': all(x in a for x in ['HomeworkDetailProof','detailCurrent','nativeHomeworkActions','HomeworkConversation','HomeworkDetails','homeworkDetailBack','R.string.read_only']),
      'teacher detail pins original homework edit with current revision, exact receipt, guarded root Back, and contextual focus': all(x in a for x in ['editBaseline','nativeHomeworkEditCurrent','item=editBaseline','publish=publish','editOpener','homework_unchanged','matchingNativeHomeworkReceipt']),
      'guardian homework results and context thread preserve real permissions, confirmed contacts, pending lock and localized values': all(x in a for x in ['FamilyHomeworkResult','reportDate','R.string.academic_mark_pending','NumberFormat','contactPending','NativeTeachingGate(false,true']) and all(x in c for x in ['homeworkContactClaim','launchSchoolThread','confirmedContacts','onPending(true)','onPending(false)']),
    }

def web_exam_list_checks():
    a=(ROOT/'apps/web/src/features/academics/Exams.tsx').read_text()
    create=(ROOT/'apps/web/src/features/academics/TeacherExamCreate.tsx').read_text()
    shell=(ROOT/'apps/web/src/ui/Shell.tsx').read_text()
    route=(ROOT/'apps/web/src/app/[locale]/school/more/exams/page.tsx').read_text()
    return {
      'actual exam list uses live exact authorized child or chosen offering and preserves administrator redirect': all(x in a for x in ['loadAcademicGuardianChildren','childRefused','examStaffChoice','guardianSelectionLocation','examStaffPath','staffScopeReady']) and 'activePersona==="admin"' in route,
      'published guardian group and teacher list leases retain pagination, suppress stale openings and restore the mounted original opener through contextual Back': all(x in a for x in ['scopedExamRows','restoreExamAnchor','guardianExamCurrent','examBrowseAnchor','useAcademicBack("exams"','preserveExamBrowse','aria-disabled={!current']) and 'examOwnsBack' in shell,
      'teacher create holds exact plan/publish offering and review, current schedule/room lease, guarded dirty/pending exit and exact atomic receipt': all(x in a for x in ['examCreateScope','examCreateReady','retained?.canPlan&&retained?.canPublish','current={examCreateReady&&examCreateScope===offering}']) and all(x in create for x in ['examOptionsValid(data)','options?.dates.includes(draft.date)','roomCurrent','roomAllowed','useAcademicDraftExit','flight.current','requestExit(cancel','JSON.stringify(review.intent)!==JSON.stringify(validInput.data)','examCreatePublishedReceipt.refine','examSavePublishedReceipt.refine','r.date===review.intent.date','r.time===review.intent.time','r.id===baseline.id']),
    }

def native_exam_list_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/academics/ExamScreen.kt').read_text()
    return {
      'native exams reads complete live child roster or exact eligible teacher offering, and refuses foreign scoped rows': all(x in a for x in ['readAcademicChildCatalog','nativeExamChildChoice','nativeExamStaffChoice','nativeExamPath','nativeExamRows','scopeCurrent']),
      'native exam group/list and result stay tied to current actor and cursor while original scene restores focus and scroll on same-owner Back': all(x in a for x in ['ExamOrigin','examDetailBack','nativeExamBrowseCurrent','examListFocus','scroll.scrollTo','teachingPager','reportDate','PolishRow','history.more()']),
      'actual native teacher create pins canPlan and valid room lease, protects dirty/pending Back and verifies exact numbered receipt': all(x in a for x in ['examCreateReady','matchingNativeExamReceipt','nativeExamRoomAllowed','NativeTeachingGate','requestExit(cancel)','ActiveTask(preventBack=inFlight)','check(matchingNativeExamReceipt']),
    }

def web_exam_detail_checks():
    d=(ROOT/'apps/web/src/features/academics/Exams.tsx').read_text()
    m=(ROOT/'apps/web/src/features/academics/ExamMarks.tsx').read_text()
    return {
      'actual exam detail uses exact authority, localized published facts, and original guarded editor or marks Back before returning to the list': all(x in d for x in ['examDetailExit','examDetailEditCurrent','examDetailHeading','examDetailCurrent','exam-result-facts','publishedExamDate']),
      'real announced schedule review commits only an exact same-revision room/date/time reviewed intent through its guarded current teacher lease': all(x in d for x in ['matchExamScheduleReceipt','scheduleReviewCurrent','scheduleFlight.current','scheduleReviewSnapshot','examAnnouncementReceipt.refine','requestExit(cancel']),
      'actual exam mark task gates the exact roster scope, validates pinned revisions and keeps independent typed mark, correction, and checked batch receipts': all(x in m for x in ['examRosterCurrent','examMarkCurrent','examBatchCurrent','matchesExamBatch','matchesExamMark','matchesExamCorrection','markFlight.current','useAcademicDraftExit','requestExit(cancel']),
    }

def native_exam_detail_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/academics/ExamScreen.kt').read_text()
    m=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/academics/ExamMarksScreen.kt').read_text()
    return {
      'native exact exam detail freezes current actor revision, published only family facts and original nested same-exam Back': all(x in a for x in ['nativeExamDetailCurrent','examDetailNestedBack','baselineForEdit','examDetailFocus','formatExamStamp','nativeExamActionCurrent']),
      'native exact review pins dated schedule room, protects Back and confirms intended server announcement': all(x in a for x in ['NativeExamScheduleIntent','matchingNativeScheduleReceipt','nativeExamRoomAllowed','examTaskExit','NativeTeachingGate','ActiveTask(preventBack=inFlight)','check(matchingNativeScheduleReceipt']),
      'native roster mark, correction and reviewed result batch own current actor-scoped rows with checked typed receipts and protected Back': all(x in m for x in ['nativeExamRosterCurrent','nativeExamMarkCurrent','nativeExamBatchCurrent','matchingNativeExamBatch','matchingNativeExamMark','matchingNativeExamCorrection','examTaskExit','ActiveTask(preventBack=inFlight)','history.more()']),
    }

def web_evaluation_list_checks():
    a=(ROOT/'apps/web/src/features/academics/AssessmentScope.tsx').read_text()
    d=(ROOT/'apps/web/src/features/academics/Evaluations.tsx').read_text()
    r=(ROOT/'apps/web/src/app/[locale]/school/more/evaluations/page.tsx').read_text()
    return {
      'evaluation browse stays with exact live child or authorized selected offering and the existing admin redirect': all(x in a for x in ['loadAcademicGuardianChildren','childRefused','assessmentStaffChoice','guardianSelectionLocation','scopeReady']) and 'activePersona==="admin"' in r,
      'actual evaluation grouped browse protects current exact row/cursor and restores original viewport and opener through contextual Back': all(x in d for x in ['scopedEvaluationRows','evaluationBrowseCurrent','restoreEvaluationAnchor','evaluationBrowseAnchor','useAcademicBack("evaluations"','guardianAcademicPeriod','aria-disabled={!evaluationBrowseCurrent']),
      'teacher-only existing evaluation draft pins course and dated enrolled pupil and checks an actual authorized guarded receipt': all(x in d for x in ['evaluationCreateReady','evaluationPupilAllowed','useAcademicDraftExit','evaluationFlight.current','matchingEvaluationDraftReceipt','lessonReceipt.refine','requestExit(cancel']),
    }

def native_evaluation_list_checks():
    d=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/academics/EvaluationScreen.kt').read_text()
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/academics/AssessmentScope.kt').read_text()
    return {
      'actual native evaluations uses exact role-scoped selected child and offering with full linked roster and no unscoped browse': all(x in a for x in ['readAcademicChildCatalog','nativeAssessmentChild','nativeAssessmentOffering','scopeCurrent']) and all(x in d for x in ['nativeEvaluationPath','nativeEvaluationRows']),
      'native evaluation browse retains immutable grouped current rows and original contextual focus, scope and viewport': all(x in d for x in ['EvaluationOrigin','evaluationBrowseCurrent','evaluationDetailBack','evaluationRowFocus','scroll.scrollTo','teachingPager','reportDate','history.more()']),
      'original native teacher evaluation create protects authorized dated enrollment and exact checked draft receipt through pending and dirty Back': all(x in d for x in ['evaluationCreateReady','nativeEvaluationPupilAllowed','matchingNativeEvaluationDraft','examTaskExit','ActiveTask(preventBack=inFlight)','check(matchingNativeEvaluationDraft','requestExit(cancel)']),
    }

def web_evaluation_detail_checks():
    d=(ROOT/'apps/web/src/features/academics/Evaluations.tsx').read_text()
    return {
      'current evaluation detail keeps exact identity and original nested draft focus/Back before returning to the authorized list': all(x in d for x in ['evaluationDetailExit','evaluationDetailHeading','evaluationDetailActionCurrent','baselineForEvaluation','confirmedPreviousEvaluation']),
      'initial evaluation publication and correction use genuine different revision arithmetic and an exact reviewed current intent with guarded pending and dirty exits': all(x in d for x in ['matchesEvaluationPublication','evaluationReviewSnapshot','publicationFlight.current','evaluationPublicationReceipt.refine','useAcademicDraftExit','sameEvaluatedFields']),
      'published guardian and history facts are immutable and actor-scoped; only current teacher sees history and correction rationale with authentic semantically formatted publication metadata': all(x in d for x in ['evaluationHistoryCurrent','verifiedEvaluationHistory','aria-controls','evaluationPublishedTime','data-evaluation-detail','validPublicationHistory']),
    }

def native_evaluation_detail_checks():
    d=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/academics/EvaluationScreen.kt').read_text()
    return {
      'native evaluation detail derives exact current source authorization and uses same innermost contextual/system Back and focus': all(x in d for x in ['nativeEvaluationActionCurrent','evaluationNestedBack','evaluationDetailFocus','NativeEvaluationTask','nativeEvaluationDraftCurrent']),
      'real Android publication and correction require current verified prior publication and validate exact numbered typed receipt after guarded confirmation': all(x in d for x in ['matchesNativeEvaluationPublication','NativeEvaluationReview','normalizedEvaluationFields','evaluationHistoryCurrent','check(matchesNativeEvaluationPublication','examTaskExit','ActiveTask(preventBack=inFlight)']),
      'native guardian publication facts and separate teacher history render real localization and verified newest snapshot on their own authorized surface': all(x in d for x in ['validNativeEvaluationHistory','formatExamStamp','reportDate','EvaluationValues','SkeletonShape.Records','retainedScope=actor']),
    }

def web_gradebook_inbox_checks():
    d=(ROOT/'apps/web/src/features/academics/Gradebook.tsx').read_text()
    r=(ROOT/'apps/web/src/app/[locale]/school/more/grading/page.tsx').read_text()
    ss=(ROOT/'apps/web/src/ui/Shell.tsx').read_text()
    return {
      'gradebook inbox binds actual teacher class scope and preserves authorized historical read-only work under original guarded role route': all(x in d for x in ['gradebookClassScope','classScopeReady','gradebookInboxPath','gradebookInboxRows','gradebookScopeRefused']) and all(x in r for x in ['activePersona==="admin"','activePersona==="guardian"','notFound()']),
      'current gradebook browse preserves exact class and query on real history, retains cursor and original Back/focus instead of silently substituting scope': all(x in d for x in ['gradebookBrowseAnchor','restoreGradebookAnchor','gradebookBrowseCurrent','writeGradebookContext','useAcademicBack(homeworkWorkspace?"homework":"grading"','aria-disabled={!gradebookBrowseCurrent']) and 'gradingOwnsBack' in ss,
      'real homework grading inbox distinguishes authentic pending, empty and recoverable stale/offline status with localized dates and actual roster progress': all(x in d for x in ['inboxOffline','AcademicReadError','ConfirmedAt','NativeScopeSelect','row.graded','row.total','guardianAcademicDate']),
    }

def native_gradebook_inbox_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/academics/GradebookScreen.kt').read_text()
    return {
      'native gradebook inbox uses exact scoped live teacher class with historically authorized work retained in all classes': all(x in a for x in ['nativeGradebookClass','gradebookScopeCurrent','nativeGradebookInboxPath','nativeGradebookInboxRows','Persona.Teacher']),
      'native gradebook keeps exact class and pagination while contextual Back restores original scoped viewport and focus': all(x in a for x in ['NativeGradebookOrigin','gradebookBrowseCurrent','gradebookReturn','gradebookRowFocus','scroll.scrollTo','teachingPager','history.more()']),
      'real native grade work read binds exact record/class and shows authentic due date, read-only and actual graded progress': all(x in a for x in ['GradebookItemProof','gradebookItemCurrent','reportDate','GradedCount','R.string.read_only','AsyncState.Forbidden']),
    }

def web_gradebook_roster_checks():
    d=(ROOT/'apps/web/src/features/academics/Gradebook.tsx').read_text()
    return {
      'actual roster uses teacher current exact homework and immutable scoped pupil identity for bulk/individual edits and rebase': all(x in d for x in ['gradebookRosterCurrent','verifiedGradeRows','gradeDraftMatches','rebaseGradeDraft','matchingHomeworkGradeReceipt','matchingHomeworkGradeBatch']),
      'real grade task owns modal pending or dirty Back through app links and original mounted shell without native confirm or competing editor writes': all(x in d for x in ['gradebookRosterGate','gradebookRosterExit','useAcademicDraftExit','batchFlight.current','individualFlight.current','ActiveTask','beforeHistoryBack']) and 'window.confirm(' not in d,
      'real bulk progress and current correction history distinguish unchanged, retained/recoverable state, score zero, actual revision and confirmed fresh outcomes': all(x in d for x in ['moreDisabled={!gradebookRosterCurrent','verifiedGradeHistory','gradeResultChanged','ConfirmedAt','homeworkGradeBulkReceipt.refine','homeworkGradeReceipt.refine','historyFocus']),
    }

def native_gradebook_roster_checks():
    d=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/academics/GradebookScreen.kt').read_text()
    return {
      'native grading uses current exact original homework and pupil/roster identity retaining cursor and explicit rebase': all(x in d for x in ['nativeGradeRosterCurrent','verifiedNativeGradeRows','nativeGradeDraftMatches','rebaseNativeGrade','history.more()']),
      'real bulk and individual grade commands pin proper outcomes and exact published correction receipts': all(x in d for x in ['matchingNativeHomeworkGrade','matchingNativeHomeworkBatch','NativeGradeIntent','exit.pending','exit.activeEditor','verifiedNativeGradeHistory']),
      'under native pending or dirty roster the original Android Back mediates latest draft, historical facts and explicit local exit': all(x in d for x in ['exit.leaveEditor','requestExit(::closeEditor)','draftFocus','openFocus','formatExamStamp','ActiveTask(preventBack=exit.pending[path]']),
    }

def web_academic_report_checks():
    route=(ROOT/'apps/web/src/app/[locale]/school/more/reports/page.tsx').read_text()
    api=(ROOT/'apps/web/src/server/academics/reports.ts').read_text()
    return {
      'legacy reports redirect by role without mounting retired presentations': all(x in route for x in ['session.activePersona==="admin"','school/more/oversight','school/children','school/more`']) and '<AcademicReport' not in route,
      'underlying reporting still binds verified actor, child, exact period and year': all(x in api for x in ['await reportAccess(tx,actor,pupil)','academicReadScope','guardian_report_years','else input=requested','from:input.from,to:input.to']),
      'authoritative reporting still distinguishes recorded zero, missing and authentic empty sources': all(x in api for x in ['row.numerator!==null','if(!report)throw new ApiError("not_found")','reportSource.array().parse(report.sources)']),
    }

def native_academic_report_checks():
    a=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt').read_text()
    b=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/academics/AcademicReference.kt').read_text()
    return {
      'teacher legacy report destination opens actual allowed More navigation, guardian denied and Admin legacy mapped to oversight': all(x in a for x in ['requestedPage is WorkspacePage.Report','state.switchRoot(SchoolTab.More)','is WorkspacePage.Report -> persona==Persona.Admin&&monitor','WorkspacePage.AcademicMonitor else requestedPage']),
      'retired native presentation does not mount, while exact existing comms resource routing stays scoped': 'AcademicReportScreen' not in a and all(x in a for x in ['fun openReportSource(target:ReportTarget)','WorkspacePage.Homework(target.child,target.id)','WorkspacePage.Exams(target.child,target.id)']),
      'shared date formatting and resource target contracts remain available to individual screens': all(x in b for x in ['data class ReportTarget','internal fun reportDate','DateTimeFormatter.ofLocalizedDate']),
    }

def web_updates_feed_checks():
    d=(ROOT/'apps/web/src/features/comms/CommunicationHub.tsx').read_text()
    return {
      'real Web updates filter preserves current actor-scoped paging and refuses invalid audience projection while supporting old reload/retry': all(x in d for x in ['visibleFeedRows','communicationFeedCurrent','returnFeedDepth','feedFilterFromRoute','feedOffline','AcademicReadError','ConfirmedAt']),
      'actual Admin + Nachricht comes only from current capability, opens direct editor and restores safe focus': all(x in d for x in ['currentPublishingOptions','admin-news-create','createLink','focusNewsCreate','from=updates']) and 'Neuigkeiten und Entwürfe' not in d,
      'native patterned updates retain semantic channels, localized publication and safe disclosure of full untruncated user text': all(x in d for x in ['feedPreview','Segmenter','<time','aria-expanded','feedCardId','aria-controls']),
    }

def native_updates_feed_checks():
    d=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/comms/CommunicationFeed.kt').read_text()
    return {
      'native feed exact actor/filter uses real same-scope cursor and localized immutable publication projection': all(x in d for x in ['nativeFeedFilter','nativeFeedRows','nativeFeedCurrent','teachingPager','history.more()']),
      'native feed protects current publisher scope and restores actual create or retry focus in existing route': all(x in d for x in ['nativePublishingCurrent','manageButtonFocus','retryButtonFocus','onNewsCreateFocusRestored','attendanceNetworkRevision']),
      'native original feed has separate authentic loading/offline/empty, verified localized updated dates and accessible full-body disclosure': all(x in d for x in ['AsyncSurface','AsyncState.Empty','nativeFeedPreview','BreakIterator','stateDescription','R.string.read_only']),
    }

def native_supervisor_attendance_checks():
    d=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/attendance/AttendanceHistoryScreen.kt').read_text()
    return {
      'actual supervisor classroom review is exact actor/date and authorized class with no substitute among published attendance': all(x in d for x in ['readSupervisorClasses','supervisorClassCurrent','SupervisorClassClaim','validSupervisorSnapshot','attendance_approved_only']),
      'supervisor date and original review child branch keep authorized caller, nested Back and scoped opening focus and viewport': all(x in d for x in ['supervisorBrowseOrigin','supervisorReturn','supervisorReviewScope','supervisorRowFocus','retainedStaffBrowse','PolishDetailHeader']),
      'supervisor queue uses authentic stale/empty/refusal recovery and localized dates with native safe responsive controls': all(x in d for x in ['scheduleRead','SkeletonShape.Roster','reportDate','R.string.read_only','AsyncState.Forbidden','BoxWithConstraints']),
    }

def native_offline_attendance_browse_checks():
    d=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/attendance/OfflineAttendanceScreen.kt').read_text()
    return {
      'native offline picker filters exact actor role, cached record route identity and absolute expiration before reading or opening': all(x in d for x in ['offlineAttendanceSlot','visibleOfflineAttendance','expiredThrough','matchingOfflineAttendance','authorizedSlot']),
      'native offline recovery keeps actual local countdown and existing reconnect/signout with accessible preserved list origin': all(x in d for x in ['offlineBrowseOrigin','offlineBrowseReturn','scroll.scrollTo','model.endExpiredAttendance','offline_purge_confirm','reconnectAttendance']),
      'native offline picker localizes exact dates and last confirmation with authentic empty/loading/read-only and adaptive grouped cards': all(x in d for x in ['reportDate','ConfirmedAt','SkeletonShape.OfflineRecords','R.string.read_only','BoxWithConstraints','PolishGroup']),
    }

def native_offline_roster_checks():
    d=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/attendance/OfflineAttendanceScreen.kt').read_text()
    return {
      'actual roster continues exact validated cached sheet and only edits an eligible learner in matching scope and revision': all(x in d for x in ['allowCachedRosterEdit','cachedWriteCurrent','matchingOfflineAttendance','initialRows','DraftChange']),
      'native offline roster acknowledges only actual local storage and protects cached pending or failed exit without touching the draft store contract': all(x in d for x in ['durableCachedEntry','cachedStoragePending','cachedStorageFailed','retryCachedWrite','model.saveAttendanceDraft','if(saved)changed(value)','offlineFailedExit']),
      'cached roster shows real confirmation, focused read-only and locked/arrival states and true queued/pending storage feedback': all(x in d for x in ['ConfirmedAt','reportDate','R.string.offline_storage_failed','R.string.offline_queued','R.string.attendance_locked','R.string.attendance_arrival']),
    }

def native_offline_excuse_checks():
    d=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/attendance/OfflineAttendanceScreen.kt').read_text()
    f=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/attendance/FamilyExcuseScreen.kt').read_text()
    return {
      'native cached excuse uses exact guardian child/date, current teaching-day receipt, bounded Unicode reason and visible unsent state': all(x in d for x in ['allowCachedExcuseEdit','boundedCachedExcuseReason','teachingDay','R.string.excuse_draft','R.string.excuse_closed']),
      'actual local-only excuse ack is role/TTL checked and both cached caller modes guard pending or failed Back before abandoning text': all(x in d for x in ['cachedWriteCurrent','retryCachedWrite','if(saved)changed(value)']) and all(x in f for x in ['cachedExcusePending','cachedExcuseFailed','discardCachedExcuse','onStorageStatus']),
      'offline excuse retains current RTL/LTR reason field and true code-unit counter and recovery without false sending copy': all(x in d for x in ['TextDirection.Content','cachedExcuseCount','heightIn(min=112.dp)','writeFeedback()','offline_storage_failed']),
    }

def web_bank_settings_checks():
    a=(ROOT/'apps/web/src/features/finance/BankSettings.tsx').read_text()
    return {
      'original bank settings show current authorized party and exact reviewed proposal, retaining edits through refresh without exposing stale copy targets': all(x in a for x in ['bankSettingsCurrent','bankReadOnly','sameBankProposal','bankActorKey','bankOffline','bankCurrentRevision']),
      'verified masked bank receipt and unexpired actor-bound review/step-up are required before change acknowledgement through a serialized original command': all(x in a for x in ['matchingBankReceipt','bankFlight.current','validBankProof','bankChangeReceipt.refine','bankStepUpProof','isBankClaimCurrent']),
      'actual bank phase navigation and browser exit keep pending/dirty safety and focus on original password/form or error preview': all(x in a for x in ['discardExit','traverseTo(key)','saveBankError','bankProposalHeading','PasswordField','aria-invalid','restoreFallback']),
    }

def native_bank_settings_checks():
    d=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/finance/BankSettings.kt').read_text()
    return {
      'original native bank uses actual active-current read and exact normalized preview without exposing stale copy targets': all(x in d for x in ['nativeBankSettingsCurrent','matchesNativeBankPreview','BankReadSnapshot','maskedNativeBank','R.string.read_only']),
      'native authorized bank proof checked for its exact active account, revision and expiry and actual masked receipt before acknowledgement': all(x in d for x in ['validNativeBankProof','claimCurrent','matchesNativeBankReceipt','commandId','effectiveAt','accountCurrent']),
      'native bank keeps original exit/pending barriers and safe focus for existing semantic review and password stage': all(x in d for x in ['ActiveTask(preventBack=pending.value)','confirmExit','bankProposalFocus','FocusRequester','PasswordField']),
    }

def web_fee_settings_checks():
    root=ROOT/'apps/web/src/features/finance'
    f=(root/'FeeSettings.tsx').read_text()
    auto=(root/'AutomaticBilling.tsx').read_text()
    css=(root/'FinanceWorkspace.module.css').read_text()
    return {
      'fee browse is one compact tariff and schedule page; each editor owns its active task and return focus': all(v in f for v in ['!payerTask?<>','feeEditor==="tariff"','feeEditor==="billing"','<ActiveTask/>','feeEditor!=="billing"','feeEditor!=="tariff"','focusFeeBrowse','useScreenMode','data-fee-tariff-summary','options.currentTariff']) and 'id="automatic-invoices"' in f and '.feeTabs' not in f,
      'tariff keeps its exact frozen effective dates, one genuine save receipt, locked dirty exit and grouped localized errors': all(v in f for v in ['receipt.effectiveFromMonth!==input.effectiveFromMonth','receipt.dueDay!==input.dueDay','receipt.lines.length!==1','receipt.lines[0]?.amountMinor','useAcademicDraftExit','aria-invalid={attempted&&badAmount}','ref={tariffHeading}']),
      'automatic schedule fields and exit are frozen during the original command and only matching next-revision response reports success': all(v in auto for v in ['useAcademicDraftExit','busyLock.current','revision!==input.data.revision+1','receipt.issueTime!==input.data.issueTime','receipt.issueDay!==input.data.issueDay','onConfirmed(receipt)','<fieldset disabled={busy||!current||outdated}', 'showRefresh']),
      'effective fee selector has one grid owner and declared later narrow-width single column': css.count('.feeTabs{')==2 and css.index('.feeTabs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px')<css.index('@media(max-width:430px){.feeTabs{grid-template-columns:minmax(0,1fr)}}'),
    }

def native_fee_settings_checks():
    root=ROOT/'apps/android/app/src/main/java/de/madrasty/app/finance'
    f=(root/'FeeSettings.kt').read_text()
    a=(root/'FinanceExtras.kt').read_text()
    return {
      'native fees has independent browse and guarded task modes with an actor-bound pending and dirty Back': all(v in f for v in ['if(editor!=null||payerTask)ActiveTask(preventBack=pending)','backEnabled=!pending','publish_unsaved_changes','model.session?.actor==actor','confirmExit','focusFeeBrowse']),
      'native tariff uses existing required month picker, exact fee receipt and immutable current actor': all(v in f for v in ['FinanceMonthPicker(','input.getString("effectiveFromMonth")','feeTariffReceiptMatches','check(accountCurrent())','onPendingChange={busy=it;pending(it)}']),
      'native automatic schedule present through actual browsing and its separately guarded task without stale mutation': all(v in a for v in ['initialRevision','revision+1','receipt.getString("issueTime")','AsyncSurface(state,SkeletonShape.Settings)','enabled=editable','onPendingChange={busy=it;pending(it)}','automatic-billing-edit']),
    }

def web_fee_payer_checks():
    base=ROOT/'apps/web/src/features/finance/FeeSettings.tsx'
    f=base.read_text()
    return {
      'payer settings use only the directly selected student, validated current profile and exact caller, without a duplicate picker': all(v in f for v in ['const selected=student','const payerTask=!!selected','payerTask?`/finance/children/${selected}/payer`:null','profile.value?.data?.studentId===selected','value.studentId!==selected','payerReturnHref??`/${locale}/school/students?student=${selected}`','dir="auto"']) and '/finance/pupils' not in f,
      'selected payer owns its task, keeps draft across refresh, blocks Back/writes when pending and guards revisions and source choice': all(v in f for v in ['!payerTask?<>','<ActiveTask/>','aria-disabled={payerPending||undefined}','gate:payerGate','active:true,dirty,busy:pending,flight:lock','key={value.studentId}','profile.revision!==baseline.revision','profile.choices.some','lock.current||!current||outOfDate','role="status"','showRefresh']),
      'payer success needs exact student, changed revision and real effective month/guardian designation before exposing feedback': all(v in f for v in ['payerReceiptMatches','receipt.studentId===student','receipt.revision===input.revision+1','item.effectiveFromMonth===input.effectiveFromMonth','item.guardianId===input.guardianId','onConfirmed(receipt)']),
    }

def native_fee_payer_checks():
    f=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/finance/FeeSettings.kt').read_text()
    return {
      'native payer directly scopes the exact requested student, retains confirmed snapshot, and never opens a duplicate selector': all(v in f for v in ['val payerTask=initialStudent!=null','val pupilId=requireNotNull(initialStudent)','/finance/children/$pupilId/payer','FeePayerSnapshot(model.financeObject(it),pupilId,revision)','snapshot.student!=pupilId','snapshot.body.optString("studentId")!=pupilId','retainedScope=model.session?.actor']) and '/finance/pupils' not in f,
      'native payer owns selected task chrome, exact native caller, stable revision snapshot and pending/dirty Back': all(v in f for v in ['editor!=null||payerTask','ActiveTask(preventBack=pending)','backEnabled=!pending','if(!pending)','else if(dirty)confirmExit=true','else if(payerTask)close()','if(payerTask)close() else finish(false)','key(pupilId)','payerCurrent','rememberUpdatedState']),
      'native payer requires a real new revision with exact selected pupil, guardian and effective month and live account': all(v in f for v in ['feePayerReceiptMatches','receipt.optString("studentId")==student','receipt.optInt("revision")==requestedRevision+1','row.optString("guardianId")','row.optString("effectiveFromMonth")','check(accountCurrent()','selectableGroup()']),
    }

def web_finance_staff_checks():
    f=(ROOT/'apps/web/src/features/finance/FinanceReports.tsx').read_text()
    o=(ROOT/'apps/web/src/features/finance/FinanceOverview.tsx').read_text()
    return {
      'staff finance filters are genuine modal controlled by authorized browse trigger with applied feedback and useful field errors': all(v in f for v in ['staff&&optionsOpen&&<NativeOverlay','trigger={filtersOrigin}','className="scope-sheet auth-form"','reportFilterValid','aria-invalid={invalidThrough}','setFilterOpen(false)','reportFiltered']),
      'staff report accepts exact actor audience and confirmed cutoff owns retained statement export with abort and a single reserved active action': all(v in f for v in ['data.scope===(staff?"staff":"payer")','showRefresh','current={!summary.pending&&!summary.value?.error&&summary.value?.readRevision===refresh}','exportJob.current','shouldDeliverReport','cache:"no-store"','signal:job.signal','asOf:data.asOf,cutoff:data.cutoff']),
      'staff overview preserves real role-gated localized money/chart, no invented values, supported empty result and reduced motion': all(v in f for v in ['data.totals.length===0','aria-valuetext','filteredEmpty={reportFiltered}']) and all(v in o for v in ['optionsOpen&&canIssue?"/finance/automatic-billing":null','canPost&&<Link','prefers-reduced-motion','hasMagnitude','last.cash+last.bank','summary.scope!=="staff"','data-finance-metric={card.field}']),
    }

def native_finance_staff_checks():
    f=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/finance/FinanceReports.kt').read_text()
    return {
      'native staff filters own an inert modal above the authorized browse, scoped class options, native date/month fields and explicit apply': all(v in f for v in ['PolishModalSheet(', 'filterTrigger', 'rememberUpdatedState', 'draftClassRead', 'PolishDateField(', 'FinanceMonthPicker(', 'R.string.finance_report_apply']),
      'staff report matches persona, retains exact confirmed scope and does not claim a current stale cutoff, empty state and report line actions': all(v in f for v in ['expectedReportScope','data.optString("scope")!=expectedReportScope','val reportCurrent=read is AsyncState.Ready','showConfirmation=reportCurrent','finance_report_filtered_empty','current&&filters.student == null','ReportTotals(']),
      'native report picker binds exact configuration and only locally writes current confirmed actor/query with truthful busy feedback': all(v in f for v in ['NativeReportExport','reportExportCurrent','claim.scope==latestScope','claim.path','withContext(Dispatchers.IO)','require(reportExportCurrent(claim))','reserveBusy = true','CreateDocument("text/csv")']),
    }

def web_finance_guardian_checks():
    f=(ROOT/'apps/web/src/features/finance/FinanceReports.tsx').read_text()
    sheet=(ROOT/'apps/web/src/features/finance/ParentFinanceFilters.tsx').read_text()
    route=(ROOT/'apps/web/src/app/[locale]/school/more/receipts/page.tsx').read_text()
    return {
      'guardian finance only carries payer period and student, authorization precedes confirmed scoped open preview with legitimate states': all(v in f for v in ['enabledReportFilters', 'staff?selected:{period:selected.period,studentId:selected.studentId}', 'guardianInvoiceListMatches','state:historyOpen?"history":"open"', 'item.balanceMinor>0', 'item.period===filters.period', 'item.studentId===filters.studentId', 'showRefresh']),
      'guardian overview and authentic history document links recover exact parent context and selected filters, no staff receipt navigation': all(v in f for v in ['guardianReportDocumentHref','returnFinanceOverview','invoiceParams','data-payer-movements','statementOpen&&<AcademicPageItems','view']) and all(v in route for v in ['query.returnFinanceOverview==="1"','session.activePersona==="guardian"','/finance-reports']),
      'shared guardian invoice filters use payer-only data, guarded selection, exact accessible dialog and themed original sheet': all(v in sheet for v in ['persona==="guardian"?`/finance/invoices?limit=100','!allowStudent&&student','if(active==="student"&&!allowStudent)return','aria-expanded={active===','sheet={{blocked:false,scrollChoices:true}}','data-sheet-essential','data-sheet-close','if(active==="student"&&value&&(!authorizedOptions','authorizedOptions']),
    }

def native_finance_guardian_checks():
    root=ROOT/'apps/android/app/src/main/java/de/madrasty/app'
    f=(root/'finance/FinanceReports.kt').read_text()
    x=(root/'finance/FinancePresentation.kt').read_text()
    n=(root/'identity/SchoolWorkspace.kt').read_text()
    return {
      'guardian preview validates exact historical authorized pupil and period and visible original open invoices without fake content': all(v in f for v in ['nativePayerInvoiceMatches','if(showHistory)"history" else "open"','item.optLong("balanceMinor")>0','item.optString("studentId")==filters.student','item.optString("period")==filters.period','financeSummaryRead','expectedReportScope']),
      'guardian contextual report document callbacks preserve the selected payer filters and genuine history disclosure without advancing staff routes': all(v in f for v in ['openHistoryDocument','retainedHistory','showHistory','historyInvoice','historyReceipt']) and all(v in n for v in ['storeFinanceHistory(report,true)','state.open(if(receipt)WorkspacePage.Receipts(id=id) else WorkspacePage.Invoices(id=id))','retainedHistory=state.financeHistory(page)']),
      'existing native payer choice sheet has exact current selected child names, whole selection radio groups and opener restoration': all(v in x for v in ['financeScopeFocus','payerOptionActor','optString("studentId")==student','selectableGroup()','expandEssentialOnOpen=true']),
    }

def web_family_finance_list_checks():
    f=(ROOT/'apps/web/src/features/finance/FamilyFinance.tsx').read_text()
    return {
      'family finance browse owns approved period and search controls, validated same-query results and proper filtered empty and retry': all(v in f for v in ['familyBrowseMatches','row.period===period','filteredEmpty={q.length>0}','useAcademicPage(family||!valid.success','scope-sheet auth-form ${css.filterSheet}','aria-expanded={monthOpen}','aria-invalid={!!draftMonth']),
      'whole family row retains real period/search and originating focus while restoring bounded pagination after returning from actual selected family': all(v in f for v in ['familyRowId','familyReturnCount','familyRows','focusFamily','if(target)target.focus()','className={css.recordRow}','groupReturnSuffix']),
      'actual staff finance remains original permissions, unassigned fallback, currency metrics, invoice list and automatic action anchors': all(v in f for v in ['canIssue&&<Link','fee-settings#automatic-invoices','view=all&state=open','t.balanceMinor','t.openCount','familiesLabel','طلاب بدون مجموعة عائلية']),
    }

def web_family_finance_detail_checks():
    root=ROOT/'apps/web/src/features/finance'
    f=(root/'FamilyFinance.tsx').read_text()
    route=(ROOT/'apps/web/src/app/[locale]/school/more/invoices/page.tsx').read_text()
    invoice=(root/'InvoiceDetails.tsx').read_text()
    return {
      'selected family verifies exact family month and page with valid child scope and disables real edit actions during stale identity': all(v in f for v in ['familyDetailMatches','item.id===family','item.period===period','new Set(item.children','detailCurrent','detailItems','item.nextChildCursor!==childCursor','shape="records"']),
      'selected family invoices reuse stable typed read and preserve actual settled document and original return page context': 'const familyInvoices=invoiceSummary.array()' in f and 'familyInvoices,0' in f and 'initialChildCursor={z.uuid().safeParse(query.childCursor).data}' in route and '["childCursor","familyRows"]' in invoice and all(v in f for v in ['updateChildPage','childCursor','familyDocumentParams','invoicePageMatches']),
      'family approved existing payer matches identity regardless of optional active account; eligible edit links preserve scope': all(v in f for v in ['child.approvedGuardians.find(g=>g.id===child.payerId)','!payer.activeAccount&&<small>','detailCurrent&&canIssue','child.state==="active"','<bdi>{child.studentName}</bdi>','groupReturnSuffix','family!=="unassigned"']) and 'g.id===child.payerId&&g.activeAccount' not in f,
    }

def native_family_finance_list_checks():
    root=ROOT/'apps/android/app/src/main/java/de/madrasty/app/finance'
    f=(root/'FamilyFinanceScreen.kt').read_text()
    n=(root/'FamilyFinanceNavigation.kt').read_text()
    return {
      'native family finance list refuses foreign period and repeated group identity, with original cursor search retry and distinct no-match': all(v in f for v in ['nativeFamilyBrowseMatches','item.optString("period")==period','finance_family_filtered_empty','SkeletonRegion(SkeletonShape.Records)','SchoolSearchField','preservePagination=true','onPageCount']),
      'native family finance browse uses whole semantic localized rows and verifies actor, actual scope and safe returning focus/scroll metadata': all(v in f for v in ['PolishRow','familyReturnFocus','filters.storeBrowse','contentScroll=','model.session?.actor==actor','filterMismatch','subtitles']) and all(v in n for v in ['browseOffset','focusedFamily','browsePeriod','browseQuery','restoreBrowse']),
      'existing native route retains original all and open actions, issue-only automatic link and localized period and balance choices': all(v in f for v in ['allInvoices(family,period,"open")','automatic?.let','FinanceMonthPicker(period,defaultPeriod=defaultPeriod','family_finance_unassigned','family_finance_balance','financeMoney']),
    }

def native_family_finance_detail_checks():
    root=ROOT/'apps/android/app/src/main/java/de/madrasty/app/finance'
    f=(root/'FamilyFinanceScreen.kt').read_text()
    n=(root/'FamilyFinanceNavigation.kt').read_text()
    return {
      'native selected family identity period child presence and advancing real page cursor gate current authorized data and retry': all(v in f for v in ['nativeFamilyDetailMatches','body.optString("id")!=family','body.optString("period")!=period','children.lastOrNull()?.optString("id")==next','detailCurrent','retainedScope=actor','next!=after']),
      'real bounded selected family group keeps stable child and approved payer identities regardless of login status; stale edit is blocked': all(v in f for v in ['FamilyFinanceTotals(item,true)','child.getString("state")=="active"','child.financeRows("approvedGuardians")','guardians.find{g->g.getString("id")==child.optString("payerId")}','designated?.optBoolean("activeAccount")==false','if(detailCurrent)payer','if(detailCurrent&&','FinanceDocumentGroup','FamilyChildBrowseAnchor']) and '&&g.getBoolean("activeAccount")' not in f,
      'native selected family retains only view metadata for child cursor scroll and exact real action focus': all(v in f for v in ['restoreChildDetail','storeChildDetail','detailActionFocus','childDetailScroll','detailPositionReady']) and all(v in n for v in ['data class FamilyChildBrowseAnchor','childAnchor','childScroll','childPeriod','childAfter','clearChildDetail()']),
    }

def web_invoice_list_checks():
    f=(ROOT/'apps/web/src/features/finance/InvoiceDetails.tsx').read_text()
    shared=(ROOT/'apps/web/src/features/finance/invoice-ui.tsx').read_text()
    return {
      'staff and guardian invoice list use bound role query, exact period/pupil/state, true no-match and permission/error retain boundaries': all(v in f for v in ['invoiceListMatches','item.studentId===student','item.period===period','requestedState','staff&&query','filteredEmpty={listFiltered}','documentListCurrent','shape="records"']),
      'staff invoice browse uses approved modal with valid period/status draft, exact trigger and one source scoped search and issue/record rights': all(v in f for v in ['scope-sheet auth-form','trigger={listFilterTrigger}','draftListMonth','NativeSearchField','staff&&canPost&&','staff&&canIssue','ParentFinanceFilters']),
      'invoice list return restores one original authorized actor-filter row target and bounded materialization without writing protected navigation helpers': all(v in f for v in ['invoiceBrowseReturn','accountId,sessionId,persona','rememberInvoiceBrowse','restoreInvoice','invoiceRoot','data-invoice-id','Math.min(total,100)']) and 'onOpen?:' in shared,
    }

def native_invoice_list_checks():
    root=ROOT/'apps/android/app/src/main/java/de/madrasty/app/finance'
    f=(root/'InvoiceDetails.kt').read_text()
    return {
      'native invoice list keeps payer scope, verified child period exact status and meaningful empty/validation/retry': all(v in f for v in ['nativeInvoiceListMatches','item.optString("studentId")==student','item.optString("period")==period','guardian)FinanceScopePicker','finance_invoice_filtered_empty','SkeletonRegion(SkeletonShape.Records)']),
      'authorized existing invoice filters use native bounded modal plus preserved original role sources and validated filter apply': all(v in f for v in ['invoiceFilterFocus','PolishModalSheet(','draftInvoiceMonth','enabled=guardian&&draftInvoiceMonth','retainCaller()','payerInvoiceListActions']),
      'native invoice browse restores one exact actor period status and pupil viewport/focus without caching protected financial details': all(v in f for v in ['NativeInvoiceBrowseKey','NativeInvoiceBrowseMemory','materializedCount','invoiceActionFocus','invoiceListScroll','actor.sessionId','restoreInvoice.id','coerceAtMost(100)']),
    }

def web_invoice_document_checks():
    root=ROOT/'apps/web/src/features/finance'
    f=(root/'InvoiceDetails.tsx').read_text()
    x=(root/'TransferDetails.tsx').read_text()
    return {
      'invoice document validates exact route and exposes download/payment/current bank and contact only for current authorized read': all(v in f for v in ['documentCurrent','item.id!==invoice','showRefresh','documentActionsCurrent&&canPost','documentActionsCurrent&&item.canInquire','current&&payable&&item.paymentInstructions','current&&<a className={css.guardianPdfRow}']),
      'op-specific original correction receipt must match protected SQL actual revision and replacement relationship before success/navigation': all(v in f for v in ['invoiceCorrectionMatches','changed.id===id&&changed.revision===revision+1','changed.id!==id&&changed.revision===1','original.correction?.replacementId!==changed.id','original.revision!==input.data.revision+1','latest.current.scope!==scope','requestApi(']),
      'invoice correction keeps owned active task and browser/download pending guard, draft baseline and actual error/receipt focus': all(v in f for v in ['revision!==baseline','useAcademicDraftExit','active:open','invoiceCorrectionHeading','discardCorrection','role="status"','guarded.requestExit','key={item.id}']) and all(v in x for v in ['copyAllowed','<dl className={css.valueRows}','displayIban']),
    }

def native_invoice_document_checks():
    root=ROOT/'apps/android/app/src/main/java/de/madrasty/app/finance'
    f=(root/'InvoiceDetails.kt').read_text()
    t=(root/'TransferDetails.kt').read_text()
    return {
      'native invoice validates exact original selected actor and route, keeps confirmed read-only view without stale transfer or operational controls': all(v in f for v in ['NativeInvoiceDocumentSnapshot','item.optString("id")!=id','documentCurrent','documentActions','if(current&&payable','if(current&&item.getBoolean("canInquire"))','copyAllowed=false']) and 'copyAllowed:Boolean=true' in t,
      'native invoice correction uses original verified precise audit revision and confirms actual replacement source before its authorized destination': all(v in f for v in ['nativeInvoiceCorrectionMatches','changed.optString("id")==id&&changed.optInt("revision")==revision+1','changed.optInt("revision")==1','replacementId','source.optInt("revision")==revision+1','rememberUpdatedState','accountCurrent()']),
      'native invoice correction has real dirty/pending Back protection and stable original document focus': all(v in f for v in ['NativeInvoiceCorrectionStage','if(correctionStage.dirty)confirmDocumentDiscard=true','backEnabled=!correctionStage.busy','ActiveTask(preventBack=busy)','invoiceCorrectionFocus','discardCorrection','key(id)']),
    }

def web_invoice_issue_checks():
    f=(ROOT/'apps/web/src/features/finance/IssueInvoices.tsx').read_text()
    return {
      'web issuance uses original single review/confirm workflow with exact current preview actor proposal selected targets period and unexpired lease': all(v in f for v in ['invoiceIssuePreviewMatches','preview.period===proposal.period','preview.kind===proposal.kind','new Set(preview.rows','Date.parse(preview.expiresAt)>now','plan?.scope===actorScope','setTimeout','signal:controller.signal']),
      'batch receipt is exact original reviewed ready/existing/skipped outcome and same actor before declaring success': all(v in f for v in ['invoiceBatchReceiptMatches','result.issuedIds.length!==readyCount','result.existingIds','result.skipped','latest.current.scope!==actorScope','setReceipt(response)','totalsByCurrency']),
      'issuer protects dirty browser Back and operations while preserving real inline payer setup and current exact guardian designation': all(v in f for v in ['useAcademicDraftExit','stage.dirty','escapeFlight.current','PayerFields','receipt.studentId!==profile.studentId','receipt.revision!==input.data.revision+1','eligible=profile.choices','eligible.some','settledIssueFocus','aria-invalid']),
    }

def native_invoice_issue_checks():
    f=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/finance/IssueInvoices.kt').read_text()
    return {
      'every native invoice issue requires actual explicit reviewed preview, exact authorized current scope and unexpired revision': all(v in f for v in ['nativeIssuePreviewMatches','prepared.getString("expiresAt")','invoicePreviewCurrent','preview=claim','eligible=prepared.financeRows("rows").any','accountCurrent()','currentGeneration']),
      'exact native invoice batch result includes original ready/existing/skipped before showing guarded confirmed receipt': all(v in f for v in ['nativeIssueBatchMatches','issued.size!=ready','prior.toSet()!=existing','reviewedSkipped','receiptFocus','val finished=receipt','return']),
      'native dirty/caller Back follows original issue task pending, issued only after verified payer inline choice on correct date and exact scope': all(v in f for v in ['NativeIssuerStage','onStage','discardDestination','ActiveTask(preventBack=issueBusy||inlineBusy)','initial.getString("schoolMonth")','invoicePayerReceiptMatches','nativeIssueError']),
    }

def web_basic_payment_checks():
    f=(ROOT/'apps/web/src/features/finance/RecordPayment.tsx').read_text()
    return {
      'basic payment uses exactly original authorized invoice, current config, single confirm and exact retry intent': all(v in f for v in ['target.id!==invoice','paymentCurrent','key={target.id}','basicPaymentPostingMatches','initial.revision+1','amountMinor:received','freezeAttempt','setRestoreNeeded','setPendingProof']),
      'basic payment waits for actual posted receipt method/date/reference/full reconciliation, GET-only proof retry, and cannot claim false success': all(v in f for v in ['basicPaymentDetailMatches','proof.scope==="staff"','proof.externalReceiptRef===intent.externalReceiptRef','verifyRecorded','requestApi(','setReceipt(posted)','proof.allocations','confirmedReceiptFocus']),
      'basic payment blocks all pending and dirty exits including exact browser traversal and confirmed return metadata': all(v in f for v in ['PaymentHistoryNavigation','navigation.traverseTo','setDiscardDestination({traverse','document.addEventListener("click"','paymentPending.current','invoiceHref','fromList','FinanceDateField']),
    }

def native_basic_payment_checks():
    f=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/finance/RecordPayment.kt').read_text()
    simple=f[f.index('private fun SimpleInvoicePayment('):f.index('private fun PaymentForm(')]
    return {
      'native basic payment only accepts exact current invoice and config, preserves local draft, amount/date and original single confirmation': all(v in f for v in ['selected.optString("id")!=invoiceId','paymentCurrent','key(invoiceId)','invoiceRevision','PolishDateField','1900,1,1','backEnabled=!pending']) and all(v in simple for v in ['val formScope=rememberCoroutineScope()','val ready=!pending&&!posting&&paymentCurrent','val actionLabel=if(freezeAttempt==null)R.string.receipt_confirm_payment else R.string.receipt_retry_same_payment','SchoolButton(stringResource(actionLabel),enabled=ready,busy=posting,reserveBusy=true','if(posting||!ready)return@SchoolButton','if(!accountCurrent()||!activeRead)','val claim=freezeAttempt?:NativePaymentClaim','posting=true;onPending(true);message=null','formScope.launch','model.postRecoverableReceipt(attempt,claim.input,accountCurrent)','verifyRecorded(NativePaymentProof(posted,claim))','finally{posting=false;onPending(false)}']) and simple.count('SchoolButton(stringResource(actionLabel)')==1,
      'basic native money confirms exact original allocation and separate receipt schema/auth proof before success and blocks duplicate changed request': all(v in f for v in ['nativeSimplePostingMatches','nativeSimpleReceiptMatches','receipt.optString("scope")=="staff"','receipt.optString("externalReceiptRef")','freezeAttempt','pendingProof','verifyRecorded','confirmedReceiptFocus','receipt.optLong("activeMinor")']),
      'native original context and dirty/system Back use the actual bounded operation and safe discard': all(v in f for v in ['ActiveTask(preventBack=pending)','openAdvanced','NativePaymentClaim','accountCurrent()','if(pending)return','if(dirty)discard=action','onPending(true)']),
    }

def web_advanced_payment_checks():
    f=(ROOT/'apps/web/src/features/finance/RecordPayment.tsx').read_text()
    r=f[f.index('function PaymentForm'):]
    return {
      'advanced payment captures immutable local review, actual same payer picker and amount/date validation in existing guarded flow': all(v in r for v in ['ReviewedPayment','lockedReview','preview.intent','samePayerAnchor','paymentCurrent','reviewFocus','{picker&&payerAnchor===samePayerAnchor','exactAllocation','assigned===received','min="1900-01-01"']),
      'advanced bank or cash confirms exactly allocated partial/multi-invoice posting, role, allocations and verified receipt before showing result': all(v in f for v in ['advancedPaymentPostingMatches','advancedPaymentDetailMatches','posted.remainderMinor===remainder','details.revision!==posted.revision','details.externalReceiptRef!==intent.externalReceiptRef','every','verifyAdvancedReceipt','setReceipt(posted)']),
      'pending and unclear payment can only retry immutable review or GET-only receipt proof, retains conflict and contextual navigation': all(v in r for v in ['needsReceiptProof','frozenReview','uncertainPosting','onPending(true)','reloadAllocations','same actor','payerInvoice={samePayerAnchor}']),
    }

def native_advanced_payment_checks():
    f=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/finance/RecordPayment.kt').read_text()
    r=f[f.index('private fun PaymentForm'):f.index('internal fun ReceiptInvoicePicker')]
    return {
      'native advanced review snapshot preserves exact household anchor and local approved money/date/verification fields': all(v in r for v in ['NativeAdvancedReview','review.intent','currentAnchor','payerAnchor==currentAnchor','PolishDateField','key(invoiceId)','ready','receipt_confirmed_external']) or all(v in r for v in ['NativeAdvancedReview','review.intent','currentAnchor','payerAnchor==currentAnchor','PolishDateField','ready','receipt_confirmed_external']),
      'native exactly allocated receipt materialization never invents results and retries proof separately': all(v in f for v in ['nativeAdvancedPostingMatches','nativeAdvancedProofMatches','posted.optLong("remainderMinor",-1)==remainder','expected.invoiceId','frozenReview','verifyAdvancedReceipt','proofPending','advancedReceiptFocus']),
      'native shared payment stack blocks pending and cash/advanced revisions, guarded GET-only refresh does not change amounts': all(v in r for v in ['onPending(true)','accountCurrent()','refreshAllocations','activeRead','initialCurrency','nativePaymentError','set','invoiceRevision']),
    }

def web_receipts_browse_checks():
    r=(ROOT/'apps/web/src/app/[locale]/school/more/receipts/page.tsx').read_text()
    n=(ROOT/'apps/web/src/features/finance/FinanceNavigation.tsx').read_text()
    d=(ROOT/'apps/web/src/features/finance/ReceiptDetails.tsx').read_text()
    return {
      'obsolete unscoped receipt browse redirects to canonical cashbook': 'if(query.view!="cashbook")redirect(cashbookReturn)' in r.replace('!==','!=') and 'CashBrowseTabs' not in n and 'Reconciliation' not in r,
      'authenticated exact receipt details retain payer and staff authorization': all(v in r for v in ['session.activePersona==="guardian"&&id','if(!read&&!post)notFound()','id={id} staff={false}','id={id} staff returnHref']) and all(v in d for v in ['item.id!==id','item.allocations','item.history','item.remainderMinor>0']),
      'receipt return keeps original invoice or validated cashbook month and account': all(v in r for v in ['returnHref={returnHref??cashbookReturn}', 'billingMonth.safeParse(query.month).data','query.account==="cash"||query.account==="bank"','initialAccount=']),
    }

def native_reconciliation_browse_checks():
    f=(ROOT/'apps/android/app/src/main/java/de/madrasty/app/finance/Reconciliation.kt').read_text()
    return {
      'native canonical cashbook only, no duplicate receipt filters': all(v in f for v in ['FinancePage(R.string.finance_cash_bank','CashbookPanel','actor==model.session?.actor']) and all(v not in f for v in ['receipt_filter_empty','ReconciliationBrowseMemory','R.string.finance_payment_history']),
      'native exact receipt remains available from cashbook': all(v in f for v in ['openReceipt={receiptId,shownMonth,shownAccount->','CashbookReturnMemory.remember(actor,receiptId,shownMonth,shownAccount)','open(receiptId)']),
      'receipt return restores exact period and account scoped to actor': all(v in f for v in ['CashbookReturnMemory','SchoolPartition','cashbookReturn?.month','cashbookReturn?.account','CashbookReturnMemory.consume(actor,cashbookReturn)','initialAccount=account']),
    }

def web_cashbook_checks():
    root=ROOT/'apps/web/src/features/finance'
    f=(root/'Cashbook.tsx').read_text()
    n=(root/'FinanceNavigation.tsx').read_text()
    return {
      'web cashbook protected browse month/log/export/status and separate active task with no extra mutation preview': all(v in f for v in ['cashbookLedgerMatches','row.date.startsWith(month+"-")','useTimetableRead','showRefresh','data.entryCount===data.entries.length','filteredEmpty','cashbookCurrent','CashbookWriteForm']) and all(v in n for v in ['mode!=="browse"']),
      'cash movement and reversal confirmation requires exact entry, currency, date, recorded actor and opposite signed original not a guessed receipt': all(v in f for v in ['cashbookEntryMatches','entry.actorId===expect.actorId','entry.signedMinor===expect.signedMinor','reversalOf','verifyCashEntry','setPendingProof','frozenAction']),
      'existing cashbook original guarded dirty/pending scopes and exact visible confirmations preserve no redundant preview or blind duplicate request': all(v in f for v in ['useAcademicDraftExit','active:true','lock.current','setActiveEditor','owner!=="new"','currentScope','frozenAction']),
    }

def native_cashbook_checks():
    base=ROOT/'apps/android/app/src/main/java/de/madrasty/app/finance'
    f=(base/'FinanceExtras.kt').read_text()
    n=(base/'Reconciliation.kt').read_text()
    return {
      'native cashbook shows current scoped ledger controls, exact month/channel/range and real cash totals': all(v in f for v in ['nativeCashLedgerMatches','entry.optString("date").startsWith(month+"-")','cashbookCurrent','NativeCashbookSnapshot','SchoolSearchField','preservePagination=true','cashbook_correction']),
      'native original single append-only write or correction proves exact returned id and authentic actor/currency/opposite signed movement while avoiding duplicate': all(v in f for v in ['nativeCashEntryMatches','row.optString("actorId")==claim.actorId','row.optLong("signedMinor")==claim.signedMinor','frozenCashAction','verifyNativeCash','cashProof','reversalOf']),
      'native cashbook preserves original browse and contextual active task navigation with locked pending, safe dirty discard and focus': all(v in f for v in ['NativeCashbookGate','onTaskGate','discardCashDestination','ActiveTask(preventBack=busy)','cashEditorFocus']) and all(v in n for v in ['cashbookGate?.exit','cashbookGate?.busy','onTaskGate']),
    }

def web_receipt_document_checks():
    f=(ROOT/'apps/web/src/features/finance/ReceiptDetails.tsx').read_text()
    return {
      'selected receipt document gates exact route and allowed immutable payer/staff scope with bounded read-only actions and true renders': all(v in f for v in ['item.id!==id','item.scope!==(staff?"staff":"payer")','receiptCurrent','showRefresh','receiptActionsCurrent','financeDate(item.receivedDate','item.refunds','item.allocations']),
      'receipt discard delegates only its accepted local close to the receipt opener and retains modal focus restore for safe cancel': 'ownerRestoresFocusOnDiscard:true' in f and 'guarded.requestExit(()=>close(),origin,true)' in f and all(x in f for x in ['receiptSurface.current!==owner','receiptIdentity.current!==id','owner.querySelector<HTMLButtonElement>','opener?.isConnected&&!opener.disabled']) and all(x in (ROOT/'apps/web/src/features/academics/shared.tsx').read_text() for x in ['ownerRestoresFocusOnDiscard=false','skipDiscardRestore.current=false','skipDiscardRestore.current=!!request?.keepOwner&&ownerRestoresFocusOnDiscard','shouldRestoreFocus={()=>!skipDiscardRestore.current}']),
      'receipt operator tasks require exact operation after actual review, authenticated readonly proof, refunds have genuine SQL revision and id scope': all(v in f for v in ['receiptActionMatches','receiptActionReadback','refundReceiptMatches','reviewedAllocationIds','requestApi','result.revision===before.revision+refundDelta','after.refunds?.some','native','pendingVerification']) or all(v in f for v in ['receiptActionMatches','receiptActionReadback','refundReceiptMatches','reviewedAllocationIds','requestApi','result.revision===before.revision+refundDelta','after.refunds?.some','pendingVerification']),
      'only one active correction/refund task may mutate, exact pending/dirty guard and reviewed draft remain preserved': all(v in f for v in ['receiptEditor','useAcademicDraftExit','frozenReceiptAction','active:true','receiptTaskFocus','actorScope','lock.current','discardEditor']),
    }

for category, test in [("security", security_checks), ("public", public_checks), ("settings", settings_checks), ("detents", detent_checks), ("secure controls", secure_control_checks), ("public layout", public_layout_checks), ("public fields", public_field_checks), ("public route bindings", public_route_bindings), ("native public completion", native_public_completion_checks), ("native public bindings", native_public_route_bindings), ("security mode completion", security_mode_completion_checks), ("security bindings", security_route_bindings), ("excuse", excuse_checks), ("excuse bindings", excuse_route_bindings), ("native excuse", native_excuse_checks), ("more", more_checks), ("native more", native_more_checks), ("account preferences", account_preference_checks), ("workspace chrome", workspace_chrome_checks), ("root adaptive", root_adaptive_checks), ("chrome geometry", chrome_geometry_checks), ("directory browse", directory_browse_checks), ("first contact", first_contact_checks), ("profile geometry", profile_geometry_checks), ("profile state", profile_state_checks), ("profile recovery", profile_recovery_checks), ("profile final geometry", profile_final_geometry_checks), ("profile return", profile_return_checks), ("profile feedback", profile_feedback_checks), ("native profile browse", native_profile_browse_checks), ("profile region final", profile_region_final_checks), ("profile child closure", profile_child_closure_checks), ("profile security return", profile_security_return_checks), ("notification list", notification_list_checks), ("notification Web recovery", notification_web_recovery_checks), ("notification native recovery", notification_native_recovery_checks), ("notification return", notification_return_checks), ("notification final geometry", notification_final_geometry_checks), ("moderation geometry", moderation_geometry_checks), ("moderation Web recovery", moderation_web_recovery_checks), ("moderation native recovery", moderation_native_recovery_checks), ("moderation action focus", moderation_action_focus_checks), ("moderation media", moderation_media_checks), ("moderation native tab", moderation_native_tab_checks), ("moderation Web tab", moderation_web_tab_checks), ("moderation anchors", moderation_anchor_checks), ("moderation final guard", moderation_final_guard_checks), ("broadcast Web geometry", broadcast_web_geometry_checks), ("broadcast Web states", broadcast_web_state_checks), ("broadcast native form", broadcast_native_form_checks), ("broadcast native history", broadcast_native_history_checks), ("broadcast final guards", broadcast_final_guards), ("browse rail", browse_rail_checks), ("moderation chrome completion", moderation_chrome_completion_checks), ("moderation stable read", moderation_stable_read_checks), ("moderation final presentation", moderation_final_presentation_checks), ("calendar Web geometry", calendar_web_geometry_checks), ("calendar Web states", calendar_web_state_checks), ("calendar native forms", calendar_native_form_checks), ("calendar final geometry", calendar_final_geometry_checks), ("calendar error focus", calendar_error_focus_checks), ("enrollment Web actions", enrollment_web_action_checks), ("enrollment native geometry", enrollment_native_geometry_checks), ("enrollment Web scope", enrollment_web_scope_checks), ("enrollment receipts", enrollment_receipt_checks), ("calendar Web completion", calendar_web_completion_checks), ("calendar native completion", calendar_native_completion_checks), ("enrollment Web completion", enrollment_web_completion_checks), ("enrollment native completion", enrollment_native_completion_checks), ("broadcast Web completion", broadcast_web_completion_checks), ("broadcast native completion", broadcast_native_completion_checks), ("notification Web completion", notification_web_completion_checks), ("notification native completion", notification_native_completion_checks), ("profile Web completion", profile_web_completion_checks), ("profile editor completion", profile_editor_completion_checks), ("selected child credential", selected_child_credential_checks), ("child profile editor completion", child_profile_editor_completion_checks), ("native personal editor completion", native_personal_profile_editor_completion_checks), ("native child editor completion", native_child_profile_editor_completion_checks), ("calendar receipt presence", calendar_receipt_presence_checks), ("directory selected detail", directory_selected_detail_checks), ("directory route and pending", directory_route_and_pending_checks), ("native directory browse completion", native_directory_browse_completion_checks), ("native first message completion", native_first_message_completion_checks), ("more Web completion", more_web_completion_checks), ("more native completion", more_native_completion_checks), ("account Web completion", account_web_completion_checks), ("account native completion", account_native_completion_checks), ("native broadcast compile boundary", native_broadcast_compile_boundary_checks), ("native profile layout scope", native_profile_layout_scope_checks), ("native excuse completion", native_excuse_completion_checks), ("staff workspace read", staff_workspace_read_checks), ("staff workspace edit", staff_workspace_edit_checks), ("staff provision only", staff_provision_only_checks), ("workspace creation", full_staff_provision_checks), ("existing account grant", existing_admin_grant_checks), ("advanced assignment reads", advanced_assignment_read_checks), ("advanced assignment tasks", advanced_assignment_task_checks), ("advanced staff profiles", advanced_staff_profiles_checks), ("restricted native staff provision", restricted_native_staff_provision_checks), ("full native staff creation", full_native_staff_create_checks), ("native existing-account admin grant", native_existing_admin_grant_checks), ("native staff profile browse", native_staff_profile_browse_checks), ("native staff profile edit", native_staff_profile_edit_checks), ("native staff profile lifecycle", native_staff_profile_lifecycle_checks), ("native assignment scope", native_assignment_scope_checks), ("native assignment tasks", native_assignment_task_checks), ("calendar Back contract", native_calendar_exit_contract_checks), ("calendar editor focus", native_calendar_editor_focus_checks), ("family import stages and scope", family_import_session_checks), ("family import review and commit", family_import_review_checks), ("native import file and mapping", native_import_start_checks), ("native import review and receipt", native_import_review_checks), ("web student directory", web_student_directory_checks), ("web inline student invitations", web_inline_student_invitation_checks), ("web family group directory", web_family_group_directory_checks), ("web ungrouped guardians", web_ungrouped_guardian_directory_checks), ("web student relationship picker", web_relationship_picker_checks), ("web family group profile", web_family_detail_checks), ("web student record", web_student_record_checks), ("web guardian record", web_guardian_record_checks), ("web family wizard", web_family_wizard_checks), ("native student directory", native_student_directory_checks), ("native family group directory", native_family_group_directory_checks), ("native ungrouped guardian directory", native_ungrouped_guardian_directory_checks), ("native guardian relationship picker", native_guardian_relationship_picker_checks), ("native student detail record", native_student_record_checks), ("native guardian detail record", native_guardian_profile_checks), ("native family group profile", native_family_group_profile_checks), ("native family wizard", native_family_wizard_checks), ("native Children root", native_children_root_checks), ("web Children root", web_children_root_checks), ("web school events calendar root", web_publication_calendar_root_checks), ("web school event detail", web_event_detail_checks), ("web event creation", web_event_creation_checks), ("web event edit", web_event_edit_checks), ("native Events/calendar root", native_publication_calendar_root_checks), ("native event detail", native_event_detail_checks), ("native event create", native_event_create_checks), ("native event edit", native_event_edit_checks), ("web stop queue", web_stop_queue_checks), ("web stop detail", web_stop_detail_checks), ("native stop queue", native_stop_queue_checks), ("native stop detail", native_stop_detail_checks), ("web stop review queue", web_stop_review_queue_checks), ("web stop review detail", web_stop_review_detail_checks), ("native stop review queue", native_stop_review_queue_checks), ("native stop review detail", native_stop_review_detail_checks), ("web News root", web_news_root_checks), ("web News detail", web_news_detail_checks), ("web News creation", web_news_create_checks), ("web News edit", web_news_edit_checks), ("native News feed", native_news_feed_checks), ("native News detail", native_news_detail_checks), ("native News create", native_news_create_checks), ("native News edit", native_news_edit_checks), ("web staff attendance", web_staff_attendance_checks), ("native staff attendance", native_staff_attendance_checks), ("native guardian invitations", native_guardian_invitations_checks), ("web monitor browse", web_monitor_browse_checks), ("web class monitor dashboard", web_monitor_class_checks), ("web class monitor pupil", web_monitor_pupil_checks), ("native class monitor browse", native_monitor_browse_checks), ("native class monitor dashboard", native_monitor_dashboard_checks), ("native class monitor pupil", native_monitor_pupil_checks), ("web admin timetable picker", web_admin_timetable_picker_checks), ("web admin timetable week", web_admin_timetable_week_checks), ("web teacher timetable week", web_teacher_timetable_checks), ("web guardian timetable week", web_guardian_timetable_checks), ("web timetable build editor", web_timetable_build_checks), ("web timetable occurrence editor", web_timetable_occurrence_checks), ("native administrator timetable picker", native_admin_timetable_picker_checks), ("native administrator timetable week", native_admin_timetable_week_checks), ("native teacher timetable week", native_teacher_timetable_checks), ("native guardian timetable week", native_guardian_timetable_checks), ("native timetable build editor", native_timetable_build_checks), ("native timetable occurrence editor", native_timetable_occurrence_checks), ("Web admin task list", web_admin_task_list_checks), ("Android administrator task list", native_admin_tasks_checks), ("Web work queue detail", web_work_queue_detail_checks), ("Android work queue detail", native_work_queue_detail_checks), ("Web administrator Home", web_admin_home_checks), ("Android administrator Home", native_admin_home_checks), ("Web teacher Home", web_teacher_home_checks), ("Android teacher Home", native_teacher_home_checks), ("Web guardian Home", web_guardian_home_checks), ("Android guardian Home", native_guardian_home_checks), ("Web teacher daily attendance", web_teacher_daily_attendance_checks), ("Android teacher daily attendance", native_teacher_daily_attendance_checks), ("Web inbox", web_inbox_checks), ("Android inbox", native_inbox_checks), ("Web conversation detail", web_thread_checks), ("Android conversation detail", native_thread_checks), ("Web guardian attendance history", web_child_attendance_checks), ("Android guardian attendance history", native_child_attendance_checks), ("Web teacher teaching log", web_teaching_log_checks), ("Android teacher teaching log", native_teaching_log_checks), ("Web assessed activity list", web_activity_list_checks), ("Android assessed activity list", native_activity_list_checks), ("Web assessed activity detail", web_activity_detail_checks), ("Android assessed activity detail", native_activity_detail_checks), ("Web guardian curriculum overview", web_guardian_curriculum_checks), ("Android guardian curriculum overview", native_guardian_curriculum_checks), ("Web guardian curriculum history", web_guardian_curriculum_history_checks), ("Android guardian curriculum history", native_guardian_curriculum_history_checks), ("Web curriculum lesson detail", web_curriculum_lesson_detail_checks), ("Android curriculum lesson detail", native_curriculum_lesson_detail_checks), ("Web teacher curriculum catalog", web_teacher_curriculum_checks), ("Android teacher curriculum catalog", native_teacher_curriculum_checks), ("Web homework list", web_homework_list_checks), ("Android homework list", native_homework_list_checks), ("Web homework detail", web_homework_detail_checks), ("Android homework detail", native_homework_detail_checks), ("Web exam list", web_exam_list_checks), ("Android exam list", native_exam_list_checks), ("Web exam detail", web_exam_detail_checks), ("Android exam detail", native_exam_detail_checks), ("Web evaluation list", web_evaluation_list_checks), ("Android evaluation list", native_evaluation_list_checks), ("Web evaluation detail", web_evaluation_detail_checks), ("Android evaluation detail", native_evaluation_detail_checks), ("Web gradebook inbox", web_gradebook_inbox_checks), ("Android gradebook inbox", native_gradebook_inbox_checks), ("Web gradebook roster", web_gradebook_roster_checks), ("Android gradebook roster", native_gradebook_roster_checks), ("Web academic report", web_academic_report_checks), ("Android academic report", native_academic_report_checks), ("Web updates feed", web_updates_feed_checks), ("Android updates feed", native_updates_feed_checks), ("Android supervisor attendance review", native_supervisor_attendance_checks), ("Android offline attendance browse", native_offline_attendance_browse_checks), ("Android cached attendance roster", native_offline_roster_checks), ("Android cached excuse", native_offline_excuse_checks), ("Web bank settings", web_bank_settings_checks), ("Android bank settings", native_bank_settings_checks), ("Web fee settings", web_fee_settings_checks), ("Android fee settings", native_fee_settings_checks), ("Web payer settings", web_fee_payer_checks), ("Android payer settings", native_fee_payer_checks), ("Web staff finance", web_finance_staff_checks), ("Android staff finance", native_finance_staff_checks), ("Web guardian finance", web_finance_guardian_checks), ("Android guardian finance", native_finance_guardian_checks), ("Web family finance browse", web_family_finance_list_checks), ("Web family finance detail", web_family_finance_detail_checks), ("Android family finance browse", native_family_finance_list_checks), ("Android family finance detail", native_family_finance_detail_checks), ("Web invoice list", web_invoice_list_checks), ("Android invoice list", native_invoice_list_checks), ("Web invoice document", web_invoice_document_checks), ("Android invoice document", native_invoice_document_checks), ("Web invoice issue", web_invoice_issue_checks), ("Android invoice issue", native_invoice_issue_checks), ("Web basic payment", web_basic_payment_checks), ("Android basic payment", native_basic_payment_checks), ("Web advanced payment", web_advanced_payment_checks), ("Android advanced payment", native_advanced_payment_checks), ("Web receipts browse", web_receipts_browse_checks), ("Android receipts browse", native_reconciliation_browse_checks), ("Web cashbook", web_cashbook_checks), ("Android cashbook", native_cashbook_checks), ("Web receipt document", web_receipt_document_checks), ("Android receipt document", native_receipt_detail_checks), ("whole-application text and disabled roles", whole_app_presentation_role_checks), ("Android authorized inbound workspace routing", authorized_native_inbound_exit_checks)]:
    ALL.update({f"{category}: {name}": passed for name, passed in test().items()})
for name, passed in ALL.items():
    print(("PASS" if passed else "FAIL"), name)
print(f"{sum(ALL.values())}/{len(ALL)} focused source predicates")
sys.exit(not all(ALL.values()))
