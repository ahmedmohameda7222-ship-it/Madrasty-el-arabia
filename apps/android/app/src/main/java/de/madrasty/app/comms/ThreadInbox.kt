package de.madrasty.app.comms

import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import de.madrasty.app.ui.SkeletonShape
import java.text.NumberFormat
import java.time.Instant
import java.util.Locale
import androidx.compose.ui.input.pointer.positionChanged
import androidx.compose.foundation.background
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.LayoutDirection
import de.madrasty.app.ui.releaseSchoolDrag
import de.madrasty.app.ui.schoolInboxReveal
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.material3.DropdownMenu
import de.madrasty.app.ui.PolishModalSheet
import de.madrasty.app.ui.SchoolIconButton
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.IconButton
import androidx.compose.material3.Icon
import androidx.compose.ui.res.painterResource
import androidx.compose.runtime.rememberCoroutineScope
import de.madrasty.app.ui.InterfaceLanguageProvider
import kotlinx.coroutines.launch
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.combinedClickable
import androidx.compose.ui.Alignment
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.material3.Badge
import androidx.compose.material3.ListItem
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.runtime.LaunchedEffect
import kotlinx.coroutines.delay
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import de.madrasty.app.R
import de.madrasty.app.academics.ReportTarget
import de.madrasty.app.academics.string
import de.madrasty.app.api.WirePage
import de.madrasty.app.api.decodeData
import de.madrasty.app.identity.loadAccountSurface
import de.madrasty.app.identity.HttpFailure
import kotlinx.coroutines.CancellationException
import org.json.JSONArray
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.Submit
import de.madrasty.app.school.timetableObject
import de.madrasty.app.school.scheduleRead
import de.madrasty.app.ui.Notice
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.AsyncState
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.semantics
import de.madrasty.app.ui.isolate
import de.madrasty.app.ui.SchoolAvatar
import de.madrasty.app.ui.NativePullRelease
import org.json.JSONObject

private val officeTitles=mapOf("student_affairs" to R.string.conversation_student_affairs,"accounts" to R.string.conversation_accounts)

// SchoolNavigation is recreated for each account/session/persona. Hold only
// browse metadata in the root, never threaded content across composition owners.
private data class InboxCursorDepth(val scope:NativeInboxScope,val rows:Int)
internal data class NativeInboxScope(val filter:String,val term:String,val parent:Boolean=false) {
    fun path()="/threads?limit=30&includeEmpty=false&"+(if(parent)"includeArchived=true" else "archived=${filter=="archive"}")+"&unread=${filter=="unread"}"+
        if(term.isNotEmpty())"&q=${Uri.encode(term)}" else ""
}
private fun nativeInboxScope(filter:String,search:String,parent:Boolean=false)=NativeInboxScope(
    filter.takeIf{(!parent&&it=="archive")||it=="unread"}?:"all",search.trim().take(120),parent,
)
private fun inboxRows(values:List<JSONObject>):List<JSONObject> = values.distinctBy{it.getString("id")}
private fun inboxDepth(previousScope:NativeInboxScope?,previousCount:Int,active:NativeInboxScope)=
    if(previousScope==active)previousCount.coerceAtLeast(0) else 0

internal class ThreadInboxState {
    var countRevision by mutableStateOf(0)
    var filter by mutableStateOf("all")
    var search by mutableStateOf("")
    var returnRow by mutableStateOf<String?>(null)
    val list=LazyListState()
    private var depth:InboxCursorDepth?=null
    fun browseDepth(scope:NativeInboxScope)=inboxDepth(depth?.scope,depth?.rows?:0,scope)
    fun rememberDepth(scope:NativeInboxScope,rows:Int){depth=InboxCursorDepth(scope,rows)}
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ThreadInbox(model:IdentityViewModel,state:ThreadInboxState,open:(String)->Unit,archivedThreads:Int?=null,
    selectedThread:String?=null,onStartConversation:(()->Unit)?=null,compose: @Composable () -> Unit = {}){
    val actor=model.session?.actor?:return
    val teacher=actor.persona==de.madrasty.app.ui.Persona.Teacher
    val parent=actor.persona==de.madrasty.app.ui.Persona.Guardian
    val compactStaff=teacher||actor.persona==de.madrasty.app.ui.Persona.Admin||parent
    val version=threadRefreshVersion(poll=true)
    val coroutine=rememberCoroutineScope()
    val pullRelease=remember(actor){NativePullRelease()}
    val keyboard=WindowInsets.ime
    val density=LocalDensity.current
    val configuration=androidx.compose.ui.platform.LocalConfiguration.current
    val numbers=remember(configuration.locales[0]){NumberFormat.getIntegerInstance(configuration.locales[0])}
    var queryTerm by remember(state){mutableStateOf(nativeInboxScope(state.filter,state.search,parent).term)}
    val currentScope=nativeInboxScope(state.filter,queryTerm,parent)
    val latestScope by rememberUpdatedState(currentScope)
    val latestActor by rememberUpdatedState(actor)
    val path=currentScope.path()
    var manual by remember(actor,currentScope){mutableStateOf(0)}
    var currentRead by remember(actor,currentScope){mutableStateOf(true)}
    var refreshing by remember(actor,currentScope){mutableStateOf(false)}
    var retainedError by remember(actor,currentScope){mutableStateOf(false)}
    var retainedOffline by remember(actor,currentScope){mutableStateOf(false)}
    var confirmedAt by remember(actor,currentScope){mutableStateOf<String?>(null)}
    var morePending by remember(actor,currentScope){mutableStateOf(false)}
    var pendingAction by remember(actor,currentScope){mutableStateOf<String?>(null)}
    var actionError by remember(actor,currentScope){mutableStateOf<String?>(null)}
    var actionFocus by remember(actor,currentScope){mutableStateOf<String?>(null)}
    var view by remember(actor,currentScope){mutableStateOf<AsyncState<WirePage<List<JSONObject>>>>(AsyncState.InitialLoading(SkeletonShape.Inbox))}
    var observed by remember(actor,currentScope){mutableStateOf(version to model.attendanceNetworkRevision)}
    var filtersOpen by remember{mutableStateOf(false)}
    val filterFocus=remember{FocusRequester()}
    var filterFocused by remember{mutableStateOf(false)}
    var returnFilterFocus by remember{mutableStateOf(false)}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    fun requestRefresh(pull:Boolean=false,counts:Boolean=false):Boolean {
        if(currentRead||morePending||pendingAction!=null)return false
        currentRead=true;refreshing=pull;manual++
        if(counts)state.countRevision++
        return true
    }
    val requestLatest by rememberUpdatedState(newValue={requestRefresh()})
    fun selectFilter(filter:String){
        if(state.filter!=filter){
            state.returnRow=null
            state.filter=filter;coroutine.launch {state.list.scrollToItem(0)}
        }
    }
    LaunchedEffect(state.search){
        delay(250)
        val next=nativeInboxScope(state.filter,state.search,parent).term
        if(next!=queryTerm){state.returnRow=null;queryTerm=next;state.list.scrollToItem(0)}
    }
    LaunchedEffect(filtersOpen,windowFocused,returnFilterFocus){
        if(!filtersOpen&&windowFocused&&returnFilterFocus){
            withFrameNanos{};returnFilterFocus=false;runCatching{filterFocus.requestFocus()}
        }
    }
    suspend fun read(url:String)=decodeData(model.schoolRequest(url)){ payload->
        (payload as JSONArray).let{items->inboxRows(List(items.length(),items::getJSONObject))}
    }
    LaunchedEffect(version,model.attendanceNetworkRevision,currentScope){
        val signal=version to model.attendanceNetworkRevision
        if(observed!=signal){observed=signal;requestLatest()}
    }
    LaunchedEffect(actor,currentScope,manual){
        currentRead=true
        try{
            val target=state.browseDepth(currentScope)
            val next=loadAccountSurface({requestLatest()}){
                var page=read(path)
                val used=mutableSetOf<String>()
                while(page.nextCursor!=null&&page.data.size<target){
                    val cursor=page.nextCursor?:break
                    check(used.add(cursor))
                    val part=read("$path&cursor=${Uri.encode(cursor)}")
                    page=WirePage(inboxRows(page.data+part.data),part.nextCursor)
                }
                page
            }
            if(latestActor!=actor||latestScope!=currentScope)return@LaunchedEffect
            val outcome=if(next is AsyncState.Error&&!model.hasValidatedNetwork())AsyncState.Offline{requestLatest()} else next
            if(view is AsyncState.Ready&&(outcome is AsyncState.Error||outcome is AsyncState.Offline)){
                retainedError=true;retainedOffline=outcome is AsyncState.Offline
            }else{
                view=outcome;retainedError=false;retainedOffline=false
                if(outcome is AsyncState.Ready){
                    confirmedAt=Instant.now().toString()
                    state.rememberDepth(currentScope,outcome.content.data.size)
                }
            }
        }finally{currentRead=false;refreshing=false}
    }

    val canAct=!currentRead&&!retainedError&&!morePending&&view is AsyncState.Ready&&
        nativeInboxScope(state.filter,state.search,parent)==currentScope
    val latestCanAct by rememberUpdatedState(canAct)
    val focusAfterReturn=if(selectedThread==null&&canAct)state.returnRow else null
    LaunchedEffect(focusAfterReturn,actionFocus,currentRead,windowFocused,pendingAction,view){
        if(!windowFocused||currentRead||pendingAction!=null)return@LaunchedEffect
        val contents=(view as? AsyncState.Ready)?.content?.data?:return@LaunchedEffect
        val missingReturn=focusAfterReturn!=null&&contents.none{it.optString("id")==focusAfterReturn}
        val missingAction=actionFocus!=null&&contents.none{it.optString("id")==actionFocus}
        if(missingReturn||missingAction){
            if(missingReturn)state.returnRow=null
            if(missingAction)actionFocus=null
            withFrameNanos{};runCatching{filterFocus.requestFocus()}
        }
    }
    fun mutate(thread:JSONObject,field:String,next:Boolean){
        if(!latestCanAct||pendingAction!=null||parent&&field=="archived")return
        val id=thread.getString("id")
        pendingAction=id;actionError=null
        coroutine.launch{
            var reread=false
            try{
                val receipt=decodeData(model.schoolRequest("/threads/$id/state",JSONObject().put(field,next),"PATCH")){it as JSONObject}.data
                check(receipt.getBoolean(field)==next)
                if(latestActor==actor&&latestScope==currentScope){state.countRevision++;reread=true}
            }catch(cancelled:CancellationException){throw cancelled}
            catch(error:HttpFailure){
                if(latestActor==actor&&latestScope==currentScope){
                    actionError=id
                    if(error.status in listOf(401,403,404)){
                        view=AsyncState.Forbidden();reread=true
                    }
                }
            }
            catch(_:Exception){if(latestActor==actor&&latestScope==currentScope)actionError=id}
            finally{
                pendingAction=null
                if(reread&&latestActor==actor&&latestScope==currentScope)requestRefresh()
            }
        }
    }

    val confirmedEmpty=canAct&&currentScope.term.isEmpty()&&currentScope.filter=="all"&&selectedThread==null&&onStartConversation!=null&&
        (view as? AsyncState.Ready)?.content?.let{it.data.isEmpty()&&it.nextCursor==null}==true
    Column(Modifier.fillMaxSize(),verticalArrangement=Arrangement.spacedBy(8.dp)){
        InboxSearchField(state.search){state.search=it}
        val filterLabel=stringResource(R.string.chat_filter_threads)
        val archive=stringResource(R.string.chat_archive_filter)
        FlowRow(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween,
            verticalArrangement=Arrangement.spacedBy(4.dp)){
            if(!compactStaff)FilterChip(state.filter=="archive",onClick={selectFilter(if(state.filter=="archive")"all" else "archive")},
                label={Text(archive+(archivedThreads?.let{" · "+numbers.format(it)}?:""),maxLines=2)})
            if(!parent&&compactStaff&&state.filter=="archive")Text(archive,style=MaterialTheme.typography.titleSmall)
            Row(verticalAlignment=Alignment.CenterVertically){
                if(compactStaff||!confirmedEmpty)compose()
                Box{
                    SchoolIconButton(onClick={returnFilterFocus=filterFocused;filtersOpen=true},
                        modifier=Modifier.focusRequester(filterFocus).onFocusChanged{filterFocused=it.isFocused}){
                        Text("⋯",Modifier.semantics{contentDescription=filterLabel},style=MaterialTheme.typography.titleLarge)
                    }
                    DropdownMenu(expanded=filtersOpen,onDismissRequest={filtersOpen=false}){
                        for((filter,label) in listOf("all" to R.string.directory_all,"unread" to R.string.comms_unread)){
                            DropdownMenuItem(text={Text(stringResource(label))},modifier=Modifier.semantics{selected=state.filter==filter},
                                onClick={selectFilter(filter);filtersOpen=false})
                        }
                        if(!parent&&compactStaff)DropdownMenuItem(text={Text(archive+(archivedThreads?.let{" · "+numbers.format(it)}?:""))},modifier=Modifier.semantics{selected=state.filter=="archive"},onClick={selectFilter(if(state.filter=="archive")"all" else "archive");filtersOpen=false})
                        DropdownMenuItem(text={Text(stringResource(R.string.retry))},enabled=!currentRead&&!morePending&&pendingAction==null,
                            onClick={requestRefresh(counts=true);filtersOpen=false})
                    }
                }
            }
        }
        PullToRefreshBox(
            isRefreshing=refreshing,
            // Do not compete with search/system IME or any in-flight list read.
            onRefresh={if(pullRelease.claim()&&keyboard.getBottom(density)==0)requestRefresh(pull=true,counts=true)},
            modifier=pullRelease.observe(Modifier.weight(1f).fillMaxWidth()),
        ){
            Column(Modifier.fillMaxSize()){
                AsyncSurface(view,SkeletonShape.Inbox){page->
                    val filtered=currentScope.term.isNotEmpty()||currentScope.filter=="unread"
                    if(page.data.isEmpty()){
                        if(filtered)AsyncSurface<Nothing>(AsyncState.Empty(filtered=true)){}
                        else Notice(if(currentScope.filter=="archive"){
                            if(configuration.locales[0].language=="ar")"لا توجد محادثات مؤرشفة." else "Keine archivierten Unterhaltungen."
                        }else if(configuration.locales[0].language=="ar")"لا توجد محادثات بعد." else "Noch keine Unterhaltungen.")
                        if(filtered)TextButton(enabled=!currentRead,onClick={
                            state.search="";queryTerm="";selectFilter("all")
                            coroutine.launch{state.list.scrollToItem(0)}
                        }){Text(stringResource(R.string.chat_clear_inbox_filters))}
                        if(confirmedEmpty&&!compactStaff){
                            onStartConversation?.let{start->Button(onClick={if(latestCanAct)start()},modifier=if(actor.persona==de.madrasty.app.ui.Persona.Admin)Modifier else Modifier.testTag("contact-compose")){
                                Text(if(configuration.locales[0].language=="ar")"ابدأ محادثة" else "Unterhaltung beginnen")
                            }}
                        }
                    }else ThreadRows(page.data,state.list,Modifier.weight(1f),
                        actions=::mutate,allowActions=canAct&&pendingAction==null,pendingThread=pendingAction,errorThread=actionError,
                        selectedThread=selectedThread,returnRow=focusAfterReturn,
                        rememberReturn={if(selectedThread==null)state.returnRow=it},returned={state.returnRow=null},
                        actionAnchor={actionFocus=it},compactTeacher=compactStaff,allowArchive=!parent,open=open)
                    page.nextCursor?.let{cursor->Submit(!currentRead&&!morePending&&pendingAction==null,R.string.staff_more,success=null){
                        if(currentRead||morePending||pendingAction!=null)return@Submit
                        morePending=true
                        try{
                            val next=read("$path&cursor=${Uri.encode(cursor)}")
                            if(latestScope==currentScope&&latestActor==actor&&(view as? AsyncState.Ready)?.content==page){
                                check(next.nextCursor!=cursor)
                                val rows=inboxRows(page.data+next.data)
                                view=AsyncState.Ready(WirePage(rows,next.nextCursor))
                                state.rememberDepth(currentScope,rows.size)
                            }
                        }catch(error:HttpFailure){
                            if(latestScope==currentScope&&latestActor==actor&&error.status in listOf(401,403,404))view=AsyncState.Forbidden()
                            throw error
                        }finally{morePending=false}
                    }}
                }
            }
        }
        // After the list: feedback cannot move the retained row anchor at the top.
        if(retainedError)FlowRow(verticalArrangement=Arrangement.Center){
            Text(stringResource(if(retainedOffline)R.string.offline else R.string.generic_error),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
            TextButton(enabled=!currentRead,onClick={requestRefresh()}){Text(stringResource(R.string.retry))}
            confirmedAt?.let{de.madrasty.app.ui.ConfirmedAt(it)}
        }
    }
}

@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
internal fun ThreadRows(threads:List<JSONObject>,state:LazyListState,modifier:Modifier=Modifier,
    actions:((JSONObject,String,Boolean)->Unit)?=null,allowActions:Boolean=true,pendingThread:String?=null,errorThread:String?=null,
    selectedThread:String?=null,returnRow:String?=null,rememberReturn:(String)->Unit={},
    returned:()->Unit={},actionAnchor:(String?)->Unit={},compactTeacher:Boolean=false,allowArchive:Boolean=true,open:(String)->Unit){
    var actionThread by remember{mutableStateOf<String?>(null)}
    var swipedThread by remember{mutableStateOf<String?>(null)}
    LaunchedEffect(threads,allowActions){
        if(!allowActions||threads.none{it.optString("id")==actionThread}){actionThread=null;swipedThread=null}
    }
    val locale=androidx.compose.ui.platform.LocalConfiguration.current.locales[0]
    val numbers=remember(locale){NumberFormat.getIntegerInstance(locale)}
    LazyColumn(modifier.fillMaxWidth(),state=state,contentPadding=PaddingValues(bottom=84.dp)){
        items(threads.distinctBy{it.getString("id")},key={it.getString("id")}){thread->
            val threadId=thread.getString("id")
            val menu=actionThread==threadId
            val towardStart=if(LocalLayoutDirection.current==LayoutDirection.Rtl)1 else -1
            var drag by remember { mutableFloatStateOf(0f) }
            var holdAllowed by remember(threadId){mutableStateOf(true)}
            val hasActions=actions!=null&&allowActions
            val swipe=if(!hasActions)Modifier else Modifier.pointerInput(threadId,towardStart){
                awaitEachGesture {
                    val first=awaitFirstDown(requireUnconsumed=false,pass=PointerEventPass.Main)
                    val edge=20.dp.toPx()
                    val protectedEnd=56.dp.toPx()
                    if(first.position.x<edge||first.position.x>size.width-edge||
                        (towardStart<0&&first.position.x>size.width-protectedEnd)||
                        (towardStart>0&&first.position.x<protectedEnd)){
                        return@awaitEachGesture
                    }
                    var owned=false
                    var surrendered=false
                    val recent=mutableListOf(first.uptimeMillis to first.position.x)
                    try{
                        while(true){
                            val event=awaitPointerEvent(PointerEventPass.Main)
                            val change=event.changes.firstOrNull{it.id==first.id}?:break
                            if(event.changes.count{it.pressed}>1){surrendered=true;holdAllowed=false}
                            if(surrendered){
                                drag=0f
                                if(!change.pressed)break
                                continue
                            }
                            val x=change.position.x-first.position.x
                            val y=change.position.y-first.position.y
                            if(kotlin.math.hypot(x,y)>10.dp.toPx())holdAllowed=false
                            if(!change.pressed){
                                if(owned&&!change.isConsumed){
                                    val speed=inboxRecentVelocity(recent,change.uptimeMillis,change.position.x)
                                    if(x*towardStart>0f&&releaseSchoolDrag(x,48.dp.toPx(),10.dp.toPx(),speed,800.dp.toPx())){
                                        swipedThread=threadId;actionThread=threadId
                                    }
                                    change.consume()
                                }
                                break
                            }
                            if(!owned){
                                if(change.isConsumed&&change.positionChanged()){surrendered=true;holdAllowed=false;continue}
                                when(classifyInboxMotion(x,y,10.dp.toPx())){
                                    -1->{surrendered=true;holdAllowed=false;continue}
                                    1->owned=true
                                    else->Unit
                                }
                            }
                            if(change.positionChanged()){
                                while(recent.isNotEmpty()&&change.uptimeMillis-recent.first().first>80L)recent.removeAt(0)
                                if(recent.lastOrNull()?.first?.let{change.uptimeMillis>it}!=false)recent+=change.uptimeMillis to change.position.x
                            }
                            if(owned){
                                change.consume()
                                drag=towardStart*schoolInboxReveal(x*towardStart,96.dp.toPx(),24.dp.toPx())
                            }else if(awaitPointerEvent(PointerEventPass.Final).changes.any{it.id==first.id&&it.isConsumed&&it.positionChanged()}){
                                surrendered=true;holdAllowed=false
                            }
                        }
                    }finally{
                        drag=0f;holdAllowed=true
                    }
                }
            }
            val actionLabel=stringResource(R.string.chat_actions)
            val rowFocus=remember(threadId){FocusRequester()}
            var rowFocused by remember(threadId){mutableStateOf(false)}
            val rowMenu=remember(threadId){FocusRequester()}
            var rowMenuFocused by remember(threadId){mutableStateOf(false)}
            var restoreMenuFocus by remember(threadId){mutableStateOf(false)}
            val windowFocused=LocalWindowInfo.current.isWindowFocused
            LaunchedEffect(menu,windowFocused,restoreMenuFocus,hasActions){
                if(!menu&&windowFocused&&restoreMenuFocus&&hasActions){
                    withFrameNanos{};restoreMenuFocus=false
                    if(runCatching{rowMenu.requestFocus()}.getOrDefault(false))actionAnchor(null)
                }
            }
            LaunchedEffect(returnRow,windowFocused){
                if(returnRow==threadId&&windowFocused){
                    withFrameNanos{}
                    if(runCatching{rowFocus.requestFocus()}.getOrDefault(false))returned()
                }
            }
            // A second finger invalidates this row's touch sequence all the
            // way through final UP; otherwise combinedClickable can turn the
            // tail into a normal navigation tap. Single touches and semantic
            // activation never touch this per-gesture rejection state.
            val rejectMultiTouch=Modifier.pointerInput(threadId){
                awaitEachGesture {
                    awaitFirstDown(requireUnconsumed=false,pass=PointerEventPass.Initial)
                    var rejected=false
                    do {
                        val event=awaitPointerEvent(PointerEventPass.Initial)
                        if(event.changes.count{it.pressed}>1)rejected=true
                        if(rejected)event.changes.forEach{it.consume()}
                    }while(event.changes.any{it.pressed})
                }
            }
            Box(Modifier.fillMaxWidth().clipToBounds().then(swipe)){
            if(drag!=0f||menu&&swipedThread==threadId)Box(Modifier.matchParentSize().background(MaterialTheme.colorScheme.secondaryContainer),contentAlignment=Alignment.CenterEnd){
                Box(Modifier.widthIn(min=96.dp),contentAlignment=Alignment.Center){Text("⋯",Modifier.clearAndSetSemantics{},color=MaterialTheme.colorScheme.onSecondaryContainer)}
            }
            // The translated foreground owns the gesture, but its two click
            // targets are siblings: the primary ListItem cannot cover the menu.
            Row(Modifier.fillMaxWidth().graphicsLayer{translationX=if(menu&&swipedThread==threadId)towardStart*96.dp.toPx() else drag}.then(rejectMultiTouch),
                verticalAlignment=Alignment.CenterVertically){
            ListItem(modifier=Modifier.weight(1f).heightIn(min=if(compactTeacher)64.dp else 80.dp).focusRequester(rowFocus).onFocusChanged{rowFocused=it.isFocused}
                    .then(if(selectedThread==threadId)Modifier.semantics{selected=true}else Modifier)
                    .combinedClickable(onClick={if(rowFocused)rememberReturn(threadId);open(threadId)},onLongClickLabel=actionLabel,
                        onLongClick=if(!hasActions)null else {{if(holdAllowed){swipedThread=null;actionThread=threadId}}}),
                colors=if(selectedThread==threadId)androidx.compose.material3.ListItemDefaults.colors(
                    containerColor=MaterialTheme.colorScheme.secondaryContainer,
                    headlineColor=MaterialTheme.colorScheme.onSecondaryContainer,
                    supportingColor=MaterialTheme.colorScheme.onSecondaryContainer,
                    trailingIconColor=MaterialTheme.colorScheme.onSecondaryContainer)
                else androidx.compose.material3.ListItemDefaults.colors(),
                headlineContent={Text(threadTitle(thread),maxLines=2,overflow=TextOverflow.Ellipsis)},
                supportingContent={Column(verticalArrangement=Arrangement.spacedBy(2.dp)){
                    if(!compactTeacher&&thread.optString("kind")=="office"&&thread.string("contactName")!=null)Text(stringResource(R.string.thread_office_context),style=MaterialTheme.typography.labelMedium)
                    if(!compactTeacher&&thread.string("latestSource")=="system")Text(stringResource(R.string.thread_system_context),style=MaterialTheme.typography.labelMedium)
                    thread.string("latestPreview")?.let{Text((if(compactTeacher&&thread.string("latestSource")=="system")stringResource(R.string.thread_system_context)+" · " else "")+isolate(it),modifier=Modifier.testTag("thread-row-preview-$threadId"),maxLines=if(compactTeacher)1 else 2,overflow=TextOverflow.Ellipsis)}
                }},
                leadingContent=if(compactTeacher)null else {{Box(Modifier.testTag("thread-row-avatar-$threadId")){ThreadAvatar(thread)}}},
                trailingContent={
                    Column(horizontalAlignment=Alignment.End,verticalArrangement=Arrangement.spacedBy(4.dp)){
                        thread.string("activityAt")?.let{stamp->
                            val locale=java.util.Locale.forLanguageTag(androidx.compose.ui.platform.LocalConfiguration.current.locales[0].language)
                            val date=runCatching{java.time.Instant.parse(stamp).atZone(java.time.ZoneId.systemDefault())}.getOrNull()
                            if(date!=null){
                                val format=if(date.toLocalDate()==java.time.LocalDate.now())java.time.format.DateTimeFormatter.ofLocalizedTime(java.time.format.FormatStyle.SHORT) else java.time.format.DateTimeFormatter.ofPattern("d MMM",locale)
                                Text(isolate(date.format(format.withLocale(locale))),modifier=Modifier.testTag("thread-row-time-$threadId"),style=MaterialTheme.typography.labelMedium)
                            }
                        }
                        if(thread.optBoolean("pinned")||thread.optBoolean("muted")||allowArchive&&thread.optBoolean("archived"))Row(horizontalArrangement=Arrangement.spacedBy(4.dp)){
                            if(thread.optBoolean("pinned"))Icon(painterResource(R.drawable.ic_comms_pin),contentDescription=stringResource(R.string.chat_pinned),modifier=Modifier.size(16.dp))
                            if(thread.optBoolean("muted"))Icon(painterResource(R.drawable.ic_comms_mute),contentDescription=stringResource(R.string.chat_muted),modifier=Modifier.size(16.dp))
                            if(allowArchive&&thread.optBoolean("archived"))Icon(painterResource(R.drawable.ic_comms_archive),contentDescription=stringResource(R.string.chat_archived),modifier=Modifier.size(16.dp))
                        }
                        val unread=thread.optInt("unread")
                        if(unread>0){
                            val label=stringResource(R.string.chat_unread)+" "+unread
                            Badge(Modifier.sizeIn(minWidth=20.dp,minHeight=20.dp).clearAndSetSemantics{contentDescription=label}){
                                Text(if(unread>99)"99+" else numbers.format(unread),Modifier.padding(horizontal=4.dp))
                            }
                        }
                    }
                })
                if(actions!=null)Box(Modifier.padding(end=8.dp)){
                            // Material's popup uses a separate window. Resolve
                            // the app's chosen locale in the owning scope.
                            val menuActions=listOf(
                                Triple("pinned",thread.optBoolean("pinned"),stringResource(if(thread.optBoolean("pinned"))R.string.chat_unpin else R.string.chat_pin)),
                                Triple("muted",thread.optBoolean("muted"),stringResource(if(thread.optBoolean("muted"))R.string.chat_unmute else R.string.chat_mute)),
                                Triple("archived",thread.optBoolean("archived"),stringResource(if(thread.optBoolean("archived"))R.string.chat_restore else R.string.chat_archive)),
                            ).filter{allowArchive||it.first!="archived"}
                            SchoolIconButton(modifier=Modifier.testTag("thread-row-actions-$threadId")
                                .focusRequester(rowMenu).onFocusChanged{rowMenuFocused=it.isFocused},
                                enabled=hasActions,onClick={restoreMenuFocus=rowMenuFocused;swipedThread=null;actionThread=if(menu)null else threadId}){
                                Text("⋯",Modifier.semantics{contentDescription=actionLabel},style=MaterialTheme.typography.titleLarge)
                            }
                            DropdownMenu(expanded=menu,onDismissRequest={swipedThread=null;actionThread=null},modifier=Modifier.widthIn(min=180.dp,max=320.dp)){
                                for((field,selected,label) in menuActions){
                                    DropdownMenuItem(modifier=Modifier.heightIn(min=48.dp),enabled=hasActions,text={Text(label)},onClick={if(restoreMenuFocus)actionAnchor(threadId);swipedThread=null;actionThread=null;actions(thread,field,!selected)})
                                }
                            }
                        }
            }
            }
            if(pendingThread==threadId||errorThread==threadId)Text(
                stringResource(if(pendingThread==threadId)R.string.pending else R.string.generic_error),
                Modifier.padding(start=68.dp,end=8.dp).semantics{liveRegion=LiveRegionMode.Polite},
                color=if(errorThread==threadId)MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant)
            HorizontalDivider(Modifier.padding(start=68.dp))
        }
    }
}

internal fun classifyInboxMotion(x:Float,y:Float,slop:Float):Int {
    val horizontal=kotlin.math.abs(x);val vertical=kotlin.math.abs(y)
    if(maxOf(horizontal,vertical)<slop)return 0
    return when{horizontal>=1.5f*vertical->1;vertical>=1.5f*horizontal->-1;else->0}
}

internal fun inboxRecentVelocity(samples:List<Pair<Long,Float>>,releaseMs:Long,position:Float):Float {
    val oldest=samples.firstOrNull{(time,_)->releaseMs-time in 1L..80L}?:return 0f
    return (position-oldest.second)*1000f/(releaseMs-oldest.first)
}

@Composable
private fun ThreadBack(close:()->Unit){
    IconButton(onClick=close,modifier=Modifier.size(48.dp)){
        Icon(painterResource(R.drawable.ic_comms_back),contentDescription=stringResource(R.string.back))
    }
}
private fun nativeThreadMatches(value:JSONObject,id:String)=value.optString("id")==id

@Composable
internal fun ThreadScreen(model:IdentityViewModel,id:String,drafts:NativeChatDrafts,openReference:(ReportTarget)->Unit,close:()->Unit){
    val actor=model.session?.actor?:return
    var changed by remember(id,actor){mutableStateOf(0)}
    var showContact by remember(id,actor){mutableStateOf(false)}
    var optionsOpen by remember(id,actor){mutableStateOf(false)}
    var rejected by remember(id,actor){mutableStateOf(false)}
    var blockedBack by remember(id,actor){mutableStateOf(false)}
    val contactFocus=remember(id){FocusRequester()}
    var hadContactFocus by remember(id){mutableStateOf(false)}
    var restoreContactFocus by remember(id){mutableStateOf(false)}
    val currentWindow=LocalWindowInfo.current.isWindowFocused
    val revision=threadRefreshVersion()+changed+model.attendanceNetworkRevision
    val thread=scheduleRead("/threads/$id",revision,fetch={path->
        val read=model.timetableObject(path)
        if(!nativeThreadMatches(read,id))throw HttpFailure(404,"not_found")
        read
    },retainConfirmed=true,retainedScope=actor)
    val readable=!rejected&&(thread is AsyncState.Ready||thread is AsyncState.Refreshing)
    val forbidden=rejected||thread is AsyncState.Forbidden
    LaunchedEffect(readable,forbidden){
        if(!readable){showContact=false;optionsOpen=false;restoreContactFocus=false}
        if(forbidden)drafts.remove(id)
    }
    LaunchedEffect(showContact,currentWindow,restoreContactFocus){
        if(!showContact&&currentWindow&&restoreContactFocus){
            withFrameNanos{};restoreContactFocus=false;runCatching{contactFocus.requestFocus()}
        }
    }
    fun guardedBack(){
        if(drafts.canLeave(id))close() else blockedBack=true
    }
    BackHandler(onBack=::guardedBack)
    Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding().padding(12.dp),
        verticalArrangement=Arrangement.spacedBy(8.dp)){
        val shown:AsyncState<JSONObject> =if(forbidden)AsyncState.Forbidden() else thread
        if(shown !is AsyncState.WithContent)Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){ThreadBack(::guardedBack)}
        if(blockedBack&&!drafts.canLeave(id))Text(stringResource(R.string.chat_exit_pending),
            Modifier.semantics{liveRegion=LiveRegionMode.Polite})
        AsyncSurface(shown,SkeletonShape.Detail){value->
            Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
                ThreadBack(::guardedBack)
                // All three approved contact layouts are compact and photo-free.
                TextButton(enabled=readable,onClick={restoreContactFocus=hadContactFocus;showContact=true},
                    modifier=Modifier.weight(1f).heightIn(min=48.dp).focusRequester(contactFocus).onFocusChanged{hadContactFocus=it.isFocused}){
                    Column{
                        Text(threadTitle(value),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium,maxLines=2,overflow=TextOverflow.Ellipsis)
                        Text(value.optJSONObject("contact")?.string(if(androidx.compose.ui.platform.LocalConfiguration.current.locales[0].language=="de")"titleDe" else "titleAr")
                            ?:stringResource(R.string.chat_contact_view),style=MaterialTheme.typography.labelSmall)
                    }
                }
                val optionsLabel=stringResource(R.string.chat_actions)
                SchoolIconButton(enabled=readable,onClick={optionsOpen=!optionsOpen}){
                    Text("⋯",Modifier.semantics{contentDescription=optionsLabel},style=MaterialTheme.typography.titleLarge)
                }
            }
            value.string("inbox")?.let{officeTitles[it]}?.let{if(value.string("contactName")!=null)Text(stringResource(it))}
            if(actor.persona==de.madrasty.app.ui.Persona.Admin)Text(
                stringResource(if(value.getString("kind")=="office")R.string.chat_sender_shared_hint else R.string.chat_sender_private_hint),
                style=MaterialTheme.typography.labelSmall)
            if(showContact&&readable)ContactProfileDialog(value,actor.persona==de.madrasty.app.ui.Persona.Admin,openReference,compactTeacher=true){showContact=false}
            Conversation(model,value,Modifier.weight(1f),drafts,optionsOpen=optionsOpen,closeOptions={optionsOpen=false},readable=readable,
                onDenied={rejected=true;showContact=false;optionsOpen=false}){changed++}
        }
    }
}

@Composable
private fun ContactProfileDialog(thread:JSONObject,staff:Boolean,open:(ReportTarget)->Unit,compactTeacher:Boolean=false,close:()->Unit){
    val contact=thread.optJSONObject("contact")
    val language=androidx.compose.ui.platform.LocalConfiguration.current.locales[0].language
    val german=language=="de"
    val title=stringResource(R.string.chat_contact_information)
    val closeLabel=stringResource(R.string.close)
    PolishModalSheet(onDismiss=close) {
     // Keep the thread's selected app language in the Material sheet window.
     InterfaceLanguageProvider(language,{}) {
      Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
        BoxWithConstraints(Modifier.fillMaxWidth()){
            // Stacking gives the long localized heading a full row, without
            // shrinking the Close target or imposing a fixed header height.
            if(maxWidth<320.dp||androidx.compose.ui.platform.LocalDensity.current.fontScale>1.3f){
                Column(Modifier.fillMaxWidth()){
                    Text(title,Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
                    TextButton(onClick=close,modifier=Modifier.align(Alignment.End).heightIn(min=48.dp)){Text(closeLabel)}
                }
            }else Row(Modifier.fillMaxWidth(),Arrangement.SpaceBetween,Alignment.CenterVertically){
                Text(title,Modifier.weight(1f).semantics{heading()},style=MaterialTheme.typography.titleLarge)
                TextButton(onClick=close,modifier=Modifier.heightIn(min=48.dp)){Text(closeLabel)}
            }
        }
        if(!compactTeacher)ThreadAvatar(thread)
        Text(threadTitle(thread),style=MaterialTheme.typography.titleLarge)
        if(contact==null)Text(stringResource(R.string.chat_contact_unavailable)) else {
            Text(contact.getString(if(german)"titleDe" else "titleAr"))
            val contexts=contact.getJSONArray("contexts")
            if(contexts.length()>0){Text(stringResource(R.string.chat_contact_classes),style=MaterialTheme.typography.titleMedium);for(i in 0 until contexts.length())Text(isolate(contexts.getJSONObject(i).getString(if(german)"nameDe" else "nameAr")))}
            contact.string("workEmail")?.let{Text(stringResource(R.string.chat_contact_email));Text(isolate(it))}
            contact.string("workPhone")?.let{Text(stringResource(R.string.chat_contact_phone));Text(isolate(it))}
            if(staff){
                contact.string("contactEmail")?.let{Text(stringResource(R.string.chat_contact_email_personal));Text(isolate(it))}
                contact.string("contactPhone")?.let{Text(stringResource(R.string.chat_contact_phone_personal));Text(isolate(it))}
            }
            contact.optJSONArray("children")?.let{children->
                if(children.length()>0)Text(stringResource(R.string.chat_contact_children),style=MaterialTheme.typography.titleMedium)
                for(i in 0 until children.length()){
                    val child=children.getJSONObject(i)
                    if(staff)TextButton(onClick={close();open(ReportTarget("student",child.getString("id"),null))}){Text(isolate(child.getString("displayName")))}
                    else Text(isolate(child.getString("displayName")))
                    Text(isolate(child.getString("studentNumber"))+" · "+(child.string(if(german)"classNameDe" else "classNameAr")?:stringResource(if(child.optString("enrollmentState")=="inactive")R.string.family_finance_inactive else R.string.family_finance_unenrolled)))
                    Text(stringResource(when(child.optString("relationship")){"father"->R.string.chat_relation_father;"mother"->R.string.chat_relation_mother;"legal"->R.string.chat_relation_legal;"other"->R.string.chat_relation_other;else->R.string.chat_relation_unknown}))
                }
            }
            if(staff)contact.optJSONArray("families")?.let{families->
                if(families.length()>0)Text(stringResource(R.string.chat_contact_families),style=MaterialTheme.typography.titleMedium)
                for(i in 0 until families.length()){val family=families.getJSONObject(i);TextButton(onClick={close();open(ReportTarget("family",family.getString("id"),null))}){Text(isolate(family.getString("displayName")))}}
            }
        }
      }
     }
    }
}

@Composable
private fun threadTitle(thread:JSONObject):String{
    val name=thread.string("contactName")
    val office=thread.string("inbox")?.let{officeTitles[it]}
    return name?.let(::isolate)?:stringResource(office?:R.string.conversation_direct)
}

@Composable
private fun ThreadAvatar(thread:JSONObject){
    SchoolAvatar(thread.string("contactName") ?: threadTitle(thread), size=48.dp)
}

@Composable
private fun threadRefreshVersion(poll:Boolean=false):Int{
    var version by remember{mutableStateOf(0)}
    val push by schoolPushRevision.collectAsState()
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(lifecycle,poll){if(poll)while(true){delay(15000);if(lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED))version++}}
    DisposableEffect(lifecycle){
        val observer=LifecycleEventObserver{_,event->if(event==Lifecycle.Event.ON_RESUME)version++}
        lifecycle.addObserver(observer)
        onDispose{lifecycle.removeObserver(observer)}
    }
    return version+push
}
