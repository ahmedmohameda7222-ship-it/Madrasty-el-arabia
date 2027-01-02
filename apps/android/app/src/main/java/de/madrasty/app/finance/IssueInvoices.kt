package de.madrasty.app.finance

import android.net.Uri

import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.PolishDateField
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.SkeletonShape
import de.madrasty.app.school.scheduleRead
import androidx.compose.material3.AlertDialog
import androidx.compose.foundation.focusable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.withFrameNanos
import androidx.compose.runtime.key
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.semantics
import de.madrasty.app.ui.PolishRow
import java.time.Instant
import java.time.LocalDate
import kotlinx.coroutines.delay
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.OutlinedTextField
import de.madrasty.app.ui.SchoolInputShape
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import de.madrasty.app.R
import de.madrasty.app.academics.academicRead
import de.madrasty.app.academics.string
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.Submit
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.isolate
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

private data class NativeIssuerStage(val dirty:Boolean=false,val pending:Boolean=false)
private data class NativeIssuePreview(val document:JSONObject,val proposal:JSONObject,val generation:Int)
private fun invoicePreviewCurrent(prepared:JSONObject,now:Long=System.currentTimeMillis()):Boolean=
    runCatching{Instant.parse(prepared.getString("expiresAt")).toEpochMilli()>now}.getOrDefault(false)
private fun nativeIssuePreviewMatches(preview:JSONObject,proposal:JSONObject,now:Long=System.currentTimeMillis()):Boolean{
    if(!invoicePreviewCurrent(preview,now)||preview.optInt("revision")!=1||preview.optString("previewId").isBlank()||
        preview.optString("period")!=proposal.getString("period")||preview.optString("kind")!=proposal.getString("kind"))return false
    val targets=proposal.optJSONArray("studentIds")?.let{ids->(0 until ids.length()).map{ids.getString(it)}.toSet()}
    val rows=preview.financeRows("rows")
    val historicalPayer=proposal.string("historicalPayerId")
    val historicalLines=proposal.optJSONArray("customLineItems")
    return rows.map{it.optString("studentId")}.toSet().size==rows.size&&rows.all{row->
        val id=row.optString("studentId")
        val outcome=row.optString("outcome")
        id.isNotBlank()&&(targets==null||id in targets)&&outcome in previewStates.keys&&
            (outcome!="existing"||row.string("existingId")!=null)&&(outcome!="ready"||
                row.string("payerId")!=null&&row.string("currency")!=null&&row.string("dueDate")!=null&&
                (historicalPayer==null||row.optString("payerId")==historicalPayer&&row.optString("dueDate")==proposal.optString("dueDate")&&row.optString("pricingSource")=="custom_monthly"&&row.isNull("tariffId")&&historicalLines!=null&&row.financeRows("lines").size==historicalLines.length()&&row.financeRows("lines").withIndex().all{(index,line)->val expected=historicalLines.getJSONObject(index);line.optString("titleAr")==expected.optString("titleAr")&&line.optString("titleDe")==expected.optString("titleDe")&&line.optLong("amountMinor")==expected.optLong("amountMinor")})&&
                    row.financeRows("lines").isNotEmpty()&&row.financeRows("lines").fold(java.math.BigInteger.ZERO){sum,line->
                        sum+java.math.BigInteger.valueOf(line.getLong("amountMinor"))
                    }==java.math.BigInteger.valueOf(row.getLong("totalMinor")))
    }
}
private fun nativeIssueBatchMatches(batch:JSONObject,preview:JSONObject):Boolean{
    val rows=preview.financeRows("rows")
    val ready=rows.count{it.optString("outcome")=="ready"}
    val existing=rows.filter{it.optString("outcome")=="existing"}.map{it.optString("existingId")}.toSet()
    val reviewedSkipped=rows.filter{it.optString("outcome") !in setOf("ready","existing")}.associate{it.optString("studentId") to it.optString("outcome")}
    val issued=batch.getJSONArray("issuedIds").let{ids->(0 until ids.length()).map{ids.getString(it)}}
    val prior=batch.getJSONArray("existingIds").let{ids->(0 until ids.length()).map{ids.getString(it)}}
    val skipped=batch.financeRows("skipped")
    if(batch.optString("batchId").isBlank()||issued.size!=ready||issued.any{it.isBlank()}||prior.size!=existing.size||prior.toSet()!=existing||
        (issued+prior).toSet().size!=issued.size+prior.size||skipped.size!=reviewedSkipped.size||
        skipped.map{it.optString("studentId")}.toSet().size!=skipped.size)return false
    return skipped.all{reviewedSkipped[it.optString("studentId")]==it.optString("reason")}
}
private fun invoicePayerReceiptMatches(result:JSONObject,student:String,input:JSONObject):Boolean{
    val revision=input.getInt("revision")+1
    return result.optString("studentId")==student&&result.optInt("revision")==revision&&result.financeRows("designations").any{
        it.optInt("revision")==revision&&it.optString("guardianId")==input.getString("guardianId")&&
            it.optString("effectiveFromMonth")==input.getString("effectiveFromMonth")
    }
}

@Composable
internal fun IssueInvoices(
    model: IdentityViewModel, initialStudent: String?, configureBank: (() -> Unit)?, feeSettings: (String?) -> Unit,
    invoice: (String?, String?) -> Unit, close: () -> Unit, initialPeriod:String?=null, initialCustom:Boolean=false,
) {
    val actor=model.session?.actor?:return
    val context=academicRead("/finance/billing-options"+(initialPeriod?.takeIf(::validBillingMonth)?.let{"?period=$it"}?:""),0){model.financeObject(it)}
    var stage by remember(actor){mutableStateOf(NativeIssuerStage())}
    var discardDestination by remember(actor){mutableStateOf<(() -> Unit)?>(null)}
    val safeFocus=remember{FocusRequester()}
    fun leave(action:()->Unit){
        if(!stage.pending){if(stage.dirty)discardDestination=action else action()}
    }
    if(discardDestination!=null){
        LaunchedEffect(safeFocus){withFrameNanos{};runCatching{safeFocus.requestFocus()}}
        AlertDialog(onDismissRequest={discardDestination=null},text={Text(stringResource(R.string.publish_unsaved_changes))},
            confirmButton={TextButton(enabled=!stage.pending,onClick={
                if(!stage.pending){val destination=discardDestination;discardDestination=null;destination?.invoke()}
            }){Text(stringResource(R.string.publish_discard_changes))}},
            dismissButton={TextButton(modifier=Modifier.focusRequester(safeFocus),onClick={discardDestination=null}){Text(stringResource(R.string.cancel))}})
    }
    FinancePage(R.string.fee_issue,{leave(close)},backEnabled=!stage.pending){
        TextButton(enabled=!stage.pending,onClick={leave{feeSettings(null)}}){Text(stringResource(R.string.fee_settings))}
        TextButton(enabled=!stage.pending,onClick={leave{invoice(null,null)}}){Text(stringResource(R.string.fee_invoices))}
        AsyncSurface(context,SkeletonShape.Settings){settings->
            key(actor){
                InvoiceIssueForm(model,settings,initialStudent,configureBank?.let{action->{leave(action)}},
                    {student->leave{feeSettings(student)}},{id,month->leave{invoice(id,month)}},initialCustom,
                    accountCurrent={model.session?.actor==actor},onStage={stage=it})
            }
        }
    }
}

@Composable
private fun InvoiceIssueForm(
    model:IdentityViewModel,initial:JSONObject,initialStudent:String?,configureBank:(()->Unit)?,feeSettings:(String?)->Unit,
    invoice:(String?,String?)->Unit,initialCustom:Boolean,accountCurrent:()->Boolean,onStage:(NativeIssuerStage)->Unit,
){
    val firstMonth=initial.getString("period")
    var month by remember(firstMonth){mutableStateOf(firstMonth)}
    var manual by remember{mutableStateOf(false)}
    var customMonthly by remember{mutableStateOf(initialCustom)}
    val customAmount=manual||customMonthly
    var scopeMode by remember(initialStudent){mutableStateOf("student")}
    val explicit=scopeMode=="student"
    var missing by remember{mutableStateOf(false)}
    var selected by remember(initialStudent){mutableStateOf(listOfNotNull(initialStudent))}
    var classId by remember{mutableStateOf<String?>(null)}
    var dueDate by remember{mutableStateOf("")}
    var source by remember{mutableStateOf<String?>(null)}
    var lines by remember{mutableStateOf(listOf(DraftFeeLine()))}
    var preview by remember{mutableStateOf<NativeIssuePreview?>(null)}
    var receipt by remember{mutableStateOf<Pair<String,JSONObject>?>(null)}
    var refresh by remember{mutableIntStateOf(0)}
    var currentGeneration by remember{mutableIntStateOf(0)}
    var stale by remember{mutableStateOf(false)}
    var issueBusy by remember{mutableStateOf(false)}
    var inlineBusy by remember{mutableStateOf(false)}
    var inlineDirty by remember{mutableStateOf(false)}
    var payerRepaired by remember{mutableStateOf(false)}
    var editingPupil by remember{mutableStateOf<String?>(null)}
    var nativeIssueError by remember{mutableStateOf<Int?>(null)}
    val receiptFocus=remember{FocusRequester()}
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    val validMonth=validBillingMonth(month)
    val historical=validMonth&&month<initial.getString("schoolMonth")
    val historicalCustom=historical&&customMonthly
    val historicalStudent=selected.singleOrNull()
    var historicalGuardian by remember(month,historicalStudent){mutableStateOf("")}
    var historicalReason by remember(month,historicalStudent){mutableStateOf("")}
    val ar=LocalConfiguration.current.locales[0].language=="ar"
    val prepared=preview?.document
    val dirty=receipt==null&&(inlineDirty||preview!=null||month!=firstMonth||manual||customMonthly!=initialCustom||!explicit||
        selected!=listOfNotNull(initialStudent)||classId!=null||dueDate.isNotBlank()||historicalGuardian.isNotBlank()||historicalReason.isNotBlank()||customAmount&&lines!=listOf(DraftFeeLine()))
    SideEffect{onStage(NativeIssuerStage(dirty,issueBusy||inlineBusy))}
    val finished=receipt
    if(finished!=null){
        val(resultPeriod,result)=finished
        val ids=result.getJSONArray("issuedIds")
        LaunchedEffect(finished){withFrameNanos{};runCatching{receiptFocus.requestFocus()}}
        Text(stringResource(R.string.fee_batch_result,ids.length(),result.getJSONArray("existingIds").length(),result.getJSONArray("skipped").length()),
            Modifier.focusRequester(receiptFocus).focusable().semantics{heading();liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.titleLarge)
        TextButton(onClick={if(ids.length()==1)invoice(ids.getString(0),null)else invoice(null,resultPeriod)}){Text(stringResource(R.string.fee_invoices))}
        TextButton(onClick={receipt=null;preview=null;stale=false;nativeIssueError=null;source=null;lines=listOf(DraftFeeLine());selected=emptyList();classId=null;scopeMode="student"}){
            Text(stringResource(R.string.fee_issue))
        }
        return
    }
    ActiveTask(preventBack=issueBusy||inlineBusy)
    fun touch(){currentGeneration++;stale=false;nativeIssueError=null}
    fun markExpired(){stale=true}
    suspend fun commit(claim:NativeIssuePreview){
        check(accountCurrent()&&claim.generation==currentGeneration&&nativeIssuePreviewMatches(claim.document,claim.proposal))
        val input=JSONObject().put("previewId",claim.document.getString("previewId")).put("revision",claim.document.getInt("revision"))
        try{
            val result=model.schoolCommand(attempts,"/finance/invoice-batches","POST",input){value->
                check(accountCurrent()&&nativeIssueBatchMatches(value,claim.document))
            }
            if(!accountCurrent()||claim.generation!=currentGeneration)return
            receipt=claim.document.getString("period") to result
            preview=null;stale=false;refresh++
        }catch(error:HttpFailure){
            if(error.status!=409)throw error
            preview=null;stale=true;refresh++
        }
    }
    if(stale)Text(stringResource(R.string.fee_stale),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    nativeIssueError?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
    if(prepared!=null){
        val claim=requireNotNull(preview)
        LaunchedEffect(prepared,issueBusy){
            if(!issueBusy){val wait=(Instant.parse(prepared.getString("expiresAt")).toEpochMilli()-System.currentTimeMillis()).coerceAtLeast(0)
                delay(wait);markExpired()}
        }
        claim.proposal.string("historicalReason")?.let{Text((if(ar)"المصدر" else "Nachweis")+" · "+isolate(it),style=MaterialTheme.typography.bodyMedium)}
        InvoiceIssueReview(model,prepared,initial.getString("schoolMonth"),feeSettings,invoice,editingPupil,
            canChange=!issueBusy&&!inlineBusy,accountCurrent=accountCurrent,
            selectPayer={editingPupil=it},onPayerStage={isDirty,isBusy->inlineDirty=isDirty;inlineBusy=isBusy},
            repaired={editingPupil=null;inlineDirty=false;inlineBusy=false;preview=null;refresh++;touch();payerRepaired=true})
        TextButton(enabled=!issueBusy&&editingPupil==null,onClick={preview=null;touch()}){Text(stringResource(R.string.fee_edit))}
        val eligible=prepared.financeRows("rows").any{it.getString("outcome")=="ready"}
        Submit(eligible&&!stale&&editingPupil==null&&!inlineBusy&&invoicePreviewCurrent(prepared),R.string.fee_confirm,success=null,
            onPendingChange={issueBusy=it},failureLabel=R.string.fee_save_failed){
            if(!invoicePreviewCurrent(prepared)){markExpired();return@Submit}
            commit(claim)
        }
        return
    }
    if(payerRepaired)Text(if(LocalConfiguration.current.locales[0].language=="ar")"تم حفظ مسؤول السداد. أعد معاينة الفاتورة لنفس الفترة قبل إصدارها." else "Zahler gespeichert. Berechne die Vorschau für denselben Zeitraum erneut, bevor du ausstellst.",Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium)
    FinanceMonthPicker(month,defaultPeriod=firstMonth,enabled=!issueBusy){if(it!=month){month=it;classId=null;dueDate="";touch()}}
    if(historical&&!customAmount)Text(if(ar)"الرسوم الشهرية العادية تعتمد على البيانات السابقة المسجّلة. إذا كانت ناقصة اختر فاتورة شهرية تاريخية يدوية." else "Regulär werden nur vorhandene historische Daten verwendet. Fehlen diese, wähle die manuelle historische Monatsrechnung.",style=MaterialTheme.typography.bodyMedium)
    FlowRow {
        FilterChip(!customAmount,{manual=false;customMonthly=false;scopeMode="student";classId=null;selected=listOfNotNull(initialStudent);touch()},
            enabled=!issueBusy,label={Text(stringResource(R.string.fee_monthly))})
        FilterChip(customMonthly,{manual=false;customMonthly=true;scopeMode="student";classId=null;missing=false;selected=listOfNotNull(initialStudent);touch()},
            enabled=!issueBusy,label={Text(if(historical)if(ar)"فاتورة شهرية تاريخية يدوية" else "Historische Monatsrechnung (manuell)" else stringResource(R.string.fee_custom_monthly))})
        FilterChip(manual,{manual=true;customMonthly=false;scopeMode="student";classId=null;missing=false;selected=listOfNotNull(initialStudent);touch()},
            enabled=!issueBusy,label={Text(stringResource(R.string.fee_manual))})
    }
    if(historicalCustom)Text(if(ar)"سجّل المبلغ الحقيقي وتاريخ الاستحقاق من السجلات السابقة. لن يتم تعديل القيد أو مسؤول السداد أو الرسوم السابقة، ولن يتم تسجيل سداد تلقائي." else "Betrag und Fälligkeit anhand der Originalunterlagen erfassen. Keine Änderung der früheren Einschreibung, Tarife oder Zahler; keine automatische Zahlung.",style=MaterialTheme.typography.bodyMedium)
    if(manual)Text(if(ar)"تكلفة إضافية موثقة فقط، وليست بديلًا عن اشتراك شهري مفقود." else "Nur belegte Zusatzkosten, kein Ersatz für fehlende Monatsrechnungen.",style=MaterialTheme.typography.bodyMedium)
    val dueStart=month.takeIf(::validBillingMonth)?.let{LocalDate.parse("$it-01")}
    PolishDateField(R.string.fee_due,dueDate,initialMonth=dueStart,enabled=!issueBusy,adaptiveDialog=true,
        allowedDate={customAmount||dueStart==null||it.year==dueStart.year&&it.month==dueStart.month}){dueDate=it;touch()}
    if(!validMonth)return
    val options=academicRead("/finance/billing-options?period=$month",refresh){model.financeObject(it)}
    AsyncSurface(options,SkeletonShape.Settings){data->
        if(data.optString("period")!=month){AsyncSurface<JSONObject>(AsyncState.Error({refresh++}),SkeletonShape.Settings){};return@AsyncSurface}
        if(!data.getBoolean("bankReady")){
            Text(stringResource(R.string.finance_bank_empty))
            configureBank?.let{TextButton(enabled=!issueBusy,onClick=it){Text(stringResource(R.string.finance_bank))}}
        }
        if(!customAmount)FlowRow{
            FilterChip(scopeMode=="student",{scopeMode="student";classId=null;touch()},enabled=!issueBusy,label={Text(if(ar)"طالب" else "Ein Schüler")})
            FilterChip(scopeMode=="class",{scopeMode="class";classId=null;touch()},enabled=!issueBusy,label={Text(if(ar)"فصل" else "Eine Klasse")})
            FilterChip(scopeMode=="school",{scopeMode="school";classId=null;touch()},enabled=!issueBusy,label={Text(if(ar)"كل الطلاب" else "Alle Schüler")})
        }
        val classes=data.financeRows("classes")
        if(scopeMode=="class"){if(classes.isEmpty())Text(if(ar)"لا توجد فصول لهذا الشهر" else "Keine Klasse für diesen Monat") else InvoiceClassFilter(classes,classId,enabled=!issueBusy,includeAll=false){if(!issueBusy){classId=it;touch()}}}
        if(explicit){
            if(!customAmount)FilterChip(missing,{missing=!missing;touch()},enabled=!issueBusy,label={Text(stringResource(R.string.fee_missing))})
            Text(stringResource(R.string.fee_selected,selected.size))
            if(selected.isNotEmpty())TextButton(enabled=!issueBusy,onClick={selected=emptyList();touch()}){Text(stringResource(R.string.clear_filter))}
            PupilFinancePicker(model,month,classId,!customAmount&&missing,refresh){pupil->
                val id=pupil.getString("id")
                FilterChip(id in selected,{selected=if(id in selected)selected-id else listOf(id);touch()},enabled=!issueBusy,label={Text(currentPupilFinanceLabel(pupil))})
            }
        }
        val currency=data.string("currency")
        if(customAmount)FeeLineFields(lines,{if(!issueBusy){lines=it;touch()}},currency)
        val manualLines=if(customAmount)feeLineInput(lines,currency) else null
        val historicalRead:AsyncState<JSONObject> = if(historicalCustom&&historicalStudent!=null)scheduleRead("/finance/children/${Uri.encode(historicalStudent)}/payer",refresh,{path->model.financeObject(path).also{check(it.optString("studentId")==historicalStudent)}},retainConfirmed=true,retainedScope=model.session?.actor) else AsyncState.Empty()
        val historicalProfile=(historicalRead as? AsyncState.Ready)?.content?.takeIf{it.optString("studentId")==historicalStudent}
        val historicalDesignation=historicalProfile?.financeRows("designations")?.sortedWith(compareByDescending<JSONObject>{it.getString("effectiveFromMonth")}.thenByDescending{it.getInt("revision")})?.let{versions->versions.firstOrNull{it.getString("effectiveFromMonth")<=month}?:versions.firstOrNull{it.getString("effectiveFromMonth")<=initial.getString("schoolMonth")}}
        val historicalChoice=historicalProfile?.financeRows("choices")?.firstOrNull{it.optString("id")==historicalDesignation?.optString("guardianId")}
        val historicalReady=!historicalCustom||historicalChoice!=null&&historicalGuardian==historicalChoice.optString("id")&&historicalReason.trim().length>=3
        if(historicalCustom&&historicalStudent!=null){
            Text(if(ar)"أساس الفاتورة التاريخية" else "Historischer Nachweis",style=MaterialTheme.typography.titleMedium)
            if(historicalProfile==null)AsyncSurface(historicalRead,SkeletonShape.Detail){}
            else if(historicalChoice==null){
                Text(if(ar)"لا يوجد مسؤول سداد مؤكد بتعيين محفوظ." else "Kein bestätigter Zahler mit gespeicherter Zuordnung.")
                TextButton(enabled=!issueBusy,onClick={feeSettings(historicalStudent)}){Text(if(ar)"راجع مسؤول السداد الحالي" else "Aktuelle Zahlerzuordnung prüfen")}
            }else{
                PolishRow(title=isolate(historicalChoice.getString("displayName")),subtitle=(if(ar)"تعيين مسؤول السداد من" else "Zahlerzuordnung gültig ab")+" · "+isolate(historicalDesignation!!.getString("effectiveFromMonth")),selected=historicalGuardian==historicalChoice.getString("id"),enabled=!issueBusy,onClick={historicalGuardian=historicalChoice.getString("id");touch()})
            }
            OutlinedTextField(historicalReason,{historicalReason=it.take(500);touch()},modifier=Modifier.fillMaxWidth(),enabled=!issueBusy,shape=SchoolInputShape(),label={Text(if(ar)"مصدر المبلغ / ملاحظة إثبات" else "Quelle / Nachweis der Forderung")})
        }
        val targetReady=when(scopeMode){"student"->selected.isNotEmpty();"class"->classId!=null&&classes.any{it.getString("id")==classId};"school"->true;else->false}
        val ready=historicalReady&&targetReady&&
            (!customAmount||selected.size==1&&manualLines!=null&&validFinanceDate(dueDate))&&
            (dueDate.isEmpty()||(validFinanceDate(dueDate)&&(customAmount||dueDate.startsWith("$month-"))))
        Submit(ready,R.string.fee_preview,success=null,
            onPendingChange={issueBusy=it},failureLabel=R.string.fee_save_failed){
            check(accountCurrent())
            val generation=currentGeneration
            val input=JSONObject().put("period",month).put("kind",if(manual)"manual" else "monthly")
            if(!customAmount&&scopeMode=="class")classId?.let{input.put("classId",it)}
            if(dueDate.isNotEmpty())input.put("dueDate",dueDate)
            if(explicit)input.put("studentIds",JSONArray(selected))
            if(customMonthly)input.put("customLineItems",manualLines)
            if(historicalCustom){check(historicalReady);input.put("historicalPayerId",historicalGuardian).put("historicalReason",historicalReason.trim())}
            if(manual){
                val id=source?:UUID.randomUUID().toString().also{source=it}
                input.put("chargeSourceId",id).put("lineItems",manualLines)
            }
            stale=false;nativeIssueError=null;receipt=null
            val calculated=model.financeObject("/finance/invoice-previews",input)
            if(!accountCurrent()||generation!=currentGeneration)return@Submit
            if(!nativeIssuePreviewMatches(calculated,input)){nativeIssueError=R.string.fee_save_failed;return@Submit}
            val claim=NativeIssuePreview(calculated,input,generation)
            payerRepaired=false
            preview=claim
        }
    }
}

@Composable
private fun InvoiceClassFilter(classes:List<JSONObject>,classId:String?,enabled:Boolean,includeAll:Boolean=true,change:(String?)->Unit) {
    if (classes.isEmpty()) return
    Text(stringResource(R.string.fee_classes), style = MaterialTheme.typography.titleMedium)
    if(includeAll)FilterChip(classId == null, { change(null) }, enabled=enabled,label = { Text(stringResource(R.string.fee_all_classes)) })
    val ar = LocalConfiguration.current.locales[0].language == "ar"
    for (item in classes) {
        val id = item.getString("id")
        FilterChip(classId == id, { change(id) }, enabled=enabled,label = {
            Text(isolate(item.getString("code")) + " · " + isolate(item.getString(if (ar) "nameAr" else "nameDe")))
        })
    }
}

@Composable
private fun InvoiceIssueReview(model:IdentityViewModel,preview:JSONObject,firstMonth:String,feeSettings:(String?)->Unit,
    invoice:(String?,String?)->Unit,editingPupil:String?,canChange:Boolean,accountCurrent:()->Boolean,
    selectPayer:(String?)->Unit,onPayerStage:(Boolean,Boolean)->Unit,repaired:()->Unit){
    Text(stringResource(R.string.fee_preview)+" · "+isolate(preview.getString("period")),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
    val rows=preview.financeRows("rows")
    val counts=rows.groupingBy{it.getString("outcome")}.eachCount()
    val readyTotals=rows.filter{it.getString("outcome")=="ready"}.groupBy{it.getString("currency")}
        .mapValues{(_,items)->items.fold(java.math.BigInteger.ZERO){sum,row->
            sum+java.math.BigInteger.valueOf(row.getLong("totalMinor"))}}
    val payerBlockers=(counts["payer_missing"]?:0)+(counts["payer_inactive"]?:0)
    val stoppedCount=counts["stopped"]?:0
    val existingCount=counts["existing"]?:0
    val readyCount=counts["ready"]?:0
    val other=rows.size-readyCount-payerBlockers-stoppedCount-existingCount
    if(rows.isNotEmpty()){
        FinanceDocumentGroup{
            Text(stringResource(R.string.fee_ready)+" · "+isolate(readyCount.toString()))
            Text(stringResource(R.string.fee_payer_missing)+" / "+stringResource(R.string.fee_payer_inactive)+" · "+isolate(payerBlockers.toString()))
            Text(stringResource(R.string.fee_stopped)+" · "+isolate(stoppedCount.toString()))
            Text(stringResource(R.string.fee_existing)+" · "+isolate(existingCount.toString()))
            if(other>0)Text(if(LocalConfiguration.current.locales[0].language=="ar")"أسباب أخرى تمنع الإصدار · "+isolate(other.toString()) else "Weitere Ausstellungshindernisse · "+isolate(other.toString()))
            for((currency,total) in readyTotals){
                val scale=java.util.Currency.getInstance(currency).defaultFractionDigits.coerceAtLeast(0)
                val amount=java.math.BigDecimal(total,scale).toPlainString()
                Text(stringResource(R.string.fee_total)+" · "+isolate(amount+" "+currency),
                    modifier=Modifier.testTag("finance-preview-summary-total-$currency"),style=MaterialTheme.typography.titleMedium)
            }
        }
    }
    if(rows.isEmpty())Text(stringResource(R.string.empty))
    for(row in rows)key(row.getString("studentId")){
        FinanceDocumentGroup{
            Text(pupilFinanceLabel(row),style=MaterialTheme.typography.titleMedium)
            val outcome=row.getString("outcome")
            Text(stringResource(previewStates[outcome]?:R.string.generic_error))
            row.string("payerName")?.let{Text(stringResource(R.string.fee_payer)+" · "+isolate(it))}
            row.string("dueDate")?.let{Text(stringResource(R.string.fee_due)+" · "+isolate(it))}
            row.string("currency")?.takeIf{row.getJSONArray("lines").length()>0}?.let{currency->
                FeeLineSummary(row.financeRows("lines"),currency)
                Text(stringResource(R.string.fee_total)+" · "+financeMoney(row.getLong("totalMinor"),currency),
                    modifier=Modifier.testTag("finance-preview-pupil-total-${row.getString("studentId")}"))
            }
            val historical=preview.getString("period")<firstMonth
            val ar=LocalConfiguration.current.locales[0].language=="ar"
            if(historical&&outcome in setOf("payer_missing","payer_inactive"))Text(if(ar)"لا يمكن تغيير مسؤول السداد لشهر سابق. راجع السجلات التاريخية الأصلية." else "Kein rückwirkender Zahlerwechsel. Historische Zahlerzuordnung anhand der Originalunterlagen klären.")
            if(!historical&&outcome in setOf("payer_missing","payer_inactive")){
                val student=row.getString("studentId")
                if(editingPupil==student)InlineIssuePayer(model,student,preview.getString("period"),firstMonth,accountCurrent,onPayerStage,
                    close={onPayerStage(false,false);selectPayer(null)},repaired=repaired)
                else if(editingPupil==null)TextButton(enabled=canChange,onClick={selectPayer(student)}){Text(stringResource(R.string.fee_payer))}
            }
            if(outcome=="tariff_missing"&&historical)Text(if(ar)"لا توجد رسوم شهرية مسجّلة لهذا الشهر. راجع التعريفة التاريخية الفعلية." else "Für diesen Monat ist kein Beitrag hinterlegt. Den damaligen Beitrag belegen; heutige Tarife nicht rückwirkend übernehmen.")
            else if(outcome=="tariff_missing")TextButton(enabled=canChange,onClick={feeSettings(null)}){Text(stringResource(R.string.fee_tariffs))}
            if(outcome=="not_enrolled"&&historical)Text(if(ar)"راجع تاريخ القيد الحقيقي في ملف الطالب قبل الإصدار." else "Tatsächlichen Einschreibungszeitraum im Schülerprofil prüfen.")
            row.string("existingId")?.let{id->TextButton(enabled=canChange,onClick={invoice(id,null)}){Text(stringResource(R.string.fee_open_invoice))}}
        }
    }
}

@Composable
private fun InlineIssuePayer(model:IdentityViewModel,studentId:String,month:String,firstMonth:String,accountCurrent:()->Boolean,
    onStage:(Boolean,Boolean)->Unit,close:()->Unit,repaired:()->Unit){
    var refresh by remember{mutableIntStateOf(0)}
    val read=scheduleRead("/finance/children/${Uri.encode(studentId)}/payer",refresh,{path->
        model.financeObject(path).also{check(it.optString("studentId")==studentId)}
    },retainConfirmed=true,retainedScope=model.session?.actor)
    AsyncSurface(read,SkeletonShape.Settings){profile->
        val choices=profile.financeRows("choices")
        val starting=remember{choices.singleOrNull()?.getString("id")}
        val revision=profile.getInt("revision")
        val initialRevision=remember{revision}
        var payer by remember{mutableStateOf(starting)}
        var busy by remember{mutableStateOf(false)}
        var discard by remember{mutableStateOf(false)}
        var failure by remember{mutableStateOf(false)}
        val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
        val dirty=payer!=starting
        val valid=read is AsyncState.Ready&&revision==initialRevision&&accountCurrent()&&month>=firstMonth
        SideEffect{onStage(dirty,busy)}
        if(discard)AlertDialog(onDismissRequest={discard=false},text={Text(stringResource(R.string.publish_unsaved_changes))},
            confirmButton={TextButton(onClick=close){Text(stringResource(R.string.publish_discard_changes))}},
            dismissButton={TextButton(onClick={discard=false}){Text(stringResource(R.string.cancel))}})
        if(choices.isEmpty())Text(stringResource(R.string.fee_payer_missing))
        else{
            Column(Modifier.selectableGroup()){
                choices.forEach{choice->
                    val id=choice.getString("id")
                    PolishRow(title=isolate(choice.getString("displayName")),subtitle=if(choice.optBoolean("activeAccount")) null else stringResource(R.string.fee_payer_inactive),selected=payer==id,enabled=valid&&!busy,onClick={payer=id})
                }
            }
            if(revision!=initialRevision||failure)Text(stringResource(R.string.conflict),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
            Submit(valid&&choices.any{it.optString("id")==payer},success=null,onPendingChange={busy=it;onStage(dirty,it)},failureLabel=R.string.fee_save_failed){
                check(accountCurrent())
                val input=JSONObject().put("guardianId",payer).put("effectiveFromMonth",month).put("revision",revision)
                try{
                    model.schoolCommand(attempts,"/finance/children/$studentId/payer","PUT",input){result->
                        check(accountCurrent()&&invoicePayerReceiptMatches(result,studentId,input))
                    }
                    if(accountCurrent())repaired()
                }catch(e:HttpFailure){if(e.status!=409)throw e;failure=true;refresh++}
            }
        }
        TextButton(enabled=!busy,onClick={if(dirty)discard=true else close()}){Text(stringResource(R.string.cancel))}
    }
}

private val previewStates = mapOf(
    "ready" to R.string.fee_ready, "existing" to R.string.fee_existing, "stopped" to R.string.fee_stopped,
    "not_enrolled" to R.string.fee_not_enrolled, "payer_missing" to R.string.fee_payer_missing,
    "payer_inactive" to R.string.fee_payer_inactive, "bank_missing" to R.string.finance_bank_empty,
    "tariff_missing" to R.string.fee_tariff_missing, "currency_mismatch" to R.string.fee_currency_mismatch,
    "monthly_charge" to R.string.fee_duplicate_charge,
)
