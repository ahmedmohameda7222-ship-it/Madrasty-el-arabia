package de.madrasty.app.school

import de.madrasty.app.ui.SchoolStepCaption
import de.madrasty.app.ui.SchoolButton
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.material3.OutlinedTextField
import androidx.compose.ui.text.input.ImeAction
import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.SchoolInputColors
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.window.DialogProperties
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.PolishDetailHeader
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.ui.PolishScopeSheet
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.ScopeOption
import de.madrasty.app.ui.SkeletonShape
import java.io.IOException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import android.content.Intent
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import de.madrasty.app.ui.SchoolToggleRow
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import de.madrasty.app.BuildConfig
import de.madrasty.app.R
import de.madrasty.app.api.decodeData
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.isolate
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream

private const val maxUpload = 2_500_000
private const val base = "/school/family-imports"
private const val xlsx = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
private val fields = mapOf(
    "familyKey" to R.string.fm_import_key, "familyName" to R.string.fm_import_name,
    "childKey" to R.string.import_child_key, "studentNumber" to R.string.student_number,
    "childName" to R.string.import_child_name, "guardianKey" to R.string.import_guardian_key,
    "guardianName" to R.string.import_guardian_name, "email" to R.string.guardian_email,
    "communicationLocale" to R.string.guardian_locale, "payerCandidate" to R.string.import_candidate,
    "studentOfficialNumber" to R.string.student_metadata_official, "studentGivenName" to R.string.student_metadata_given,
    "studentFamilyName" to R.string.student_metadata_family, "studentNationality" to R.string.student_metadata_nationality,
    "studentGender" to R.string.student_metadata_gender, "studentHomeLanguage" to R.string.student_metadata_home_language,
    "studentPickupNote" to R.string.student_metadata_pickup,
    "studentRawContactEmails" to R.string.student_metadata_raw_emails,"studentRawContactPhones" to R.string.student_metadata_raw_phones,
    "studentRawFatherName" to R.string.student_metadata_raw_father,"studentRawMotherName" to R.string.student_metadata_raw_mother,"studentRawAddress" to R.string.student_metadata_raw_address,
)
private val optional = setOf("studentNumber", "payerCandidate","familyKey","familyName","studentOfficialNumber","studentGivenName","studentFamilyName","studentNationality","studentGender","studentHomeLanguage","studentPickupNote","studentRawContactEmails","studentRawContactPhones","studentRawFatherName","studentRawMotherName","studentRawAddress")
private val dispositions = mapOf("new" to R.string.import_new, "existing" to R.string.import_existing,
    "duplicate" to R.string.import_duplicate, "conflict" to R.string.import_conflict, "revoked" to R.string.import_revoked,
    "skipped" to R.string.import_skipped)
internal typealias ImportExternalExit=(proceed:()->Unit,cancel:()->Unit)->Unit
private data class ImportExternalRequest(val proceed:()->Unit,val cancel:()->Unit)
private data class ImportDiscard(val focus:FocusRequester?,val leave:()->Unit,val cancel:(()->Unit)?)

@Composable
private fun ImportDiscardDialog(keepEditing:()->Unit,discard:()->Unit){
    val title=stringResource(R.string.publish_unsaved_changes)
    val stay=stringResource(R.string.publish_keep_editing)
    val clear=stringResource(R.string.publish_discard_changes)
    val safeFocus=remember{FocusRequester()}
    AlertDialog(onDismissRequest=keepEditing,title={Text(title)},shape=RoundedCornerShape(28.dp),
        properties=DialogProperties(dismissOnClickOutside=false),confirmButton={
            val dialogFocused=LocalWindowInfo.current.isWindowFocused
            var defaultAssigned by remember{mutableStateOf(false)}
            FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp,Alignment.End),verticalArrangement=Arrangement.spacedBy(12.dp)){
                SchoolButton(stay,onClick=keepEditing,modifier=Modifier.focusRequester(safeFocus).focusProperties{canFocus=true})
                SchoolButton(clear,onClick=discard,variant=SchoolButtonVariant.Destructive)
            }
            LaunchedEffect(dialogFocused){
                if(dialogFocused&&!defaultAssigned){withFrameNanos{};defaultAssigned=safeFocus.requestFocus()}
            }
        })
}

@Composable
private fun ImportChoice(label:String,value:String,options:List<ScopeOption>,enabled:Boolean,
    select:(String,FocusRequester)->Unit){
    var open by remember{mutableStateOf(false)}
    var restore by remember{mutableStateOf(false)}
    val launcher=remember{FocusRequester()}
    val current=options.firstOrNull{it.id==value}
    val focused=LocalWindowInfo.current.isWindowFocused
    SchoolButton(if(current==null)label else "$label · ${isolate(current.label)}",
        onClick={open=true;restore=true},enabled=enabled&&options.isNotEmpty(),
        modifier=Modifier.fillMaxWidth().heightIn(min=56.dp).focusRequester(launcher))
    if(open)PolishScopeSheet(options,current?.id,onDismiss={open=false},onSelect={select(it,launcher)})
    LaunchedEffect(open,restore,enabled,focused){
        if(!open&&restore&&enabled&&focused){withFrameNanos{};launcher.requestFocus();restore=false}
    }
}

@Composable
fun ImportScreen(model:IdentityViewModel,invitations:(String)->Unit,initialJob:String?=null,close:()->Unit,
    registerExit:(ImportExternalExit?)->Unit={}){
    key(model.session?.actor,initialJob){ImportWorkspace(model,invitations,initialJob,close,registerExit)}
}

@Composable
private fun ImportDiagnosticsExport(model:IdentityViewModel,review:JSONObject,current:Boolean){
    val context=LocalContext.current
    val coroutine=rememberCoroutineScope()
    val actor=model.session?.actor
    val job=review.getString("id")
    val revision=review.getInt("revision")
    val items=review.getJSONArray("rows").objects().flatMap{row->
        val diagnostics=row.optJSONArray("diagnostics")?.objects().orEmpty().ifEmpty{listOf(row)}
        diagnostics.map{issue->ImportDiagnostic(row.getInt("rowNo"),issue.optString("reason"),issue.optString("column"))}
    }
    val csv=importDiagnosticCsv(items)
    val scopeKey="$job:$revision"
    val latestScope by rememberUpdatedState(scopeKey)
    val stillCurrent by rememberUpdatedState(current)
    var request by remember(actor){mutableStateOf<Pair<String,String>?>(null)}
    var feedback by remember(actor,scopeKey){mutableStateOf<Boolean?>(null)}
    fun owns(claim:Pair<String,String>)=actor!=null&&model.session?.actor==actor&&stillCurrent&&claim.first==latestScope&&request===claim
    val create=rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("text/csv")){uri->
        val claim=request
        if(uri==null||claim==null||!owns(claim))request=null
        else coroutine.launch{
            try{
                if(!owns(claim))return@launch
                withContext(Dispatchers.IO){
                    if(!owns(claim))return@withContext
                    requireNotNull(context.contentResolver.openOutputStream(uri,"w")).use{stream->stream.write(claim.second.toByteArray(Charsets.UTF_8))}
                }
                if(owns(claim))feedback=true
            }catch(cancelled:CancellationException){throw cancelled}
            catch(_:Exception){if(owns(claim))feedback=false}
            finally{if(request===claim)request=null}
        }
    }
    if(csv.contains("\r\n"))SchoolButton(fm("Fehlerbericht herunterladen","تنزيل تقرير الأخطاء"),enabled=current&&request==null,onClick={
        if(!current||actor==null||model.session?.actor!=actor||request!=null)return@SchoolButton
        feedback=null;request=scopeKey to csv;create.launch("import-diagnostics.csv")
    })
    feedback?.let{result->Text(if(result)fm("Fehlerbericht gespeichert","تم حفظ تقرير الأخطاء")else fm("Fehlerbericht konnte nicht gespeichert werden.","تعذّر حفظ تقرير الأخطاء."),
        Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=if(result)MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.error)}
}

@Composable
private fun ImportWorkspace(model:IdentityViewModel,invitations:(String)->Unit,initialJob:String?,close:()->Unit,
    registerExit:(ImportExternalExit?)->Unit){
    val context=LocalContext.current
    val coroutine=rememberCoroutineScope()
    val requests=remember{mutableMapOf<String,Pair<String,String>>()}
    val scroll=rememberScrollState()
    val backFocus=remember{FocusRequester()}
    val stageHeading=remember{FocusRequester()}
    val fileFocus=remember{FocusRequester()}
    val errorFocus=remember{FocusRequester()}
    var file by remember{mutableStateOf<Uri?>(null)}
    var name by remember{mutableStateOf("")}
    var inspection by remember{mutableStateOf<JSONObject?>(null)}
    var mapping by remember{mutableStateOf(emptyMap<String,Int>())}
    var mappingBaseline by remember{mutableStateOf(emptyMap<String,Int>())}
    var preview by remember{mutableStateOf<JSONObject?>(null)}
    var receipt by remember{mutableStateOf<JSONObject?>(null)}
    var maxRows by remember{mutableStateOf(30)}
    var stage by remember{mutableStateOf(1)}
    var observedStage by remember{mutableStateOf(1)}
    var history by remember{mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading(SkeletonShape.List))}
    var historyAttempt by remember{mutableStateOf(0)}
    var filter by remember{mutableStateOf("all")}
    var confirmed by remember{mutableStateOf(false)}
    var acceptedRevision by remember{mutableStateOf<Int?>(null)}
    var dirtyRows by remember{mutableStateOf(emptySet<Int>())}
    var rowEpoch by remember{mutableStateOf(0)}
    var reviewNeedsReload by remember{mutableStateOf(false)}
    var errorRow by remember{mutableStateOf<Int?>(null)}
    var operation by remember{mutableStateOf<String?>(null)}
    var failure by remember{mutableStateOf<Int?>(null)}
    var failureIsFile by remember{mutableStateOf(false)}
    var activeJob by remember{mutableStateOf<String?>(null)}
    var resumeRequired by remember{mutableStateOf(false)}
    var initialSettled by remember{mutableStateOf(initialJob==null)}
    var denied by remember{mutableStateOf(false)}
    var discard by remember{mutableStateOf<ImportDiscard?>(null)}
    var deferredImportExit by remember{mutableStateOf<ImportExternalRequest?>(null)}
    var restoreFocus by remember{mutableStateOf<FocusRequester?>(null)}
    val focused=LocalWindowInfo.current.isWindowFocused
    fun clearReviewDrafts(){
        dirtyRows=emptySet();rowEpoch++;acceptedRevision=null;confirmed=false
    }
    fun markRowDirty(number:Int,dirty:Boolean){
        dirtyRows=if(dirty)dirtyRows+number else dirtyRows-number
        if(dirty){acceptedRevision=null;confirmed=false}
    }
    fun dirty()=stage==1&&file!=null||stage==2&&mapping!=mappingBaseline||stage==3&&(confirmed||dirtyRows.isNotEmpty())
    fun requestExit(origin:FocusRequester?,cancel:(()->Unit)?=null,leave:()->Unit){
        if(operation!=null||!initialSettled||discard!=null)return
        if(dirty())discard=ImportDiscard(origin,leave,cancel)else leave()
    }
    val requestBack:()->Unit={requestExit(backFocus){close()}}
    BackHandler(onBack=requestBack)
    fun requestExternal(proceed:()->Unit,cancel:()->Unit){
        if(operation!=null||!initialSettled||discard!=null){
            deferredImportExit?.cancel?.invoke()
            deferredImportExit=ImportExternalRequest(proceed,cancel)
        }else requestExit(null,cancel,proceed)
    }
    val externalHandler by rememberUpdatedState<ImportExternalExit>(::requestExternal)
    DisposableEffect(Unit){
        registerExit{proceed,cancel->externalHandler(proceed,cancel)}
        onDispose{
            registerExit(null)
            deferredImportExit?.cancel?.invoke();deferredImportExit=null
            discard?.cancel?.invoke();discard=null
        }
    }
    LaunchedEffect(operation,initialSettled,discard,deferredImportExit){
        if(operation==null&&initialSettled&&discard==null){
            val next=deferredImportExit;deferredImportExit=null
            if(next!=null)requestExternal(next.proceed,next.cancel)
        }
    }

    fun reset(){file=null;name="";inspection=null;mapping=emptyMap();mappingBaseline=emptyMap();preview=null;receipt=null;
        clearReviewDrafts();stage=1;filter="all";maxRows=30;activeJob=null;resumeRequired=false;failure=null;failureIsFile=false;
        denied=false;errorRow=null;reviewNeedsReload=false}
    fun launchOperation(kind:String,work:suspend ()->Unit){
        if(operation!=null)return
        operation=kind;failure=null;failureIsFile=false;errorRow=null
        coroutine.launch{
            try{work()}
            catch(error:CancellationException){throw error}
            catch(error:Exception){
                if(error is HttpFailure&&error.status in listOf(401,403)){reset();denied=true;failure=R.string.forbidden}
                else{
                    errorRow=kind.takeIf{it.startsWith("decision:")}?.substringAfter(':')?.toIntOrNull()
                    if(error is HttpFailure&&(error.code=="stale_revision"||error.status==404||error.fields["officialNumber"]=="error.student_number_taken")&&(kind=="commit"||errorRow!=null)){
                        reviewNeedsReload=true;acceptedRevision=null;confirmed=false
                    }
                    failureIsFile=kind=="upload"&&activeJob==null
                    failure=when{
                        error is HttpFailure&&error.fields["officialNumber"]=="error.student_number_taken"->R.string.import_number_taken
                        error is HttpFailure&&(error.code=="stale_revision"||error.status==409)->R.string.conflict
                        error is IOException&&error !is HttpFailure->R.string.offline
                        failureIsFile->R.string.import_invalid
                        else->R.string.generic_error
                    }
                }
            }finally{operation=null;if(kind=="initial")initialSettled=true}
        }
    }

    val picker=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()){
        if(it!=null&&operation==null){
            try{
                name=context.contentResolver.query(it,arrayOf(OpenableColumns.DISPLAY_NAME),null,null,null)?.use{cursor->
                    if(cursor.moveToFirst())cursor.getString(0)else ""
                }.orEmpty()
                file=it;failure=null
            }catch(_:Exception){failure=R.string.import_invalid;failureIsFile=true;}
        }
    }

    suspend fun inspect(id:String,option:String=""):JSONObject{
        val selected=model.objectAt("$base/$id$option")
        check(selected.getString("id")==id)
        if(activeJob!=id)return selected
        val columns=selected.getJSONArray("columns").objects()
        val saved=selected.optJSONObject("savedColumnMap")
        mapping=fields.keys.mapNotNull{key->
            if(saved!=null)saved.optInt(key).takeIf{it>0}?.let{key to it}
            else columns.filter{it.getString("label").equals(key,ignoreCase=true)}.singleOrNull()?.let{key to it.getInt("index")}
        }.toMap()
        mappingBaseline=mapping
        inspection=selected;preview=null
        return selected
    }
    suspend fun resume(id:String){
        val status=model.objectAt("$base/$id/status")
        check(status.getString("id")==id)
        if(activeJob!=id)return
        if(status.getString("state")=="committed"){
            val confirmedReceipt=model.objectAt("$base/$id/receipt")
            check(confirmedReceipt.getString("id")==id)
            if(activeJob!=id)return
            receipt=confirmedReceipt;stage=4;resumeRequired=false;return
        }
        inspect(id)
        if(status.getString("state")=="review"){
            val restoredPreview=model.objectAt("$base/$id/preview")
            check(restoredPreview.getString("id")==id)
            if(activeJob!=id)return
            preview=restoredPreview
            stage=3
        }else stage=2
        resumeRequired=false
    }
    fun openJob(id:String,kind:String="resume"){
        launchOperation(kind){reset();activeJob=id;resumeRequired=true;resume(id)}
    }
    LaunchedEffect(historyAttempt){
        history=AsyncState.InitialLoading(SkeletonShape.List)
        val again:()->Unit={historyAttempt++}
        history=try{
            val rows=model.records(base)
            if(rows.isEmpty())AsyncState.Empty()else AsyncState.Ready(rows)
        }catch(error:CancellationException){throw error}
        catch(error:Exception){when{
            error is HttpFailure&&error.status in listOf(401,403,404)->AsyncState.Forbidden()
            error is IOException&&error !is HttpFailure->AsyncState.Offline(again)
            else->AsyncState.Error(again)
        }}
    }
    LaunchedEffect(initialJob){
        if(initialJob!=null&&!initialSettled)openJob(initialJob,"initial")
    }
    LaunchedEffect(stage,focused){
        if(stage!=observedStage&&focused){observedStage=stage;scroll.scrollTo(0);withFrameNanos{};stageHeading.requestFocus()}
    }
    LaunchedEffect(restoreFocus,focused){
        if(focused)restoreFocus?.let{target->
            withFrameNanos{}
            if(!runCatching { target.requestFocus() }.getOrDefault(false))backFocus.requestFocus()
            restoreFocus=null
        }
    }
    LaunchedEffect(failure,operation,focused){
        if(failure!=null&&errorRow==null&&operation==null&&focused){
            withFrameNanos{}
            if(failureIsFile&&stage==1)fileFocus.requestFocus()else errorFocus.requestFocus()
        }
    }
    ActiveTask(preventBack=operation!=null)
    Column(
        Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(scroll).padding(16.dp),
        verticalArrangement=Arrangement.spacedBy(16.dp),
    ){
        PolishDetailHeader(R.string.import_families,requestBack,backEnabled=operation==null&&initialSettled,
            backModifier=Modifier.focusRequester(backFocus))
        SchoolStepCaption(when(stage){
            1->stringResource(R.string.import_select)
            2->stringResource(R.string.import_columns)
            3->stringResource(R.string.import_review)
            else->stringResource(R.string.import_receipt)
        },stage,4)
        if(denied)AsyncSurface<Unit>(AsyncState.Forbidden()){}
        if(stage==1&&!denied){
            if(!initialSettled)AsyncSurface<Unit>(AsyncState.InitialLoading(SkeletonShape.List)){}
            else {
                AsyncSurface(history){entries->
                    Text(fm("Frühere Importe","الاستيرادات السابقة"),style=MaterialTheme.typography.titleMedium)
                    PolishGroup {
                        entries.forEach{job->key(job.getString("id")){
                            val opener=remember{FocusRequester()}
                            PolishRow(title=isolate(job.getString("fileName")),
                                subtitle=if(job.getString("state")=="committed")stringResource(R.string.import_receipt)else fm("Fortsetzen","استكمال"),
                                enabled=operation==null,modifier=Modifier.focusRequester(opener)){
                                requestExit(opener){openJob(job.getString("id"))}
                            }
                        }}
                    }
                }
                Text(stringResource(R.string.import_instructions),Modifier.focusRequester(stageHeading).focusable())
                FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                    listOf("csv" to R.string.import_csv,"xlsx" to R.string.import_xlsx).forEach{(extension,label)->
                        SchoolButton(stringResource(label),onClick={
                            try{context.startActivity(Intent(Intent.ACTION_VIEW,
                                Uri.parse("${BuildConfig.API_ORIGIN}/templates/${if(extension=="csv")"family-import-groups.csv" else "family-import.xlsx"}")))}
                            catch(_:Exception){failure=R.string.generic_error}
                        },enabled=operation==null)
                    }
                }
                SchoolButton(stringResource(R.string.import_select),onClick={
                    requestExit(fileFocus){picker.launch(arrayOf("text/csv","text/plain",xlsx))}
                },enabled=operation==null,modifier=Modifier.focusRequester(fileFocus))
                if(name.isNotEmpty())Text(isolate(name),Modifier.semantics { liveRegion=LiveRegionMode.Polite })
                val uri=file
                if(uri!=null)SchoolButton(stringResource(R.string.import_upload),enabled=operation==null&&(name.endsWith(".csv",true)||name.endsWith(".xlsx",true)),
                    busy=operation=="upload",reserveBusy=true,variant=SchoolButtonVariant.Primary,modifier=Modifier.fillMaxWidth(),onClick={
                        val submittedName=name
                        if(!submittedName.endsWith(".csv",true)&&!submittedName.endsWith(".xlsx",true))return@SchoolButton
                        launchOperation("upload"){
                            val encoded=withContext(Dispatchers.IO){
                                val result=ByteArrayOutputStream()
                                val buffer=ByteArray(16_384)
                                context.contentResolver.openInputStream(uri)?.use { source ->
                                    while(true){
                                        val amount=source.read(buffer)
                                        if(amount<0)break
                                        if(result.size()+amount>maxUpload)throw IllegalArgumentException("file too large")
                                        result.write(buffer,0,amount)
                                    }
                                }?:throw IllegalArgumentException("file unavailable")
                                if(result.size()==0)throw IllegalArgumentException("empty file")
                                Base64.encodeToString(result.toByteArray(),Base64.NO_WRAP)
                            }
                            val data=model.schoolCommand(requests,base,"POST",JSONObject().put("fileName",submittedName)
                                .put("mime",if(submittedName.endsWith(".csv",true))"text/csv" else xlsx).put("bytesBase64",encoded))
                            activeJob=data.getString("id");resumeRequired=true
                            file=null;name="";receipt=null
                            inspect(data.getString("id"));stage=2;resumeRequired=false
                        }
                    })
            }
        }

        val current=inspection
        if(stage==2&&current!=null&&receipt==null&&!denied){
            val id=current.getString("id")
            Text(stringResource(R.string.import_columns),Modifier.focusRequester(stageHeading).focusable().semantics { heading() },style=MaterialTheme.typography.titleLarge)
            Text(isolate(current.getString("fileName")))
            Text(fm("Verwenden Sie einen eindeutigen externen Schülerschlüssel als Text. Ein gemeinsamer Vertrag für Geschwister gehört nicht in denselben Schülerschlüssel. Eine interne Schülernummer muss bereits in der Schule existieren, z. B. MA-000001. Ohne interne Nummer bleibt das optionale Feld unzugeordnet.","استخدم مفتاحًا خارجيًا نصيًا فريدًا لكل طالب. لا تستخدم نفس مفتاح العقد لطالبين من الإخوة. رقم الطالب الداخلي يجب أن يكون موجودًا في النظام مثل MA-000001. عند عدم توفره اترك الحقل الاختياري دون ربط."))
            val sheets=current.getJSONArray("worksheets")
            if(sheets.length()>0)ImportChoice(stringResource(R.string.import_worksheet),current.optString("worksheet"),
                List(sheets.length()){index->val label=sheets.getString(index);ScopeOption(label,label)},enabled=operation==null){value,opener->
                if(value!=current.optString("worksheet"))requestExit(opener){launchOperation("inspect"){inspect(id,"?worksheet=${Uri.encode(value)}")}}
            }
            if(!current.isNull("delimiter"))ImportChoice(stringResource(R.string.import_delimiter),current.getString("delimiter"),
                listOf(",",";","\t").map{ScopeOption(it,it.replace("\t","TAB"))},enabled=operation==null){value,opener->
                if(value!=current.getString("delimiter"))requestExit(opener){launchOperation("inspect"){inspect(id,"?delimiter=${Uri.encode(value)}")}}
            }
            val columns=current.getJSONArray("columns").objects()
            val samples=current.optJSONArray("sampleRows")?.objects().orEmpty()
            var showSamples by remember(id,current.optString("worksheet"),current.optString("delimiter")){mutableStateOf(false)}
            if(samples.isNotEmpty()){
                SchoolButton(fm("Erste fünf Datenzeilen","أول خمسة صفوف من البيانات"),onClick={showSamples=!showSamples},enabled=operation==null)
                if(showSamples)samples.forEach{sample->
                    Text(fm("Zeile","صف")+" "+sample.getInt("rowNo"),style=MaterialTheme.typography.titleSmall)
                    sample.getJSONArray("cells").objects().forEach{cell->
                        val index=cell.getInt("index")
                        val heading=columns.firstOrNull{it.getInt("index")==index}?.getString("label")?:fm("Spalte","عمود")
                        val value=if(cell.optString("kind")=="formula")stringResource(R.string.import_formula)else cell.optString("value")+(if(cell.optBoolean("truncated"))"…"else "")
                        Text(isolate("$index · $heading: $value"))
                    }
                }
            }
            fields.forEach{(field,label)->
                ImportChoice(when(field){
                    "childKey"->fm("Externer Schülerschlüssel","مفتاح الطالب الخارجي")
                    "studentNumber"->fm("Interne Schülernummer (optional)","رقم الطالب الداخلي (اختياري)")
                    else->stringResource(label)
                },mapping[field]?.toString().orEmpty(),
                    listOf(ScopeOption("",stringResource(R.string.import_unused)))+columns.map{
                        val index=it.getInt("index").toString();ScopeOption(index,"$index · ${it.getString("label")}")
                    },enabled=operation==null){value,_->
                    if(operation==null){mapping=if(value.isBlank())mapping-field else mapping+(field to value.toInt());preview=null}
                }
            }
            val unused=columns.filter{column->column.getInt("index") !in mapping.values}
            if(unused.isNotEmpty()){
                Text(fm("Nicht zugeordnete Spalten werden nicht importiert:","لن تُستورد الأعمدة غير المرتبطة:"))
                unused.forEach{column->Text(isolate(column.getInt("index").toString()+" · "+column.getString("label")))}
            }
            val unique=mapping.values.toSet().size==mapping.size
            val canMap=fields.keys.all{it in optional||it in mapping}&&unique
            if(!unique)Text(stringResource(R.string.import_invalid),Modifier.semantics { liveRegion=LiveRegionMode.Polite },color=MaterialTheme.colorScheme.error)
            SchoolButton(stringResource(R.string.import_preview),enabled=operation==null&&canMap,busy=operation=="mapping",reserveBusy=true,
                modifier=Modifier.fillMaxWidth(),variant=SchoolButtonVariant.Primary,onClick={
                    if(!canMap||activeJob!=id)return@SchoolButton
                    launchOperation("mapping"){
                        val input=JSONObject().put("columnMap",JSONObject(mapping)).put("revision",current.getInt("revision"))
                        listOf("worksheet","delimiter").forEach{field->if(!current.isNull(field))input.put(field,current.getString(field))}
                        val result=model.schoolCommand(requests,"$base/$id/mapping","PUT",input)
                        check(result.getString("id")==id)
                        if(activeJob==id){
                            preview=result;mappingBaseline=mapping
                            inspection=JSONObject(current.toString()).put("revision",result.getInt("revision"))
                            maxRows=30;stage=3;clearReviewDrafts();reviewNeedsReload=false
                        }
                    }
                })
        }

        val review=preview
        if(stage==3&&review!=null&&receipt==null&&!denied){
            val id=review.getString("id")
            val revision=review.getInt("revision")
            val counts=review.getJSONObject("counts")
            val activeOperation=operation
            Text(stringResource(R.string.import_review),Modifier.focusRequester(stageHeading).focusable().semantics { heading() },style=MaterialTheme.typography.titleLarge)
            PolishGroup {
                Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                    dispositions.forEach{(state,label)->Text("${stringResource(label)} · ${counts.getInt(state)}")}
                }
            }
            ImportDiagnosticsExport(model,review,operation==null&&!reviewNeedsReload&&activeJob==id)
            ImportChoice(fm("Status filtern","تصفية الحالة"),filter,
                listOf(ScopeOption("all",fm("Alle","الكل")))+dispositions.map{(value,label)->ScopeOption(value,stringResource(label))},
                enabled=operation==null){next,origin->
                if(next!=filter)requestExit(origin){clearReviewDrafts();filter=next;maxRows=30}
            }
            val records=review.getJSONArray("rows").objects().filter{
                filter=="all"||it.getString("disposition")==filter||it.getInt("rowNo") in dirtyRows
            }
            if(records.isEmpty())AsyncSurface<Unit>(AsyncState.Empty(filtered=filter!="all")){}
            records.take(maxRows).forEach{row->
                val number=row.getInt("rowNo")
                key(id,rowEpoch,number){
                    RowDecision(model,id,row,enabled=operation==null&&!reviewNeedsReload,rowPending=activeOperation=="decision:$number",
                        operationError=if(errorRow==number)failure else null,onDirty={markRowDirty(number,it)}){decision,acknowledged->
                        if(reviewNeedsReload||activeJob!=id)return@RowDecision
                        launchOperation("decision:$number"){
                            val current=preview
                            if(activeJob!=id||current?.getInt("revision")!=revision)return@launchOperation
                            val result=model.schoolCommand(requests,"$base/$id/decisions","PATCH",
                                JSONObject().put("revision",revision).put("rows",JSONArray(listOf(decision))))
                            check(result.getString("id")==id)
                            if(activeJob==id){
                                preview=result;acceptedRevision=null;confirmed=false
                                inspection=inspection?.let{JSONObject(it.toString()).put("revision",result.getInt("revision"))}
                                acknowledged()
                            }
                        }
                    }
                }
            }
            if(records.size>maxRows)SchoolButton(stringResource(R.string.import_more),onClick={maxRows+=30},enabled=operation==null)
            if(dirtyRows.isNotEmpty())Text(fm("Speichern Sie offene Zeilenentscheidungen vor der Freigabe.","احفظ قرارات الصفوف المفتوحة قبل الاعتماد."),
                Modifier.semantics { liveRegion=LiveRegionMode.Polite },color=MaterialTheme.colorScheme.onSurfaceVariant)
            if(reviewNeedsReload){
                val retryFocus=remember{FocusRequester()}
                SchoolButton(stringResource(R.string.retry),onClick={requestExit(retryFocus){openJob(id,"reload-review")}},
                    modifier=Modifier.focusRequester(retryFocus),enabled=operation==null)
            }
            SchoolToggleRow(fm("Ich habe die Verknüpfungen geprüft.","راجعت الروابط والصلاحيات."),confirmed,
                enabled=operation==null&&!reviewNeedsReload&&dirtyRows.isEmpty(),
                glyphTag="family-import-review-consent-glyph"){
                confirmed=it;acceptedRevision=if(it)revision else null
            }
            val mapFocus=remember{FocusRequester()}
            SchoolButton(stringResource(R.string.import_columns),onClick={requestExit(mapFocus){clearReviewDrafts();stage=2}},
                enabled=operation==null,modifier=Modifier.fillMaxWidth().focusRequester(mapFocus))
            fun commitAllowed()=activeJob==id&&confirmed&&acceptedRevision==review.optInt("revision")&&dirtyRows.isEmpty()&&!reviewNeedsReload&&
                preview?.optInt("revision")==revision&&counts.getInt("conflict")+counts.getInt("revoked")==0&&
                counts.getInt("new")+counts.getInt("existing")>0
            SchoolButton(stringResource(R.string.import_commit),enabled=operation==null&&commitAllowed(),
                busy=operation=="commit",reserveBusy=true,modifier=Modifier.fillMaxWidth(),variant=SchoolButtonVariant.Primary,
                onClick={
                    if(!commitAllowed())return@SchoolButton
                    launchOperation("commit"){
                        if(!commitAllowed())return@launchOperation
                        val confirmedReceipt=model.schoolCommand(requests,"$base/$id/commit","POST",
                            JSONObject().put("reviewedRevision",review.getInt("revision")))
                        check(confirmedReceipt.getString("id")==id)
                        if(activeJob==id){
                            receipt=confirmedReceipt;stage=4;clearReviewDrafts()
                        }
                    }
                })
        }

        if(stage==4)receipt?.takeIf{it.optString("id")==activeJob}?.let{result->
            PolishGroup {
                Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(16.dp)){
                    Text(stringResource(R.string.import_receipt),Modifier.focusRequester(stageHeading).focusable().semantics {
                        heading();liveRegion=LiveRegionMode.Polite
                    },style=MaterialTheme.typography.titleLarge)
                    Text(stringResource(R.string.import_rows,result.getInt("rowsCommitted")))
                    Text(stringResource(R.string.import_links,result.getInt("linksCreated")))
                    Text(stringResource(R.string.import_eligible,result.getInt("eligibleGuardians")))
                    Text(stringResource(R.string.import_invite_later))
                    if(result.getInt("eligibleGuardians")>0){
                        val inviteFocus=remember{FocusRequester()}
                        SchoolButton(stringResource(R.string.invite_batch),onClick={requestExit(inviteFocus){invitations(result.getString("id"))}},
                            modifier=Modifier.focusRequester(inviteFocus),enabled=operation==null)
                    }
                }
            }
        }
        if(resumeRequired&&activeJob!=null&&!denied&&operation==null){
            val id=activeJob?:return@Column
            val retryFocus=remember{FocusRequester()}
            SchoolButton(stringResource(R.string.retry),onClick={requestExit(retryFocus){openJob(id)}},
                modifier=Modifier.focusRequester(retryFocus),enabled=operation==null)
        }
        if(stage>1||activeJob!=null){
            val resetFocus=remember{FocusRequester()}
            SchoolButton(fm("Neuer Import","استيراد جديد"),onClick={requestExit(resetFocus){reset();historyAttempt++}},
                enabled=operation==null,modifier=Modifier.focusRequester(resetFocus))
        }
        if(operation in setOf("initial","resume","inspect","reload-review")){
            Text(stringResource(R.string.loading),Modifier.semantics { liveRegion=LiveRegionMode.Polite })
        }
        if(errorRow==null)failure?.let{label->Text(stringResource(label),Modifier.focusRequester(errorFocus).focusable().semantics { liveRegion=LiveRegionMode.Polite },
            color=MaterialTheme.colorScheme.error,style=MaterialTheme.typography.bodyMedium)}
    }
    discard?.let{request->
        ImportDiscardDialog(keepEditing={discard=null;request.cancel?.invoke();restoreFocus=request.focus?:backFocus},
            discard={discard=null;if(stage==3)clearReviewDrafts();request.leave()})
    }
}

private data class RowLookupKey(val job:String,val row:Int,val decision:String,val query:String)
private data class RowLookupRequest(val key:RowLookupKey,val attempt:Int)

@Composable
private fun RowDecision(model:IdentityViewModel,jobId:String,row:JSONObject,enabled:Boolean,rowPending:Boolean,
    operationError:Int?,onDirty:(Boolean)->Unit,commit:(JSONObject,()->Unit)->Unit){
    val rowNo=row.getInt("rowNo")
    val status=row.getString("disposition")
    val label=dispositions[status]?:R.string.import_conflict
    val show=row.optJSONObject("display")
    val decisions=buildMap{
        put("approve",R.string.import_approve);put("skip",R.string.import_skip)
        if(status=="revoked")put("restore",R.string.import_restore)
        if(show!=null){put("match_guardian",R.string.import_match_guardian);put("match_student",R.string.import_match_student)}
    }
    val recorded=row.optString("decision").takeIf{it in decisions}?:"approve"
    var open by remember{mutableStateOf(false)}
    var decision by remember{mutableStateOf(recorded)}
    var baseline by remember{mutableStateOf(recorded)}
    var payer by remember{mutableStateOf<Boolean?>(null)}
    var query by remember{mutableStateOf("")}
    var chosen by remember{mutableStateOf("")}
    var changed by remember{mutableStateOf(false)}
    var lookupRequest by remember{mutableStateOf<RowLookupRequest?>(null)}
    var lookupReadKey by remember{mutableStateOf<RowLookupKey?>(null)}
    var lookupAttempt by remember{mutableStateOf(0)}
    var lookup by remember{mutableStateOf<AsyncState<List<JSONObject>>?>(null)}
    val lookupKey=RowLookupKey(jobId,rowNo,decision,query.trim())
    val lookupView=if(lookupReadKey==lookupKey)lookup else null
    val liveMatches=(lookupView as? AsyncState.Ready)?.content.orEmpty()
    val looking=lookupRequest?.key==lookupKey&&(lookupView==null||lookupView is AsyncState.InitialLoading)
    val matched=decision=="match_guardian"||decision=="match_student"
    val focused=LocalWindowInfo.current.isWindowFocused
    val errorFocus=remember{FocusRequester()}

    fun reportDraft(){
        changed=decision!=baseline||payer!=null||chosen.isNotEmpty()
        onDirty(changed)
    }
    fun resetLookup(){
        lookupRequest=null;lookupReadKey=null;lookup=null;chosen=""
    }
    fun requestLookup(){
        val liveKey=RowLookupKey(jobId,rowNo,decision,query.trim())
        val sameReadInFlight=lookupRequest?.key==liveKey&&(lookupReadKey!=liveKey||lookup is AsyncState.InitialLoading)
        if(enabled&&matched&&!sameReadInFlight){
            chosen="";reportDraft()
            lookupReadKey=liveKey;lookup=AsyncState.InitialLoading(SkeletonShape.List)
            lookupRequest=RowLookupRequest(liveKey,++lookupAttempt)
        }
    }
    LaunchedEffect(recorded){
        if(!changed){decision=recorded;baseline=recorded}
    }
    LaunchedEffect(lookupRequest){
        val captured=lookupRequest?:return@LaunchedEffect
        val scopeKey=captured.key
        lookupReadKey=scopeKey;lookup=AsyncState.InitialLoading(SkeletonShape.List)
        val again:()->Unit={requestLookup()}
        val mode=if(scopeKey.decision=="match_guardian")"guardians" else "students"
        val outcome=try{
            val rows=model.records("/school/$mode?query=${Uri.encode(scopeKey.query)}")
            if(rows.isEmpty())AsyncState.Empty(filtered=scopeKey.query.isNotBlank())else AsyncState.Ready(rows)
        }catch(error:CancellationException){throw error}
        catch(error:Exception){when{
            error is HttpFailure&&error.status in listOf(401,403,404)->AsyncState.Forbidden()
            error is IOException&&error !is HttpFailure->AsyncState.Offline(again)
            else->AsyncState.Error(again)
        }}
        if(lookupRequest==captured&&RowLookupKey(jobId,rowNo,decision,query.trim())==scopeKey)lookup=outcome
    }
    LaunchedEffect(operationError,focused,rowPending){
        if(operationError!=null&&focused&&!rowPending){withFrameNanos{};errorFocus.requestFocus()}
    }

    PolishGroup {
        Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
            val title="${stringResource(R.string.import_row,rowNo)} · ${stringResource(label)}"
            val detail=if(changed)fm("Ungespeicherte Änderung","تعديل غير محفوظ")else
                decisions[row.optString("decision")]?.let{stringResource(it)}
            val disclosureState=if(open)fm("Ausgeklappt","مفتوح")else fm("Eingeklappt","مطوي")
            SchoolButton(listOfNotNull(title,detail).joinToString(" · "),onClick={open=!open},enabled=enabled&&!rowPending,
                modifier=Modifier.fillMaxWidth().semantics { stateDescription=disclosureState })
            show?.let{
                val family=it.optString("familyName").takeUnless{name->name.isBlank()||name=="null"}
                Text(listOfNotNull(family,it.getString("childName"),it.getString("guardianName")).joinToString(" · "){name->isolate(name)})
            }
            val diagnostics=row.optJSONArray("diagnostics")?.objects().orEmpty().ifEmpty{listOf(row)}
            diagnostics.forEach{issue->
            val reason=when(issue.optString("reason")){
                "identifier_needs_text"->R.string.import_text_key
                "formula"->R.string.import_formula
                "student_number_unknown"->R.string.import_unknown_number
                "student_number_taken"->R.string.import_number_taken
                "source_key_mismatch"->R.string.import_key_conflict
                "identity_fields_differ"->R.string.import_identity_diff
                "conflicting_rows"->R.string.import_row_conflict
                "guardian_email_collision"->R.string.import_email_collision
                "inactive_student"->R.string.import_inactive
                "payer_conflict"->R.string.import_payer_conflict
                "payer_missing"->R.string.import_payer_missing
                "link_revoked"->R.string.import_restore
                "invalid_value","decision_required"->R.string.import_invalid
                else->null
            }
            reason?.let{code->
                val field=fields[issue.optString("column")]
                val description=stringResource(code)
                Text(if(field==null)description else "$description · ${stringResource(field)}")
            }
            }
            if(open){
                ImportChoice(fm("Entscheidung","القرار"),decision,decisions.map{(value,titleId)->ScopeOption(value,stringResource(titleId))},
                    enabled=enabled){next,_->if(next!=decision){decision=next;resetLookup();reportDraft()}}
                if(matched){
                    OutlinedTextField(query,{value->query=value.take(120);resetLookup();reportDraft()},enabled=enabled,singleLine=true,
                        shape=SchoolInputShape(),colors=SchoolInputColors(),keyboardOptions=KeyboardOptions(imeAction=ImeAction.Search),
                        keyboardActions=KeyboardActions(onSearch={requestLookup()}),
                        modifier=Modifier.fillMaxWidth().heightIn(min=56.dp),label={Text(stringResource(R.string.family_query))})
                    SchoolButton(stringResource(R.string.search_family),onClick=::requestLookup,enabled=enabled,
                        busy=looking,reserveBusy=true,busyLabel=stringResource(R.string.loading))
                    lookupView?.let{AsyncSurface(it){}}
                    if(liveMatches.isNotEmpty())ImportChoice(stringResource(if(decision=="match_guardian")R.string.import_match_guardian else R.string.import_match_student),
                        chosen,liveMatches.map{ScopeOption(it.getString("id"),it.getString("displayName"))},enabled=enabled){next,_->
                        if(liveMatches.any{it.optString("id")==next}){chosen=next;reportDraft()}
                    }
                }
                if(show!=null){
                    ImportChoice(stringResource(R.string.import_candidate),payer?.toString().orEmpty(),listOf(
                        ScopeOption("",stringResource(R.string.import_file_value)),
                        ScopeOption("true",stringResource(R.string.import_yes)),ScopeOption("false",stringResource(R.string.import_no))
                    ),enabled=enabled){next,_->payer=next.toBooleanStrictOrNull();reportDraft()}
                }
                val matchingConfirmed=!matched||liveMatches.any{it.optString("id")==chosen}
                SchoolButton(stringResource(R.string.import_save_decision),enabled=enabled&&!looking&&matchingConfirmed,
                    busy=rowPending,reserveBusy=true,variant=SchoolButtonVariant.Primary,modifier=Modifier.fillMaxWidth(),
                    onClick={
                        if(!enabled||looking||decision !in decisions||matched&&!liveMatches.any{it.optString("id")==chosen})return@SchoolButton
                        val body=JSONObject().put("rowNo",rowNo).put("decision",decision)
                        if(matched)body.put("matchedId",chosen)
                        payer?.let{body.put("payerCandidate",it)}
                        commit(body){
                            baseline=decision;payer=null;query="";resetLookup();changed=false;onDirty(false);open=false
                        }
                    })
            }
            operationError?.let{problem->
                Text(stringResource(problem),Modifier.focusRequester(errorFocus).focusable().semantics{liveRegion=LiveRegionMode.Polite},
                    color=MaterialTheme.colorScheme.error)
            }
        }
    }
}

private suspend fun IdentityViewModel.objectAt(path: String) =
    decodeData(schoolRequest(path)) { it as JSONObject }.data
private fun JSONArray.objects() = List(length(), ::getJSONObject)
