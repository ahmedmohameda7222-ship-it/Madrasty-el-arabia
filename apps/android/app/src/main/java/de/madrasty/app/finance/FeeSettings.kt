package de.madrasty.app.finance

import de.madrasty.app.school.studentReference
import android.net.Uri
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.rememberCoroutineScope
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.ui.SchoolSearchField
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.identity.HttpFailure
import kotlinx.coroutines.launch
import kotlinx.coroutines.CancellationException

import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolInputShape
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.OutlinedTextField
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextDirection
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.SkeletonShape
import de.madrasty.app.school.scheduleRead
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.material3.AlertDialog
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.foundation.focusable
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.res.stringResource
import de.madrasty.app.R
import de.madrasty.app.academics.academicPages
import de.madrasty.app.academics.string
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.Submit
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.isolate
import org.json.JSONObject

private enum class FeeEditorMode { Tariff, Billing }
private data class FeePayerSnapshot(val body:JSONObject,val student:String,val refresh:Int)
private data class FeeSettingsSnapshot(val body:JSONObject,val revision:Int)

@Composable
internal fun FeeSettings(model: IdentityViewModel, initialStudent: String?, close: () -> Unit, bank: (() -> Unit)? = null) {
    val actor=model.session?.actor?:return
    key(actor,initialStudent){FeeSettingsFrame(model,initialStudent,close,bank){model.session?.actor==actor}}
}

@Composable
private fun FeeSettingsFrame(model:IdentityViewModel,initialStudent:String?,close:()->Unit,bank:(()->Unit)?,accountCurrent:()->Boolean){
    var payerTab by remember { mutableStateOf(initialStudent != null) }
    var student by remember { mutableStateOf(initialStudent) }
    var revision by remember { mutableIntStateOf(0) }
    var tariffRevision by remember { mutableIntStateOf(0) }
    var billingRevision by remember { mutableIntStateOf(0) }
    var editor by remember { mutableStateOf<FeeEditorMode?>(null) }
    var pending by remember { mutableStateOf(false) }
    var dirty by remember { mutableStateOf(false) }
    var confirmExit by remember { mutableStateOf(false) }
    var payerDiscard by remember { mutableStateOf<(() -> Unit)?>(null) }
    var payerOpenedInBrowse by remember{mutableStateOf(false)}
    var payerSearch by remember{mutableStateOf("")}
    var payerQuery by remember{mutableStateOf("")}
    var payerCount by remember{mutableIntStateOf(0)}
    var originalPayerFocus by remember{mutableStateOf<String?>(null)}
    var restorePayerFocus by remember{mutableStateOf(false)}
    val payerScroll=rememberScrollState()
    val payerSearchFocus=remember{FocusRequester()}
    val payerReturnFocus=remember{FocusRequester()}
    val payerTask=payerTab&&student!=null
    var receipt by remember { mutableStateOf<Int?>(null) }
    var focusFeeBrowse by remember { mutableStateOf<FeeEditorMode?>(null) }
    val tariffFocus=remember{FocusRequester()}
    val billingFocus=remember{FocusRequester()}
    val editorFocus=remember{FocusRequester()}
    val cancelFocus=remember{FocusRequester()}
    val options=scheduleRead("/finance/billing-options",tariffRevision,{FeeSettingsSnapshot(model.financeObject(it),tariffRevision)},
        retainConfirmed=true,retainedScope=model.session?.actor)
    val currentOptions=accountCurrent()&&(options as? AsyncState.Ready)?.content?.revision==tariffRevision
    val draft:(Boolean)->Unit={dirty=it}
    val pendingChange:(Boolean)->Unit={pending=it}
    fun finish(saved:Boolean){
        if(saved){receipt=R.string.saved
            if(editor==FeeEditorMode.Tariff)tariffRevision++ else if(editor==FeeEditorMode.Billing)billingRevision++
        }
        focusFeeBrowse=editor;editor=null;confirmExit=false;dirty=false
    }
    fun finishPayer(toPicker:Boolean){
        if(initialStudent!=null&&!payerOpenedInBrowse&&!toPicker)close()
        else {student=null;restorePayerFocus=true}
        dirty=false;payerDiscard=null;confirmExit=false
    }
    fun requestPayerExit(toPicker:Boolean){
        if(pending)return
        if(dirty){payerDiscard={finishPayer(toPicker)};confirmExit=true}else finishPayer(toPicker)
    }
    val back:()->Unit={
        if(!pending){if(payerTask)requestPayerExit(false) else if(editor==null)close()
            else if(dirty){payerDiscard=null;confirmExit=true}else finish(false)}
    }
    if(editor!=null||payerTask)ActiveTask(preventBack=pending)
    LaunchedEffect(editor,payerTask,focusFeeBrowse,currentOptions){
        withFrameNanos{}
        if(editor!=null||payerTask)runCatching{editorFocus.requestFocus()}
        else if(currentOptions&&focusFeeBrowse==FeeEditorMode.Tariff){
            if(runCatching{tariffFocus.requestFocus()}.getOrDefault(false))focusFeeBrowse=null
        }
    }
    if(confirmExit){
        LaunchedEffect(cancelFocus){withFrameNanos{};runCatching{cancelFocus.requestFocus()}}
        AlertDialog(onDismissRequest={confirmExit=false;payerDiscard=null},text={Text(stringResource(R.string.publish_unsaved_changes))},
            confirmButton={TextButton(onClick={if(!pending){val discard=payerDiscard;if(discard!=null)discard() else finish(false)}},enabled=!pending){Text(stringResource(R.string.publish_discard_changes))}},
            dismissButton={TextButton(onClick={confirmExit=false;payerDiscard=null},modifier=Modifier.focusRequester(cancelFocus)){Text(stringResource(R.string.cancel))}})
    }
    val heading=if(payerTask)R.string.fee_payer else when(editor){FeeEditorMode.Tariff->R.string.fee_edit_tariff;FeeEditorMode.Billing->R.string.fee_edit_billing;null->R.string.fee_settings}
    FinancePage(heading,back,compact=editor!=null||payerTask,backEnabled=!pending,
        contentScroll=if(payerTab&&!payerTask)payerScroll else null,
        headingModifier=if(editor!=null||payerTask)Modifier.focusRequester(editorFocus).focusable() else Modifier){
        if(editor==null&&!payerTask){
            if(bank!=null)TextButton(onClick=bank){Text(stringResource(R.string.finance_bank))}
            FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                FilterChip(!payerTab,{payerTab=false},label={Text(stringResource(R.string.fee_tariffs))})
                FilterChip(payerTab,{payerTab=true},label={Text(stringResource(R.string.fee_payer))})
            }
            receipt?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
        }
        AsyncSurface(options,SkeletonShape.Settings){snapshot->
            val data=snapshot.body
            val month=data.getString("schoolMonth")
            if(!payerTab){
                if(editor!=FeeEditorMode.Tariff)AutomaticBillingPanel(model,editing=editor==FeeEditorMode.Billing,
                    refresh=billingRevision,accountCurrent=accountCurrent,browseLatest=currentOptions,
                    editFocus=billingFocus,restoreFocus=focusFeeBrowse==FeeEditorMode.Billing,onFocusRestored={focusFeeBrowse=null},open={receipt=null;editor=FeeEditorMode.Billing},
                    dirty=draft,pending=pendingChange,saved={finish(true)})
                if(editor==FeeEditorMode.Tariff)TariffEditor(model,data,currentOptions,accountCurrent,draft,pendingChange){finish(true)}
                if(editor==null){
                    SchoolButton(stringResource(R.string.fee_edit_tariff),modifier=Modifier.focusRequester(tariffFocus),
                        enabled=currentOptions&&data.string("currency")!=null,onClick={receipt=null;editor=FeeEditorMode.Tariff})
                    if(data.string("currency")==null)Text(stringResource(R.string.fee_currency_unavailable))
                    TariffHistory(model,tariffRevision)
                }
            }else{
                val pupilId=student
                if(pupilId==null){
                    fun searchPayer(){
                        val filter=payerSearch.trim()
                        if(filter!=payerQuery){payerCount=0;originalPayerFocus=null;payerQuery=filter}
                    }
                    SchoolSearchField(R.string.fee_pupil_search,payerSearch,{payerSearch=it.take(100)},enabled=currentOptions,
                        inputModifier=Modifier.focusRequester(payerSearchFocus),onSearch={searchPayer()},
                        onClear={payerSearch="";payerCount=0;originalPayerFocus=null;payerQuery=""})
                    SchoolButton(stringResource(R.string.fee_search),enabled=currentOptions,onClick={searchPayer()})
                    val empty=if(payerQuery.isNotBlank())stringResource(R.string.fee_payer_filtered_empty) else stringResource(R.string.empty)
                    val items=academicPages(model,"/finance/pupils?limit=25&period=$month&missing=false&q=${Uri.encode(payerQuery)}",revision,
                        emptyMessage=empty,preservePagination=true,restoredCount=payerCount,onPageCount={payerCount=it}){rows->
                        if(rows.isNotEmpty())PolishGroup{
                            Column{
                                rows.forEach{pupil->
                                    val id=pupil.getString("id")
                                    key(id){
                                        PolishRow(title=isolate(pupil.getString("studentName")),subtitle=isolate(pupil.studentReference()),
                                            enabled=currentOptions,modifier=if(id==originalPayerFocus)Modifier.focusRequester(payerReturnFocus) else Modifier,
                                            onClick={originalPayerFocus=id;payerOpenedInBrowse=true;student=id;dirty=false})
                                    }
                                }
                            }
                        }
                    }
                    LaunchedEffect(restorePayerFocus,items,currentOptions){
                        if(restorePayerFocus&&items!=null&&currentOptions){
                            withFrameNanos{}
                            val target=if(items.any{it.optString("id")==originalPayerFocus})payerReturnFocus else payerSearchFocus
                            if(runCatching{target.requestFocus()}.getOrDefault(false))restorePayerFocus=false
                        }
                    }
                }else{
                    SchoolButton(stringResource(R.string.fee_choose_pupil),enabled=!pending,onClick={requestPayerExit(true)})
                    val read=scheduleRead("/finance/children/$pupilId/payer",revision,{
                        FeePayerSnapshot(model.financeObject(it),pupilId,revision)
                    },retainConfirmed=true,retainedScope=model.session?.actor)
                    val payerCurrent=currentOptions&&(read as? AsyncState.Ready)?.content?.refresh==revision
                    AsyncSurface(read,SkeletonShape.Settings){snapshot->
                        if(snapshot.student!=pupilId||snapshot.body.optString("studentId")!=pupilId)
                            Text(stringResource(R.string.generic_error),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
                        else key(pupilId){PayerEditor(model,snapshot.body,month,payerCurrent,accountCurrent,draft,pendingChange){revision++}}
                    }
                }
            }
        }
    }
}

private fun feeTariffReceiptMatches(receipt:JSONObject,input:JSONObject,currency:String):Boolean{
    val expected=input.getJSONArray("lines").getJSONObject(0)
    val lines=receipt.optJSONArray("lines")?:return false
    val line=lines.optJSONObject(0)?:return false
    return receipt.optString("id").isNotBlank()&&receipt.optString("currency")==currency&&
        receipt.optString("effectiveFromMonth")==input.getString("effectiveFromMonth")&&receipt.optInt("dueDay")==input.getInt("dueDay")&&
        lines.length()==1&&line.optLong("amountMinor")==expected.getLong("amountMinor")&&
        line.optString("titleAr")==expected.getString("titleAr")&&line.optString("titleDe")==expected.getString("titleDe")
}

@Composable
private fun TariffEditor(model:IdentityViewModel,options:JSONObject,current:Boolean,accountCurrent:()->Boolean,
    dirty:(Boolean)->Unit,pending:(Boolean)->Unit,saved:()->Unit){
    val firstMonth=options.getString("schoolMonth")
    val currency=options.string("currency")
    val initialMonth=remember{firstMonth}
    val initialDay=remember{options.string("dueDay")?:"1"}
    val initialCurrency=remember{currency}
    var month by remember{mutableStateOf(initialMonth)}
    var day by remember{mutableStateOf(initialDay)}
    var amount by remember{mutableStateOf("")}
    var busy by remember{mutableStateOf(false)}
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    val editable=current&&!busy&&initialCurrency==currency
    SideEffect{dirty(month!=initialMonth||day!=initialDay||amount.isNotEmpty())}
    FinanceDocumentGroup{
        FinanceMonthPicker(month,defaultPeriod=firstMonth,enabled=editable,label=R.string.fee_effective_month,allowed={it>=firstMonth}){month=it}
        val due=day.toIntOrNull()
        val items=feeLineInput(listOf(DraftFeeLine("اشتراك شهري","Monatsbeitrag",amount)),currency)
        FeeNumericField(R.string.fee_due_day,day,editable=editable,errorMessage=if(due==null||due !in 1..31)stringResource(R.string.fee_day_invalid) else null){day=financeDigits(it).take(2)}
        currency?.let{Text(isolate(it))}
        FeeNumericField(R.string.fee_monthly,amount,editable=editable,decimal=true,errorMessage=if(amount.isNotBlank()&&items==null)stringResource(R.string.fee_amount_invalid) else null){amount=it.take(24)}
        Text(stringResource(R.string.fee_tariff_explanation))
        val valid=editable&&validBillingMonth(month)&&month>=firstMonth&&due!=null&&due in 1..31&&items!=null
        Submit(valid,success=null,failureLabel=R.string.fee_save_failed,onPendingChange={busy=it;pending(it)}){
            check(accountCurrent())
            val input=JSONObject().put("effectiveFromMonth",month).put("dueDay",requireNotNull(due)).put("lines",requireNotNull(items))
            model.schoolCommand(attempts,"/finance/tariffs","POST",input){receipt->
                check(accountCurrent()&&feeTariffReceiptMatches(receipt,input,requireNotNull(currency)))
            }
            saved()
        }
    }
}

@Composable
internal fun FeeNumericField(label:Int,value:String,editable:Boolean,decimal:Boolean=false,errorMessage:String?=null,change:(String)->Unit){
    OutlinedTextField(value,change,modifier=Modifier.fillMaxWidth(),enabled=editable,singleLine=true,
        label={Text(stringResource(label))},shape=SchoolInputShape(),
        textStyle=MaterialTheme.typography.bodyLarge.copy(textDirection=TextDirection.Ltr),
        keyboardOptions=KeyboardOptions(keyboardType=if(decimal)KeyboardType.Decimal else KeyboardType.Number),
        isError=errorMessage!=null,supportingText=errorMessage?.let{message->{Text(message)}})
}

@Composable
private fun TariffHistory(model:IdentityViewModel,refresh:Int){
    val locale=LocalConfiguration.current.locales[0]
    academicPages(model,"/finance/tariffs?limit=20",refresh){rows->
        for(tariff in rows)FinanceDocumentGroup{
            val month=YearMonth.parse(tariff.getString("effectiveFromMonth")).format(DateTimeFormatter.ofPattern("LLLL yyyy",locale))
            Text(isolate(month),style=MaterialTheme.typography.titleMedium)
            Text(stringResource(R.string.fee_due_day)+" · "+isolate(tariff.getString("dueDay")))
            FeeLineSummary(tariff.financeRows("lines"),tariff.getString("currency"))
        }
    }
}

private fun feePayerReceiptMatches(receipt:JSONObject,student:String,input:JSONObject):Boolean{
    val requestedRevision=input.getInt("revision")
    return receipt.optString("studentId")==student&&receipt.optInt("revision")==requestedRevision+1&&
        receipt.financeRows("designations").any{row->row.optInt("revision")==requestedRevision+1&&
            row.optString("guardianId")==input.getString("guardianId")&&
            row.optString("effectiveFromMonth")==input.getString("effectiveFromMonth")}
}
private data class NativePayerDraft(val guardian:String?,val effective:String,val revision:Int)

private fun latestPayerDraft(profile:JSONObject,month:String):NativePayerDraft{
    val choices=profile.financeRows("choices")
    val guardian=profile.financeRows("designations").filter{it.getString("effectiveFromMonth")<=month}
        .maxWithOrNull(compareBy<JSONObject>{it.getString("effectiveFromMonth")}.thenBy{it.getInt("revision")})
        ?.getString("guardianId")?.takeIf{id->choices.any{it.optString("id")==id}}
    return NativePayerDraft(guardian,month,profile.getInt("revision"))
}

@Composable
private fun PayerEditor(model:IdentityViewModel,profile:JSONObject,firstMonth:String,current:Boolean,accountCurrent:()->Boolean,
    dirty:(Boolean)->Unit,pending:(Boolean)->Unit,refresh:()->Unit){
    val student=profile.getString("studentId")
    var baseline by remember{mutableStateOf(latestPayerDraft(profile,firstMonth))}
    var guardian by remember{mutableStateOf(baseline.guardian)}
    var month by remember{mutableStateOf(baseline.effective)}
    var latestReceipt by remember{mutableStateOf<JSONObject?>(null)}
    val effectiveProfile=latestReceipt?.takeIf{it.getInt("revision")>profile.getInt("revision")}?:profile
    val revision=effectiveProfile.getInt("revision")
    val choices=effectiveProfile.financeRows("choices")
    val liveReady by rememberUpdatedState(current)
    val liveRevision by rememberUpdatedState(revision)
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    val coroutine=rememberCoroutineScope()
    var busy by remember{mutableStateOf(false)}
    var saved by remember{mutableStateOf(false)}
    var issue by remember{mutableStateOf<Int?>(null)}
    var reloadConfirm by remember{mutableStateOf(false)}
    val conflict=baseline.revision!=revision
    val changed=guardian!=baseline.guardian||month!=baseline.effective
    val editable=current&&!busy&&!conflict
    val guardianExists=choices.any{it.optString("id")==guardian}
    val allowed=validBillingMonth(month)&&month>=firstMonth
    SideEffect{dirty(changed)}
    fun reset(){
        val fresh=latestPayerDraft(effectiveProfile,firstMonth)
        baseline=fresh;guardian=fresh.guardian;month=fresh.effective;issue=null;saved=false;reloadConfirm=false
    }
    if(reloadConfirm)AlertDialog(onDismissRequest={reloadConfirm=false},text={Text(stringResource(R.string.publish_unsaved_changes))},
        confirmButton={TextButton(onClick={reset()}){Text(stringResource(R.string.publish_discard_changes))}},
        dismissButton={TextButton(onClick={reloadConfirm=false}){Text(stringResource(R.string.cancel))}})
    FinanceDocumentGroup{
        Text(currentPupilFinanceLabel(effectiveProfile),style=MaterialTheme.typography.titleLarge)
        if(saved)Text(stringResource(R.string.saved),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
        issue?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)}
        if(conflict){
            Text(stringResource(R.string.conflict),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
            SchoolButton(stringResource(R.string.fee_payer_reload),enabled=current&&!busy,onClick={if(changed)reloadConfirm=true else reset()})
        }
        if(choices.isEmpty())Text(stringResource(R.string.fee_payer_missing))
        else{
            PolishGroup{
                Column(Modifier.selectableGroup()){
                    choices.forEach{choice->
                        val id=choice.getString("id")
                        key(id){PolishRow(title=isolate(choice.getString("displayName")),
                            subtitle=if(choice.getBoolean("activeAccount"))null else stringResource(R.string.fee_payer_inactive),
                            selected=guardian==id,enabled=editable,onClick={guardian=id;saved=false;issue=null})}
                    }
                }
            }
            FinanceMonthPicker(month,defaultPeriod=firstMonth,enabled=editable,label=R.string.fee_effective_month,allowed={it>=firstMonth}){month=it;saved=false;issue=null}
            val valid=editable&&guardianExists&&allowed&&!(saved&&!changed)
            SchoolButton(stringResource(R.string.school_save),variant=SchoolButtonVariant.Primary,enabled=valid,busy=busy,reserveBusy=true,onClick={
                if(!busy&&valid){
                    busy=true;pending(true);issue=null;saved=false
                    val input=JSONObject().put("guardianId",guardian).put("effectiveFromMonth",month).put("revision",baseline.revision)
                    coroutine.launch{
                        try{
                            check(accountCurrent()&&liveReady&&liveRevision==input.getInt("revision"))
                            val receipt=model.schoolCommand(attempts,"/finance/children/$student/payer","PUT",input){value->
                                check(accountCurrent()&&feePayerReceiptMatches(value,student,input))
                            }
                            if(!accountCurrent())return@launch
                            latestReceipt=receipt
                            baseline=NativePayerDraft(input.getString("guardianId"),input.getString("effectiveFromMonth"),receipt.getInt("revision"))
                            saved=true;refresh()
                        }catch(e:CancellationException){throw e}
                        catch(e:HttpFailure){issue=if(e.status==409)R.string.conflict else R.string.fee_save_failed;if(e.status==409)refresh()}
                        catch(_:Exception){issue=R.string.fee_save_failed}
                        finally{busy=false;pending(false)}
                    }
                }
            })
        }
        val entries=effectiveProfile.financeRows("designations")
        if(entries.isNotEmpty()){
            HorizontalDivider()
            val locale=LocalConfiguration.current.locales[0]
            entries.forEach{entry->
                val started=YearMonth.parse(entry.getString("effectiveFromMonth")).format(DateTimeFormatter.ofPattern("LLLL yyyy",locale))
                Text(isolate(entry.getString("guardianName"))+" · "+isolate(started))
            }
        }
    }
}
