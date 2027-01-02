package de.madrasty.app.attendance

import de.madrasty.app.documents.SelectedScopedDocument
import de.madrasty.app.documents.ScopedAttachmentPicker
import de.madrasty.app.documents.ScopedAttachmentDownload
import de.madrasty.app.documents.stageScopedDocument

import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.SchoolInputColors
import de.madrasty.app.ui.SkeletonShape
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.material3.OutlinedTextField
import androidx.compose.runtime.key
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import de.madrasty.app.ui.PolishDetailHeader
import androidx.compose.foundation.layout.heightIn
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import de.madrasty.app.R
import de.madrasty.app.api.decodeData
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.Submit
import de.madrasty.app.school.scheduleRead
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.school.tableRows
import de.madrasty.app.school.timetableObject
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.isolate
import de.madrasty.app.ui.formatSchoolDate
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONObject
import java.time.LocalDate
import java.time.format.TextStyle
import java.time.Instant
import java.util.UUID

private fun excuseNote(value:JSONObject?)=value?.takeUnless{it.isNull("note")}?.optString("note").orEmpty()

private val outcomes=mapOf("pending" to R.string.excuse_received,"withdrawn" to R.string.excuse_withdrawn,"superseded" to R.string.attendance_arrival)

@Composable
fun FamilyExcuseScreen(model:IdentityViewModel,child:String,initialDate:String?=null,close:()->Unit) {
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    val attempts=remember(child) { mutableMapOf<String,Pair<String,String>>() }
    var day by remember(child,initialDate){mutableStateOf(initialDate.orEmpty())}
    val coroutine=rememberCoroutineScope()
    val writes=remember(child){Mutex()}
    var records by remember(child){mutableStateOf(emptyMap<String,JSONObject>())}
    var storageFailed by remember(child){mutableStateOf(false)}
    var withdraw by remember(child,day){mutableStateOf<JSONObject?>(null)}
    var withdrawPending by remember(child,day){mutableStateOf(false)}
    var sendPending by remember(child,day){mutableStateOf(false)}
    var cachedExcusePending by remember(child,day){mutableStateOf(false)}
    var cachedExcuseFailed by remember(child,day){mutableStateOf(false)}
    var discardCachedExcuse by remember(child,day){mutableStateOf(false)}
    val writePending=sendPending||withdrawPending||cachedExcusePending
    fun leaveCached(action:()->Unit){
        if(writePending)return
        if(cachedExcuseFailed){discardCachedExcuse=true;return}
        action()
    }
    var withdrawReturn by remember(child,day){mutableStateOf<String?>(null)}
    val withdrawOpener=remember(child,day){FocusRequester()}
    val historyFocus=remember(child,day){FocusRequester()}
    val childHeadingFocus=remember(child,day){FocusRequester()}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    var sendError by remember(child,day){mutableStateOf<Int?>(null)}
    var reasonError by remember(child,day){mutableStateOf(false)}
    var reasonErrorSequence by remember(child,day){mutableStateOf(0)}
    val reasonFocus=remember(child,day){FocusRequester()}
    var refresh by remember(child){mutableStateOf(0)}
    val base="/children/$child/attendance/excuses"
    val result=scheduleRead(base+if(day.isEmpty())"" else "?date=$day",refresh+model.attendanceNetworkRevision,model::timetableObject,retainConfirmed=true,retainedScope=model.session?.actor)
    val confirmed=(result as? AsyncState.Ready)?.content
    val ready=result is AsyncState.Ready&&confirmed?.getString("schoolDate")?.let{day.isEmpty()||day==it}==true
    val visibleData=(result as? AsyncState.WithContent)?.content
    val visibleReceipts=visibleData?.getJSONArray("receipts")?.tableRows().orEmpty()
    fun closeWithdraw(id:String){
        withdrawReturn=id
        withdraw=null
    }
    LaunchedEffect(withdrawReturn,withdraw,writePending,ready,windowFocused){
        val id=withdrawReturn?:return@LaunchedEffect
        if(ready&&windowFocused&&withdraw==null&&!writePending){
            val requester=when{
                visibleReceipts.any{it.getString("id")==id&&it.getBoolean("withdrawable")}->withdrawOpener
                visibleReceipts.isNotEmpty()->historyFocus
                else->childHeadingFocus
            }
            withFrameNanos{}
            if(runCatching{requester.requestFocus()}.getOrDefault(false))withdrawReturn=null
        }
    }
    val uiLocale=androidx.compose.ui.platform.LocalConfiguration.current.locales[0]
    val language=uiLocale.language
    suspend fun persist(record:JSONObject):Boolean{
        val date=record.getString("schoolDate")
        records=records+(date to record)
        val saved=writes.withLock{model.saveAttendanceDraft(familyDraftSlot(child,date),record)}
        storageFailed=!saved
        return saved
    }
    LaunchedEffect(confirmed){
        if(confirmed!=null){
            val date=confirmed.getString("schoolDate")
            val current=records[date]?:model.readAttendanceDraft(familyDraftSlot(child,date))
            val attempt=current?.optJSONObject("inFlight")
            val sent=attempt!=null&&confirmed.getJSONArray("receipts").tableRows().any{
                it.getString("state")=="pending"&&it.getString("reason")==attempt.getString("reason")&&excuseNote(it)==excuseNote(attempt)&&it.optJSONObject("document")?.optString("id")==attempt.optString("documentId").takeIf(String::isNotEmpty)
            }
            val expiry=model.session?.expiresAt?.let{Instant.parse(it).toEpochMilli()}?:return@LaunchedEffect
            val value=JSONObject().put("kind","excuse").put("child",confirmed.getJSONObject("child")).put("schoolDate",date)
                .put("validUntil",expiry).put("confirmedAt",Instant.now().toString()).put("teachingDay",confirmed.getBoolean("teachingDay"))
                .put("reason",if(sent)"" else current?.optString("reason").orEmpty()).put("note",if(sent)"" else excuseNote(current)).putOpt("inFlight",if(sent)null else attempt)
            persist(value)
        }
    }
    var fallback by remember(child,day,model.session?.actor){mutableStateOf<JSONObject?>(null)}
    LaunchedEffect(result is AsyncState.Forbidden) {
        if(result is AsyncState.Forbidden){
            cachedExcusePending=false;cachedExcuseFailed=false;discardCachedExcuse=false
            fallback=null
            records=emptyMap()
            sendError=null
            reasonError=false
            withdraw=null
            withdrawReturn=null
            writes.withLock{model.purgeAttendanceDrafts("excuse/$child/")}
        }
    }
    LaunchedEffect(result is AsyncState.Error,day){
        if(result is AsyncState.Error){
            fallback=if(day.isNotEmpty())model.readAttendanceDraft(familyDraftSlot(child,day))
            else model.listAttendanceDrafts().firstOrNull{it.first.startsWith("excuse/$child/")}?.second
        }
    }
    DisposableEffect(lifecycle) {
        val observer=LifecycleEventObserver { _,event -> if(event==Lifecycle.Event.ON_RESUME)refresh++ }
        lifecycle.addObserver(observer)
        onDispose { lifecycle.removeObserver(observer) }
    }
    BackHandler{leaveCached(close)}
    if(discardCachedExcuse){
        val focus=remember{FocusRequester()}
        LaunchedEffect(focus){withFrameNanos{};runCatching{focus.requestFocus()}}
        AlertDialog(onDismissRequest={discardCachedExcuse=false},title={Text(stringResource(R.string.publish_unsaved_changes))},
            confirmButton={TextButton(onClick={discardCachedExcuse=false;close()}){Text(stringResource(R.string.publish_discard_changes))}},
            dismissButton={TextButton(modifier=Modifier.focusRequester(focus),onClick={discardCachedExcuse=false}){Text(stringResource(R.string.cancel))}})
    }
    Box(Modifier.fillMaxSize().safeDrawingPadding().imePadding(),contentAlignment=Alignment.TopCenter){
    Column(Modifier.widthIn(max=760.dp).fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement=Arrangement.spacedBy(24.dp)) {
        PolishDetailHeader(R.string.excuse_title,{leaveCached(close)},backEnabled=!writePending)
        val cached=fallback
        if(cached!=null&&result !is AsyncState.Forbidden&&(result is AsyncState.Error||result is AsyncState.InitialLoading||cachedExcusePending||cachedExcuseFailed)){
            val date=cached.getString("schoolDate")
            CachedAttendanceEditor(model,familyDraftSlot(child,date),cached,language,onStorageStatus={pending,failed->
                cachedExcusePending=pending;cachedExcuseFailed=failed
            }){updated->records=records+(date to updated)}
            val retryCached=(result as? AsyncState.Error)?.retry
            SchoolButton(stringResource(R.string.excuse_reconnect),onClick={retryCached?.invoke()},enabled=retryCached!=null&&!cachedExcusePending&&!cachedExcuseFailed,
                busy=result is AsyncState.InitialLoading,reserveBusy=true,busyLabel=stringResource(R.string.loading))
        }else AsyncSurface(result,shape=SkeletonShape.Excuse){ data->
            val date=data.getString("schoolDate")
            val current=records[date]
            val reason=current?.optString("reason").orEmpty()
            val note=excuseNote(current)
            val receipts=data.getJSONArray("receipts").tableRows()
            val teaching=data.getBoolean("teachingDay")
            val lessonDates=data.optJSONArray("lessonDates")?.let{rows->List(rows.length(),rows::getString)}.orEmpty()
            val canSend=ready&&lessonDates.contains(date)
            fun lessonLabel(value:String)=LocalDate.parse(value).dayOfWeek.getDisplayName(TextStyle.FULL,uiLocale)+", "+formatSchoolDate(value,uiLocale)
            var datesOpen by remember(child,date){mutableStateOf(false)}
            var detailsOpen by remember(child,date){mutableStateOf(false)}
            var sentDate by remember(child,date){mutableStateOf<String?>(null)}
            LaunchedEffect(ready,receipts.any{it.getString("state")=="pending"}){
                if(ready&&receipts.none{it.getString("state")=="pending"})sentDate=null
            }
            var attachment by remember(child,date,model.session?.actor){mutableStateOf<SelectedScopedDocument?>(null)}
            PolishGroup {
                Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(4.dp)) {
                    Text(isolate(data.getJSONObject("child").getString("displayName")),Modifier.focusRequester(childHeadingFocus).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
                    if(lessonDates.isEmpty())Text(if(language=="ar")"لا توجد أيام دراسة متاحة." else "Keine verfügbaren Unterrichtstage.")
                    else Box{
                        TextButton(enabled=ready&&!writePending&&!cachedExcuseFailed,onClick={datesOpen=true},modifier=Modifier.fillMaxWidth().heightIn(min=56.dp)){
                            Text(stringResource(R.string.excuse_date)+" · "+(if(lessonDates.contains(date))isolate(lessonLabel(date)) else if(language=="ar")"اختر يوم الدراسة" else "Unterrichtstag auswählen")+" ⌄")
                        }
                        DropdownMenu(expanded=datesOpen&&ready&&!writePending,onDismissRequest={datesOpen=false}){
                            lessonDates.forEach{next->DropdownMenuItem(text={Text(isolate(lessonLabel(next)))},onClick={
                                datesOpen=false;if(ready&&!writePending&&lessonDates.contains(next))day=next
                            })}
                        }
                    }
                    if(receipts.isNotEmpty())Text(isolate(formatSchoolDate(date,uiLocale)),style=MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings="tnum"),color=MaterialTheme.colorScheme.onSurfaceVariant)
                    if(sentDate==date&&receipts.none{it.getString("state")=="pending"})ExcuseNotice(R.string.excuse_received)
                }
            }
            if(storageFailed)ExcuseNotice(R.string.offline_storage_failed,error=true)
            if(!teaching&&receipts.isNotEmpty())ExcuseNotice(R.string.excuse_closed)
            if(current!=null && teaching && lessonDates.contains(date) && sentDate!=date && receipts.none {it.getString("state")=="pending"}){
                ActiveTask()
                PolishGroup {
                    Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(16.dp)) {
                        Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(4.dp)) {
                            OutlinedTextField(reason,{ updated ->
                                if(reasonError){reasonError=false;sendError=null}
                                coroutine.launch{persist(JSONObject((records[date]?:current).toString()).put("reason",updated.take(500)))}
                            },Modifier.fillMaxWidth().heightIn(min=112.dp).focusRequester(reasonFocus),
                                label={Text(stringResource(R.string.excuse_reason))},enabled=canSend&&!writePending,minLines=3,maxLines=5,
                                shape=SchoolInputShape(),colors=SchoolInputColors(),textStyle=MaterialTheme.typography.bodyLarge,
                                isError=reasonError,supportingText=if(reasonError){{ExcuseNotice(R.string.generic_error,error=true)}}else null)
                            TextButton(enabled=canSend&&!writePending,onClick={detailsOpen=!detailsOpen}){
                                Text(if(language=="ar")"إضافة ملاحظات أو مرفق (اختياري)" else "Anmerkungen oder Anhang hinzufügen (optional)")
                            }
                            if(detailsOpen||note.isNotEmpty()||attachment!=null||current.optJSONObject("inFlight")?.optString("documentId")?.isNotEmpty()==true){
                            OutlinedTextField(note,{ updated ->
                                coroutine.launch{persist(JSONObject((records[date]?:current).toString()).put("note",updated.take(500).let{if(it.lastOrNull()?.isHighSurrogate()==true)it.dropLast(1)else it}))}
                            },Modifier.fillMaxWidth().heightIn(min=112.dp),label={Text(stringResource(R.string.excuse_note_optional))},
                                enabled=canSend&&!writePending,minLines=3,maxLines=5,shape=SchoolInputShape(),colors=SchoolInputColors(),textStyle=MaterialTheme.typography.bodyLarge)
                            if(current.optJSONObject("inFlight")?.optString("documentId")?.isNotEmpty()==true&&attachment==null){
                                Text(if(language=="ar")"مرفق مؤكد من المحاولة السابقة." else "Bestätigter Anhang des vorherigen Versuchs.")
                                TextButton(enabled=ready&&!writePending,onClick={coroutine.launch{persist(JSONObject((records[date]?:current).toString()).apply{remove("inFlight")})}}){Text(if(language=="ar")"المتابعة دون المرفق السابق" else "Ohne vorherigen Anhang fortfahren")}
                            }
                            ScopedAttachmentPicker(model,language,attachment,null,canSend&&!writePending,{attachment=it})
                            }
                        }
                        LaunchedEffect(reasonError,reasonErrorSequence,writePending,ready){if(reasonError&&ready&&!writePending)reasonFocus.requestFocus()}
                        Submit(canSend&&!writePending&&reason.isNotBlank(),R.string.excuse_send,success=null,onPendingChange={sendPending=it},
                            modifier=Modifier.fillMaxWidth().heightIn(min=48.dp),onHttpFailure={error->
                                reasonError=error.code=="validation"&&"reason" in error.fields
                                sendError=if(error.status==409)R.string.conflict else R.string.generic_error
                                if(reasonError)reasonErrorSequence++
                                true
                            }){
                    reasonError=false
                    sendError=null
                    val sentReason=reason.trim()
                    val sentNote=note.trim()
                    val previous=current.optJSONObject("inFlight")
                    val doc=attachment?.let{stageScopedDocument(model,"attendance",child,date,it)}?:previous?.optString("documentId")?.takeIf(String::isNotEmpty)
                    val candidate=previous?.takeIf{it.getString("reason")==sentReason&&excuseNote(it)==sentNote&&it.optString("documentId").takeIf(String::isNotEmpty)==doc}
                        ?: JSONObject().put("key",UUID.randomUUID().toString()).put("reason",sentReason).apply{if(sentNote.isNotEmpty())put("note",sentNote);if(doc!=null)put("documentId",doc)}
                    if(!persist(JSONObject(current.toString()).put("inFlight",candidate)))return@Submit
                    val body=JSONObject().put("schoolDate",date).put("reason",sentReason).apply{if(sentNote.isNotEmpty())put("note",sentNote);if(doc!=null)put("documentId",doc)}
                    try{
                        val response=model.schoolRequest(base,body,"POST",candidate.getString("key"))
                        val receipt=decodeData(response){it as JSONObject}.data
                        check(receipt.getString("studentId")==child&&receipt.getString("schoolDate")==date&&receipt.getString("state")=="pending")
                        sentDate=date
                        persist(JSONObject(current.toString()).put("reason","").put("note","").apply{remove("inFlight")})
                        attachment=null;refresh++
                    }catch(error:HttpFailure){
                        if(error.status<500)refresh++
                        throw error
                    }
                        }
                    }
                }
            }
            if(receipts.isNotEmpty())Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(8.dp)) {
                Text(stringResource(R.string.excuse_history),Modifier.focusRequester(historyFocus).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
                PolishGroup {
                    receipts.forEachIndexed{ index,row->
                        key(row.getString("id")) {
                            if(index>0)HorizontalDivider(Modifier.padding(start=16.dp))
                            Column(Modifier.fillMaxWidth().heightIn(min=88.dp).padding(horizontal=16.dp,vertical=12.dp),verticalArrangement=Arrangement.spacedBy(4.dp)) {
                                Text(stringResource(outcomes.getValue(row.getString("state"))),style=MaterialTheme.typography.titleMedium)
                                Text(isolate(row.getString("reason")),style=MaterialTheme.typography.bodyLarge)
                                if(excuseNote(row).isNotEmpty()){Text(stringResource(R.string.excuse_note),style=MaterialTheme.typography.titleSmall);Text(isolate(excuseNote(row)),style=MaterialTheme.typography.bodyLarge)}
                                if(ready)row.optJSONObject("document")?.let{ScopedAttachmentDownload(model,language,"attendance",row.getString("id"),child,it,!writePending)}
                                if(row.getBoolean("withdrawable"))TextButton(enabled=ready&&!writePending,onClick={withdraw=row},
                                    modifier=(if(withdrawReturn==row.getString("id"))Modifier.focusRequester(withdrawOpener) else Modifier).sizeIn(minWidth=48.dp,minHeight=48.dp),
                                    contentPadding=PaddingValues(horizontal=16.dp,vertical=8.dp),
                                    colors=androidx.compose.material3.ButtonDefaults.textButtonColors(contentColor=MaterialTheme.colorScheme.error)){
                                    Text(stringResource(R.string.excuse_withdraw))
                                }
                            }
                        }
                    }
                }
            }
            withdraw?.let { item->
                val canWithdraw=receipts.any{it.getString("id")==item.getString("id")&&it.getInt("revision")==item.getInt("revision")&&it.getBoolean("withdrawable")}
                val cancelFocus=remember { FocusRequester() }
                AlertDialog(onDismissRequest={if(!withdrawPending)closeWithdraw(item.getString("id"))},
                    shape=MaterialTheme.shapes.extraLarge,title={Text(stringResource(R.string.excuse_withdraw_confirm))},
                    text={if(ready&&!canWithdraw)ExcuseNotice(R.string.conflict,error=true)},
                    confirmButton={
                        Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(12.dp),horizontalAlignment=Alignment.End) {
                            val windowFocused=LocalWindowInfo.current.isWindowFocused
                            var defaultAssigned by remember{mutableStateOf(false)}
                            TextButton(onClick={closeWithdraw(item.getString("id"))},enabled=!withdrawPending,
                                modifier=Modifier.focusRequester(cancelFocus).sizeIn(minWidth=48.dp,minHeight=48.dp),
                                contentPadding=PaddingValues(horizontal=16.dp,vertical=8.dp)) {Text(stringResource(R.string.cancel))}
                            LaunchedEffect(windowFocused,withdrawPending){
                                if(windowFocused&&!withdrawPending&&!defaultAssigned){withFrameNanos{};defaultAssigned=cancelFocus.requestFocus()}
                            }
                            Submit(ready&&!sendPending&&canWithdraw,R.string.excuse_withdraw_confirm,success=null,modifier=Modifier.fillMaxWidth(),
                                variant=SchoolButtonVariant.Destructive,onPendingChange={withdrawPending=it}){
                                model.schoolCommand(attempts,"$base/${item.getString("id")}/withdraw","POST",
                                    JSONObject().put("revision",item.getInt("revision")))
                                withdraw=null;withdrawReturn="after-confirmed-withdraw"
                                refresh++
                            }
                        }
                    })
            }
        }
        val fieldVisible=visibleData?.let{data->records[data.getString("schoolDate")]!=null&&data.getBoolean("teachingDay")&&
            data.getJSONArray("receipts").tableRows().none{it.getString("state")=="pending"}}==true
        sendError?.let{if(result !is AsyncState.Forbidden&&(!reasonError||!fieldVisible))ExcuseNotice(it,error=true)}
    }
    }
}

@Composable
private fun ExcuseNotice(message:Int,error:Boolean=false){
    Text(stringResource(message),Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium,
        color=if(error)MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant)
}
