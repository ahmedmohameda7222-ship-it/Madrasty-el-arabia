package de.madrasty.app.identity

import androidx.compose.foundation.Image
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.FlowRow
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
import android.util.Patterns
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
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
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
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import de.madrasty.app.BuildConfig
import de.madrasty.app.R
import de.madrasty.app.api.WirePage
import de.madrasty.app.api.decodeData
import de.madrasty.app.school.Submit
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.PolishDetailHeader
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.SkeletonShape
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.isolate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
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
    val proof = fields.getQueryParameter("proof")?.takeIf { it.matches(Regex("[A-Za-z0-9_-]{16,256}")) }
    val exact=fields.getQueryParameters("token").size==1&&fields.getQueryParameters("proof").size<=1&&(!fields.queryParameterNames.contains("proof")||proof!=null)&&fields.queryParameterNames.all{it=="token"||it=="proof"}
    val token = fields.getQueryParameter("token")?.takeIf { exact&&it.matches(Regex("[A-Za-z0-9_-]{43}")) }
    var existing by remember(uri) { mutableStateOf(proof == null) }
    var completed by remember(uri) { mutableStateOf(false) }
    var email by remember(uri) { mutableStateOf("") }
    var password by remember(uri) { mutableStateOf("") }
    var repeat by remember(uri) { mutableStateOf("") }
    val key = remember(uri) { UUID.randomUUID().toString() }
    var submittedExisting by remember(uri) { mutableStateOf(existing) }
    var fieldError by remember(uri) { mutableStateOf<String?>(null) }
    var claimUnavailable by remember(uri) { mutableStateOf(false) }
    var claimPending by remember(uri) { mutableStateOf(false) }
    var errorSequence by remember(uri) { mutableStateOf(0) }
    val emailFocus=remember(uri){FocusRequester()}
    val passwordFocus=remember(uri,existing){FocusRequester()}
    LaunchedEffect(errorSequence){
        if(token!=null&&!completed){
            if(fieldError=="email"&&existing)emailFocus.requestFocus()
            else if(fieldError=="password")passwordFocus.requestFocus()
        }
    }
    BackHandler(onBack = {if(!claimPending)close()})

    Box(Modifier.fillMaxSize().safeDrawingPadding().imePadding().padding(horizontal=16.dp),contentAlignment=Alignment.TopCenter){
    Column(Modifier.widthIn(max=420.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(vertical=16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Image(painterResource(R.drawable.school_seal),null,Modifier.size(56.dp))
        Text(stringResource(R.string.invite_landing), Modifier.semantics { heading() }, style = MaterialTheme.typography.headlineMedium)
        when {
            completed -> Text(stringResource(if (existing) R.string.invite_success else R.string.invite_email_confirmed),Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.primary)
            token == null -> Text(stringResource(R.string.invite_invalid),Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.error)
            else -> {
                Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(16.dp)) {
                    if (existing) OutlinedTextField(email,{email=it},modifier=Modifier.focusRequester(emailFocus).fillMaxWidth().heightIn(min=56.dp),
                        label={Text(stringResource(R.string.email))},shape=SchoolInputShape(),colors=SchoolInputColors(),singleLine=true,enabled=!claimPending,
                        isError=fieldError=="email",supportingText=if(fieldError=="email") {{
                            Text(stringResource(R.string.sign_in_failed),Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.error)
                        }} else null,
                        textStyle=MaterialTheme.typography.bodyLarge.copy(textDirection=TextDirection.Ltr),
                        keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Email,imeAction=ImeAction.Next))
                    if (existing) PasswordInput(R.string.password, password,modifier=Modifier.focusRequester(passwordFocus),
                        error=if(fieldError=="password")R.string.sign_in_failed else null,enabled=!claimPending,imeAction=ImeAction.Done) { password = it }
                    else {
                        Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(4.dp)) {
                            PasswordInput(R.string.invite_new_password, password,modifier=Modifier.focusRequester(passwordFocus),
                                error=if(fieldError=="password")R.string.password_requirements else null,enabled=!claimPending,imeAction=ImeAction.Next) { password = it }
                            PasswordChecklist(password,repeat)
                        }
                        PasswordInput(R.string.invite_repeat_password, repeat,enabled=!claimPending,imeAction=ImeAction.Done) { repeat = it }
                    }
                }
                if(claimUnavailable) Text(stringResource(R.string.invite_invalid),Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.error)
                Submit(if (existing) email.isNotBlank() && password.isNotBlank() else meetsNewPasswordRequirements(password) && password == repeat,
                    if (existing) R.string.invite_confirm else R.string.invite_activate,modifier=Modifier.fillMaxWidth(),
                    onPendingChange={claimPending=it},onHttpFailure={error->
                        // Attribute only the server's actual validation field in the still-active submitted mode.
                        if(error.status in listOf(401,403,404)){claimUnavailable=true;true}
                        else if(error.code=="validation"&&submittedExisting==existing){
                            fieldError=when{
                                existing&&"email" in error.fields->"email"
                                "password" in error.fields->"password"
                                else->null
                            }
                            if(fieldError!=null)errorSequence++
                            fieldError!=null
                        }else false
                    }) {
                    submittedExisting=existing;fieldError=null;claimUnavailable=false
                    val body = JSONObject().put("token", token).put("password", password)
                    if (existing) body.put("email", email.trim()) else body.put("proof", proof)
                    model.acceptInvite(existing, body, key)
                    password = ""; repeat = ""; completed = true
                }
                if (proof!=null) TextButton(enabled=!claimPending,onClick = { existing = !existing; email=""; repeat = ""; password = ""; fieldError=null;claimUnavailable=false },modifier=Modifier.sizeIn(minWidth=48.dp,minHeight=48.dp),
                    contentPadding=PaddingValues(horizontal=16.dp,vertical=8.dp)) {
                    Text(stringResource(if(existing)R.string.invite_new_account else R.string.invite_have_account))
                }
            }
        }
        if (completed) SchoolButton(stringResource(R.string.password_continue_signin),onClick=close,modifier=Modifier.fillMaxWidth(),variant=SchoolButtonVariant.Primary)
        else TextButton(enabled=!claimPending,onClick = close,modifier=Modifier.sizeIn(minWidth=48.dp,minHeight=48.dp),
            contentPadding=PaddingValues(horizontal=16.dp,vertical=8.dp)) { Text(stringResource(R.string.close)) }
    }
    }
}

@Composable
private fun PasswordInput(label: Int, value: String, modifier:Modifier=Modifier,error:Int?=null,enabled:Boolean=true,
    imeAction:ImeAction=ImeAction.Default,change: (String) -> Unit) {
    PasswordField(value,change,label,enabled=enabled,modifier=modifier,error=error,imeAction=imeAction)
}

private val validity = mapOf("pending" to R.string.invite_pending, "expired" to R.string.invite_expired,
    "replaced" to R.string.invite_replaced, "revoked" to R.string.invite_revoked, "activated" to R.string.invite_activated)
private val delivery = mapOf("ready" to R.string.invite_ready, "queued" to R.string.invite_queued,
    "sent" to R.string.invite_sent, "bounced" to R.string.invite_bounced)
private typealias InvitationRows = AsyncState<WirePage<List<JSONObject>>>
internal typealias InvitationExternalExit=(proceed:()->Unit,cancel:()->Unit)->Unit
private data class PendingInvitationExit(val proceed:()->Unit,val cancel:(()->Unit)?=null)
internal class InvitationBrowse {
    var filter by mutableStateOf("")
    var query by mutableStateOf<String?>(null)
    var depth by mutableIntStateOf(0)
    var offset by mutableIntStateOf(0)
    var ready by mutableStateOf(false)
    fun reset(){query=null;depth=0;offset=0;ready=false}
}

private data class InvitationRead(val rows:InvitationRows,val current:Boolean,val busy:Boolean,val error:Int?,val more:()->Unit)

@Composable
private fun readInvitationFeed(model:IdentityViewModel,query:String,generation:Int,browse:InvitationBrowse,
    expectedTarget:String?=null,expectedBatch:String?=null):InvitationRead {
    val actor=model.session?.actor
    val scope=rememberCoroutineScope()
    var attempt by remember(actor,query){mutableIntStateOf(0)}
    var rows by remember(actor,query){mutableStateOf<InvitationRows>(AsyncState.InitialLoading())}
    var at by remember(actor,query){mutableStateOf<String?>(null)}
    var confirmedVersion by remember(actor,query){mutableStateOf<Int?>(null)}
    var pending by remember(actor,query){mutableStateOf(false)}
    var failure by remember(actor,query){mutableStateOf<Int?>(null)}
    val version=generation+model.attendanceNetworkRevision
    val currentQuery by rememberUpdatedState(query)
    val currentVersion by rememberUpdatedState(version)
    val retry={attempt++;Unit}
    suspend fun page(url:String):WirePage<List<JSONObject>>{
        val response=model.page(url)
        if(response.data.any{row->expectedTarget!=null&&row.optString("id")!=expectedTarget||
                expectedBatch!=null&&row.optString("batchId")!=expectedBatch})throw HttpFailure(404,null)
        return response
    }
    LaunchedEffect(actor,query,version,attempt){
        browse.ready=false
        if(actor==null){rows=AsyncState.Forbidden();browse.reset();return@LaunchedEffect}
        val previous=(rows as? AsyncState.WithContent)?.content
        val previousAt=at
        val wanted=if(browse.query==query)browse.depth.coerceAtLeast(1)else 1
        if(previous!=null)rows=AsyncState.Refreshing(previous,previousAt)
        try{
            var result=page(query)
            var actual=1
            val visited=mutableSetOf<String>()
            while(actual<wanted){
                val cursor=result.nextCursor?:break
                check(visited.add(cursor))
                val found=page("$query&cursor=${Uri.encode(cursor)}")
                check(found.nextCursor!=cursor)
                result=found.copy(data=(result.data+found.data).distinctBy{it.getString("id")})
                actual++
            }
            if(model.session?.actor!=actor||currentQuery!=query||currentVersion!=version)return@LaunchedEffect
            at=Instant.now().toString();confirmedVersion=version;browse.query=query;browse.depth=actual
            rows=AsyncState.Ready(result)
        }catch(cancelled:CancellationException){throw cancelled}
        catch(error:Exception){
            if(model.session?.actor!=actor||currentQuery!=query||currentVersion!=version)return@LaunchedEffect
            confirmedVersion=null
            rows=when{
                error is HttpFailure&&error.status in listOf(401,403,404)->{at=null;browse.reset();AsyncState.Forbidden()}
                previous!=null&&previousAt!=null->AsyncState.Stale(previous,previousAt,retry)
                !model.hasValidatedNetwork()->AsyncState.Offline(retry)
                else->AsyncState.Error(retry)
            }
        }
    }
    val current=rows is AsyncState.Ready&&confirmedVersion==version
    return InvitationRead(rows,current,pending,failure,more@{
        val before=(rows as? AsyncState.Ready)?.content?:return@more
        val cursor=before.nextCursor?:return@more
        if(!current||pending)return@more
        pending=true;failure=null
        scope.launch{
            try{
                val fetched=page("$query&cursor=${Uri.encode(cursor)}")
                if(model.session?.actor!=actor||currentQuery!=query||currentVersion!=version||
                    (rows as? AsyncState.Ready)?.content!==before)return@launch
                check(fetched.nextCursor!=cursor)
                rows=AsyncState.Ready(fetched.copy(data=(before.data+fetched.data).distinctBy{it.getString("id")}))
                browse.depth++;at=Instant.now().toString()
            }catch(cancelled:CancellationException){throw cancelled}
            catch(error:Exception){
                if(model.session?.actor!=actor||currentQuery!=query||currentVersion!=version)return@launch
                if(error is HttpFailure&&error.status in listOf(401,403,404)){browse.reset();rows=AsyncState.Forbidden()}
                else failure=if(model.hasValidatedNetwork())R.string.generic_error else R.string.offline
            }finally{pending=false}
        }
    })
}

private fun invitationEmail(value:String)="\u2066$value\u2069"

private fun JSONObject.canReissueInvitation()=optString("kind")=="guardian"&&optString("validity") in setOf("pending","expired")

@Composable
internal fun GuardianInvitationsScreen(model:IdentityViewModel,batch:String?=null,invitationId:String?=null,
    browsePosition:InvitationBrowse?=null,registerExit:(InvitationExternalExit?)->Unit={},close:()->Unit){
    val actor=model.session?.actor
    val browse=browsePosition?:remember(actor,batch,invitationId){InvitationBrowse()}
    val requests=remember(actor){mutableMapOf<String,Pair<String,String>>()}
    val scope=rememberCoroutineScope()
    val scroll=rememberScrollState()
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val rootBackFocus=remember{FocusRequester()}
    val resultFocus=remember{FocusRequester()}
    val invitationKeepFocus=remember{FocusRequester()}
    val reissueFieldFocus=remember{FocusRequester()}
    var returnedFocus by remember(actor,batch,invitationId){mutableStateOf<String?>(null)}
    var restoreBack by remember(actor,batch,invitationId){mutableStateOf(false)}
    var generation by remember(actor,batch,invitationId){mutableIntStateOf(0)}
    var editing by remember(actor,batch,invitationId){mutableStateOf<JSONObject?>(null)}
    var corrected by remember(actor,batch,invitationId){mutableStateOf("")}
    var picked by remember(actor,batch){mutableStateOf(emptySet<String>())}
    var reissueBusy by remember(actor,batch,invitationId){mutableStateOf(false)}
    var batchBusy by remember(actor,batch){mutableStateOf(false)}
    var reissueConflict by remember(actor,batch,invitationId){mutableStateOf(false)}
    var reissueDenied by remember(actor,batch,invitationId){mutableStateOf(false)}
    var result by remember(actor,batch,invitationId){mutableStateOf<Int?>(null)}
    var reissuedAddress by remember(actor,batch,invitationId){mutableStateOf<String?>(null)}
    var discard by remember(actor,batch,invitationId){mutableStateOf<PendingInvitationExit?>(null)}
    val mutationTask=editing!=null||picked.isNotEmpty()||batchBusy
    if(mutationTask)ActiveTask()
    val busy=reissueBusy||batchBusy
    val query="/invitations?limit=25"+(invitationId?.let{"&id=${Uri.encode(it)}"}?:"")+
        (batch?.let{"&batchId=${Uri.encode(it)}"}?:"")+(browse.filter.takeIf{it.isNotEmpty()}?.let{"&status=${Uri.encode(it)}"}?:"")
    val feed=readInvitationFeed(model,query,generation,browse,expectedTarget=invitationId,expectedBatch=batch)
    val ready=(feed.rows as? AsyncState.Ready)?.content
    val selected=editing
    val confirmedInvitation=if(selected!=null&&feed.current)ready?.data?.firstOrNull{it.optString("id")==selected.optString("id")} else null
    val draftDirty=corrected.isNotBlank()||picked.isNotEmpty()

    fun showResult(label:Int){result=label}
    fun updateReissueTarget(value:JSONObject){editing=value;reissueConflict=false;result=null}
    fun finishTask(){
        returnedFocus=editing?.optString("id")
        editing=null;corrected="";picked=emptySet();reissueConflict=false;reissueDenied=false
    }
    fun requestExit(proceed:()->Unit,cancel:(()->Unit)?=null){
        if(busy){cancel?.invoke();return}
        if(draftDirty){discard?.cancel?.invoke();discard=PendingInvitationExit(proceed,cancel)}else proceed()
    }
    fun back(){requestExit({if(mutationTask)finishTask()else close()})}
    BackHandler(onBack=::back)
    val currentExit by rememberUpdatedState<InvitationExternalExit>({proceed,cancel->requestExit({finishTask();proceed()},cancel)})
    DisposableEffect(mutationTask){
        if(mutationTask)registerExit{proceed,cancel->currentExit(proceed,cancel)}
        onDispose{registerExit(null);discard?.cancel?.invoke();discard=null}
    }
    LaunchedEffect(selected,windowFocused,reissueDenied,feed.rows is AsyncState.Forbidden){
        if(selected!=null&&!reissueDenied&&feed.rows !is AsyncState.Forbidden){scroll.scrollTo(0);if(windowFocused){withFrameNanos{};reissueFieldFocus.requestFocus()}}
    }
    LaunchedEffect(result,windowFocused){
        if(result!=null&&windowFocused){withFrameNanos{};resultFocus.requestFocus()}
    }
    LaunchedEffect(restoreBack,windowFocused){
        if(restoreBack&&windowFocused){withFrameNanos{};if(rootBackFocus.requestFocus())restoreBack=false}
    }
    var viewportRestored by remember(actor,query){mutableStateOf(false)}
    LaunchedEffect(feed.current,mutationTask,viewportRestored){
        if(feed.current&&!mutationTask){
            if(!viewportRestored){withFrameNanos{};scroll.scrollTo(browse.offset);viewportRestored=true}
            browse.ready=batch==null&&invitationId==null
            if(browse.ready)snapshotFlow{scroll.value}.collect{browse.offset=it}
        }else browse.ready=false
    }

    BoxWithConstraints(Modifier.fillMaxWidth(),contentAlignment=Alignment.TopCenter){
        val gutter=when{maxWidth>=840.dp->32.dp;maxWidth>=600.dp->24.dp;else->16.dp}
        val width=if(mutationTask)Modifier.widthIn(max=640.dp)else Modifier.widthIn(max=760.dp)
        Column(width.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(scroll).padding(gutter),
            verticalArrangement=Arrangement.spacedBy(12.dp)){
            val heading=if(selected!=null)R.string.invite_reissue else if(batch!=null)R.string.invite_batch else R.string.invite_title
            PolishDetailHeader(heading,::back,backEnabled=!busy,backModifier=Modifier.focusRequester(rootBackFocus))
            result?.let{label->
                val message=if(label==R.string.invite_reissued)reissuedAddress?.let{stringResource(R.string.invite_reissued_to,invitationEmail(it))}?:stringResource(label)
                    else stringResource(label)
                Text(message,Modifier.focusRequester(resultFocus).focusable().semantics{liveRegion=LiveRegionMode.Polite})
            }
            if(selected!=null&&(reissueDenied||feed.rows is AsyncState.Forbidden)){
                AsyncSurface<Unit>(AsyncState.Forbidden()){}
            }else if(selected!=null){
                val editing=selected
                val id=editing.getString("id")
                val email=corrected.trim()
                val validEmail=email.isEmpty()||email.length<=254&&Patterns.EMAIL_ADDRESS.matcher(email).matches()
                val exact=confirmedInvitation?.optInt("revision")==editing.optInt("revision")&&confirmedInvitation?.canReissueInvitation()==true
                val readyToCommit=feed.current&&exact&&validEmail&&!reissueConflict&&!reissueDenied
                PolishGroup{
                    Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                        val address=editing.getString("email")
                        Text(invitationEmail(address),style=MaterialTheme.typography.titleMedium)
                        if(!exact||reissueConflict||reissueDenied)
                            Text(stringResource(if(reissueConflict)R.string.conflict else R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
                        if(reissueConflict&&confirmedInvitation?.canReissueInvitation()==true)
                            SchoolButton(stringResource(R.string.invite_reload_record),{
                                updateReissueTarget(confirmedInvitation)
                            })
                        OutlinedTextField(corrected,{corrected=it.take(254)},Modifier.fillMaxWidth().focusRequester(reissueFieldFocus),
                            enabled=!reissueBusy&&!reissueDenied,label={Text(stringResource(R.string.invite_correct))},singleLine=true,
                            isError=!validEmail,supportingText=if(!validEmail){{Text(stringResource(R.string.invite_invalid_email))}}else null,
                            textStyle=MaterialTheme.typography.bodyLarge.copy(textDirection=TextDirection.Ltr),
                            keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Email),shape=SchoolInputShape(),colors=SchoolInputColors())
                        SchoolButton(stringResource(R.string.invite_confirm),commit@{
                            if(!readyToCommit||reissueBusy)return@commit
                            val expectedRecipient=editing.getString("recipientId")
                            val generationBefore=editing.getInt("generation")
                            val input=JSONObject().put("revision",editing.getInt("revision"))
                            if(email.isNotEmpty())input.put("correctedEmail",email)
                            reissueBusy=true;result=null
                            scope.launch{
                                try{
                                    val result=model.schoolCommand(requests,"/invitations/${Uri.encode(id)}/reissue","POST",input)
                                    if(model.session?.actor!=actor)return@launch
                                    val returnedId=result.optString("id")
                                    val actualDestination=result.optString("email")
                                    if(runCatching{UUID.fromString(returnedId)}.isFailure||result.optString("id")==id||
                                        result.optString("recipientId")!=expectedRecipient||result.optInt("generation")<=generationBefore||
                                        !result.canReissueInvitation()||result.optString("validity")!="pending"||
                                        result.optString("locale")!=editing.optString("locale")||
                                        result.optString("batchId")!=editing.optString("batchId")||
                                        !Patterns.EMAIL_ADDRESS.matcher(actualDestination).matches()||
                                        email.isNotEmpty()&&!actualDestination.equals(email,ignoreCase=true))
                                        error("Unexpected invitation receipt")
                                    finishTask();returnedFocus=null;reissuedAddress=actualDestination;generation++;showResult(R.string.invite_reissued)
                                }catch(cancelled:CancellationException){throw cancelled}
                                catch(error:Exception){
                                    if(model.session?.actor!=actor)return@launch
                                    result=when{
                                        error is HttpFailure&&error.status==409->{reissueConflict=true;generation++;R.string.conflict}
                                        error is HttpFailure&&error.status in listOf(401,403,404)->{reissueDenied=true;generation++;R.string.forbidden}
                                        model.hasValidatedNetwork()->R.string.generic_error
                                        else->R.string.offline
                                    }
                                }finally{reissueBusy=false}
                            }
                        },modifier=Modifier.fillMaxWidth(),variant=SchoolButtonVariant.Primary,enabled=readyToCommit,busy=reissueBusy,reserveBusy=true)
                    }
                }
            }else{
                if(batch!=null)BatchInvitations(model,batch,requests,picked,{picked=it},batchBusy,{batchBusy=it}){generation++}
                if(!mutationTask){
                    FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                        (mapOf("" to R.string.invite_any)+validity).forEach{(id,title)->
                            FilterChip(browse.filter==id,onClick={browse.filter=id;browse.reset();returnedFocus=null},label={Text(stringResource(title))})
                        }
                    }
                    val locale=java.util.Locale.forLanguageTag(if(LocalConfiguration.current.locales[0].language=="de")"de" else "ar")
                    AsyncSurface(feed.rows,SkeletonShape.List){page->
                        if(page.data.isEmpty()&&page.nextCursor==null)AsyncSurface<Unit>(
                            AsyncState.Empty(filtered=browse.filter.isNotEmpty()||invitationId!=null||batch!=null)){}
                        if(page.data.isNotEmpty())PolishGroup{
                            page.data.forEachIndexed{index,entry->
                                val id=entry.getString("id")
                                key(id){
                                    val rowFocus=remember{FocusRequester()}
                                    val canReissue=feed.current&&entry.canReissueInvitation()
                                    if(index>0)HorizontalDivider(Modifier.padding(horizontal=16.dp))
                                    Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                                        Text(invitationEmail(entry.getString("email")),style=MaterialTheme.typography.titleSmall)
                                        Text(stringResource(validity[entry.getString("validity")]?:R.string.invite_revoked)+" · "+
                                            stringResource(delivery[entry.getString("delivery")]?:R.string.invite_ready))
                                        runCatching{DateTimeFormatter.ofLocalizedDateTime(FormatStyle.SHORT).withLocale(locale).withZone(ZoneId.systemDefault())
                                            .format(Instant.parse(entry.getString("expiresAt")))}.getOrNull()?.let{
                                            Text(stringResource(R.string.invite_expires_at,isolate(it)),style=MaterialTheme.typography.bodySmall)
                                        }
                                        if(canReissue)SchoolButton(stringResource(R.string.invite_reissue),{
                                            if(feed.current){browse.ready=false;editing=entry;corrected="";result=null;reissuedAddress=null}
                                        },modifier=Modifier.focusRequester(rowFocus))
                                    }
                                    if(returnedFocus==id&&canReissue)LaunchedEffect(windowFocused){
                                        if(windowFocused){withFrameNanos{};if(rowFocus.requestFocus())returnedFocus=null}
                                    }
                                }
                            }
                        }
                        if(returnedFocus!=null&&feed.current&&page.data.none{it.optString("id")==returnedFocus&&it.canReissueInvitation()}){
                            LaunchedEffect(returnedFocus,windowFocused){if(windowFocused){withFrameNanos{};if(rootBackFocus.requestFocus())returnedFocus=null}}
                        }
                        if(page.nextCursor!=null)SchoolButton(stringResource(R.string.staff_more),feed.more,
                            enabled=feed.current,busy=feed.busy,reserveBusy=true)
                        feed.error?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
                    }
                }
            }
        }
    }
    discard?.let{request->
        fun keep(){discard=null;request.cancel?.invoke();restoreBack=true}
        AlertDialog(onDismissRequest=::keep,title={Text(stringResource(R.string.publish_unsaved_changes))},confirmButton={
            SchoolButton(stringResource(R.string.publish_discard_changes),{discard=null;request.proceed()},variant=SchoolButtonVariant.Destructive)
        },dismissButton={
            val focused=LocalWindowInfo.current.isWindowFocused
            LaunchedEffect(focused){if(focused){withFrameNanos{};invitationKeepFocus.requestFocus()}}
            SchoolButton(stringResource(R.string.publish_keep_editing),::keep,modifier=Modifier.focusRequester(invitationKeepFocus))
        })
    }
}

@Composable
private fun BatchInvitations(model:IdentityViewModel,batch:String,
    requests:MutableMap<String,Pair<String,String>>,picked:Set<String>,changePicked:(Set<String>)->Unit,
    batchBusy:Boolean,changeBusy:(Boolean)->Unit,issued:()->Unit){
    val actor=model.session?.actor
    val browse=remember(actor,batch){InvitationBrowse()}
    val scope=rememberCoroutineScope()
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val receiptFocus=remember(actor,batch){FocusRequester()}
    var generation by remember(actor,batch){mutableIntStateOf(0)}
    var receipt by remember(actor,batch){mutableStateOf<Pair<Int,Int>?>(null)}
    var issueFailure by remember(actor,batch){mutableStateOf<Int?>(null)}
    var authorDenied by remember(actor,batch){mutableStateOf(false)}
    var submitting by remember(actor,batch){mutableStateOf(false)}
    val read=readInvitationFeed(model,"/invitations/batches/${Uri.encode(batch)}?limit=50",generation,browse)
    val latest=(read.rows as? AsyncState.Ready)?.content
    val loadedIds=latest?.data?.map{it.getString("id")}?.toSet().orEmpty()
    LaunchedEffect(receipt,windowFocused){
        if(receipt!=null&&windowFocused){withFrameNanos{};receiptFocus.requestFocus()}
    }
    LaunchedEffect(latest,read.current){
        if(read.current&&picked.any{it !in loadedIds}){
            changePicked(picked.intersect(loadedIds));issueFailure=R.string.conflict
        }
    }
    PolishGroup{
        Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
            Text(stringResource(R.string.invite_batch),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
            if(picked.isNotEmpty())Text(stringResource(R.string.invite_selected_count,picked.size),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
            if(authorDenied)AsyncSurface<Unit>(AsyncState.Forbidden()){}
            else AsyncSurface(read.rows,SkeletonShape.List){page->
                if(page.data.isEmpty()&&page.nextCursor==null)AsyncSurface<Unit>(AsyncState.Empty()){}
                page.data.forEach{person->
                    val id=person.getString("id")
                    key(id){
                        FilterChip(id in picked,{
                            changePicked(if(id in picked)picked-id else picked+id)
                        },enabled=read.current&&!batchBusy&&!authorDenied&&(id in picked||picked.size<100),
                            label={Text(isolate(person.getString("name"))+" · "+invitationEmail(person.getString("email"))+" · "+stringResource(if(person.getString("locale")=="de")R.string.broadcast_german else R.string.broadcast_arabic))})
                    }
                }
                if(page.nextCursor!=null)SchoolButton(stringResource(R.string.staff_more),read.more,
                    enabled=read.current&&!batchBusy,busy=read.busy,reserveBusy=true)
                read.error?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
            }
            val canIssue=read.current&&!authorDenied&&picked.size in 1..100&&loadedIds.containsAll(picked)
            SchoolButton(stringResource(R.string.invite_queue),submit@{
                if(!canIssue||submitting)return@submit
                val submitted=picked.toList().sorted()
                submitting=true;changeBusy(true);receipt=null;issueFailure=null
                scope.launch{
                    try{
                        val response=model.schoolCommand(requests,"/invitations/batches","POST",
                            JSONObject().put("committedBatchId",batch).put("recipientIds",JSONArray(submitted)))
                        if(model.session?.actor!=actor)return@launch
                        val issuedCount=response.getInt("issued")
                        val pendingCount=response.getInt("alreadyPending")
                        if(runCatching{UUID.fromString(response.optString("operationId"))}.isFailure||issuedCount<0||pendingCount<0||
                            issuedCount+pendingCount!=submitted.size)error("Unexpected batch invitation receipt")
                        receipt=issuedCount to pendingCount;changePicked(emptySet());generation++;issued()
                    }catch(cancelled:CancellationException){throw cancelled}
                    catch(error:Exception){
                        if(model.session?.actor!=actor)return@launch
                        issueFailure=when{
                            error is HttpFailure&&error.status in listOf(401,403,404)->{authorDenied=true;R.string.forbidden}
                            error is HttpFailure&&error.status==409->{generation++;R.string.conflict}
                            model.hasValidatedNetwork()->R.string.generic_error
                            else->R.string.offline
                        }
                    }finally{submitting=false;changeBusy(false)}
                }
            },variant=SchoolButtonVariant.Primary,enabled=canIssue,busy=batchBusy,reserveBusy=true)
            receipt?.let{(queued,previous)->Text(stringResource(R.string.invite_count,queued,previous),
                Modifier.focusRequester(receiptFocus).focusable().semantics{liveRegion=LiveRegionMode.Polite})}
            issueFailure?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
        }
    }
}

private suspend fun IdentityViewModel.page(url: String): WirePage<List<JSONObject>> =
    decodeData(schoolRequest(url)) { payload ->
        val array = payload as JSONArray
        List(array.length(), array::getJSONObject)
    }
