package de.madrasty.app.identity

import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.SchoolInputColors
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.heightIn
import androidx.compose.ui.Alignment
import androidx.compose.ui.text.style.TextDirection
import android.app.Application
import android.net.Uri
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import de.madrasty.app.attendance.AttendanceDraftStore
import de.madrasty.app.attendance.OfflineAttendanceScreen
import de.madrasty.app.R
import de.madrasty.app.ui.InterfaceSettingsAction
import de.madrasty.app.ui.InterfaceLanguageWorkspace
import de.madrasty.app.navigation.PendingSchoolResource
import de.madrasty.app.navigation.SchoolResourceLink
import de.madrasty.app.ui.Persona
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.launch
import org.json.JSONObject
import org.json.JSONArray
import de.madrasty.app.api.decodeData
import de.madrasty.app.comms.detachAndroidPush

private data class RoleNavigationContext(val tab: de.madrasty.app.ui.SchoolTab,val attendanceClass:String?,val attendanceDate:String?,val workDate:String,val child:String?)
class IdentityViewModel(application: Application) : AndroidViewModel(application) {
    private val attendanceDrafts = AttendanceDraftStore(application)
    private val repository = AuthRepository(application,attendanceDrafts)
    var session by mutableStateOf<SchoolSession?>(null)
        private set
    var passwordChanged by mutableStateOf(false)
        private set
    fun continueToSignIn() { passwordChanged = false }

    var pending by mutableStateOf(true)
        private set
    var failure by mutableStateOf<Int?>(null)
        private set
    private var initialized = false
    private var reconnecting = false
    var attendanceNetworkRevision by mutableStateOf(0)
        private set
    var attendanceResume by mutableStateOf<String?>(null)
        private set
    var pendingPushNotice by mutableStateOf<String?>(null)
        private set
    fun routePushNotice(id:String?) {
        pendingPushNotice=id?.takeIf{it.matches(Regex("[0-9a-fA-F-]{36}"))}
    }
    internal var pendingSchoolResource by mutableStateOf<PendingSchoolResource?>(null)
        private set

    internal fun routeSchoolResource(link: SchoolResourceLink?) {
        pendingSchoolResource = link?.let { PendingSchoolResource(it,session?.actor?.accountId) }
    }

    var preference by mutableStateOf<Pair<String, AccountPreference>?>(null)
        private set

    fun applyPreferences(account: String, updated: AccountPreference) {
        if (session?.actor?.accountId != account) return
        val current = preference?.takeIf { it.first == account }?.second
        if (current == null || updated.revision >= current.revision) preference = account to updated
    }

    private val connectivity = application.getSystemService(ConnectivityManager::class.java)
    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            viewModelScope.launch {
                try {
                    repository.retrySignOut()
                    if (failure == R.string.sign_out_pending) failure = null
                    attendanceNetworkRevision++
                    reconnectAttendance()
                } catch (error: CancellationException) {
                    throw error
                } catch (_: Exception) {
                    // Keep the pending operation for the next available network.
                }
            }
        }
    }

    init {
        connectivity?.registerDefaultNetworkCallback(networkCallback)
    }

    override fun onCleared() {
        connectivity?.unregisterNetworkCallback(networkCallback)
        super.onCleared()
    }


    fun open(callback: Uri?) {
        if (callback == null && initialized) return
        initialized = true
        run(if (callback == null) R.string.auth_unavailable else R.string.sign_in_failed) {
            session = if (callback == null) repository.restore() else repository.completeLink(callback)
        }
    }

    suspend fun acceptInvite(existing: Boolean, body: JSONObject, idempotencyKey: String) =
        repository.acceptInvite(existing, body, idempotencyKey)

    fun signIn(email: String, password: String) = run(R.string.sign_in_failed) {
        session = repository.signIn(email, password)
        passwordChanged=false
    }

    var switchingPersona by mutableStateOf<Persona?>(null)
        private set

    fun dismissRoleSwitchFailure() {
        if (failure == R.string.nav_role_switch_failed) failure = null
    }

    private val roleNavigation = mutableMapOf<de.madrasty.app.ui.SchoolPartition, RoleNavigationContext>()
    internal fun switchWorkspace(persona: Persona, navigation: SchoolNavigation) {
        val actor = session?.actor ?: return
        if (pending) return
        roleNavigation.keys.removeAll { it.accountId != actor.accountId || it.sessionId != actor.sessionId }
        roleNavigation[actor] = RoleNavigationContext(navigation.tab, navigation.attendanceClass, navigation.attendanceDate, navigation.workDate, navigation.child)
        switchingPersona = persona
        switch(persona)
    }

    internal fun restoredNavigation(): SchoolNavigation = SchoolNavigation().apply {
        val saved = roleNavigation[session?.actor] ?: return@apply
        tab = saved.tab
        attendanceClass = saved.attendanceClass
        attendanceDate = saved.attendanceDate
        workDate = saved.workDate
        child = saved.child
    }

    private var refreshingSession = false
    fun refreshSessionOnResume() {
        val previous = session ?: return
        if (previous.offlineOnly) {
            reconnectAttendance()
            return
        }
        if (refreshingSession || pending) return
        refreshingSession = true
        viewModelScope.launch {
            try {
                val confirmed = try {
                    repository.refreshSchoolSession()
                } catch (error: HttpFailure) {
                    // The provider can reject an expired refresh grant with a
                    // bare 400 after the school session is no longer authorized.
                    // Reuse the repository's existing sign-in restore policy;
                    // a network failure must not be interpreted as sign-out.
                    if (error.status != 400 || error.code != null) throw error
                    if (session?.actor != previous.actor || pending) return@launch
                    repository.restore(allowOffline = false)
                }
                if (session?.actor == previous.actor && !pending) {
                    if (confirmed?.actor != previous.actor) detachAndroidPush(getApplication<Application>())
                    session = confirmed
                }
            } catch (error: CancellationException) {
                throw error
            } catch (_: Exception) {
                // Keep the current session on a network or server failure.
            } finally {
                refreshingSession = false
            }
        }
    }

    fun switch(persona: Persona) = run(if (switchingPersona == null) R.string.auth_unavailable else R.string.nav_role_switch_failed) {
        try {
            val next = repository.switchPersona(persona)
            clearSecurity()
            detachAndroidPush(getApplication<Application>())
            session = next
        } finally {
            switchingPersona = null
        }
    }

    var sentEmail by mutableStateOf(false)
        private set

    suspend fun schoolRequest(path: String, body: JSONObject? = null, method: String = "GET", idempotencyKey: String? = null): String {
        val expected=session?.actor
        val result=repository.request(path,body,idempotencyKey,method)
        val refreshed=repository.snapshot()
        if(refreshed!=null && refreshed.actor==expected && session?.actor==expected && session?.expiresAt!=refreshed.expiresAt)session=refreshed
        return result
    }

    internal suspend fun currentAndroidRelease()=repository.currentAndroidRelease()

    suspend fun schoolStorageOrigin():String=repository.schoolStorageOrigin()

    suspend fun schoolPrivateMedia(path:String,mime:String,limit:Int):ByteArray {
        val expected=session?.actor?:throw HttpFailure(401,"unauthenticated")
        val result=repository.privateMedia(path,mime,limit)
        val refreshed=repository.snapshot()
        if(refreshed?.actor!=expected||session?.actor!=expected)throw HttpFailure(403,"forbidden")
        if(session?.expiresAt!=refreshed.expiresAt)session=refreshed
        return result
    }

    suspend fun schoolFinancePdf(path:String):ByteArray {
        val expected=session?.actor?:throw HttpFailure(401,"unauthenticated")
        val result=repository.financePdf(path)
        val refreshed=repository.snapshot()
        if(refreshed?.actor!=expected||session?.actor!=expected)throw HttpFailure(403,"forbidden")
        if(session?.expiresAt!=refreshed.expiresAt)session=refreshed
        return result
    }

    suspend fun readAttendanceDraft(slot:String):JSONObject?{
        val actor=session?.actor?:return null
        return withContext(Dispatchers.IO){runCatching{attendanceDrafts.read(actor,slot)}.getOrNull()}
    }
    suspend fun listAttendanceDrafts():List<Pair<String,JSONObject>>{
        val actor=session?.actor?:return emptyList()
        return withContext(Dispatchers.IO){runCatching{attendanceDrafts.list(actor)}.getOrDefault(emptyList())}
    }
    suspend fun saveAttendanceDraft(slot:String,value:JSONObject):Boolean{
        val actor=session?.actor?:return false
        return withContext(Dispatchers.IO){runCatching{attendanceDrafts.write(actor,slot,value)}.getOrDefault(false)}
    }
    suspend fun purgeAttendanceDrafts(prefix:String){
        val actor=session?.actor?:return
        withContext(Dispatchers.IO){runCatching{attendanceDrafts.purge(actor,prefix)}}
    }

    fun hasValidatedNetwork():Boolean {
        val active=connectivity?.activeNetwork?:return false
        return connectivity.getNetworkCapabilities(active)?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)==true
    }

    fun pickAttendanceResume(slot:String?) { attendanceResume=slot }
    fun reconnectAttendance() {
        val previous=session?.takeIf{it.offlineOnly}?:return
        if(reconnecting)return
        reconnecting=true
        viewModelScope.launch{
            try{
                val confirmed=repository.restore(allowOffline=false)
                if(session==previous)session=confirmed
            }catch(error:CancellationException){throw error}
            catch(_:Exception){ /* Keep the confirmed local scope until it expires. */ }
            finally{reconnecting=false}
        }
    }
    fun endExpiredAttendance() {
        if(session?.offlineOnly!=true)return
        session=null
        attendanceResume=null
        viewModelScope.launch(Dispatchers.IO){runCatching{attendanceDrafts.clear()}}
    }

    fun attendanceNoticeStream(path: String, after: String?) = repository.attendanceNoticeStream(path,after)

    internal suspend fun workspaceAccess(): SchoolCapabilityAccess =
        decodeSchoolCapabilityAccess(schoolRequest("/auth/capabilities"))

    suspend fun capabilities(): Set<String> = workspaceAccess().keys
    fun requestEmailChange(email: String, password: String, locale:String = "ar") = run(R.string.auth_unavailable) {
        repository.requestEmailChange(email, password, locale)
        sentEmail = true
    }

    fun changePassword(current:String, next:String) = run(R.string.password_change_failed) {
        repository.changePassword(current,next)
        passwordChanged=true
        clearSecurity()
        session=null
        attendanceResume=null
        pendingPushNotice=null
        preference=null
        detachAndroidPush(getApplication<Application>())
    }

    private fun clearSecurity() {
        sentEmail = false
    }
    fun signOut(all: Boolean) {
        clearSecurity()
        session = null
        roleNavigation.clear()
        attendanceResume = null
        pendingPushNotice = null
        preference = null
        detachAndroidPush(getApplication<Application>())
        run(R.string.sign_out_pending) { repository.signOut(all) }
    }

    private fun run(fallback: Int, action: suspend () -> Unit) {
        pending = true
        failure = null
        viewModelScope.launch {
            try {
                action()
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                failure = when {
                    error is HttpFailure && fallback == R.string.password_change_failed && "currentPassword" in error.fields ->
                        R.string.password_current_incorrect
                    error is HttpFailure && fallback == R.string.password_change_failed && "newPassword" in error.fields ->
                        R.string.password_new_rejected
                    error is HttpFailure && error.status >= 500 && fallback == R.string.sign_in_failed ->
                        R.string.auth_unavailable
                    else -> fallback
                }
            } finally {
                pending = false
            }
        }
    }
}

@Composable
fun IdentityScreen(model: IdentityViewModel, callback: Uri?, presentationReady: Boolean = true, consumed: () -> Unit) {
    val invite = callback?.takeIf(::isSchoolInvitation)
    LaunchedEffect(callback) {
        if (invite != null) return@LaunchedEffect
        model.open(callback)
        if (callback != null) consumed()
    }
    if (invite != null) {
        InterfaceLanguageWorkspace { InvitationLanding(model, invite, consumed) }
        return
    }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { model.refreshSessionOnResume() }
    val session = model.session
    val navigation = remember(session?.actor) { model.restoredNavigation() }
    val pendingNotice=model.pendingPushNotice
    LaunchedEffect(session?.actor,session?.offlineOnly,pendingNotice){
        if(pendingNotice!=null&&session!=null&&!session.offlineOnly){
            navigation.open(WorkspacePage.Notifications(pendingNotice))
            model.routePushNotice(null)
        }
    }
    if (session == null && model.passwordChanged) {
        Box(Modifier.fillMaxSize().safeDrawingPadding().imePadding().padding(horizontal=16.dp), contentAlignment=Alignment.TopCenter) {
            Column(
                Modifier.widthIn(max=420.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(vertical=16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(stringResource(R.string.password_changed), Modifier.semantics { heading(); liveRegion = LiveRegionMode.Polite },
                    style = MaterialTheme.typography.headlineMedium)
                SchoolButton(
                    label=stringResource(R.string.password_continue_signin),
                    onClick=model::continueToSignIn,
                    modifier=Modifier.fillMaxWidth(),
                    variant=SchoolButtonVariant.Primary,
                )
            }
        }
    } else if (session == null) {
        SignInScreen(model)
    } else if (session.offlineOnly) {
        InterfaceLanguageWorkspace { OfflineAttendanceScreen(model,session) }
    } else if(!presentationReady) {
        // Keep this presentation-only boundary after the original restore,
        // callback and offline branches; never mount an opposite-theme shell.
        de.madrasty.app.ui.AsyncSurface<Unit>(de.madrasty.app.ui.AsyncState.InitialLoading()) {}
    } else {
        SchoolWorkspace(model,session,navigation)
    }
}

@Composable
private fun SignInScreen(model: IdentityViewModel) {
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    Box(Modifier.fillMaxSize().safeDrawingPadding().imePadding().padding(horizontal=16.dp),contentAlignment=Alignment.TopCenter) {
    Column(
        Modifier.widthIn(max=420.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(vertical=16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        InterfaceSettingsAction()
        Image(painterResource(R.drawable.school_seal), null, Modifier.size(56.dp))
        Text(stringResource(R.string.app_name), style = MaterialTheme.typography.titleLarge)
        Text(stringResource(R.string.sign_in), Modifier.semantics { heading() }, style = MaterialTheme.typography.headlineMedium)
        Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(16.dp)) {
            OutlinedTextField(email, { email = it }, label = { Text(stringResource(R.string.email)) }, shape=SchoolInputShape(),colors=SchoolInputColors(),
                modifier = Modifier.fillMaxWidth().heightIn(min=56.dp), singleLine = true, enabled = !model.pending,
                textStyle=MaterialTheme.typography.bodyLarge.copy(textDirection=TextDirection.Ltr),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email,imeAction=ImeAction.Next))
            PasswordField(password,{password=it},R.string.password,!model.pending,imeAction=ImeAction.Done)
        }
        model.failure?.let { Text(stringResource(it), Modifier.semantics { liveRegion = LiveRegionMode.Polite },color=MaterialTheme.colorScheme.error,style=MaterialTheme.typography.bodyMedium) }
        SchoolButton(
            label=stringResource(R.string.sign_in),
            onClick = { model.signIn(email, password); password = "" },
            enabled = email.isNotBlank() && password.isNotEmpty(),
            modifier = Modifier.fillMaxWidth(),
            variant=SchoolButtonVariant.Primary,busy=model.pending,reserveBusy=true,busyLabel=stringResource(R.string.loading),
        )
        RecoveryLink()
        Text(stringResource(R.string.sign_in_invitation_guidance),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
    }
    }
}
