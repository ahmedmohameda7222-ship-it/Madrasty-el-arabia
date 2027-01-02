package de.madrasty.app.comms

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.PaddingValues
import android.net.Uri
import android.Manifest
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.focusable
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.material3.MediumTopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.rememberTopAppBarState
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Surface
import androidx.compose.material3.pulltorefresh.PullToRefreshDefaults
import androidx.compose.material3.pulltorefresh.pullToRefresh
import androidx.compose.material3.pulltorefresh.rememberPullToRefreshState
import androidx.compose.ui.platform.LocalDensity
import de.madrasty.app.api.WirePage
import de.madrasty.app.identity.loadAccountSurface
import de.madrasty.app.ui.NativePullRelease
import org.json.JSONArray
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.semantics.heading
import de.madrasty.app.ui.SchoolToggleRow
import de.madrasty.app.ui.ActiveTask
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import de.madrasty.app.R
import de.madrasty.app.api.decodeData
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.SchoolSession
import de.madrasty.app.identity.readPreferences
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishDetailHeader
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.ui.SkeletonShape
import de.madrasty.app.ui.LocalSettingsOperation
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.isolate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.text.NumberFormat
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale

@Composable
internal fun PushSessionBinding(model:IdentityViewModel,session:SchoolSession){
    val context=LocalContext.current.applicationContext
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    var resume by remember(session.actor){mutableIntStateOf(0)}
    DisposableEffect(lifecycle){
        val observer=LifecycleEventObserver{_,event->if(event==Lifecycle.Event.ON_RESUME)resume++}
        lifecycle.addObserver(observer)
        onDispose{lifecycle.removeObserver(observer)}
    }
    LaunchedEffect(session.actor,resume,model.attendanceNetworkRevision){
        try{reconcileAndroidPush(context,model,session.actor)}
        catch(cancelled:CancellationException){throw cancelled}
        catch(_:Exception){ /* In-app notices remain available if the provider is offline. */ }
    }
}

@Composable
internal fun NotificationAction(model:IdentityViewModel,open:()->Unit){
    val actor=model.session?.actor
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    var count by remember(actor){mutableIntStateOf(0)}
    val push by schoolPushRevision.collectAsState()
    LaunchedEffect(actor,model.attendanceNetworkRevision,push){
        if(actor==null)return@LaunchedEffect
        while(true){
            if(lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)){
                try{count=model.noticeObject("/notifications/count").getInt("unread")}
                catch(cancelled:CancellationException){throw cancelled}
                catch(problem:HttpFailure){if(problem.status in listOf(401,403))count=0}
                catch(_:Exception){ /* Refresh on the next poll. */ }
            }
            delay(25000)
        }
    }
    val label=if(count>0)stringResource(R.string.notices_count,count)else stringResource(R.string.notices_title)
    IconButton(onClick=open,modifier=Modifier.testTag("notice-bell")){
        // The action already announces the exact unread value. The painted
        // abbreviation is decorative, not a second or clamped AX label.
        BadgedBox(badge={if(count>0)Badge(Modifier.clearAndSetSemantics{}){Text(if(count>99)"99+" else NumberFormat.getIntegerInstance().format(count))}}){
            Icon(painterResource(R.drawable.ic_header_bell),contentDescription=label)
        }
    }
}

internal data class ChatCounts(val unread:Int=0,val archivedThreads:Int?=null)

@Composable
internal fun ChatThreadCounts(model:IdentityViewModel,refresh:Int=0):ChatCounts{
    val actor=model.session?.actor
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    var count by remember(actor){mutableStateOf(ChatCounts())}
    val push by schoolPushRevision.collectAsState()
    LaunchedEffect(actor,model.attendanceNetworkRevision,push,refresh){
        if(actor==null)return@LaunchedEffect
        while(true){
            if(lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)){
                try{val data=model.noticeObject("/threads/count");count=ChatCounts(data.getInt("unread"),data.optInt("archivedThreads",-1).takeIf{it>=0})}
                catch(cancelled:CancellationException){throw cancelled}
                catch(problem:HttpFailure){if(problem.status in listOf(401,403))count=ChatCounts()}
                catch(_:Exception){ /* Retain the last authorized value while offline. */ }
            }
            delay(12000)
        }
    }
    return count
}

internal data class NoticeBrowsePosition(val onlyUnread:Boolean,val depth:Int,val anchor:String?,val offset:Int,val focus:String?)
internal data class NoticeTargetAnchor(val kind:String,val id:String,val child:String,val date:String,val occurrence:Int)
private fun noticeTargetIdentity(target:JSONObject,occurrence:Int)=NoticeTargetAnchor(target.optString("kind"),target.optString("id"),target.optString("childId"),target.optString("date"),occurrence)
internal typealias NoticeExternalExit=(proceed:()->Unit,cancel:()->Unit)->Unit

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun NotificationCenter(
    model:IdentityViewModel,initial:String?,openTarget:(JSONObject)->Boolean,preferences:()->Unit,close:()->Unit,
    initialBrowse:NoticeBrowsePosition?=null,storeBrowse:(NoticeBrowsePosition?)->Unit={},
    autoOpenConsumed:Boolean=false,consumeAutoOpen:()->Unit={},
    targetAnchor:NoticeTargetAnchor?=null,storeTargetAnchor:(NoticeTargetAnchor?)->Unit={},
    registerExit:(NoticeExternalExit?)->Unit={},
){
    val language=if(LocalContext.current.resources.configuration.locales[0].language=="de")"de" else "ar"
    val time=DateTimeFormatter.ofLocalizedDateTime(FormatStyle.SHORT).withLocale(Locale.forLanguageTag(language)).withZone(ZoneId.systemDefault())
    val actor=model.session?.actor
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    val push by schoolPushRevision.collectAsState()
    val compact=actor?.persona==Persona.Teacher||actor?.persona==Persona.Admin||actor?.persona==Persona.Guardian
    var selected by remember(actor,initial){mutableStateOf(initial)}
    var onlyUnread by remember(actor){mutableStateOf(!compact&&(initialBrowse?.onlyUnread?:false))}
    var refresh by remember(actor){mutableIntStateOf(0)}
    var read by remember(actor){mutableStateOf(emptySet<String>())}
    val path="/notifications?limit=25&locale=$language&unread=$onlyUnread"
    var state by remember(actor,path){mutableStateOf<AsyncState<WirePage<List<JSONObject>>>>(AsyncState.InitialLoading())}
    var confirmedAt by remember(actor,path){mutableStateOf("")}
    val listState=key(actor,path){rememberLazyListState()}
    var returnFocus by remember(actor,path){mutableStateOf(initialBrowse?.takeIf{it.onlyUnread==onlyUnread}?.focus)}
    var restorePending by remember(actor,path){mutableStateOf(initialBrowse?.onlyUnread==onlyUnread)}
    var pending by remember(actor){mutableStateOf(emptySet<String>())}
    var readPending by remember(actor,path){mutableStateOf(false)}
    var deferredRefresh by remember(actor,path){mutableStateOf(false)}
    var markedReceipt by remember(actor,path){mutableStateOf<String?>(null)}
    var deniedNoticeIds by remember(actor,path){mutableStateOf(emptySet<String>())}
    var vanishedNotice by remember(actor,path){mutableStateOf(false)}
    val writePending=pending.any{it!="more"}
    val currentWritePending by rememberUpdatedState(writePending)
    DisposableEffect(actor){
        registerExit{proceed,cancel->if(currentWritePending)cancel() else proceed()}
        onDispose{registerExit(null)}
    }
    var generation by remember(actor,path){mutableIntStateOf(0)}
    fun reload(){if(pending.isNotEmpty()||readPending)deferredRefresh=true else refresh++}
    fun denyBrowse(){generation++;state=AsyncState.Forbidden();confirmedAt="";read=emptySet();markedReceipt=null;returnFocus=null;restorePending=false;deniedNoticeIds=emptySet();vanishedNotice=false;storeBrowse(null);storeTargetAnchor(null)}
    fun storeCurrentBrowse(focus:String?=returnFocus){
        val current=(state as? AsyncState.WithContent)?.content?:return
        val anchor=listState.layoutInfo.visibleItemsInfo.firstOrNull{it.index==listState.firstVisibleItemIndex}?.key as? String
        storeBrowse(NoticeBrowsePosition(onlyUnread,current.data.size,anchor,listState.firstVisibleItemScrollOffset,focus))
    }
    fun chooseFilter(value:Boolean){if(value!=onlyUnread&&pending.isEmpty()){storeBrowse(null);onlyUnread=value}}
    LaunchedEffect(pending.isEmpty(),readPending,deferredRefresh){if(pending.isEmpty()&&!readPending&&deferredRefresh){deferredRefresh=false;refresh++}}
    LaunchedEffect(actor,path,selected){
        if(selected==null)snapshotFlow{listState.firstVisibleItemIndex to listState.firstVisibleItemScrollOffset}.collect{
            if(!restorePending)storeCurrentBrowse()
        }
    }
    LaunchedEffect(actor,path,selected,refresh,model.attendanceNetworkRevision,push){
        if(actor==null){denyBrowse();return@LaunchedEffect}
        if(selected!=null)return@LaunchedEffect
        if(pending.isNotEmpty()){deferredRefresh=true;return@LaunchedEffect}
        readPending=true
        val readGeneration=generation
        val previous=(state as? AsyncState.WithContent)?.content
        val loaded=maxOf(previous?.data?.size?:0,if(restorePending)initialBrowse?.depth?:0 else 0)
        if(previous!=null)state=AsyncState.Refreshing(previous,confirmedAt)
        try{val result=loadAccountSurface(::reload){
            var page=model.noticePage(path)
            while(page.data.size<loaded&&page.nextCursor!=null){
                val cursor=page.nextCursor!!
                val next=model.noticePage("$path&cursor=${Uri.encode(cursor)}")
                check(next.nextCursor!=cursor){"Pagination cursor did not advance"}
                page=WirePage(page.data+next.data,next.nextCursor)
            }
            page
        }
        if(readGeneration!=generation)return@LaunchedEffect
        state=when(result){
            is AsyncState.Ready->{confirmedAt=Instant.now().toString();deniedNoticeIds=emptySet();result}
            is AsyncState.Error->if(previous!=null&&confirmedAt.isNotBlank())AsyncState.Stale(previous,confirmedAt,::reload) else result
            is AsyncState.Forbidden->{denyBrowse();result}
            else->result
        }}finally{readPending=false}
    }
    DisposableEffect(lifecycle,actor,path){
        val observer=LifecycleEventObserver{_,event->if(event==Lifecycle.Event.ON_RESUME)reload()}
        lifecycle.addObserver(observer)
        onDispose{lifecycle.removeObserver(observer)}
    }
    LaunchedEffect(actor,path,selected){
        if(actor==null||selected!=null)return@LaunchedEffect
        while(true){
            delay(25000)
            if(lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED))reload()
        }
    }
    fun back(){
        if(pending.any{it!="more"})return
        if(selected==null||initial!=null)close()
        else {selected=null;refresh++}
    }
    if(writePending)ActiveTask(preventBack=true)
    BackHandler(onBack=::back)
    BoxWithConstraints(Modifier.fillMaxSize().safeDrawingPadding().imePadding()){
        val medium=selected==null&&LocalDensity.current.fontScale<=1f&&maxHeight>=240.dp&&maxWidth>=320.dp
        val barScroll=key(selected){TopAppBarDefaults.exitUntilCollapsedScrollBehavior(rememberTopAppBarState())}
        Column(Modifier.fillMaxSize(),horizontalAlignment=Alignment.CenterHorizontally){
        Column(Modifier.widthIn(max=760.dp).fillMaxWidth().weight(1f).then(if(medium)Modifier.nestedScroll(barScroll.nestedScrollConnection)else Modifier).padding(horizontal=16.dp)){
            if(selected!=null)PolishDetailHeader(R.string.notices_title,::back)
            else if(medium){
                MaterialTheme(typography=MaterialTheme.typography.copy(headlineSmall=MaterialTheme.typography.headlineLarge)){
                    MediumTopAppBar(title={Text(stringResource(R.string.notices_title),Modifier.semantics{heading()})},
                        navigationIcon={IconButton(onClick=::back,enabled=!writePending){Icon(painterResource(R.drawable.ic_comms_back),stringResource(R.string.back))}},
                        windowInsets=WindowInsets(0,0,0,0),scrollBehavior=barScroll,
                        colors=TopAppBarDefaults.topAppBarColors(containerColor=MaterialTheme.colorScheme.background,scrolledContainerColor=MaterialTheme.colorScheme.background))
                }
            }else Row(Modifier.fillMaxWidth().heightIn(min=64.dp),horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically){
                SchoolButton(stringResource(R.string.back),onClick=::back,enabled=!writePending)
                Text(stringResource(R.string.notices_title),Modifier.weight(1f).semantics{heading()},style=MaterialTheme.typography.titleLarge)
            }
            val notice=selected
            if(notice!=null){
                key(actor,notice){
                    Column(Modifier.fillMaxWidth().weight(1f).verticalScroll(rememberScrollState()).padding(bottom=24.dp),
                        verticalArrangement=Arrangement.spacedBy(24.dp)){
                        NoticeDetail(model,notice,onOpenTarget={target->
                            storeCurrentBrowse(notice)
                            openTarget(target)
                        },autoOpenConsumed=autoOpenConsumed&&initial!=null,consumeAutoOpen={if(initial!=null)consumeAutoOpen()},
                            targetAnchor=targetAnchor.takeIf{initial!=null},storeTargetAnchor={if(initial!=null)storeTargetAnchor(it)},
                            onTargetRestored={if(initial!=null)storeTargetAnchor(null)},onDenied={denyBrowse()},onRead={read=read+notice})
                    }
                }
            }else{
                key(actor,path){
                    // The action scope belongs to the list, not to an item that can be disposed by LazyColumn.
                    val actionScope=rememberCoroutineScope()
                    var errors by remember{mutableStateOf(emptyMap<String,Int>())}
                    fun runAction(id:String,action:suspend ()->Unit){
                        if(pending.isNotEmpty()||readPending||state is AsyncState.Forbidden)return
                        pending=pending+id
                        errors=errors-id;vanishedNotice=false
                        actionScope.launch{
                            try{action()}
                            catch(cancelled:CancellationException){throw cancelled}
                            catch(error:HttpFailure){
                                if(error.status in listOf(401,403))denyBrowse()
                                else if(error.status==404&&id !in setOf("all","more")){deniedNoticeIds=deniedNoticeIds+id;vanishedNotice=true;returnFocus="filter";deferredRefresh=true}
                                else {errors=errors+(id to if(error.status==409)R.string.conflict else R.string.generic_error);returnFocus="action:"+id}
                            }
                            catch(_:Exception){errors=errors+(id to R.string.generic_error);returnFocus="action:"+id}
                            finally{pending=pending-id}
                        }
                    }
                    val page=(state as? AsyncState.WithContent)?.content
                    val visible=page?.data.orEmpty().filter{it.getString("id") !in deniedNoticeIds}.filter{!onlyUnread||it.isNull("readAt")&&it.getString("id") !in read&&!it.optBoolean("superseded")}
                    val refreshing=state is AsyncState.Refreshing
                    LaunchedEffect(page?.data?.size,restorePending){if(!restorePending&&page!=null){withFrameNanos{};storeCurrentBrowse()}}
                    LaunchedEffect(restorePending,state is AsyncState.Ready){
                        if(restorePending&&state is AsyncState.Ready){
                            val anchor=initialBrowse?.anchor
                            val row=visible.indexOfFirst{it.getString("id")==anchor}
                            val index=when{row>=0->row+2;anchor=="read-status"->1;anchor=="more"&&page?.nextCursor!=null->visible.size+2;anchor=="preferences"&&!compact->visible.size+2+if(page?.nextCursor!=null)1 else 0;else->0}
                            listState.scrollToItem(index,if(index==0&&anchor!="controls")0 else initialBrowse?.offset?:0)
                            restorePending=false;storeCurrentBrowse()
                        }
                    }
                    LaunchedEffect(returnFocus,visible,state is AsyncState.Ready,state is AsyncState.Stale,state is AsyncState.Forbidden,restorePending,pending.isEmpty()){
                        if(restorePending||pending.isNotEmpty())return@LaunchedEffect
                        val target=returnFocus?:return@LaunchedEffect
                        if(state is AsyncState.Forbidden){returnFocus=null;return@LaunchedEffect}
                        if(target=="filter"||target=="action:all"){listState.scrollToItem(0);return@LaunchedEffect}
                        if(target=="action:more"&&page?.nextCursor!=null){listState.scrollToItem(visible.size+2);return@LaunchedEffect}
                        if(target=="preferences"&&page!=null&&!compact){listState.scrollToItem(visible.size+2+if(page.nextCursor!=null)1 else 0);return@LaunchedEffect}
                        val rowTarget=target.removePrefix("action:")
                        val index=visible.indexOfFirst{it.getString("id")==rowTarget}
                        if(index>=0){
                            if(listState.layoutInfo.visibleItemsInfo.none{it.key==rowTarget})listState.scrollToItem(index+2)
                            if(target.startsWith("action:")&&(compact||!visible[index].isNull("readAt")||rowTarget in read||visible[index].optBoolean("superseded")))returnFocus=rowTarget
                        }else if(state is AsyncState.Ready||state is AsyncState.Stale){
                            listState.scrollToItem(0);returnFocus="filter"
                        }
                    }
                    val pullEligible=page!=null&&pending.isEmpty()&&!refreshing&&!readPending
                    val pullState=rememberPullToRefreshState()
                    val pullRelease=remember{NativePullRelease()}
                    val keyboard=WindowInsets.ime
                    val density=LocalDensity.current
                    Box(pullRelease.observe(Modifier.fillMaxWidth().weight(1f)).pullToRefresh(
                        state=pullState,isRefreshing=refreshing,enabled=pullEligible,
                        onRefresh={if(pullRelease.claim()&&pullEligible&&keyboard.getBottom(density)==0)reload()},
                    )){
                        LazyColumn(state=listState,modifier=Modifier.fillMaxSize(),contentPadding=PaddingValues(bottom=24.dp)){
                            item(key="controls"){
                                Column(Modifier.fillMaxWidth().padding(bottom=if(compact)12.dp else 24.dp),verticalArrangement=Arrangement.spacedBy(if(compact)8.dp else 24.dp)){
                                    if(!compact)FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                                        NoticeRestoreFocus(returnFocus=="filter"&&!onlyUnread,{returnFocus=null}){modifier->
                                            NoticeFilter(!onlyUnread,R.string.notices_all,{chooseFilter(false)},modifier,pending.isEmpty())
                                        }
                                        NoticeRestoreFocus(returnFocus=="filter"&&onlyUnread,{returnFocus=null}){modifier->
                                            NoticeFilter(onlyUnread,R.string.notices_unread,{chooseFilter(true)},modifier.testTag("notice-filter-unread"),pending.isEmpty())
                                        }
                                    }
                                    if(page!=null)NoticeRestoreFocus((returnFocus=="action:all"||compact&&returnFocus=="filter")&&pending.isEmpty()&&!readPending,{returnFocus=null}){modifier->
                                        NoticeAction(R.string.comms_mark_all,"all" in pending,errors["all"],enabled=pending.isEmpty()&&!readPending,modifier=modifier){runAction("all"){
                                        val marked=model.noticeObject("/notifications/read-all",JSONObject(),method="POST").getInt("marked")
                                        markedReceipt=marked.toString();read=read+page.data.map{it.getString("id")};returnFocus="filter"
                                        reload();signalNoticeChanged()
                                    }}}
                                    if(vanishedNotice)Text(stringResource(R.string.notices_unavailable),Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.error)
                                    markedReceipt?.let{receipt->Text(if(receipt=="one")stringResource(R.string.notices_marked) else stringResource(R.string.notices_marked_count,receipt.toInt()),Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium)}
                                }
                            }
                            item(key="read-status"){
                                NoticeReadStatus(state,readPending,::reload,shape=SkeletonShape.Notifications,enabled=pending.isEmpty(),onRecovered={returnFocus="filter"})
                                if(page!=null&&visible.isEmpty())AsyncSurface(AsyncState.Empty(filtered=onlyUnread,clear=if(onlyUnread&&pending.isEmpty()){{chooseFilter(false)}}else null)){}
                            }
                            itemsIndexed(visible,key={_,row->row.getString("id")}){index,row->
                                val id=row.getString("id")
                                NoticeLazyRow(index==0,index==visible.lastIndex){
                                    val corrected=row.optBoolean("superseded")
                                    val unread=row.isNull("readAt")&&id !in read&&!corrected
                                    val openLabel=stringResource(R.string.notices_open)
                                    val unreadLabel=stringResource(R.string.notices_unread)
                                    NoticeRestoreFocus(returnFocus==id,{returnFocus=null}){focusModifier->
                                        Row(focusModifier.fillMaxWidth().heightIn(min=if(compact)64.dp else 88.dp).testTag("notice-open-"+id).then(if(compact&&unread)Modifier.semantics{stateDescription=unreadLabel} else Modifier).clickable(enabled=pending.isEmpty(),role=Role.Button,onClickLabel=openLabel){returnFocus=id;storeCurrentBrowse(id);selected=id}
                                            .padding(horizontal=if(compact)12.dp else 16.dp,vertical=if(compact)10.dp else 12.dp),verticalAlignment=Alignment.CenterVertically){
                                            if(compact)Box(Modifier.size(24.dp).clearAndSetSemantics{},contentAlignment=Alignment.Center){
                                                if(unread)Box(Modifier.size(8.dp).background(MaterialTheme.colorScheme.primary,CircleShape))
                                            }else Icon(painterResource(R.drawable.ic_header_bell),null,Modifier.size(24.dp),tint=MaterialTheme.colorScheme.onSurfaceVariant)
                                            Spacer(Modifier.width(if(compact)8.dp else 12.dp))
                                            Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(if(compact)3.dp else 4.dp)){
                                                Text(isolate(row.getString("title")),style=if(compact&&unread)MaterialTheme.typography.titleSmall.copy(fontWeight=FontWeight.Bold) else MaterialTheme.typography.titleSmall)
                                                if(!compact) { if(unread)Text(stringResource(R.string.notices_unread),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant) }
                                                row.optJSONArray("contexts")?.let{contexts->
                                                    for(index in 0 until contexts.length()){
                                                        val context=noticeContextText(contexts.getJSONObject(index),language)
                                                        if(context.isNotBlank())Text(isolate(context),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
                                                    }
                                                    if(contexts.length()==0)Text(stringResource(R.string.notices_unavailable),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
                                                }
                                                Text(isolate(time.format(Instant.parse(row.getString("createdAt")))),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
                                                if(corrected)Text(stringResource(R.string.notices_corrected),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
                                            }
                                            Spacer(Modifier.width(8.dp))
                                            Icon(painterResource(R.drawable.ic_chevron_end),null,Modifier.size(16.dp),tint=MaterialTheme.colorScheme.onSurfaceVariant)
                                        }
                                    }
                                    if(unread&&!compact)Column(Modifier.fillMaxWidth().padding(start=52.dp,end=16.dp,bottom=12.dp)){
                                        NoticeRestoreFocus(returnFocus=="action:"+id&&pending.isEmpty()&&!readPending,{returnFocus=null}){modifier->
                                        NoticeAction(R.string.notices_mark,id in pending,errors[id],enabled=pending.isEmpty()&&!readPending,modifier=modifier){runAction(id){
                                            markNotice(model,id)
                                            read=read+id;markedReceipt="one";returnFocus=if(onlyUnread)"filter" else id
                                            signalNoticeChanged()
                                        }}}
                                    }
                                }
                            }
                            page?.nextCursor?.let{cursor->
                                item(key="more"){
                                    Column(Modifier.fillMaxWidth().padding(top=24.dp)){
                                        NoticeRestoreFocus(returnFocus=="action:more"&&pending.isEmpty()&&!readPending,{returnFocus=null}){modifier->
                                        NoticeAction(R.string.staff_more,"more" in pending,errors["more"],enabled=state is AsyncState.Ready&&pending.isEmpty()&&!readPending,modifier=modifier){runAction("more"){
                                            try{
                                                val next=model.noticePage("$path&cursor=${Uri.encode(cursor)}")
                                                check(next.nextCursor!=cursor){"Pagination cursor did not advance"}
                                                if((state as? AsyncState.Ready)?.content==page){
                                                    state=AsyncState.Ready(WirePage(page.data+next.data,next.nextCursor))
                                                    returnFocus=next.data.firstOrNull()?.getString("id")?:if(next.nextCursor!=null)"action:more" else visible.lastOrNull()?.getString("id")?:"filter"
                                                }
                                            }catch(error:HttpFailure){
                                                if(error.status in listOf(401,403,404))denyBrowse()
                                                throw error
                                            }
                                        }}}
                                    }
                                }
                            }
                            if(!compact)item(key="preferences"){
                                NoticeRestoreFocus(returnFocus=="preferences",{returnFocus=null}){modifier->
                                    TextButton(onClick={storeCurrentBrowse("preferences");preferences()},enabled=pending.isEmpty(),modifier=modifier.padding(top=24.dp).sizeIn(minWidth=48.dp,minHeight=48.dp),contentPadding=PaddingValues(horizontal=16.dp,vertical=8.dp)){Text(stringResource(R.string.account_preferences))}
                                }
                            }
                        }
                        if(pullEligible||refreshing)PullToRefreshDefaults.Indicator(state=pullState,isRefreshing=refreshing,modifier=Modifier.align(Alignment.TopCenter))
                    }
                }
            }
        }
    }
    }
}

private suspend fun IdentityViewModel.noticePage(path:String)=decodeData(schoolRequest(path)){
    val rows=it as JSONArray
    List(rows.length(),rows::getJSONObject)
}

@Composable
private fun NoticeLazyRow(first:Boolean,last:Boolean,content:@Composable ()->Unit){
    Surface(Modifier.fillMaxWidth(),shape=RoundedCornerShape(
        topStart=if(first)16.dp else 0.dp,topEnd=if(first)16.dp else 0.dp,
        bottomStart=if(last)16.dp else 0.dp,bottomEnd=if(last)16.dp else 0.dp),color=MaterialTheme.colorScheme.surface){
        Column{if(!first)HorizontalDivider(Modifier.padding(start=52.dp,end=16.dp));content()}
    }
}

@Composable
private fun NoticeRestoreFocus(requested:Boolean,restored:()->Unit,content:@Composable (Modifier)->Unit){
    val focus=remember{FocusRequester()}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    content(Modifier.focusRequester(focus))
    LaunchedEffect(requested,windowFocused){if(requested&&windowFocused){withFrameNanos{};if(focus.requestFocus())restored()}}
}

@Composable
private fun NoticeFilter(selected:Boolean,label:Int,action:()->Unit,modifier:Modifier,enabled:Boolean=true){
    FilterChip(selected,onClick=action,enabled=enabled,label={Text(stringResource(label))},modifier=modifier.heightIn(min=48.dp),
        leadingIcon={Box(Modifier.size(20.dp).clearAndSetSemantics{},contentAlignment=Alignment.Center){
            if(selected)Text("✓",style=MaterialTheme.typography.bodyLarge)
        }})
}

@Composable
private fun NoticeAction(label:Int,busy:Boolean,error:Int?,enabled:Boolean=true,modifier:Modifier=Modifier,action:()->Unit){
    Column(verticalArrangement=Arrangement.spacedBy(4.dp)){
        SchoolButton(label=stringResource(label),onClick=action,enabled=enabled,modifier=modifier,variant=SchoolButtonVariant.Secondary,busy=busy,reserveBusy=true)
        error?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.error)}
    }
}

@Composable
private fun <T> NoticeReadStatus(state:AsyncState<T>,pending:Boolean,retry:()->Unit,shape:SkeletonShape=SkeletonShape.Generic,enabled:Boolean=true,onRecovered:()->Unit={}){
    var retryFocused by remember{mutableStateOf(false)}
    val focus=remember{FocusRequester()}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val failed=state is AsyncState.Error||state is AsyncState.Stale
    if(failed||retryFocused&&pending){
        Column(verticalArrangement=Arrangement.spacedBy(8.dp)){
            Text(stringResource(R.string.generic_error),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)
            SchoolButton(label=stringResource(R.string.retry),onClick={retryFocused=true;retry()},enabled=enabled&&!pending,busy=pending,reserveBusy=true,modifier=Modifier.focusRequester(focus))
            if(state is AsyncState.Stale)de.madrasty.app.ui.ConfirmedAt(state.confirmedAt)
        }
    }else AsyncSurface(state,shape=shape){}
    LaunchedEffect(pending,failed,windowFocused){if(retryFocused&&!pending&&windowFocused){withFrameNanos{};if(failed)runCatching{focus.requestFocus()} else if(state is AsyncState.Ready)onRecovered();retryFocused=false}}
}

@Composable
private fun NoticeDetail(model:IdentityViewModel,id:String,onOpenTarget:(JSONObject)->Boolean,autoOpenConsumed:Boolean,consumeAutoOpen:()->Unit,
    targetAnchor:NoticeTargetAnchor?,storeTargetAnchor:(NoticeTargetAnchor?)->Unit,onTargetRestored:()->Unit,onDenied:()->Unit,onRead:()->Unit){
    var unavailable by remember(id){mutableStateOf(false)}
    var opening by remember(id){mutableStateOf(false)}
    var recoverFocus by remember(id){mutableStateOf(false)}
    fun openOnce(target:JSONObject,identity:NoticeTargetAnchor){
        if(opening)return
        opening=true;storeTargetAnchor(identity)
        if(!onOpenTarget(target)){unavailable=true;storeTargetAnchor(null);opening=false}
    }
    val language=if(LocalContext.current.resources.configuration.locales[0].language=="de")"de" else "ar"
    val actor=model.session?.actor
    var detailRetry by remember(actor,id){mutableIntStateOf(0)}
    var detailPending by remember(actor,id,language){mutableStateOf(false)}
    var detail by remember(actor,id,language){mutableStateOf<AsyncState<JSONObject>>(AsyncState.InitialLoading())}
    LaunchedEffect(actor,id,language,detailRetry){
        detailPending=true
        try{detail=loadAccountSurface({detailRetry++}){
        val opened=try{model.noticeObject("/notifications/$id?locale=$language")}catch(error:HttpFailure){
            if(error.status in listOf(401,403))onDenied()
            throw error
        }
        try{
            val reportDestination=opened.optJSONArray("targets")?.let{items->(0 until items.length()).any{items.getJSONObject(it).optString("kind")=="message_report"}}==true
            if(reportDestination&&actor?.persona!=Persona.Admin){onDenied();return@loadAccountSurface JSONObject().put("state","unavailable")}
            val exactReceipt=actor?.persona==Persona.Teacher||actor?.persona==Persona.Admin||actor?.persona==Persona.Guardian
            if(exactReceipt)check(model.session?.actor==actor){"Notification session changed"}
            val receipt=markNotice(model,id)
            if(exactReceipt)check(model.session?.actor==actor&&receipt.getString("id")==id&&runCatching{Instant.parse(receipt.getString("readAt"))}.isSuccess){"Unmatched notification read receipt"}
            onRead();signalNoticeChanged()
        }
        catch(cancelled:CancellationException){throw cancelled}
        catch(error:HttpFailure){
            if(error.status in listOf(401,403)){onDenied();return@loadAccountSurface JSONObject().put("state","unavailable")}
            if(error.status!=404)throw error
            return@loadAccountSurface JSONObject().put("state","unavailable")
        }
        opened
        }}finally{detailPending=false}
    }
    NoticeReadStatus(detail,detailPending,{detailRetry++},SkeletonShape.Detail,onRecovered={recoverFocus=true})
    (detail as? AsyncState.Ready)?.content?.let{item->
        val targets=item.optJSONArray("targets")
        val retiredGuardianTarget:(JSONObject)->Boolean={target->(actor?.persona==de.madrasty.app.ui.Persona.Guardian&&target.optString("kind")=="activity")||(actor?.persona!=Persona.Admin&&target.optString("kind")=="message_report")}
        if(item.getString("state")!="open"||targets==null||targets.length()==0||unavailable||
            (0 until targets.length()).all{retiredGuardianTarget(targets.getJSONObject(it))}){
            NoticeRestoreFocus(recoverFocus||targetAnchor!=null,{recoverFocus=false;onTargetRestored()}){modifier->
                Text(stringResource(R.string.notices_unavailable),modifier.focusable().semantics{liveRegion=LiveRegionMode.Polite})
            }
        }else if(targets.length()==1&&!autoOpenConsumed){
            val target=targets.getJSONObject(0)
            LaunchedEffect(id){consumeAutoOpen();openOnce(target,noticeTargetIdentity(target,0))}
        }else {
            val occurrences=mutableMapOf<NoticeTargetAnchor,Int>()
            val identities=List(targets.length()){index->
                val seed=noticeTargetIdentity(targets.getJSONObject(index),0)
                val count=occurrences[seed]?:0;occurrences[seed]=count+1;seed.copy(occurrence=count)
            }
            val valid=identities.filterIndexed{index,identity->targetLabel(identity.kind)!=null&&!retiredGuardianTarget(targets.getJSONObject(index))}
            if(valid.isEmpty())NoticeRestoreFocus(recoverFocus||targetAnchor!=null,{recoverFocus=false;onTargetRestored()}){modifier->
                Text(stringResource(R.string.notices_unavailable),modifier.focusable().semantics{liveRegion=LiveRegionMode.Polite})
            }else PolishGroup {
            for(index in 0 until targets.length()){
                val target=targets.getJSONObject(index)
                val identity=identities[index]
                val label=targetLabel(target.getString("kind"))
                if(label!=null&&!retiredGuardianTarget(target)){
                    if(identity!=valid.first())HorizontalDivider(Modifier.padding(start=52.dp,end=16.dp))
                    val order=isolate(NumberFormat.getIntegerInstance().format(index+1))
                    val context=item.optJSONArray("contexts")?.optJSONObject(index)?.let{noticeContextText(it,language)}.orEmpty()
                    NoticeRestoreFocus(targetAnchor==identity||((targetAnchor!=null&&targetAnchor !in valid||recoverFocus)&&identity==valid.first()),{recoverFocus=false;onTargetRestored()}){modifier->
                        PolishRow(title=stringResource(label),subtitle=context.ifBlank{order},
                            modifier=modifier.testTag("notice-target-"+index),enabled=!opening,
                            leading={Icon(painterResource(R.drawable.ic_header_bell),null,Modifier.size(24.dp))},
                            trailing={Icon(painterResource(R.drawable.ic_chevron_end),null,Modifier.size(16.dp))},
                            onClick={consumeAutoOpen();openOnce(target,identity)})
                    }
                }
            }
        }
        }
    }
}

private fun noticeContextText(value:JSONObject,language:String):String{
    val date=value.optString("date","").takeIf{it.isNotBlank()}?.let{runCatching{java.time.LocalDate.parse(it).format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(Locale.forLanguageTag(language)))}.getOrNull()}
    return listOfNotNull(value.optString("title","").takeIf{it.isNotBlank()},value.optString("child","").takeIf{it.isNotBlank()},value.optString("subject","").takeIf{it.isNotBlank()},date).joinToString(" · ")
}

private fun targetLabel(kind:String):Int?=when(kind){
    "thread"->R.string.nav_messages
    "broadcast"->R.string.broadcast_title
    "news"->R.string.school_news
    "event"->R.string.school_events
    "calendar_day"->R.string.school_events
    "timetable"->R.string.timetable_title
    "child"->R.string.nav_children
    "attendance"->R.string.nav_attendance
    "homework"->R.string.homework_title
    "evaluation"->R.string.evaluation_title
    "exam"->R.string.exam_title
    "activity"->R.string.academic_work
    "invoice"->R.string.fee_invoices
    "receipt"->R.string.receipt_title
    "message_report"->R.string.chat_report_open
    "fee_stop"->R.string.stop_title
    else->null
}

@Composable
internal fun NotificationOnboarding(model:IdentityViewModel,openPreferences:()->Unit){
    val actor=model.session?.actor?:return
    val context=LocalContext.current.applicationContext
    var show by remember(actor){mutableStateOf(false)}
    LaunchedEffect(actor,model.attendanceNetworkRevision){
        if(pushOnboardingDismissed(context,actor))return@LaunchedEffect
        try{
            val options=androidPushSettings(model)
            if(model.session?.actor==actor&&options!=null&&!reconcileAndroidPush(context,model,actor))show=true
        }catch(cancelled:CancellationException){throw cancelled}
        catch(_:Exception){show=false}
    }
    if(show)Column(verticalArrangement=Arrangement.spacedBy(4.dp)){
        Text(stringResource(R.string.notices_device),style=MaterialTheme.typography.titleMedium)
        Text(stringResource(R.string.notices_onboarding))
        FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
            SchoolButton(label=stringResource(R.string.account_preferences),onClick={dismissPushOnboarding(context,actor);show=false;openPreferences()},variant=SchoolButtonVariant.Primary)
            SchoolButton(label=stringResource(R.string.notices_later),onClick={dismissPushOnboarding(context,actor);show=false})
        }
        HorizontalDivider()
    }
}

@Composable
internal fun DeviceNotificationSettings(model:IdentityViewModel,locale:String,preferences:(()->Unit)?=null,showCorrespondence:Boolean=true,onLayoutSettled:(Boolean)->Unit={}){
    val context=LocalContext.current.applicationContext
    val actor=model.session?.actor?:return
    val scope=rememberCoroutineScope()
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    var settingsRetry by remember(actor){mutableIntStateOf(0)}
    var resume by remember(actor){mutableIntStateOf(0)}
    var enabled by remember(actor){mutableStateOf(false)}
    var denied by remember(actor){mutableStateOf(false)}
    var confirmed by remember(actor){mutableStateOf<Boolean?>(null)}
    var failedWrite by remember(actor){mutableStateOf<Boolean?>(null)}
    var lastReadAt by remember(actor){mutableStateOf("")}
    var retryCorrespondence by remember(actor,locale){mutableIntStateOf(0)}
    var correspondencePending by remember(actor,locale){mutableStateOf(false)}
    var correspondence by remember(actor,locale){mutableStateOf<AsyncState<de.madrasty.app.identity.AccountPreference>>(AsyncState.InitialLoading())}
    LaunchedEffect(actor,locale,model.attendanceNetworkRevision,retryCorrespondence,showCorrespondence){
        if(!showCorrespondence)return@LaunchedEffect
        correspondencePending=true
        try{correspondence=loadAccountSurface({retryCorrespondence++}){model.readPreferences(locale)}}finally{correspondencePending=false}
    }
    val busyState=remember(actor){mutableStateOf(false)}
    var busy by busyState
    var permissionPending by remember(actor){mutableStateOf(false)}
    var deviceReadPending by remember(actor){mutableStateOf(false)}
    var pendingEnable by remember(actor){mutableStateOf<Boolean?>(null)}
    var deviceKnown by remember(actor){mutableStateOf(false)}
    var deferredDeviceRead by remember(actor){mutableStateOf(false)}
    var options by remember(actor){mutableStateOf<AsyncState<AndroidPushSettings?>>(AsyncState.InitialLoading())}
    val registerOperation=LocalSettingsOperation.current
    DisposableEffect(registerOperation,busyState){
        registerOperation?.invoke(busyState)
        onDispose{registerOperation?.invoke(null)}
    }
    DisposableEffect(lifecycle,actor){
        val observer=LifecycleEventObserver{_,event->if(event==Lifecycle.Event.ON_RESUME)resume++}
        lifecycle.addObserver(observer)
        onDispose{lifecycle.removeObserver(observer)}
    }
    var error by remember(actor){mutableStateOf(false)}
    var retrySlot by remember(actor){mutableStateOf(false)}
    LaunchedEffect(actor,model.attendanceNetworkRevision,settingsRetry,resume){
        if(busy){deferredDeviceRead=true;return@LaunchedEffect}
        deviceReadPending=true
        try{
            val previous=options as? AsyncState.WithContent
            if(previous!=null)options=AsyncState.Refreshing(previous.content,lastReadAt.takeIf{it.isNotBlank()})
            options=when(val result=loadAccountSurface({settingsRetry++}){androidPushSettings(model)}){
                is AsyncState.Error->if(previous!=null&&lastReadAt.isNotBlank())AsyncState.Stale(previous.content,lastReadAt,{settingsRetry++}) else result
                else->result
            }
            if(options is AsyncState.Ready){
                enabled=reconcileAndroidPush(context,model,actor);deviceKnown=true;lastReadAt=Instant.now().toString();error=failedWrite!=null
                if(confirmed!=null&&confirmed!=enabled)confirmed=null
                denied=!androidPushAllowed(context)
            }else if(options is AsyncState.Forbidden){enabled=false;deviceKnown=false;confirmed=null;failedWrite=null;denied=false;lastReadAt=""}
            else deviceKnown=false
        }catch(cancelled:CancellationException){throw cancelled}
        catch(problem:HttpFailure){if(problem.status in listOf(401,403)){enabled=false;confirmed=null;failedWrite=null;lastReadAt="";options=AsyncState.Forbidden()};deviceKnown=false;error=options !is AsyncState.Forbidden}
        catch(_:Exception){deviceKnown=false;error=true}
        finally{deviceReadPending=false}
    }
    LaunchedEffect(busy,deferredDeviceRead){if(!busy&&deferredDeviceRead){deferredDeviceRead=false;settingsRetry++}}
    val layoutSettled=!deviceReadPending&&options !is AsyncState.InitialLoading&&options !is AsyncState.Refreshing&&
        (!showCorrespondence||(!correspondencePending&&correspondence !is AsyncState.InitialLoading&&correspondence !is AsyncState.Refreshing))
    SideEffect{onLayoutSettled(layoutSettled)}
    val provided=(options as? AsyncState.Ready)?.content
    fun bind(){
        if(provided==null||model.session?.actor!=actor){busy=false;permissionPending=false;pendingEnable=null;return}
        if(!androidPushAllowed(context)){denied=true;busy=false;permissionPending=false;pendingEnable=null;return}
        busy=true;pendingEnable=true;denied=false;error=false;confirmed=null;failedWrite=null
        scope.launch{
            try{bindAndroidPush(context,model,actor,provided);enabled=true;confirmed=true}
            catch(cancelled:CancellationException){throw cancelled}
            catch(problem:HttpFailure){if(problem.status in listOf(401,403)){options=AsyncState.Forbidden();deviceKnown=false;enabled=false;confirmed=null;failedWrite=null}else {error=true;failedWrite=true}}
            catch(_:Exception){error=true;failedWrite=true}
            finally{busy=false;pendingEnable=null}
        }
    }
    val request=rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()){approved->
        permissionPending=false
        if(approved)bind()else {denied=true;busy=false;pendingEnable=null}
    }
    fun disable(){
        if(busy||deviceReadPending||model.session?.actor!=actor)return
        busy=true;pendingEnable=false;error=false;confirmed=null;failedWrite=null
        scope.launch{
            try{disableAndroidPush(context,model);enabled=false;confirmed=false;deviceKnown=true}
            catch(cancelled:CancellationException){throw cancelled}
            catch(problem:HttpFailure){enabled=false;if(problem.status in listOf(401,403)){options=AsyncState.Forbidden();deviceKnown=false;confirmed=null;failedWrite=null}else{error=true;failedWrite=false}}
            catch(_:Exception){enabled=false;error=true;failedWrite=false} // existing binding detaches locally before its DELETE
            finally{busy=false;pendingEnable=null}
        }
    }
    fun toggle(){
        if(busy||permissionPending||deviceReadPending||!deviceKnown||provided==null||failedWrite!=null||error)return
        if(enabled)disable()
        else if(Build.VERSION.SDK_INT>=33&&context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){
            busy=true;permissionPending=true;pendingEnable=true;error=false;confirmed=null;failedWrite=null
            request.launch(Manifest.permission.POST_NOTIFICATIONS)
        }else bind()
    }
    HorizontalDivider()
    Text(stringResource(if(showCorrespondence)R.string.notices_device else R.string.notices_title),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
    if(showCorrespondence){
    NoticeReadStatus(correspondence,correspondencePending,{retryCorrespondence++},enabled=!busy)
    (correspondence as? AsyncState.Ready)?.content?.let{prefs->
        Text(stringResource(R.string.notices_correspondence)+" · "+stringResource(if(prefs.correspondenceLocale=="de")R.string.broadcast_german else R.string.broadcast_arabic))
    }
    }
    if(preferences!=null)TextButton(onClick=preferences,enabled=!busy,modifier=Modifier.sizeIn(minWidth=48.dp,minHeight=48.dp),contentPadding=PaddingValues(horizontal=16.dp,vertical=8.dp)){Text(stringResource(R.string.account_preferences))}
    val deviceFocus=remember{FocusRequester()}
    var restoreDeviceFocus by remember(actor){mutableStateOf(false)}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val canToggle=!busy&&!permissionPending&&!deviceReadPending&&deviceKnown&&provided!=null&&failedWrite==null&&!error
    NoticeReadStatus(options,deviceReadPending,{settingsRetry++},enabled=!busy,onRecovered={restoreDeviceFocus=true})
    val visibleOptions=options as? AsyncState.WithContent
    if(visibleOptions!=null){
        if(visibleOptions.content==null)Text(stringResource(R.string.notices_push_unavailable))
        else SchoolToggleRow(label=stringResource(R.string.notices_device),checked=enabled,asSwitch=true,
            enabled=canToggle,modifier=Modifier.focusRequester(deviceFocus),onCheckedChange={restoreDeviceFocus=true;toggle()})
    }
    LaunchedEffect(restoreDeviceFocus,canToggle,windowFocused){if(restoreDeviceFocus&&canToggle&&windowFocused){withFrameNanos{};if(runCatching{deviceFocus.requestFocus()}.getOrDefault(false))restoreDeviceFocus=false}}
    if(busy)Text(stringResource(if(pendingEnable==true)R.string.notices_device_enable else if(pendingEnable==false)R.string.notices_device_disable else R.string.pending)+" · "+stringResource(R.string.pending),Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium)
    if(denied)Text(stringResource(R.string.notices_permission),Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.error)
    if(error||failedWrite!=null||retrySlot){
        val retryFocus=remember{FocusRequester()}
        if(error||failedWrite!=null)Text(stringResource(R.string.generic_error),Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.error)
        SchoolButton(label=stringResource(R.string.retry),onClick={
            restoreDeviceFocus=true;retrySlot=true
            if(failedWrite==false&&deviceKnown)disable() else if(failedWrite==true&&deviceKnown&&provided!=null)bind() else {deviceReadPending=true;settingsRetry++}
        },enabled=!busy&&!deviceReadPending,busy=busy||deviceReadPending,reserveBusy=true,modifier=Modifier.focusRequester(retryFocus))
        LaunchedEffect(failedWrite,error,busy,deviceReadPending,windowFocused){if(!busy&&!deviceReadPending&&windowFocused){withFrameNanos{};if(error||failedWrite!=null){if(restoreDeviceFocus)runCatching{retryFocus.requestFocus()}} else retrySlot=false}}
    }
    if(!busy&&options !is AsyncState.Forbidden&&confirmed!=null)Text(stringResource(if(confirmed==true)R.string.notices_device_enabled_receipt else R.string.notices_device_disabled),Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium)
    else if(!busy&&deviceKnown&&enabled)Text(stringResource(R.string.notices_device_enabled),Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium)
}
private suspend fun IdentityViewModel.noticeObject(path:String,body:JSONObject?=null,method:String="GET")=
    decodeData(schoolRequest(path,body,method)){it as JSONObject}.data
private suspend fun markNotice(model:IdentityViewModel,id:String)=
    model.noticeObject("/notifications/$id",JSONObject().put("read",true),"PATCH")
