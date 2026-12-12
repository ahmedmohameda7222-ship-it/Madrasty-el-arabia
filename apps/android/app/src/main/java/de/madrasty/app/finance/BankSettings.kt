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
import de.madrasty.app.academics.academicRead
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

@Composable
internal fun BankSettings(model:IdentityViewModel,close:()->Unit) =
    BankSettings(close=close, request={path,body,method,key->model.bankObject(path,body,method,key)})

@Composable
internal fun BankSettings(close:()->Unit,request:suspend (String,JSONObject?,String,String?)->JSONObject){
    val pending=remember{mutableStateOf(false)}
    ActiveTask(preventBack=pending.value)
    var refresh by remember{mutableIntStateOf(0)}
    var state by remember{mutableStateOf<String?>(null)}
    val read=academicRead(bankPath,refresh){request(it,null,"GET",null)}
    var dirty by remember(refresh){mutableStateOf(false)}
    var confirmExit by remember(refresh){mutableStateOf(false)}
    val leave:()->Unit={
        if(!pending.value){
            if(dirty)confirmExit=true else close()
        }
    }
    BackHandler(onBack=leave)
    if(confirmExit){
        val prompt=stringResource(R.string.publish_unsaved_changes)
        val confirm=stringResource(R.string.publish_discard_changes)
        val cancel=stringResource(R.string.cancel)
        AlertDialog(onDismissRequest={confirmExit=false},text={Text(prompt)},
            confirmButton={TextButton(enabled=!pending.value,onClick={
                if(!pending.value){confirmExit=false;close()}
            }){Text(confirm)}},
            dismissButton={TextButton(onClick={confirmExit=false}){Text(cancel)}},
        )
    }
    Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement=Arrangement.spacedBy(8.dp)){
        TextButton(enabled=!pending.value,onClick=leave){Text(stringResource(R.string.back))}
        Text(stringResource(R.string.finance_bank),style=MaterialTheme.typography.headlineMedium)
        state?.let{Text(stringResource(R.string.finance_bank_saved)+" · "+isolate(it))}
        AsyncSurface(read,SkeletonShape.Settings){value->
            key(value.getInt("revision")){
                BankEditor(request,value,pending,onDraftChanged={dirty=it},refresh={refresh++},saved={state=it;refresh++})
            }
        }
    }
}

@Composable
private fun BankEditor(request:suspend (String,JSONObject?,String,String?)->JSONObject,settings:JSONObject,pendingState:MutableState<Boolean>,
    onDraftChanged:(Boolean)->Unit,refresh:()->Unit,saved:(String)->Unit){
    val current=settings.optJSONObject("active")
    val originalName=current?.optString("beneficiary").orEmpty()
    val originalIban=current?.optString("iban").orEmpty()
    var name by remember{mutableStateOf(originalName)}
    var iban by remember{mutableStateOf(originalIban)}
    var proposal by remember{mutableStateOf<JSONObject?>(null)}
    var challenge by remember{mutableStateOf<String?>(null)}
    var proof by remember{mutableStateOf<String?>(null)}
    var chosen by remember{mutableStateOf<String?>(null)}
    var commandId by remember{mutableStateOf<String?>(null)}
    var password by remember{mutableStateOf("")}
    var pending by pendingState
    var runningLabel by remember{mutableStateOf(R.string.finance_bank_apply)}
    var message by remember{mutableStateOf<Int?>(null)}
    val scope=rememberCoroutineScope()

    fun reportDraft(){
        onDraftChanged(name!=originalName||iban!=originalIban||proposal!=null)
    }
    fun resetVerification(){
        proof=null;commandId=null;password=""
    }
    fun run(action:suspend ()->Unit){
        if(pending)return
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

    Text(stringResource(R.string.finance_bank_active),style=MaterialTheme.typography.titleLarge)
    if(current==null)Text(stringResource(R.string.finance_bank_empty))
    else{
        CopyValue(stringResource(R.string.finance_beneficiary),current.getString("beneficiary"))
        val electronic=current.getString("iban")
        CopyValue(stringResource(R.string.finance_iban),electronic,groupedIban(electronic))
        ConfirmedAt(current.getString("effectiveAt"))
    }
    message?.let{Text(stringResource(it))}
    val reviewed=proposal
    if(reviewed==null){
        Text(stringResource(R.string.finance_bank_new),style=MaterialTheme.typography.titleLarge)
        Field(R.string.finance_beneficiary,name,!pending){name=it.take(140);reportDraft()}
        OutlinedTextField(
            value=iban, onValueChange={iban=it.take(80);reportDraft()}, enabled=!pending, singleLine=true, shape=SchoolInputShape(),
            modifier=Modifier.fillMaxWidth(), label={Text(stringResource(R.string.finance_iban))},
            textStyle=MaterialTheme.typography.bodyLarge.copy(textDirection=TextDirection.Ltr),
        )
        SchoolButton(stringResource(R.string.finance_bank_review),enabled=name.isNotBlank()&&iban.isNotBlank(),
            variant=SchoolButtonVariant.Primary,busy=pending,reserveBusy=true,onClick={
            run{
                val input=JSONObject().put("beneficiary",name).put("iban",iban).put("revision",settings.getInt("revision"))
                proposal=request("$bankPath/preview",input,"POST",null)
                reportDraft()
                resetVerification()
            }
        })
        return
    }
    Text(stringResource(R.string.finance_bank_review),style=MaterialTheme.typography.titleLarge)
    Text(stringResource(R.string.finance_beneficiary)+" · "+isolate(reviewed.getString("beneficiary")))
    Text(stringResource(R.string.finance_iban)+" · "+isolate(groupedIban(reviewed.getString("iban"))))
    if(proof==null)PasswordField(password,{password=it.take(1024)},R.string.password_current,!pending)
    SchoolButton(
        stringResource(if(pending)runningLabel else if(proof==null)R.string.finance_bank_apply else R.string.retry),
        enabled=proof!=null||password.isNotEmpty(),variant=SchoolButtonVariant.Primary,busy=pending,reserveBusy=true,
        onClick={
            runningLabel=if(proof==null)R.string.finance_bank_apply else R.string.retry
            run {
                val verified=proof?:kotlin.run {
                    val credentials=JSONObject(reviewed.toString()).put("currentPassword",password)
                    password=""
                    request("$bankPath/step-up",credentials,"POST",null).getString("stepUpProof").also{proof=it}
                }
                val input=JSONObject(reviewed.toString()).put("stepUpProof",verified)
                val id=commandId?:UUID.randomUUID().toString().also{commandId=it}
                val response=request(bankPath,input,"PUT",id)
                proposal=null;resetVerification();saved(response.getString("maskedIban"))
            }
        },
    )
    TextButton(enabled=!pending,onClick={proposal=null;reportDraft();resetVerification();message=null}){
        Text(stringResource(R.string.publish_edit))
    }
}

private suspend fun IdentityViewModel.bankObject(path:String,body:JSONObject?=null,method:String="GET",key:String?=null)=
    decodeData(schoolRequest(path,body,method,key)){it as JSONObject}.data
