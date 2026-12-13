package de.madrasty.app.comms

import android.os.SystemClock
import androidx.compose.foundation.background
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.util.VelocityTracker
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
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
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
import de.madrasty.app.ui.InterfaceSettingsAction
import de.madrasty.app.ui.InterfaceLanguageProvider
import kotlinx.coroutines.launch
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.ui.Alignment
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.material3.Surface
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
import de.madrasty.app.academics.academicPages
import de.madrasty.app.academics.academicRead
import de.madrasty.app.academics.string
import de.madrasty.app.api.WirePage
import de.madrasty.app.api.decodeData
import de.madrasty.app.identity.loadAccountSurface
import de.madrasty.app.identity.HttpFailure
import kotlinx.coroutines.CancellationException
import org.json.JSONArray
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.Field
import de.madrasty.app.school.Submit
import de.madrasty.app.school.timetableObject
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

// SchoolNavigation is recreated for each account/session/persona.
internal class ThreadInboxState {
    var countRevision by mutableStateOf(0)
    var filter by mutableStateOf("all")
    var search by mutableStateOf("")
    val list=LazyListState()
}
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ThreadInbox(model:IdentityViewModel,state:ThreadInboxState,open:(String)->Unit,archivedThreads:Int?=null,compose: @Composable () -> Unit = {}){
    val version=threadRefreshVersion(poll=true)
    val scope=rememberCoroutineScope()
    var manual by remember{mutableStateOf(0)}
    var refreshing by remember{mutableStateOf(false)}
    val pullRelease=remember{NativePullRelease()}
    val keyboard=WindowInsets.ime
    val density=LocalDensity.current
    var actionError by remember{mutableStateOf(false)}
    var queryTerm by remember{mutableStateOf(state.search.trim())}
    LaunchedEffect(state.search){delay(250);val next=state.search.trim();if(next!=queryTerm){queryTerm=next;state.list.scrollToItem(0)}}
    Column(Modifier.fillMaxSize(),verticalArrangement=Arrangement.spacedBy(8.dp)){
        InboxSearchField(state.search){state.search=it}
        var filtersOpen by remember{mutableStateOf(false)}
        fun selectFilter(filter:String){if(state.filter!=filter){state.filter=filter;scope.launch{state.list.scrollToItem(0)}}}
        val filterLabel=if(androidx.compose.ui.platform.LocalConfiguration.current.locales[0].language=="de")"Unterhaltungen filtern" else "تصفية المحادثات"
        Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.SpaceBetween){
            FilterChip(state.filter=="archive",onClick={selectFilter(if(state.filter=="archive")"all" else "archive")},label={Text(stringResource(R.string.chat_archive_filter)+(archivedThreads?.let{" · "+it.toString()}?:""))})
            Row(verticalAlignment=Alignment.CenterVertically){
                compose()
                Box{
                IconButton(onClick={filtersOpen=true},modifier=Modifier.semantics{contentDescription=filterLabel}){Text("⋯",style=MaterialTheme.typography.titleLarge)}
                DropdownMenu(expanded=filtersOpen,onDismissRequest={filtersOpen=false}){
                    for((filter,label) in listOf("all" to R.string.directory_all,"unread" to R.string.comms_unread)){
                        DropdownMenuItem(text={Text(stringResource(label))},onClick={selectFilter(filter);filtersOpen=false})
                    }
                    DropdownMenuItem(text={Text(stringResource(R.string.retry))},onClick={manual++;state.countRevision++;filtersOpen=false})
                }
            }
        }
            }
        val term=queryTerm.takeIf(String::isNotEmpty)?.let{"&q=${Uri.encode(it)}"}.orEmpty()
        val path="/threads?limit=30&includeEmpty=false&archived=${state.filter=="archive"}&unread=${state.filter=="unread"}$term"
        var view by remember(path){mutableStateOf<AsyncState<WirePage<List<JSONObject>>>>(AsyncState.InitialLoading())}
        var refreshError by remember(path){mutableStateOf(false)}
        suspend fun read(url:String)=decodeData(model.schoolRequest(url)){payload->(payload as JSONArray).let{items->List(items.length(),items::getJSONObject)}}
        LaunchedEffect(path,version,manual,model.attendanceNetworkRevision){
            try{
                val next=loadAccountSurface({manual++}){read(path)}
                if(view is AsyncState.Ready&&(next is AsyncState.Error||next is AsyncState.Offline)){refreshError=true}
                else{view=next;refreshError=false}
            }finally{refreshing=false}
        }
        if(actionError)Text(stringResource(R.string.generic_error),color=MaterialTheme.colorScheme.error)
        PullToRefreshBox(
            isRefreshing=refreshing,
            // Keep the search interaction in control while the actual system
            // keyboard is visible. An eligible pull may resume after it closes.
            onRefresh={if(pullRelease.claim()&&!refreshing&&keyboard.getBottom(density)==0){refreshing=true;manual++;state.countRevision++}},
            modifier=pullRelease.observe(Modifier.weight(1f).fillMaxWidth()),
        ){
            Column(Modifier.fillMaxSize()){
                AsyncSurface(view){page->
                    if(page.data.isEmpty())Text(stringResource(R.string.empty))
                    ThreadRows(page.data,state.list,Modifier.weight(1f),actions={thread,field,next->
                        scope.launch{
                            actionError=false
                            try{model.schoolRequest("/threads/${thread.getString("id")}/state",JSONObject().put(field,next),"PATCH");manual++;state.countRevision++}
                            catch(cancelled:CancellationException){throw cancelled}
                            catch(error:HttpFailure){if(error.status in listOf(401,403,404))manual++;actionError=true}
                            catch(_:Exception){actionError=true}
                        }
                    },open=open)
                    page.nextCursor?.let{cursor->Submit(true,R.string.staff_more,success=null){
                        try{val next=read("$path&cursor=${Uri.encode(cursor)}");if((view as? AsyncState.Ready)?.content==page)view=AsyncState.Ready(WirePage((page.data+next.data).distinctBy{it.getString("id")},next.nextCursor))}
                        catch(error:HttpFailure){if(error.status in listOf(401,403,404))view=AsyncState.Forbidden();throw error}
                    }}
                }
            }
        }
        // A retained-data warning must not shift the list's existing top/scroll anchor.
        if(refreshError)Row(verticalAlignment=Alignment.CenterVertically){Text(stringResource(R.string.generic_error),Modifier.weight(1f));TextButton(onClick={manual++}){Text(stringResource(R.string.retry))}}
    }
}

@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
internal fun ThreadRows(threads:List<JSONObject>,state:LazyListState,modifier:Modifier=Modifier,actions:((JSONObject,String,Boolean)->Unit)?=null,open:(String)->Unit){
    var actionThread by remember{mutableStateOf<String?>(null)}
    var swipedThread by remember{mutableStateOf<String?>(null)}
    LazyColumn(modifier.fillMaxWidth(),state=state,contentPadding=PaddingValues(bottom=84.dp)){
        items(threads.distinctBy{it.getString("id")},key={it.getString("id")}){thread->
            val threadId=thread.getString("id")
            val menu=actionThread==threadId
            val towardStart=if(LocalLayoutDirection.current==LayoutDirection.Rtl)1 else -1
            var drag by remember { mutableFloatStateOf(0f) }
            val swipe=if(actions==null)Modifier else Modifier.pointerInput(threadId,towardStart){
                var distance=0f
                var lastMotion=0L
                val velocity=VelocityTracker()
                detectHorizontalDragGestures(
                    onDragStart={distance=0f;lastMotion=0L;velocity.resetTracking()},
                    onDragCancel={drag=0f},
                    onDragEnd={
                        val speed=if(SystemClock.uptimeMillis()-lastMotion in 0L..80L)velocity.calculateVelocity().x else 0f
                        if(distance*towardStart>0&&releaseSchoolDrag(distance,48.dp.toPx(),10.dp.toPx(),speed,800.dp.toPx())){
                            swipedThread=threadId;actionThread=threadId
                        }
                        drag=0f
                    },
                    onHorizontalDrag={change,amount->
                        change.consume();distance+=amount;lastMotion=change.uptimeMillis
                        velocity.addPosition(change.uptimeMillis,change.position)
                        drag=towardStart*schoolInboxReveal(distance*towardStart,96.dp.toPx(),24.dp.toPx())
                    },
                )
            }
            val actionLabel=stringResource(R.string.chat_actions)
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
            ListItem(modifier=Modifier.weight(1f).heightIn(min=80.dp).combinedClickable(onClick={open(thread.getString("id"))},onLongClickLabel=actionLabel,onLongClick=if(actions==null)null else {{swipedThread=null;actionThread=threadId}}),
                headlineContent={Text(threadTitle(thread),maxLines=2,overflow=TextOverflow.Ellipsis)},
                supportingContent={thread.string("latestPreview")?.let{Text(isolate(it),modifier=Modifier.testTag("thread-row-preview-$threadId"),maxLines=2,overflow=TextOverflow.Ellipsis)}},
                leadingContent={Box(Modifier.testTag("thread-row-avatar-$threadId")){ThreadAvatar(thread)}},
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
                        if(thread.optBoolean("pinned")||thread.optBoolean("muted")||thread.optBoolean("archived"))Row(horizontalArrangement=Arrangement.spacedBy(4.dp)){
                            if(thread.optBoolean("pinned"))Icon(painterResource(R.drawable.ic_comms_pin),contentDescription=stringResource(R.string.chat_pinned),modifier=Modifier.size(16.dp))
                            if(thread.optBoolean("muted"))Icon(painterResource(R.drawable.ic_comms_mute),contentDescription=stringResource(R.string.chat_muted),modifier=Modifier.size(16.dp))
                            if(thread.optBoolean("archived"))Icon(painterResource(R.drawable.ic_comms_archive),contentDescription=stringResource(R.string.chat_archived),modifier=Modifier.size(16.dp))
                        }
                        val unread=thread.optInt("unread")
                        if(unread>0){
                            val label=stringResource(R.string.chat_unread)+" "+unread
                            Badge(Modifier.sizeIn(minWidth=20.dp,minHeight=20.dp).clearAndSetSemantics{contentDescription=label}){
                                Text(if(unread>99)"99+" else unread.toString(),Modifier.padding(horizontal=4.dp))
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
                            )
                            SchoolIconButton(modifier=Modifier.testTag("thread-row-actions-$threadId"),
                                onClick={swipedThread=null;actionThread=if(menu)null else threadId}){
                                Text("⋯",Modifier.semantics{contentDescription=actionLabel},style=MaterialTheme.typography.titleLarge)
                            }
                            DropdownMenu(expanded=menu,onDismissRequest={swipedThread=null;actionThread=null},modifier=Modifier.widthIn(min=180.dp,max=320.dp)){
                                for((field,selected,label) in menuActions){
                                    DropdownMenuItem(modifier=Modifier.heightIn(min=48.dp),text={Text(label)},onClick={swipedThread=null;actionThread=null;actions(thread,field,!selected)})
                                }
                            }
                        }
            }
            }
            HorizontalDivider(Modifier.padding(start=68.dp))
        }
    }
}

@Composable
private fun ThreadBack(close:()->Unit){
    IconButton(onClick=close,modifier=Modifier.size(48.dp)){
        Icon(painterResource(R.drawable.ic_comms_back),contentDescription=stringResource(R.string.back))
    }
}
@Composable
internal fun ThreadScreen(model:IdentityViewModel,id:String,drafts:NativeChatDrafts,openReference:(ReportTarget)->Unit,close:()->Unit){
    var changed by remember{mutableStateOf(0)}
    var showContact by remember(id){mutableStateOf(false)}
    var optionsOpen by remember(id){mutableStateOf(false)}
    val revision=threadRefreshVersion()+changed
    val thread=academicRead("/threads/$id",revision){model.timetableObject(it)}
    BackHandler(onBack=close)
    Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding().padding(12.dp),
        verticalArrangement=Arrangement.spacedBy(8.dp)){
        if(thread is AsyncState.InitialLoading||thread is AsyncState.Error||thread is AsyncState.Offline||thread is AsyncState.Forbidden)Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){ThreadBack(close)}
        AsyncSurface(thread){value->
            Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
                ThreadBack(close)
                ThreadAvatar(value)
                TextButton(onClick={showContact=true},modifier=Modifier.weight(1f)){Column{Text(threadTitle(value),style=MaterialTheme.typography.titleMedium,maxLines=2,overflow=TextOverflow.Ellipsis);Text(value.optJSONObject("contact")?.string(if(androidx.compose.ui.platform.LocalConfiguration.current.locales[0].language=="de")"titleDe" else "titleAr")?:stringResource(R.string.chat_contact_view),style=MaterialTheme.typography.labelSmall)}}
                val optionsLabel=stringResource(R.string.chat_actions)
                SchoolIconButton(onClick={optionsOpen=!optionsOpen}){Text("⋯",Modifier.semantics{contentDescription=optionsLabel},style=MaterialTheme.typography.titleLarge)}
            }
            value.string("inbox")?.let{officeTitles[it]}?.let{
                if(value.string("contactName")!=null)Text(stringResource(it))
            }
            if(model.session?.actor?.persona==de.madrasty.app.ui.Persona.Admin)Text(stringResource(if(value.getString("kind")=="office")R.string.chat_sender_shared_hint else R.string.chat_sender_private_hint),style=MaterialTheme.typography.labelSmall)
            if(showContact)ContactProfileDialog(value,model.session?.actor?.persona==de.madrasty.app.ui.Persona.Admin,openReference){showContact=false}
            Conversation(model,value,Modifier.weight(1f),drafts,optionsOpen=optionsOpen,closeOptions={optionsOpen=false}){changed++}
        }
    }
}

@Composable
private fun ContactProfileDialog(thread:JSONObject,staff:Boolean,open:(ReportTarget)->Unit,close:()->Unit){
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
        ThreadAvatar(thread)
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
