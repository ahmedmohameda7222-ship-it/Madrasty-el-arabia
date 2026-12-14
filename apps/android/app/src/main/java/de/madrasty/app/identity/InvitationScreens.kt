package de.madrasty.app.identity

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.heightIn
import androidx.compose.ui.text.style.TextDirection
import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.SchoolInputColors
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import androidx.compose.foundation.layout.size
import androidx.compose.ui.Alignment
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import de.madrasty.app.BuildConfig
import de.madrasty.app.R
import de.madrasty.app.api.WirePage
import de.madrasty.app.api.decodeData
import de.madrasty.app.school.Field
import de.madrasty.app.school.Submit
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.isolate
import kotlinx.coroutines.CancellationException
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

internal fun isSchoolInvitation(uri: Uri): Boolean {
    val origin = Uri.parse(BuildConfig.API_ORIGIN)
    return uri.scheme == "https" && uri.authority == origin.authority && uri.path in listOf("/ar/invite", "/de/invite")
}

@Composable
fun InvitationLanding(model: IdentityViewModel, uri: Uri, close: () -> Unit) {
    val fields = remember(uri) { Uri.parse("https://local.invalid/?${uri.encodedFragment.orEmpty()}") }
    val token = fields.getQueryParameter("token")?.takeIf { it.matches(Regex("[A-Za-z0-9_-]{43}")) }
    val proof = fields.getQueryParameter("proof")?.takeIf { it.matches(Regex("[A-Za-z0-9_-]{16,256}")) }
    var open by remember(uri) { mutableStateOf(false) }
    var existing by remember(uri) { mutableStateOf(proof == null) }
    var completed by remember(uri) { mutableStateOf(false) }
    var email by remember(uri) { mutableStateOf("") }
    var password by remember(uri) { mutableStateOf("") }
    var repeat by remember(uri) { mutableStateOf("") }
    val key = remember(uri) { UUID.randomUUID().toString() }
    var submittedExisting by remember(uri) { mutableStateOf(existing) }
    var fieldError by remember(uri) { mutableStateOf<String?>(null) }
    var errorSequence by remember(uri) { mutableStateOf(0) }
    val emailFocus=remember(uri){FocusRequester()}
    val passwordFocus=remember(uri,existing){FocusRequester()}
    LaunchedEffect(errorSequence){
        if(open&&!completed){
            if(fieldError=="email"&&existing)emailFocus.requestFocus()
            else if(fieldError=="password")passwordFocus.requestFocus()
        }
    }
    BackHandler(onBack = close)

    Box(Modifier.fillMaxSize().safeDrawingPadding().imePadding().padding(horizontal=16.dp),contentAlignment=Alignment.TopCenter){
    Column(Modifier.widthIn(max=420.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(vertical=16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Image(painterResource(R.drawable.school_seal),null,Modifier.size(56.dp))
        Text(stringResource(R.string.invite_landing), Modifier.semantics { heading() }, style = MaterialTheme.typography.headlineMedium)
        when {
            completed -> Text(stringResource(if (existing) R.string.invite_success else R.string.password_created),Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium)
            token == null -> Text(stringResource(R.string.invite_invalid),Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.error)
            !open -> SchoolButton(stringResource(R.string.invite_continue),onClick={open=true},modifier=Modifier.fillMaxWidth(),variant=SchoolButtonVariant.Primary)
            else -> {
                Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(16.dp)) {
                    if (existing) OutlinedTextField(email,{email=it},modifier=Modifier.focusRequester(emailFocus).fillMaxWidth().heightIn(min=56.dp),
                        label={Text(stringResource(R.string.email))},shape=SchoolInputShape(),colors=SchoolInputColors(),singleLine=true,
                        isError=fieldError=="email",supportingText=if(fieldError=="email") {{
                            Text(stringResource(R.string.sign_in_failed),Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.error)
                        }} else null,
                        textStyle=MaterialTheme.typography.bodyLarge.copy(textDirection=TextDirection.Ltr),
                        keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Email,imeAction=ImeAction.Next))
                    if (existing) PasswordInput(R.string.password, password,modifier=Modifier.focusRequester(passwordFocus),
                        error=if(fieldError=="password")R.string.sign_in_failed else null,imeAction=ImeAction.Done) { password = it }
                    else {
                        Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(4.dp)) {
                            PasswordInput(R.string.invite_new_password, password,modifier=Modifier.focusRequester(passwordFocus),
                                error=if(fieldError=="password")R.string.password_requirements else null,imeAction=ImeAction.Next) { password = it }
                            if(fieldError!="password")Text(stringResource(R.string.password_requirements),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        PasswordInput(R.string.invite_repeat_password, repeat,imeAction=ImeAction.Done) { repeat = it }
                    }
                }
                Submit(if (existing) email.isNotBlank() && password.isNotBlank() else meetsNewPasswordRequirements(password) && password == repeat,
                    if (existing) R.string.invite_confirm else R.string.invite_activate,modifier=Modifier.fillMaxWidth(),
                    onHttpFailure={error->
                        // Attribute only the server's actual validation field in the still-active submitted mode.
                        if(error.code=="validation"&&submittedExisting==existing){
                            fieldError=when{
                                existing&&"email" in error.fields->"email"
                                "password" in error.fields->"password"
                                else->null
                            }
                            if(fieldError!=null)errorSequence++
                            fieldError!=null
                        }else false
                    }) {
                    submittedExisting=existing;fieldError=null
                    val body = JSONObject().put("token", token).put("password", password)
                    if (existing) body.put("email", email.trim()) else body.put("proof", proof)
                    model.acceptInvite(existing, body, key)
                    password = ""; repeat = ""; completed = true
                }
                if (!existing) TextButton(onClick = { existing = true; repeat = ""; password = ""; fieldError=null },modifier=Modifier.sizeIn(minWidth=48.dp,minHeight=48.dp),
                    contentPadding=PaddingValues(horizontal=16.dp,vertical=8.dp)) {
                    Text(stringResource(R.string.invite_have_account))
                }
            }
        }
        if (completed) SchoolButton(stringResource(R.string.password_continue_signin),onClick=close,modifier=Modifier.fillMaxWidth(),variant=SchoolButtonVariant.Primary)
        else TextButton(onClick = close,modifier=Modifier.sizeIn(minWidth=48.dp,minHeight=48.dp),
            contentPadding=PaddingValues(horizontal=16.dp,vertical=8.dp)) { Text(stringResource(R.string.close)) }
    }
    }
}

@Composable
private fun PasswordInput(label: Int, value: String, modifier:Modifier=Modifier,error:Int?=null,
    imeAction:ImeAction=ImeAction.Default,change: (String) -> Unit) {
    PasswordField(value,change,label,modifier=modifier,error=error,imeAction=imeAction)
}

private val validity = mapOf("pending" to R.string.invite_pending, "expired" to R.string.invite_expired,
    "replaced" to R.string.invite_replaced, "revoked" to R.string.invite_revoked, "activated" to R.string.invite_activated)
private val delivery = mapOf("ready" to R.string.invite_ready, "queued" to R.string.invite_queued,
    "sent" to R.string.invite_sent, "bounced" to R.string.invite_bounced)
private typealias InvitationRows = AsyncState<WirePage<List<JSONObject>>>

@Composable
fun GuardianInvitationsScreen(model: IdentityViewModel, batch: String? = null, invitationId: String? = null, close: () -> Unit) {
    val requests = remember { mutableMapOf<String, Pair<String, String>>() }
    var generation by remember { mutableStateOf(0) }
    var rows by remember { mutableStateOf<InvitationRows>(AsyncState.InitialLoading()) }
    var filter by remember { mutableStateOf("") }
    var change by remember { mutableStateOf<JSONObject?>(null) }
    var currentPage by remember { mutableStateOf<WirePage<List<JSONObject>>?>(null) }
    val query = "/invitations?limit=25" + (invitationId?.let { "&id=$it" } ?: "") + (batch?.let { "&batchId=$it" } ?: "") + (filter.takeIf { it.isNotEmpty() }?.let { "&status=$it" } ?: "")

    LaunchedEffect(generation, query) {
        rows = AsyncState.InitialLoading()
        rows = try {
            val page = model.page(query)
            currentPage = page
            AsyncState.Ready(page)
        } catch (error: CancellationException) { throw error }
        catch (error: HttpFailure) {
            if (error.status in listOf(401,403,404)) AsyncState.Forbidden(close)
            else AsyncState.Error(retry = { generation++ })
        } catch (_: Exception) { AsyncState.Error(retry = { generation++ }) }
    }
    BackHandler(onBack = close)

    Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)) {
        TextButton(onClick = close) { Text(stringResource(R.string.back)) }
        Text(stringResource(R.string.invite_title), Modifier.semantics { heading() }, style = MaterialTheme.typography.headlineMedium)
        if (batch != null) BatchInvitations(model, batch, requests) { generation++ }
        HorizontalDivider()
        (mapOf("" to R.string.invite_any) + validity).forEach { (id, title) ->
            FilterChip(filter == id, onClick = { filter = id; change = null }, label = { Text(stringResource(title)) })
        }
        AsyncSurface(rows) { own ->
            if (own.data.isEmpty()) Text(stringResource(R.string.empty))
            own.data.forEach { invitation ->
                val state = invitation.getString("validity")
                val accepted = delivery[invitation.getString("delivery")] ?: R.string.invite_ready
                Text("\u2066${invitation.getString("email")}\u2069")
                Text("${stringResource(validity[state] ?: R.string.invite_revoked)} · ${stringResource(accepted)}")
                if (state == "pending" || state == "expired") TextButton(onClick = { change = invitation }) {
                    Text(stringResource(R.string.invite_reissue))
                }
            }
            own.nextCursor?.let { cursor -> Submit(true, R.string.staff_more) {
                val part = model.page("$query&cursor=$cursor")
                val result = part.copy(data = currentPage?.data.orEmpty() + part.data)
                currentPage = result
                rows = AsyncState.Ready(result)
            } }
        }
        change?.let { item -> key(item.getString("id")) {
            var corrected by remember { mutableStateOf("") }
            Text(stringResource(R.string.invite_reissue), style = MaterialTheme.typography.titleLarge)
            Text("\u2066${item.getString("email")}\u2069")
            Field(R.string.invite_correct, corrected) { corrected = it }
            Submit(true, R.string.invite_confirm) {
                val input = JSONObject().put("revision", item.getInt("revision"))
                if (corrected.isNotBlank()) input.put("correctedEmail", corrected.trim())
                model.schoolCommand(requests, "/invitations/${item.getString("id")}/reissue", "POST", input)
                change = null; generation++
            }
            TextButton(onClick = { change = null }) { Text(stringResource(R.string.cancel)) }
        } }
    }
}

@Composable
private fun BatchInvitations(model: IdentityViewModel, batch: String,
    requests: MutableMap<String, Pair<String, String>>, issued: () -> Unit,
) {
    var rows by remember { mutableStateOf<InvitationRows>(AsyncState.InitialLoading()) }
    var attempt by remember { mutableStateOf(0) }
    var picked by remember { mutableStateOf(emptySet<String>()) }
    var receipt by remember { mutableStateOf<JSONObject?>(null) }
    val url = "/invitations/batches/$batch?limit=50"
    LaunchedEffect(batch, attempt) {
        rows = try { AsyncState.Ready(model.page(url)) }
        catch (error: CancellationException) { throw error }
        catch (_: Exception) { AsyncState.Error(retry = { attempt++ }) }
    }
    Text(stringResource(R.string.invite_batch), style = MaterialTheme.typography.titleLarge)
    AsyncSurface(rows) { page ->
        if (page.data.isEmpty()) Text(stringResource(R.string.empty))
        page.data.forEach { person ->
            val id = person.getString("id")
            FilterChip(id in picked, {
                picked = if (id in picked) picked - id else picked + id
            }, label = { Text("${isolate(person.getString("name"))} · \u2066${person.getString("email")}\u2069 · ${person.getString("locale")}") })
        }
        page.nextCursor?.let { next -> Submit(true, R.string.staff_more) {
            val fetched = model.page("$url&cursor=$next")
            rows = AsyncState.Ready(fetched.copy(data = page.data + fetched.data))
        } }
        Submit(picked.size in 1..100, R.string.invite_queue) {
            receipt = model.schoolCommand(requests, "/invitations/batches", "POST",
                JSONObject().put("committedBatchId", batch).put("recipientIds", JSONArray(picked.toList())))
            picked = emptySet()
            issued()
        }
        receipt?.let {
            Text(stringResource(R.string.invite_count, it.getInt("issued"), it.getInt("alreadyPending")))
        }
    }
}

private suspend fun IdentityViewModel.page(url: String): WirePage<List<JSONObject>> =
    decodeData(schoolRequest(url)) { payload ->
        val array = payload as JSONArray
        List(array.length(), array::getJSONObject)
    }
