package de.madrasty.app.finance

import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.SkeletonShape
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.widthIn
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import de.madrasty.app.academics.examUuid
import de.madrasty.app.school.scheduleRead
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.PolishDetailHeader
import java.text.Normalizer
import java.time.Instant
import de.madrasty.app.api.decodeData
import de.madrasty.app.identity.PasswordField
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.Field
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.ConfirmedAt
import de.madrasty.app.ui.CopyValue
import de.madrasty.app.ui.isolate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.util.UUID

private const val bankPath="/finance/bank"

private data class BankReadSnapshot(val value:JSONObject,val revision:Int)
private data class NativeBankProposal(val beneficiary:String,val iban:String,val revision:Int){
    fun body()=JSONObject().put("beneficiary",beneficiary).put("iban",iban).put("revision",revision)
}
private data class NativeBankProof(val code:String,val expires:Long)
private val nativeBankSpace=Regex("[\\s\\p{Z}\\uFEFF]+")
private fun nativeBankProposal(holder:String,iban:String,revision:Int)=NativeBankProposal(
    Normalizer.normalize(holder,Normalizer.Form.NFC).replace(nativeBankSpace," ").trim(),
    iban.replace(nativeBankSpace,"").uppercase(java.util.Locale.ROOT),revision)
private fun matchesNativeBankPreview(response:JSONObject,expected:NativeBankProposal):Boolean =
    response.optString("beneficiary")==expected.beneficiary&&response.optString("iban")==expected.iban&&
        response.opt("revision") is Number&&response.optDouble("revision")==expected.revision.toDouble()
private fun maskedNativeBank(iban:String)=iban.take(2)+" •••• "+iban.takeLast(4)
private fun matchesNativeBankReceipt(response:JSONObject,expected:NativeBankProposal,previous:String?):Boolean =
    examUuid.matches(response.optString("versionId"))&&response.optString("versionId")!=previous&&response.has("previousVersionId")&&
        (if(response.isNull("previousVersionId"))null else response.optString("previousVersionId"))==previous&&
        response.opt("revision") is Number&&response.optDouble("revision")==expected.revision+1.0&&
        response.optString("maskedIban")==maskedNativeBank(expected.iban)&&runCatching{Instant.parse(response.getString("effectiveAt"))}.isSuccess
private fun validNativeBankProof(proof:NativeBankProof?,now:Long=System.currentTimeMillis()):Boolean =
    proof!=null&&Regex("[A-Za-z0-9_-]{43}").matches(proof.code)&&proof.expires>now

@Composable
internal fun BankSettings(model:IdentityViewModel,close:()->Unit){
    val actor=model.session?.actor
    if(actor==null)return
    key(actor){BankSettings(close=close,accountCurrent={model.session?.actor==actor},scope=actor,
        request={path,body,method,key->model.bankObject(path,body,method,key)})}
}

@Composable
internal fun BankSettings(close:()->Unit,accountCurrent:()->Boolean={true},scope:Any?=null,request:suspend (String,JSONObject?,String,String?)->JSONObject){
    val pending=remember(scope){mutableStateOf(false)}
    ActiveTask(preventBack=pending.value)
    var refresh by remember(scope){mutableIntStateOf(0)}
    var state by remember(scope){mutableStateOf<String?>(null)}
    val read=scheduleRead(bankPath,refresh,{BankReadSnapshot(request(it,null,"GET",null),refresh)},retainConfirmed=true,retainedScope=scope)
    val nativeBankSettingsCurrent=accountCurrent()&&(read as? AsyncState.Ready)?.content?.revision==refresh
    var dirty by remember(scope){mutableStateOf(false)}
    var confirmExit by remember(scope){mutableStateOf(false)}
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    val refreshClean by rememberUpdatedState(newValue={if(!pending.value&&!dirty)refresh++;Unit})
    DisposableEffect(lifecycle,scope){
        val observer=LifecycleEventObserver{_,event->if(event==Lifecycle.Event.ON_RESUME)refreshClean()}
        lifecycle.addObserver(observer)
        onDispose{lifecycle.removeObserver(observer)}
    }
    val leave:()->Unit={if(!pending.value){if(dirty)confirmExit=true else close()}}
    BackHandler(onBack=leave)
    if(confirmExit){
        val prompt=stringResource(R.string.publish_unsaved_changes)
        val confirm=stringResource(R.string.publish_discard_changes)
        val cancel=stringResource(R.string.cancel)
        val focus=remember{FocusRequester()}
        LaunchedEffect(focus){withFrameNanos{};runCatching{focus.requestFocus()}}
        AlertDialog(onDismissRequest={confirmExit=false},text={Text(prompt)},
            confirmButton={TextButton(enabled=!pending.value,onClick={if(!pending.value){confirmExit=false;close()}}){Text(confirm)}},
            dismissButton={TextButton(onClick={confirmExit=false},modifier=Modifier.focusRequester(focus)){Text(cancel)}})
    }
    BoxWithConstraints(Modifier.fillMaxSize(),contentAlignment=Alignment.TopCenter){
        val padding=when{maxWidth>=840.dp->32.dp;maxWidth>=600.dp->24.dp;else->16.dp}
        Column(Modifier.widthIn(max=640.dp).fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()).padding(padding),
            verticalArrangement=Arrangement.spacedBy(8.dp)){
            PolishDetailHeader(R.string.finance_bank,leave,backEnabled=!pending.value)
            state?.let{Text(stringResource(R.string.finance_bank_saved)+" · "+isolate(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
            AsyncSurface(read,SkeletonShape.Settings){snapshot->
                BankEditor(request,snapshot.value,pending,nativeBankSettingsCurrent,accountCurrent,
                    onDraftChanged={dirty=it},refresh={refresh++},saved={state=it;refresh++})
            }
        }
    }
}

@Composable
private fun BankEditor(request:suspend (String,JSONObject?,String,String?)->JSONObject,settings:JSONObject,pendingState:MutableState<Boolean>,
    current:Boolean,accountCurrent:()->Boolean,onDraftChanged:(Boolean)->Unit,refresh:()->Unit,saved:(String)->Unit){
    val bank=settings.optJSONObject("active")
    val revision=settings.getInt("revision")
    var originalName by remember{mutableStateOf(bank?.optString("beneficiary").orEmpty())}
    var originalIban by remember{mutableStateOf(bank?.optString("iban").orEmpty())}
    var lastRevision by remember{mutableIntStateOf(revision)}
    var name by remember{mutableStateOf(originalName)}
    var iban by remember{mutableStateOf(originalIban)}
    var editing by remember{mutableStateOf(false)}
    val methods=scheduleRead("/finance/receipt-options",revision,{request(it,null,"GET",null)},retainConfirmed=false)
    var proposal by remember{mutableStateOf<NativeBankProposal?>(null)}
    var proof by remember{mutableStateOf<NativeBankProof?>(null)}
    var commandId by remember{mutableStateOf<String?>(null)}
    var password by remember{mutableStateOf("")}
    var pending by pendingState
    var runningLabel by remember{mutableStateOf(R.string.finance_bank_apply)}
    var message by remember{mutableStateOf<Int?>(null)}
    val scope=rememberCoroutineScope()
    val heading=remember{FocusRequester()}
    val bankProposalFocus=remember{FocusRequester()}
    val ready by rememberUpdatedState(current)
    val bankRevisionCurrent by rememberUpdatedState(revision)
    val currentActor by rememberUpdatedState(accountCurrent)
    val draftDirty=name!=originalName||iban!=originalIban||proposal!=null
    fun claimCurrent(expected:Int)=ready&&currentActor()&&bankRevisionCurrent==expected
    fun resetVerification(){proof=null;commandId=null;password=""}
    LaunchedEffect(draftDirty){onDraftChanged(draftDirty)}
    LaunchedEffect(revision){
        if(lastRevision!=revision){
            name=bank?.optString("beneficiary").orEmpty();iban=bank?.optString("iban").orEmpty()
            if(draftDirty){proposal=null;editing=false;resetVerification();message=R.string.finance_bank_stale}
            originalName=bank?.optString("beneficiary").orEmpty();originalIban=bank?.optString("iban").orEmpty()
            lastRevision=revision
        }
    }
    LaunchedEffect(proposal!=null){
        withFrameNanos{};runCatching{(if(proposal!=null)bankProposalFocus else heading).requestFocus()}
    }
    LaunchedEffect(proof,pending){
        val token=proof?:return@LaunchedEffect
        kotlinx.coroutines.delay((token.expires-System.currentTimeMillis()).coerceAtLeast(0)+1)
        if(!pending&&proof==token){resetVerification();message=R.string.finance_bank_proof_expired}
    }
    fun run(action:suspend ()->Unit){
        if(pending||!claimCurrent(revision))return
        pending=true;message=null
        scope.launch{
            try{action()}
            catch(cancelled:CancellationException){throw cancelled}
            catch(error:HttpFailure){
                if(error.status==409){proposal=null;resetVerification();message=R.string.finance_bank_stale;refresh()}
                else message=when{
                    "iban" in error.fields->R.string.finance_invalid_iban
                    error.status==403&&proof!=null->R.string.finance_bank_proof_expired
                    error.status==401&&proof==null->R.string.finance_bank_wrong_password
                    else->R.string.generic_error
                }
                if(error.status in listOf(401,403,422))resetVerification()
            }catch(_:Exception){message=R.string.generic_error}
            finally{pending=false}
        }
    }

    Text(stringResource(R.string.finance_bank_active),Modifier.focusRequester(heading).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
    if(!current)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    if(bank==null)Text(stringResource(R.string.finance_bank_empty))
    else{
        val electronic=bank.getString("iban")
        if(current){
            CopyValue(stringResource(R.string.finance_beneficiary),bank.getString("beneficiary"))
            CopyValue(stringResource(R.string.finance_iban),electronic,groupedIban(electronic))
        }else Text(isolate(maskedNativeBank(electronic)))
        ConfirmedAt(bank.getString("effectiveAt"))
    }
    message?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
    if(!editing){
        Text(stringResource(R.string.fee_payment_methods),style=MaterialTheme.typography.titleMedium)
        AsyncSurface(methods,SkeletonShape.Settings){value->
            Text(stringResource(R.string.receipt_cash)+" · "+stringResource(if(value.getBoolean("cashEnabled"))R.string.fee_method_active else R.string.fee_method_inactive))
            Text(stringResource(R.string.receipt_bank)+" · "+stringResource(if(bank==null)R.string.finance_bank_empty else R.string.fee_method_active))
        }
        SchoolButton(stringResource(R.string.publish_edit),enabled=current,onClick={name=originalName;iban=originalIban;editing=true;message=null})
        return
    }
    val reviewed=proposal
    if(reviewed==null){
        Text(stringResource(R.string.finance_bank_new),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
        Field(R.string.finance_beneficiary,name,!pending){name=it.take(140)}
        OutlinedTextField(value=iban,onValueChange={iban=it.take(80)},enabled=!pending,singleLine=true,shape=SchoolInputShape(),
            modifier=Modifier.fillMaxWidth(),label={Text(stringResource(R.string.finance_iban))},textStyle=MaterialTheme.typography.bodyLarge.copy(textDirection=TextDirection.Ltr))
        SchoolButton(stringResource(R.string.finance_bank_review),enabled=current&&name.isNotBlank()&&iban.isNotBlank()&&draftDirty,
            variant=SchoolButtonVariant.Primary,busy=pending,reserveBusy=true,onClick={
                run{
                    val expected=nativeBankProposal(name,iban,revision)
                    val proposed=request("$bankPath/preview",expected.body(),"POST",null)
                    check(matchesNativeBankPreview(proposed,expected))
                    if(claimCurrent(revision)){proposal=expected;resetVerification()}
                }
            })
        SchoolButton(stringResource(R.string.cancel),enabled=!pending,onClick={name=originalName;iban=originalIban;editing=false;message=null})
        return
    }
    Text(stringResource(R.string.finance_bank_review),Modifier.focusRequester(bankProposalFocus).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
    Text(stringResource(R.string.finance_beneficiary)+" · "+isolate(reviewed.beneficiary))
    Text(stringResource(R.string.finance_iban)+" · "+isolate(groupedIban(reviewed.iban)))
    if(proof==null)PasswordField(password,{password=it.take(1024)},R.string.password_current,!pending&&current)
    SchoolButton(stringResource(if(pending)runningLabel else if(proof==null)R.string.finance_bank_apply else R.string.retry),
        enabled=current&&reviewed.revision==revision&&(proof!=null||password.isNotEmpty()),variant=SchoolButtonVariant.Primary,busy=pending,reserveBusy=true,
        onClick={
            runningLabel=if(proof==null)R.string.finance_bank_apply else R.string.retry
            run task@ {
                val verified=proof?:kotlin.run {
                    val credentials=reviewed.body().put("currentPassword",password)
                    password=""
                    val response=request("$bankPath/step-up",credentials,"POST",null)
                    if(!claimCurrent(reviewed.revision))return@task
                    NativeBankProof(response.getString("stepUpProof"),Instant.parse(response.getString("expiresAt")).toEpochMilli()).also{proof=it}
                }
                if(!validNativeBankProof(verified)){resetVerification();message=R.string.finance_bank_proof_expired;return@task}
                if(!claimCurrent(reviewed.revision))return@task
                val previous=bank?.optString("versionId")
                val input=reviewed.body().put("stepUpProof",verified.code)
                val id=commandId?:UUID.randomUUID().toString().also{commandId=it}
                val response=request(bankPath,input,"PUT",id)
                check(matchesNativeBankReceipt(response,reviewed,previous))
                if(claimCurrent(reviewed.revision)){originalName=reviewed.beneficiary;originalIban=reviewed.iban;proposal=null;editing=false;resetVerification();saved(response.getString("maskedIban"))}
            }
        })
    TextButton(enabled=!pending,onClick={proposal=null;resetVerification();message=null}){Text(stringResource(R.string.publish_edit))}
}

private suspend fun IdentityViewModel.bankObject(path:String,body:JSONObject?=null,method:String="GET",key:String?=null)=
    decodeData(schoolRequest(path,body,method,key)){it as JSONObject}.data
