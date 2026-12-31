package de.madrasty.app.comms

import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.ActiveTask
import androidx.compose.material3.AlertDialog
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.Alignment
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.runtime.withFrameNanos
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.academics.academicRead
import android.net.Uri
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.snapshotFlow
import de.madrasty.app.ui.ConfirmedAt
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Surface
import androidx.compose.material3.Icon
import androidx.compose.runtime.key
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.expand
import androidx.compose.ui.semantics.collapse
import de.madrasty.app.api.WirePage
import de.madrasty.app.identity.loadAccountSurface
import de.madrasty.app.ui.SkeletonShape
import de.madrasty.app.api.decodeData
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.isolate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collect
import org.json.JSONObject
import java.text.NumberFormat
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale
import java.util.UUID

private enum class BroadcastAudience(val wire:String,val label:Int){
    AllGuardians("all_guardians",R.string.broadcast_all_guardians),
    AllTeachers("all_teachers",R.string.broadcast_all_teachers),
    ClassGuardians("class_guardians",R.string.broadcast_class_guardians);
    companion object{
        fun read(value:String)=entries.first{it.wire==value}
    }
}
private data class BroadcastClass(val id:String,val label:String)
private data class BroadcastOptions(val schoolWide:Boolean,val classes:List<BroadcastClass>){
    val kinds get()=buildList{
        if(schoolWide)addAll(listOf(BroadcastAudience.AllGuardians,BroadcastAudience.AllTeachers))
        if(classes.isNotEmpty())add(BroadcastAudience.ClassGuardians)
    }
}
private data class BroadcastText(val title:String="",val body:String=""){
    fun json()=JSONObject().put("title",title.trim()).put("body",body.trim())
    val complete get()=title.isNotBlank()&&body.isNotBlank()
    companion object{
        fun read(row:JSONObject)=BroadcastText(row.getString("title"),row.getString("body"))
    }
}
private data class BroadcastReview(
    val id:String,val kind:BroadcastAudience,val classId:String?,val classLabel:String?,val ar:BroadcastText,val de:BroadcastText,
    val arCount:Int,val deCount:Int,val expiresAt:String,
){
    val total get()=arCount+deCount
}
internal data class BroadcastBrowsePosition(val depth:Int,val key:String?,val offset:Int,val expanded:Set<String>,val focus:String?)
internal typealias BroadcastExternalExit=(() -> Unit,() -> Unit)->Unit
private class BroadcastFormState(private val language:String){
    var audience by mutableStateOf<BroadcastAudience?>(null)
    var selectedClass by mutableStateOf<String?>(null)
    var activeLanguage by mutableStateOf(language)
    var translated by mutableStateOf(false)
    var busy by mutableStateOf(false)
    var ar by mutableStateOf(BroadcastText())
    var de by mutableStateOf(BroadcastText())
    var review by mutableStateOf<BroadcastReview?>(null)
    var receipt by mutableStateOf<Int?>(null)
    var receiptPublicationId by mutableStateOf<String?>(null)
    var key by mutableStateOf<String?>(null)
    var error by mutableStateOf<Int?>(null)
    var fieldErrors by mutableStateOf(emptySet<String>())
    var touched by mutableStateOf(emptySet<String>())
    var denied by mutableStateOf(false)
    var generation by mutableIntStateOf(0)
    var lastFocus:FocusRequester?=null
    val dirty get()=review!=null||audience!=null||selectedClass!=null||ar!=BroadcastText()||de!=BroadcastText()
    var discardAction by mutableStateOf<(() -> Unit)?>(null)
        private set
    private var discardCancellation:(()->Unit)?=null
    var deferredExternal by mutableStateOf<Pair<()->Unit,()->Unit>?>(null)
        private set
    fun clearSensitive(){audience=null;selectedClass=null;activeLanguage=language;translated=false;ar=BroadcastText();de=BroadcastText();review=null;receipt=null;receiptPublicationId=null;key=null;error=null;fieldErrors=emptySet();touched=emptySet()}
    private fun decide(proceed:()->Unit,cancel:(()->Unit)?){
        if(dirty&&!denied){discardCancellation=cancel;discardAction={clearSensitive();proceed()}} else proceed()
    }
    fun requestExit(proceed:()->Unit){if(!busy&&discardAction==null)decide(proceed,null)}
    fun requestExternal(proceed:()->Unit,cancel:()->Unit){
        if(busy||discardAction!=null){deferredExternal?.second?.invoke();deferredExternal=proceed to cancel} else decide(proceed,cancel)
    }
    fun resumeExternal(){if(!busy&&discardAction==null){val next=deferredExternal;deferredExternal=null;next?.let{decide(it.first,it.second)}}}
    fun confirmDiscard(){val action=discardAction;discardAction=null;discardCancellation=null;action?.invoke()}
    fun cancelDiscard(){discardAction=null;discardCancellation?.invoke();discardCancellation=null}
    fun cancelExternal(){deferredExternal?.second?.invoke();deferredExternal=null;cancelDiscard()}
}
private enum class BroadcastTab(val label:Int){
    Compose(R.string.broadcast_new),History(R.string.broadcast_history),
}

@Composable
internal fun BroadcastHub(model:IdentityViewModel,close:()->Unit,initialBrowse:BroadcastBrowsePosition?=null,registerExit:(BroadcastExternalExit?)->Unit={},storeBrowse:(BroadcastBrowsePosition?)->Unit={}){
    val language=if(LocalContext.current.resources.configuration.locales[0].language=="de")"de" else "ar"
    val locale=Locale.forLanguageTag(language)
    val actor=model.session?.actor
    var tab by remember(actor){mutableStateOf(if(initialBrowse!=null)BroadcastTab.History else BroadcastTab.Compose)}
    var refresh by remember(actor){mutableIntStateOf(0)}
    val draft=remember(actor){BroadcastFormState(language)}
    DisposableEffect(draft){registerExit(draft::requestExternal);onDispose{registerExit(null);draft.cancelExternal()}}
    LaunchedEffect(draft.busy,draft.discardAction,draft.deferredExternal){draft.resumeExternal()}
    var historyPosition by remember(actor){mutableStateOf(initialBrowse)}
    var historyDepth by remember(actor){mutableIntStateOf(initialBrowse?.depth?:0)}
    var expandedHistory by remember(actor){mutableStateOf(initialBrowse?.expanded.orEmpty())}
    val version=refresh+model.attendanceNetworkRevision
    var options by remember(actor,language){mutableStateOf<AsyncState<BroadcastOptions>>(AsyncState.InitialLoading())}
    var optionsConfirmedAt by remember(actor,language){mutableStateOf("")}
    var optionsRetry by remember(actor,language){mutableIntStateOf(0)}
    var optionsPending by remember(actor,language){mutableStateOf(false)}
    fun retryOptions(){if(!optionsPending&&!draft.busy)optionsRetry++}
    fun denyScope(){
        draft.generation++;draft.denied=true;draft.clearSensitive();draft.cancelExternal();optionsConfirmedAt="";options=AsyncState.Forbidden()
        historyDepth=0;expandedHistory=emptySet();historyPosition=null;storeBrowse(null)
    }
    LaunchedEffect(actor,language,version,optionsRetry){
        if(actor==null){denyScope();return@LaunchedEffect}
        val generation=draft.generation
        val previous=(options as? AsyncState.WithContent)?.content
        optionsPending=true
        if(previous!=null&&options !is AsyncState.Stale)options=AsyncState.Refreshing(previous,optionsConfirmedAt)
        val result=loadAccountSurface(::retryOptions){
            val data=model.broadcastRecord("/broadcasts/options")
            val classes=data.getJSONArray("classes")
            BroadcastOptions(data.getBoolean("schoolWide"),List(classes.length()){index->
                val classRow=classes.getJSONObject(index)
                val name=classRow.getString(if(language=="de")"nameDe" else "nameAr")
                BroadcastClass(classRow.getString("id"),isolate(classRow.getString("code"))+" · "+isolate(name))
            })
        }
        if(generation!=draft.generation){optionsPending=false;return@LaunchedEffect}
        val next=when(result){
            is AsyncState.Ready->{optionsConfirmedAt=Instant.now().toString();draft.denied=false;result}
            is AsyncState.Error->if(previous!=null&&optionsConfirmedAt.isNotBlank())AsyncState.Stale(previous,optionsConfirmedAt,::retryOptions) else result
            is AsyncState.Forbidden->{denyScope();result}
            else->result
        }
        options=next;optionsPending=false
        if(next is AsyncState.Ready&&next.content.kinds.isEmpty()){
            draft.generation++;draft.clearSensitive();historyDepth=0;expandedHistory=emptySet();historyPosition=null;storeBrowse(null)
        }
    }
    val allowed=!draft.denied&&(options as? AsyncState.WithContent)?.content?.kinds?.isNotEmpty()==true
    val historyList=key(actor,allowed){rememberLazyListState()}
    val dirty=draft.dirty
    val confirmExit=draft.discardAction!=null
    LaunchedEffect(tab,dirty,draft.busy,draft.denied){if(tab!=BroadcastTab.History||dirty||draft.busy||draft.denied)storeBrowse(null)}
    val leave={draft.requestExit(close)}
    BackHandler(onBack=leave)
    val backFocus=remember{FocusRequester()}
    val headerFocus=remember{FocusRequester()}
    var restoreBack by remember{mutableStateOf(false)}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    fun cancelExit(){draft.cancelDiscard();restoreBack=true}
    LaunchedEffect(confirmExit,restoreBack,windowFocused){
        if(!confirmExit&&restoreBack&&windowFocused){withFrameNanos{};val restored=runCatching{draft.lastFocus?.requestFocus()==true}.getOrDefault(false);if(!restored){if(tab==BroadcastTab.History&&allowed)historyList.scrollToItem(0);withFrameNanos{};runCatching{backFocus.requestFocus()}};restoreBack=false}
    }
    if(confirmExit)AlertDialog(
        onDismissRequest=::cancelExit,
        shape=RoundedCornerShape(28.dp),
        title={Text(if(language=="de")"Entwurf verwerfen?" else "تجاهل المسودة؟")},
        confirmButton={
            val cancelFocus=remember{FocusRequester()}
            val dialogFocused=LocalWindowInfo.current.isWindowFocused
            var assigned by remember{mutableStateOf(false)}
            LaunchedEffect(dialogFocused){if(dialogFocused&&!assigned){withFrameNanos{};assigned=cancelFocus.requestFocus()}}
            FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp,Alignment.End),verticalArrangement=Arrangement.spacedBy(12.dp)){
                SchoolButton(label=stringResource(R.string.back),modifier=Modifier.focusRequester(cancelFocus),onClick=::cancelExit)
                SchoolButton(label=if(language=="de")"Verwerfen" else "تجاهل",variant=SchoolButtonVariant.Destructive,onClick={draft.confirmDiscard()})
            }
        },
    )
    var restoreHeader by remember{mutableStateOf(false)}
    var focusedHistory by remember(actor){mutableStateOf(initialBrowse?.focus)}
    val header:@Composable ()->Unit={
        Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(8.dp)){
            SchoolButton(label=stringResource(R.string.back),enabled=!draft.busy,modifier=Modifier.focusRequester(backFocus).onFocusChanged{if(it.isFocused)draft.lastFocus=backFocus},onClick={draft.lastFocus=backFocus;leave()})
            Text(stringResource(R.string.broadcast_title),Modifier.focusRequester(headerFocus).onFocusChanged{if(it.isFocused){draft.lastFocus=headerFocus;if(tab==BroadcastTab.History)focusedHistory="header"}}.focusable().semantics{heading()},style=if(tab==BroadcastTab.Compose)MaterialTheme.typography.titleLarge else MaterialTheme.typography.headlineLarge)
            FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                for(option in BroadcastTab.entries){
                    if(allowed)BroadcastChip(selected=tab==option,enabled=!draft.busy,onClick={tab=option},label=stringResource(option.label),onFocused={draft.lastFocus=it})
                }
                SchoolButton(label=stringResource(R.string.broadcast_refresh),enabled=!draft.busy&&!optionsPending,onClick={refresh++})
            }
        }
    }
    LaunchedEffect(restoreHeader,windowFocused){if(restoreHeader&&windowFocused){withFrameNanos{};if(runCatching{headerFocus.requestFocus()}.getOrDefault(false))restoreHeader=false}}
    if((tab==BroadcastTab.Compose||dirty||draft.busy)&&!draft.denied)ActiveTask(preventBack=draft.busy)
    Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding(),horizontalAlignment=Alignment.CenterHorizontally){
        if(tab==BroadcastTab.History&&allowed){
            BroadcastHistory(model,locale,version,historyList,historyDepth,{historyDepth=it},expandedHistory,
                onDenied={expandedHistory=emptySet();denyScope()},toggle={id->expandedHistory=if(id in expandedHistory)expandedHistory-id else expandedHistory+id},
                resume=historyPosition,onBrowse={position->historyPosition=position;expandedHistory=position.expanded;if(!draft.dirty&&!draft.busy&&!draft.denied)storeBrowse(position)},
                headerFocus=headerFocus,focusKey=focusedHistory,onFocus={focusedHistory=it},onActualFocus={draft.lastFocus=it},header={
                    header()
                    BroadcastReadStatus(options,optionsPending,::retryOptions,SkeletonShape.List,enabled=!draft.busy){restoreHeader=true}
                })
        }else{
            Column(Modifier.widthIn(max=if(tab==BroadcastTab.Compose)640.dp else 760.dp).fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
                verticalArrangement=Arrangement.spacedBy(24.dp)){
                header()
                BroadcastReadStatus(options,optionsPending,::retryOptions,if(tab==BroadcastTab.Compose)SkeletonShape.Excuse else SkeletonShape.List,enabled=!draft.busy){restoreHeader=true}
                val value=(options as? AsyncState.WithContent)?.content
                if(value!=null&&!draft.denied){
                    if(value.kinds.isEmpty())Text(stringResource(R.string.broadcast_no_recipients))
                    else if(tab==BroadcastTab.Compose)Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(16.dp)){BroadcastComposer(model,value,locale,draft,::denyScope,published={refresh++},openPublished={id->
                        if(!draft.dirty&&!draft.busy){expandedHistory=expandedHistory+id;historyPosition=BroadcastBrowsePosition(0,id,0,expandedHistory,id);tab=BroadcastTab.History;refresh++}
                    })}
                }
            }
        }
    }
}

@Composable
private fun BroadcastReadStatus(state:AsyncState<*>,pending:Boolean,retry:()->Unit,shape:SkeletonShape,enabled:Boolean=true,restored:()->Unit={}){
    val error=state is AsyncState.Error||state is AsyncState.Offline||state is AsyncState.Stale
    val focus=remember{FocusRequester()}
    var retryFocused by remember{mutableStateOf(false)}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    LaunchedEffect(error,pending,windowFocused){
        if(retryFocused&&!pending&&windowFocused){withFrameNanos{};if(error)runCatching{focus.requestFocus()} else restored();retryFocused=false}
    }
    if(error){
        Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(8.dp)){
            Text(if(state is AsyncState.Offline)stringResource(R.string.offline) else (state as? AsyncState.Error)?.message?:stringResource(R.string.generic_error),color=MaterialTheme.colorScheme.error,modifier=Modifier.semantics{liveRegion=LiveRegionMode.Polite})
            if(state is AsyncState.Stale)ConfirmedAt(state.confirmedAt)
            SchoolButton(label=stringResource(R.string.retry),enabled=enabled,busy=pending,reserveBusy=true,busyLabel=stringResource(R.string.loading),modifier=Modifier.focusRequester(focus),onClick={retryFocused=true;retry()})
        }
    }else AsyncSurface(state,shape=shape){}
}

@Composable
internal fun BroadcastThreadLink(model: IdentityViewModel, publication: String, open: (String) -> Unit, close: () -> Unit) {
    val result = academicRead("/broadcasts/inbox/$publication", model.attendanceNetworkRevision) { path ->
        // A publication can be readable before the delivery worker projects its private message.
        // Keep the real recipient link pending, without falling back to a retired inbox.
        repeat(30) {
            val thread=model.broadcastRecord(path).optString("threadId")
            if(thread.isNotBlank())return@academicRead thread
            delay(1000)
        }
        error("Broadcast delivery is still pending")
    }
    BackHandler(onBack = close)
    Column(Modifier.fillMaxSize().safeDrawingPadding().padding(20.dp)) {
        TextButton(onClick = close) { Text(stringResource(R.string.back)) }
        AsyncSurface(result) { thread ->
            LaunchedEffect(thread) { open(thread) }
        }
    }
}

@Composable
private fun BroadcastComposer(model:IdentityViewModel,options:BroadcastOptions,locale:Locale,draft:BroadcastFormState,denyScope:()->Unit,published:()->Unit,openPublished:(String)->Unit){
    val labels=NumberFormat.getIntegerInstance(locale)
    val scope=rememberCoroutineScope()
    var audience by draft::audience
    val kind=audience?.takeIf{it in options.kinds}
    var selectedClass by draft::selectedClass
    val targetClass=options.classes.firstOrNull{it.id==selectedClass}
    var activeLanguage by draft::activeLanguage
    var translated by draft::translated
    val primary=if(locale.language=="de")draft.de else draft.ar
    val arCopy=(if(translated)draft.ar else primary).let{it.copy(title=it.title.ifBlank{"إعلان المدرسة"})}
    val deCopy=(if(translated)draft.de else primary).let{it.copy(title=it.title.ifBlank{"Schulmitteilung"})}
    var ar by draft::ar
    var de by draft::de
    var review by draft::review
    var receipt by draft::receipt
    var key by draft::key
    var busy by draft::busy
    var error by draft::error
    val scopedReview=review
    val reviewScopeValid=scopedReview?.let{it.kind in options.kinds&&(it.kind!=BroadcastAudience.ClassGuardians||options.classes.any{row->row.id==it.classId})}==true
    val previewFocus=remember{FocusRequester()};val receiptFocus=remember{FocusRequester()};val errorFocus=remember{FocusRequester()};val audienceFocus=remember{FocusRequester()};val bodyFocus=remember{FocusRequester()}
    var focusTarget by remember{mutableStateOf<String?>(null)}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    LaunchedEffect(reviewScopeValid,scopedReview,busy){
        // Apply the option decision only to the same review it evaluated.
        // A queued effect from before the response must not erase a fresh preview.
        if(scopedReview!=null&&!reviewScopeValid&&!draft.busy&&draft.review===scopedReview){
            review=null;key=null;error=R.string.broadcast_stale;focusTarget="error"
        }
    }
    LaunchedEffect(focusTarget,windowFocused,busy){
        if(focusTarget!=null&&windowFocused&&!busy){withFrameNanos{};val requester=when(focusTarget){"preview"->previewFocus;"receipt"->receiptFocus;"audience"->audienceFocus;"body"->bodyFocus;else->errorFocus};if(runCatching{requester.requestFocus()}.getOrDefault(false))focusTarget=null}
    }
    fun fieldFailure(problem:HttpFailure){
        draft.fieldErrors=problem.fields.keys.mapNotNull{field->when{field.contains("classId")->"class";field.startsWith("audience")->"audience";field.contains("body")->"body:"+(if(field.contains(".ar"))"ar" else if(field.contains(".de"))"de" else activeLanguage);else->null}}.toSet()
        error=R.string.generic_error
        val bodyField=draft.fieldErrors.firstOrNull{it.startsWith("body:")}
        if(bodyField!=null){if(translated)activeLanguage=bodyField.substringAfter(':');focusTarget="body"}else focusTarget=if("audience" in draft.fieldErrors||"class" in draft.fieldErrors)"audience" else "error"
    }
    fun preview(){
        if(busy||!arCopy.complete||!deCopy.complete||kind==null||(kind==BroadcastAudience.ClassGuardians&&targetClass==null))return
        val chosenKind=kind
        val generation=draft.generation
        busy=true;receipt=null;draft.receiptPublicationId=null;error=null;draft.fieldErrors=emptySet()
        scope.launch{
            try{
                val target=JSONObject().put("kind",chosenKind.wire)
                if(kind==BroadcastAudience.ClassGuardians)target.put("classId",checkNotNull(targetClass).id)
                val body=JSONObject().put("audience",target).put("copy",JSONObject().put("ar",arCopy.json()).put("de",deCopy.json()))
                val value=model.broadcastRecord("/broadcasts/preview",body)
                if(draft.denied)return@launch
                if(generation!=draft.generation)return@launch
                val counts=value.getJSONObject("counts")
                val copy=value.getJSONObject("copy")
                review=BroadcastReview(value.getString("previewId"),chosenKind,
                    if(kind==BroadcastAudience.ClassGuardians)targetClass?.id else null,
                    if(kind==BroadcastAudience.ClassGuardians)targetClass?.label else null,
                    BroadcastText.read(copy.getJSONObject("ar")),BroadcastText.read(copy.getJSONObject("de")),
                    counts.getInt("ar"),counts.getInt("de"),value.getString("expiresAt"))
                key=UUID.randomUUID().toString();focusTarget="preview"
            }catch(cancelled:CancellationException){throw cancelled}
            catch(problem:HttpFailure){if(!draft.denied&&generation==draft.generation){if(problem.status in listOf(401,403,404))denyScope() else fieldFailure(problem)}}
            catch(_:Exception){if(!draft.denied&&generation==draft.generation){error=R.string.generic_error;focusTarget="error"}}
            finally{busy=false}
        }
    }
    fun send(current:BroadcastReview){
        if(busy||current.total<1||!reviewScopeValid||draft.denied)return
        val generation=draft.generation
        busy=true;error=null
        scope.launch{
            try{
                val result=model.broadcastRecord("/broadcasts",JSONObject().put("previewId",current.id),checkNotNull(key))
                if(draft.denied)return@launch
                if(generation!=draft.generation)return@launch
                val publicationId=UUID.fromString(result.getString("publicationId")).toString()
                val confirmedCount=result.getInt("recipientCount");check(confirmedCount>0)
                draft.receiptPublicationId=publicationId;receipt=result.getInt("recipientCount");focusTarget="receipt";draft.touched=emptySet();draft.fieldErrors=emptySet()
                review=null;ar=BroadcastText();de=BroadcastText();key=null;audience=null;selectedClass=null
                published()
            }catch(cancelled:CancellationException){throw cancelled}
            catch(problem:HttpFailure){
                if(draft.denied)return@launch
                if(generation!=draft.generation)return@launch
                if(problem.status in listOf(404,409)){review=null;key=null;error=R.string.broadcast_stale;focusTarget="error"}
                else if(problem.status in listOf(401,403))denyScope() else {error=R.string.generic_error;focusTarget="error"}
            }catch(_:Exception){if(!draft.denied&&generation==draft.generation){error=R.string.generic_error;focusTarget="error"}}
            finally{busy=false}
        }
    }
    error?.let{Text(stringResource(it),color=MaterialTheme.colorScheme.error,modifier=Modifier.focusRequester(errorFocus).onFocusChanged{if(it.isFocused)draft.lastFocus=errorFocus}.focusable().semantics{liveRegion=LiveRegionMode.Polite})}
    receipt?.let{count->
        Text(stringResource(R.string.broadcast_published)+" · "+stringResource(R.string.broadcast_count)+" "+isolate(labels.format(count)),Modifier.focusRequester(receiptFocus).onFocusChanged{if(it.isFocused)draft.lastFocus=receiptFocus}.focusable().semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyLarge)
        draft.receiptPublicationId?.takeIf{!draft.dirty}?.let{id->SchoolButton(stringResource(R.string.broadcast_open_confirmed),enabled=!busy,onClick={openPublished(id)})}
    }
    val active=review
    if(active!=null){
        Text(stringResource(R.string.broadcast_preview),Modifier.focusRequester(previewFocus).onFocusChanged{if(it.isFocused)draft.lastFocus=previewFocus}.focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
        Text(if(active.classLabel!=null)(if(locale.language=="de")"Sorgeberechtigte" else "أولياء الأمور")+" · "+active.classLabel else stringResource(active.kind.label))
        Text(stringResource(R.string.broadcast_count)+" · "+isolate(labels.format(active.total)))
        if(active.total==0)Text(stringResource(R.string.broadcast_no_recipients))
        BroadcastCard("ar",active.ar,stringResource(R.string.broadcast_arabic)+" · "+isolate(labels.format(active.arCount)))
        BroadcastCard("de",active.de,stringResource(R.string.broadcast_german)+" · "+isolate(labels.format(active.deCount)))
        Text(if(locale.language=="de")"App-Mitteilung und private Unterhaltungen. Keine Gruppen-Antwort; Zustellung wird getrennt erfasst." else "نشر في التطبيق ومحادثات خاصة. لا يوجد رد جماعي. التسليم مسجل بشكل مستقل.")
        Text(stringResource(R.string.broadcast_expires)+" · "+isolate(localizedTime(active.expiresAt,locale)))
        var deliveryHelp by remember(active.id){mutableStateOf(false)}
        TextButton(onClick={deliveryHelp=!deliveryHelp},enabled=!busy,modifier=Modifier.semantics{
            if(deliveryHelp)collapse{deliveryHelp=false;true}else expand{deliveryHelp=true;true}
        }){Text(if(locale.language=="de")"Wie erfolgt die Zustellung?" else "كيف يتم الإرسال؟")}
        if(deliveryHelp){Text(stringResource(R.string.broadcast_delivery_separate));Text(stringResource(R.string.broadcast_channel_context))}
        FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
            SchoolButton(label=stringResource(R.string.broadcast_confirm),enabled=active.total>0&&reviewScopeValid,onClick={send(active)},
                variant=SchoolButtonVariant.Primary,busy=busy,reserveBusy=true)
            SchoolButton(label=stringResource(R.string.broadcast_edit),enabled=!busy,onClick={review=null;key=null;error=null;focusTarget="audience"})
        }
        return
    }
    Text(stringResource(R.string.broadcast_audience),Modifier.focusRequester(audienceFocus).onFocusChanged{if(it.isFocused)draft.lastFocus=audienceFocus}.focusable().semantics{heading()},style=MaterialTheme.typography.titleMedium)
    FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
        for(value in options.kinds)BroadcastChip(selected=kind==value,enabled=!busy,onClick={audience=value;selectedClass=null;draft.fieldErrors=draft.fieldErrors-setOf("audience","class")},label=stringResource(value.label),onFocused={draft.lastFocus=it})
    }
    if("audience" in draft.fieldErrors)Text(stringResource(R.string.broadcast_required),color=MaterialTheme.colorScheme.error,modifier=Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    if(kind==BroadcastAudience.ClassGuardians){
        Text(stringResource(R.string.broadcast_class),style=MaterialTheme.typography.titleMedium)
        val choose:(BroadcastClass)->Unit={value->selectedClass=value.id;draft.fieldErrors=draft.fieldErrors-"class"}
        if(options.classes.size>20){
            val classList=rememberLazyListState(initialFirstVisibleItemIndex=options.classes.indexOfFirst{it.id==selectedClass}.coerceAtLeast(0))
            LazyColumn(state=classList,modifier=Modifier.fillMaxWidth().heightIn(max=480.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                itemsIndexed(options.classes,key={_,value->value.id}){_,value->BroadcastChip(selected=targetClass?.id==value.id,enabled=!busy,onClick={choose(value)},label=value.label,modifier=Modifier.fillMaxWidth(),onFocused={draft.lastFocus=it})}
            }
        }else FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
            for(value in options.classes)BroadcastChip(selected=targetClass?.id==value.id,enabled=!busy,onClick={choose(value)},label=value.label,onFocused={draft.lastFocus=it})
        }
        if("class" in draft.fieldErrors)Text(stringResource(R.string.broadcast_required),color=MaterialTheme.colorScheme.error,modifier=Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    }
    FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
        BroadcastChip(selected=activeLanguage=="ar",enabled=!busy,onClick={activeLanguage="ar"},label=stringResource(R.string.broadcast_arabic)+(if(ar.complete)" ✓" else ""),onFocused={draft.lastFocus=it})
        BroadcastChip(selected=activeLanguage=="de",enabled=!busy,onClick={activeLanguage="de"},label=stringResource(R.string.broadcast_german)+(if(de.complete)" ✓" else ""),onFocused={draft.lastFocus=it})
    }
    FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
        BroadcastChip(selected=!translated,enabled=!busy,onClick={translated=false;activeLanguage=locale.language},label=stringResource(R.string.broadcast_same_copy),onFocused={draft.lastFocus=it})
        BroadcastChip(selected=translated,enabled=!busy,onClick={translated=true},label=stringResource(R.string.broadcast_translation),onFocused={draft.lastFocus=it})
    }
    val visibleLanguage=if(translated)activeLanguage else locale.language
    val visibleCopy=if(visibleLanguage=="ar")ar else de
    val bodyKey="body:$visibleLanguage"
    val bodyError=bodyKey in draft.fieldErrors||(bodyKey in draft.touched&&visibleCopy.body.isBlank())
    BroadcastFields(if(visibleLanguage=="ar")R.string.broadcast_arabic else R.string.broadcast_german,visibleLanguage,visibleCopy,!busy,bodyError,bodyFocus,{draft.touched=draft.touched+bodyKey},{draft.lastFocus=it}){
        if(visibleLanguage=="ar")ar=it else de=it
        draft.fieldErrors=draft.fieldErrors-bodyKey
    }
    if(translated&&(ar.body.isBlank()||de.body.isBlank()))Text(stringResource(R.string.broadcast_translation_required),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
    SchoolButton(label=stringResource(R.string.broadcast_preview),
        enabled=arCopy.complete&&deCopy.complete&&kind!=null&&(kind!=BroadcastAudience.ClassGuardians||targetClass!=null),
        onClick=::preview,variant=SchoolButtonVariant.Primary,busy=busy,reserveBusy=true,busyLabel=stringResource(R.string.loading))
}

@Composable
private fun BroadcastChip(selected:Boolean,enabled:Boolean,onClick:()->Unit,label:String,modifier:Modifier=Modifier,onFocused:((FocusRequester)->Unit)?=null){
    val focus=remember{FocusRequester()}
    FilterChip(selected=selected,enabled=enabled,onClick=onClick,label={Text(label)},modifier=modifier.heightIn(min=48.dp).focusRequester(focus).onFocusChanged{if(it.isFocused)onFocused?.invoke(focus)},
        leadingIcon={Box(Modifier.size(20.dp).clearAndSetSemantics{},contentAlignment=Alignment.Center){
            if(selected)Text("✓",style=MaterialTheme.typography.bodyLarge)
        }})
}

@Composable
private fun BroadcastFields(languageLabel:Int,language:String,content:BroadcastText,editable:Boolean,bodyError:Boolean,bodyFocus:FocusRequester,onBodyTouched:()->Unit,onFocus:(FocusRequester)->Unit,change:(BroadcastText)->Unit){
    var wasFocused by remember(language){mutableStateOf(false)}
    val titleFocus=remember(language){FocusRequester()}
    val direction=if(language=="ar")TextDirection.ContentOrRtl else TextDirection.ContentOrLtr
    Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(16.dp)){
        Text(stringResource(languageLabel),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
        OutlinedTextField(content.title,{change(content.copy(title=it.take(180)))},Modifier.fillMaxWidth().heightIn(min=56.dp).focusRequester(titleFocus).onFocusChanged{if(it.isFocused)onFocus(titleFocus)},
            textStyle=MaterialTheme.typography.bodyLarge.copy(textDirection=direction),label={Text(stringResource(R.string.broadcast_subject))},singleLine=true,enabled=editable,shape=SchoolInputShape(),keyboardOptions=KeyboardOptions(imeAction=ImeAction.Next))
        OutlinedTextField(content.body,{change(content.copy(body=it.take(4000)))},Modifier.fillMaxWidth().heightIn(min=112.dp).focusRequester(bodyFocus).onFocusChanged{if(it.isFocused)onFocus(bodyFocus);if(wasFocused&&!it.isFocused)onBodyTouched();wasFocused=it.isFocused},
            isError=bodyError,supportingText=if(bodyError){{Text(stringResource(R.string.broadcast_required))}}else null,
            textStyle=MaterialTheme.typography.bodyLarge.copy(textDirection=direction),label={Text(stringResource(R.string.broadcast_body))},minLines=3,enabled=editable,shape=SchoolInputShape())
    }
}

@Composable
private fun BroadcastHistory(
    model:IdentityViewModel,locale:Locale,refresh:Int,listState:LazyListState,restoredDepth:Int,onDepth:(Int)->Unit,
    expandedHistory:Set<String>,onDenied:()->Unit,toggle:(String)->Unit,resume:BroadcastBrowsePosition?,onBrowse:(BroadcastBrowsePosition)->Unit,
    headerFocus:FocusRequester,focusKey:String?,onFocus:(String)->Unit,onActualFocus:(FocusRequester)->Unit,header:@Composable ()->Unit,
){
    val actor=model.session?.actor
    val scope=rememberCoroutineScope()
    var state by remember(actor){mutableStateOf<AsyncState<WirePage<List<JSONObject>>>>(AsyncState.InitialLoading())}
    var confirmedAt by remember(actor){mutableStateOf("")}
    var retry by remember(actor){mutableIntStateOf(0)}
    var paging by remember(actor){mutableStateOf(false)}
    var pageError by remember(actor){mutableStateOf(false)}
    var readPending by remember(actor){mutableStateOf(false)}
    val initial=remember(actor){resume}
    var restorePending by remember(actor){mutableStateOf(initial!=null)}
    var focusTarget by remember(actor){mutableStateOf<String?>(null)}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val moreFocus=remember{FocusRequester()}
    fun reload(){if(!readPending&&!paging)retry++}
    LaunchedEffect(actor,refresh,retry){
        if(actor==null){state=AsyncState.Forbidden();confirmedAt="";return@LaunchedEffect}
        val previous=(state as? AsyncState.WithContent)?.content
        val loaded=maxOf(previous?.data?.size?:0,restoredDepth)
        readPending=true
        if(previous!=null&&state !is AsyncState.Stale)state=AsyncState.Refreshing(previous,confirmedAt)
        pageError=false
        val result=loadAccountSurface(::reload){
            var page=model.broadcastPage()
            val cursors=mutableSetOf<String>()
            while(page.data.size<loaded&&page.nextCursor!=null){
                val cursor=page.nextCursor!!
                check(cursors.add(cursor)){"Pagination cursor did not advance"}
                val next=model.broadcastPage(cursor)
                check(next.nextCursor!=cursor){"Pagination cursor did not advance"}
                page=WirePage(page.data+next.data,next.nextCursor)
            }
            page
        }
        state=when(result){
            is AsyncState.Ready->{confirmedAt=Instant.now().toString();onDepth(result.content.data.size);result}
            is AsyncState.Error->if(previous!=null&&confirmedAt.isNotBlank())AsyncState.Stale(previous,confirmedAt,::reload) else result
            is AsyncState.Forbidden->{confirmedAt="";onDepth(0);result}
            else->result
        }
        readPending=false
    }
    LaunchedEffect(state is AsyncState.Forbidden){
        if(state is AsyncState.Forbidden){onDenied();listState.scrollToItem(0)}
    }
    val page=(state as? AsyncState.WithContent)?.content
    val rows=page?.data.orEmpty()
    fun indexOf(key:String?):Int=when(key){"header"->0;"read-status"->1;"more"->if(page?.nextCursor!=null)rows.size+2 else -1;else->rows.indexOfFirst{it.getString("id")==key}.let{if(it<0)-1 else it+2}}
    LaunchedEffect(page,restorePending){
        if(page!=null&&restorePending&&!readPending){
            val saved=initial
            val anchor=indexOf(saved?.key)
            listState.scrollToItem(anchor.coerceAtLeast(0),if(anchor>=0)(saved?.offset?:0).coerceAtLeast(0) else 0)
            focusTarget=saved?.focus?.let{if(it!="read-status"&&indexOf(it)>=0)it else "header"}
            restorePending=false
        }
    }
    LaunchedEffect(focusTarget,windowFocused,restorePending,readPending,paging){
        val target=focusTarget
        if(target!=null&&windowFocused&&!restorePending&&!readPending&&!paging){
            val index=indexOf(target)
            if(index>=0&&listState.layoutInfo.visibleItemsInfo.none{it.index==index})listState.scrollToItem(index)
            withFrameNanos{}
            val requester=when(target){"header","read-status"->headerFocus;"more"->moreFocus;else->null}
            if(requester!=null&&runCatching{requester.requestFocus()}.getOrDefault(false)){onFocus(target);focusTarget=null}
        }
    }
    LaunchedEffect(page,expandedHistory,focusKey,restorePending,readPending){
        if(page==null||restorePending||readPending)return@LaunchedEffect
        snapshotFlow{
            val first=listState.layoutInfo.visibleItemsInfo.firstOrNull{it.index==listState.firstVisibleItemIndex}
            BroadcastBrowsePosition(page.data.size,first?.key as? String,listState.firstVisibleItemScrollOffset,
                expandedHistory.filter{key->rows.any{it.getString("id")==key}}.toSet(),focusKey?.takeIf{indexOf(it)>=0})
        }.collect{position->if(position.key!=null)onBrowse(position)}
    }
    LazyColumn(state=listState,modifier=Modifier.widthIn(max=760.dp).fillMaxSize(),contentPadding=PaddingValues(16.dp)){
        item(key="header"){Column(Modifier.fillMaxWidth().padding(bottom=24.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){header()}}
        item(key="read-status"){
            BroadcastReadStatus(state,readPending,::reload,SkeletonShape.List){focusTarget="header"}
            if(page!=null&&page.data.isEmpty())Text(stringResource(R.string.empty))
            if(state is AsyncState.Ready&&!readPending&&initial?.key?.let{key->runCatching{UUID.fromString(key)}.isSuccess&&rows.none{it.getString("id")==key}}==true)
                Text(stringResource(R.string.broadcast_history_record_not_visible),modifier=Modifier.semantics{liveRegion=LiveRegionMode.Polite})
        }
        itemsIndexed(page?.data.orEmpty(),key={_,row->row.getString("id")}){index,row->
            val id=row.getString("id")
            val rowFocus=remember(id){FocusRequester()}
            BroadcastHistoryRow(row,locale,index==0,index==page?.data?.lastIndex,expanded=expandedHistory.contains(id),toggle={toggle(id)},focusModifier=Modifier.focusRequester(rowFocus).onFocusChanged{if(it.isFocused){onFocus(id);onActualFocus(rowFocus)}})
            LaunchedEffect(focusTarget,windowFocused,restorePending,readPending,paging){if(focusTarget==id&&windowFocused&&!restorePending&&!readPending&&!paging){withFrameNanos{};if(runCatching{rowFocus.requestFocus()}.getOrDefault(false)){onFocus(id);focusTarget=null}}}
        }
        page?.nextCursor?.let{cursor->item(key="more"){
            Column(Modifier.fillMaxWidth().padding(top=24.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                SchoolButton(label=stringResource(R.string.staff_more),enabled=state is AsyncState.Ready&&!paging&&!readPending,modifier=Modifier.focusRequester(moreFocus).onFocusChanged{if(it.isFocused){onFocus("more");onActualFocus(moreFocus)}},
                    busy=paging,reserveBusy=true,busyLabel=stringResource(R.string.loading),onClick={
                        if(state is AsyncState.Ready&&!paging&&!readPending){
                            paging=true;pageError=false;onFocus("more")
                            scope.launch{
                                try{
                                    val next=model.broadcastPage(cursor)
                                    check(next.nextCursor!=cursor){"Pagination cursor did not advance"}
                                    if((state as? AsyncState.Ready)?.content==page){
                                        val combined=page.data+next.data
                                        state=AsyncState.Ready(WirePage(combined,next.nextCursor))
                                        onDepth(combined.size);focusTarget=if(next.nextCursor!=null)"more" else combined.lastOrNull()?.getString("id")?:"header"
                                    }
                                }catch(cancelled:CancellationException){throw cancelled}
                                catch(error:HttpFailure){
                                    if((state as? AsyncState.Ready)?.content==page){
                                        if(error.status in listOf(401,403,404)){state=AsyncState.Forbidden();confirmedAt="";onDepth(0)}
                                        else {pageError=true;focusTarget="more"}
                                    }
                                }catch(_:Exception){if((state as? AsyncState.Ready)?.content==page){pageError=true;focusTarget="more"}}
                                finally{paging=false}
                            }
                        }
                    })
                if(pageError)Text(stringResource(R.string.generic_error),color=MaterialTheme.colorScheme.error,modifier=Modifier.semantics{liveRegion=LiveRegionMode.Polite})
            }
        }}
    }
}

@Composable
private fun BroadcastHistoryRow(row:JSONObject,locale:Locale,first:Boolean,last:Boolean,expanded:Boolean,toggle:()->Unit,focusModifier:Modifier=Modifier){
    val numbers=NumberFormat.getIntegerInstance(locale)
    val audience=BroadcastAudience.read(row.getJSONObject("audience").getString("kind"))
    val copy=row.getJSONObject("copy")
    val local=if(locale.language=="de")"de" else "ar"
    val rtl=LocalLayoutDirection.current==LayoutDirection.Rtl
    Surface(Modifier.fillMaxWidth(),shape=RoundedCornerShape(
        topStart=if(first)16.dp else 0.dp,topEnd=if(first)16.dp else 0.dp,
        bottomStart=if(last)16.dp else 0.dp,bottomEnd=if(last)16.dp else 0.dp),color=MaterialTheme.colorScheme.surface){
        Column{
            if(!first)HorizontalDivider(Modifier.padding(start=16.dp,end=16.dp))
            Row(focusModifier.fillMaxWidth().heightIn(min=72.dp).clickable(role=Role.Button,onClick=toggle).semantics{
                if(expanded)collapse{toggle();true} else expand{toggle();true}
            }.padding(horizontal=16.dp,vertical=12.dp),horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically){
                Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(4.dp)){
                    Text(isolate(copy.getJSONObject(local).getString("title")),style=MaterialTheme.typography.titleSmall)
                    Text(isolate(localizedTime(row.getString("publishedAt"),locale)),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Icon(painterResource(R.drawable.ic_chevron_end),contentDescription=null,modifier=Modifier.size(16.dp).rotate(if(expanded){if(rtl)90f else -90f}else{if(rtl)-90f else 90f}),tint=MaterialTheme.colorScheme.onSurfaceVariant)
            }
            if(expanded)Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                Text(stringResource(audience.label)+(if(audience==BroadcastAudience.ClassGuardians)" · "+isolate(row.getString(if(local=="de")"classDe" else "classAr")) else ""))
                Text(stringResource(R.string.broadcast_count)+" · "+isolate(numbers.format(row.getInt("recipientCount"))))
                val dispatch=row.getJSONObject("dispatch")
                Column(verticalArrangement=Arrangement.spacedBy(4.dp)){
                    for((field,label) in listOf("pending" to R.string.broadcast_pending,"queued" to R.string.broadcast_queued,"suppressed" to R.string.broadcast_suppressed)){
                        Text(stringResource(label)+" · "+isolate(numbers.format(dispatch.getInt(field))))
                    }
                }
                Text(stringResource(R.string.email),style=MaterialTheme.typography.titleSmall)
                val email=row.getJSONObject("emailDelivery")
                val emailStates=listOf("pending" to R.string.delivery_queued,"accepted" to R.string.delivery_accepted,
                    "delivered" to R.string.delivery_delivered,"unresolved" to R.string.delivery_needs_attention)
                Column(verticalArrangement=Arrangement.spacedBy(4.dp)){
                    for((field,label) in emailStates)Text(stringResource(label)+" · "+isolate(numbers.format(email.getInt(field))))
                }
                BroadcastCard("ar",BroadcastText.read(copy.getJSONObject("ar")),stringResource(R.string.broadcast_arabic))
                BroadcastCard("de",BroadcastText.read(copy.getJSONObject("de")),stringResource(R.string.broadcast_german))
            }
        }
    }
}

@Composable
private fun BroadcastCard(language:String,copy:BroadcastText,heading:String?=null,time:String?=null){
    Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(4.dp)){
        heading?.let{Text(it,style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)}
        CompositionLocalProvider(LocalLayoutDirection provides if(language=="ar")LayoutDirection.Rtl else LayoutDirection.Ltr){
            Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(4.dp)){
                Text(isolate(copy.title),style=MaterialTheme.typography.titleSmall)
                time?.let{Text(isolate(it),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)}
                Text(isolate(copy.body),style=MaterialTheme.typography.bodyLarge)
            }
        }
    }
}
private suspend fun IdentityViewModel.broadcastPage(cursor:String?=null)=decodeData(
    schoolRequest("/broadcasts?limit=25"+(cursor?.let{"&cursor=${Uri.encode(it)}"}?:"")),
){(it as org.json.JSONArray).let{rows->List(rows.length(),rows::getJSONObject)}}
private fun localizedTime(value:String,locale:Locale)=DateTimeFormatter.ofLocalizedDateTime(FormatStyle.SHORT)
    .withLocale(locale).withZone(ZoneId.systemDefault()).format(Instant.parse(value))

private suspend fun IdentityViewModel.broadcastRecord(path:String,body:JSONObject?=null,idempotency:String?=null)=decodeData(
    schoolRequest(path,body,if(body==null)"GET" else "POST",idempotency),
){it as JSONObject}.data
