package de.madrasty.app.identity

import de.madrasty.app.ui.SkeletonShape
import androidx.compose.foundation.layout.heightIn
import androidx.compose.runtime.key
import de.madrasty.app.ui.SchoolSearchField
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.clickable
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.SchoolButton
import java.time.Instant
import androidx.compose.material3.Surface
import androidx.compose.material3.IconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.HorizontalDivider
import androidx.compose.ui.Alignment
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.style.TextOverflow
import de.madrasty.app.comms.ChatInputField
import de.madrasty.app.comms.ChatSendAction
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Button
import androidx.compose.material3.RadioButton
import androidx.compose.material3.FilterChip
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
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import de.madrasty.app.R
import de.madrasty.app.ui.Persona
import de.madrasty.app.api.WirePage
import de.madrasty.app.api.decodeData
import de.madrasty.app.school.Field
import de.madrasty.app.school.Submit
import de.madrasty.app.school.schoolCommand
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.Notice
import de.madrasty.app.ui.isolate
import de.madrasty.app.ui.SchoolAvatar
import de.madrasty.app.ui.schoolChatCanvas
import org.json.JSONArray
import org.json.JSONObject

// Shared by the actual directory route and the instrumented viewport test.
@Composable
internal fun FirstContactViewport(content:@Composable ColumnScope.()->Unit) {
    BoxWithConstraints(Modifier.fillMaxSize().testTag("directory-viewport").background(MaterialTheme.colorScheme.schoolChatCanvas).safeDrawingPadding().imePadding(),contentAlignment=Alignment.TopCenter) {
        Column(Modifier.widthIn(max=640.dp).fillMaxWidth().verticalScroll(rememberScrollState()).heightIn(min=maxHeight).padding(16.dp),
            verticalArrangement=Arrangement.SpaceBetween,content=content)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun DirectoryScreen(model: IdentityViewModel, openThread: (String) -> Unit, openMediaThread:(String,String,Boolean)->Unit, close: () -> Unit) {
    val teacher=model.session?.actor?.persona==Persona.Teacher
    val admin=model.session?.actor?.persona==Persona.Admin
    val parent=model.session?.actor?.persona==Persona.Guardian
    var search by remember { mutableStateOf("") }
    var query by remember { mutableStateOf("") }
    var view by remember { mutableStateOf("mine") }
    var refresh by remember { mutableStateOf(0) }
    val language = LocalConfiguration.current.locales[0].language
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    var draft by remember(model.session?.actor) { mutableStateOf<JSONObject?>(null) }
    BackHandler { if(draft!=null) draft=null else close() }
    DisposableEffect(lifecycle) {
        val observe = LifecycleEventObserver { _, event -> if (event == Lifecycle.Event.ON_RESUME) refresh++ }
        lifecycle.addObserver(observe)
        onDispose { lifecycle.removeObserver(observe) }
    }
    LaunchedEffect(search) { delay(250); query = search.trim() }
    val listState=rememberLazyListState()
    val current=draft
    DirectoryResults(
        model,query,if(teacher||parent)"mine" else if(admin)"all" else view,refresh,language,listState,openThread,composerVisible=current!=null,
        header={directoryHeadingModifier->
            Column(verticalArrangement=Arrangement.spacedBy(8.dp)){
                TextButton(onClick=close,modifier=Modifier.heightIn(min=48.dp)){Text(stringResource(R.string.back))}
                Text(stringResource(R.string.comms_new_message),directoryHeadingModifier.semantics { heading() },style=MaterialTheme.typography.headlineMedium)
                SchoolSearchField(R.string.directory_query,search,{ search=it.take(120) })
                if(!teacher&&!admin&&!parent)FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                    DirectoryViewChip(view=="mine",R.string.comms_my_contacts){view="mine"}
                    DirectoryViewChip(view=="all",R.string.comms_all_people){view="all"}
                }
            }
        },
        composer={
            if(current!=null){
                de.madrasty.app.ui.ActiveTask()
                FirstContactViewport {
                    FirstContactMessage(model,current,language,openThread,openMediaThread){draft=null}
                }
            }
        },
    ){draft=it}
}

@Composable
private fun DirectoryViewChip(selected:Boolean,label:Int,enabled:Boolean=true,choose:()->Unit){
    FilterChip(selected=selected,onClick=choose,enabled=enabled,label={Text(stringResource(label))},
        modifier=Modifier.sizeIn(minWidth=48.dp,minHeight=48.dp),
        leadingIcon={Box(Modifier.size(20.dp).clearAndSetSemantics {},contentAlignment=Alignment.Center){
            if(selected)RadioButton(selected=true,onClick=null)
        }})
}

// An additional presentation guard for Teacher mine. The authorized server
// directory projection and existing thread commands remain authoritative.
private fun teacherDirectoryContact(row:JSONObject):Boolean{
    val role=row.optString("role")
    return row.optJSONObject("target")?.optString("kind")=="office"||
        role=="guardian"&&(row.optJSONArray("contexts")?.length()?:0)>0||role in setOf("admin","principal","deputy","office")
}
private fun parentDirectoryContact(row:JSONObject):Boolean{
    val role=row.optString("role")
    val target=row.optJSONObject("target")?:return false
    return if(target.optString("kind")=="office")target.optString("id")=="student_affairs"
        else target.optString("kind")=="person"&&role=="teacher"&&(row.optJSONArray("contexts")?.length()?:0)>0
}
private data class DirectoryBrowseAnchor(val scope:String,val firstKey:String?,val offset:Int,val contactId:String)
private data class DirectoryBrowseGroup(val key:String,val title:Int,val rows:List<JSONObject>)

@Composable
private fun DirectoryResults(
    model:IdentityViewModel,query:String,view:String,refresh:Int,language:String,listState:LazyListState,
    open:(String)->Unit,composerVisible:Boolean,header:@Composable (Modifier)->Unit,composer:@Composable ()->Unit,
    compose:(JSONObject)->Unit,
) {
    val actor=model.session?.actor
    val teacher=actor?.persona==Persona.Teacher
    val admin=actor?.persona==Persona.Admin
    val parent=actor?.persona==Persona.Guardian
    val compactStaff=teacher||admin||parent
    var retry by remember(query,view,actor){mutableStateOf(0)}
    var state by remember(query,view,actor) { mutableStateOf<AsyncState<WirePage<List<JSONObject>>>>(AsyncState.InitialLoading(SkeletonShape.Directory)) }
    var confirmedAt by remember(query,view,actor) { mutableStateOf("") }
    var opening by remember(actor) { mutableStateOf<String?>(null) }
    var failed by remember(query,view,actor) { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val attempts=remember(actor){mutableMapOf<String,Pair<String,String>>()}
    val scopeKey=remember(query,view,actor){java.util.UUID.randomUUID().toString()}
    val currentScope by rememberUpdatedState(scopeKey)
    var anchor by remember(actor){mutableStateOf<DirectoryBrowseAnchor?>(null)}
    var focusTarget by remember(actor){mutableStateOf<String?>(null)}
    LaunchedEffect(query,view,actor,refresh,retry) {
        val previous=(state as? AsyncState.WithContent)?.content
        state=if(previous!=null&&confirmedAt.isNotBlank()) AsyncState.Refreshing(previous,confirmedAt) else AsyncState.InitialLoading(SkeletonShape.Directory)
        try {
            val expectedDepth=previous?.data?.size?:0
            var page=directoryPage(model,query,view,null)
            val seen=mutableSetOf<String>()
            while(page.data.size<expectedDepth&&page.nextCursor!=null){
                val cursor=page.nextCursor?:break
                if(!seen.add(cursor))break
                val next=directoryPage(model,query,view,cursor)
                val existing=page.data.map{it.getString("id")}.toSet()
                page=WirePage(page.data+next.data.filter{it.getString("id") !in existing},next.nextCursor)
            }
            confirmedAt=Instant.now().toString()
            state=AsyncState.Ready(page)
        } catch(cancel:CancellationException){throw cancel}
        catch(error:HttpFailure){
            state=when {
                error.status in listOf(401,403,404) -> {confirmedAt="";anchor=null;focusTarget="directory-heading";AsyncState.Forbidden()}
                error.status>=500&&previous!=null&&confirmedAt.isNotBlank() -> AsyncState.Stale(previous,confirmedAt){retry++}
                else -> AsyncState.Error({retry++})
            }
        } catch(_:Exception){
            state=if(previous!=null&&confirmedAt.isNotBlank()) AsyncState.Stale(previous,confirmedAt){retry++} else AsyncState.Error({retry++})
        }
    }
    var officeRetry by remember(query,actor){mutableStateOf(0)}
    var officeConfirmedAt by remember(query,actor){mutableStateOf("")}
    var offices by remember(query,actor){mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading(SkeletonShape.Directory))}
    LaunchedEffect(query,actor,refresh,officeRetry){
        val previous=(offices as? AsyncState.WithContent)?.content
        offices=if(previous!=null&&officeConfirmedAt.isNotBlank())AsyncState.Refreshing(previous,officeConfirmedAt) else AsyncState.InitialLoading(SkeletonShape.Directory)
        if(admin){offices=AsyncState.Ready(emptyList());return@LaunchedEffect}
        offices=when(val next=loadAccountSurface({officeRetry++}){
            decodeData(model.schoolRequest("/directory?role=office&limit=10&query=${Uri.encode(query)}")){value->
                val rows=value as JSONArray
                List(rows.length(),rows::getJSONObject)
            }.data
        }){
            is AsyncState.Ready->{officeConfirmedAt=Instant.now().toString();next}
            is AsyncState.Forbidden->{officeConfirmedAt="";next}
            is AsyncState.Error->if(previous!=null&&officeConfirmedAt.isNotBlank())AsyncState.Stale(previous,officeConfirmedAt){officeRetry++} else next
            else->next
        }
    }
    val page=(state as? AsyncState.WithContent)?.content
    val people=page?.data.orEmpty().filter{it.getJSONObject("target").getString("kind")=="person"&&(!teacher||teacherDirectoryContact(it))&&(!parent||parentDirectoryContact(it))}
    val confirmedOffices=(offices as? AsyncState.Ready)?.content
    val officeRows=if(page!=null)(offices as? AsyncState.WithContent)?.content.orEmpty().filter{it.getJSONObject("target").getString("kind")=="office"&&(!parent||parentDirectoryContact(it))} else emptyList()
    val groups=buildList {
        for((kind,label) in listOf("teacher" to R.string.comms_teachers,"admin" to R.string.comms_administration,"guardian" to R.string.comms_parents)){
            val members=people.filter{row->val role=row.getString("role");(if(role=="teacher"||role=="guardian")role else "admin")==kind}
            if(members.isNotEmpty())add(DirectoryBrowseGroup(kind,label,members))
        }
        if(officeRows.isNotEmpty())add(DirectoryBrowseGroup("office",if(parent)R.string.comms_administration else R.string.comms_offices,officeRows))
    }
    val keys=buildList {
        add("directory-heading");add("directory-status")
        if(page!=null)add("directory-office-status")
        for(group in groups){add("directory-group:"+group.key);group.rows.forEach{add("contact:"+it.getString("id"))}}
    }
    val focus=remember{FocusRequester()}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    LaunchedEffect(composerVisible,anchor,keys,windowFocused){
        val saved=anchor?:return@LaunchedEffect
        if(composerVisible||!windowFocused)return@LaunchedEffect
        val opener="contact:"+saved.contactId
        val valid=saved.scope==scopeKey&&opener in keys
        val index=if(valid)saved.firstKey?.let(keys::indexOf)?.takeIf{it>=0}?:keys.indexOf(opener) else 0
        listState.scrollToItem(index,if(valid&&keys.getOrNull(index)==saved.firstKey)saved.offset else 0)
        if(valid&&listState.layoutInfo.visibleItemsInfo.none{it.key==opener})listState.scrollToItem(keys.indexOf(opener))
        focusTarget=if(valid)opener else "directory-heading"
        anchor=null
    }
    LaunchedEffect(focusTarget,windowFocused,composerVisible,opening){
        if(focusTarget!=null&&windowFocused&&!composerVisible&&opening==null){
            withFrameNanos{}
            if(runCatching{focus.requestFocus()}.getOrDefault(false))focusTarget=null
            else if(focusTarget!="directory-heading"){listState.scrollToItem(0);focusTarget="directory-heading"}
            else focusTarget=null
        }
    }
    if(composerVisible){composer();return}
    Box(Modifier.fillMaxSize().safeDrawingPadding().imePadding(),contentAlignment=Alignment.TopCenter){
        LazyColumn(Modifier.widthIn(max=760.dp).fillMaxSize().testTag("directory-viewport"),
            state=listState,contentPadding=PaddingValues(16.dp)) {
            item("directory-heading"){
                header(if(focusTarget=="directory-heading")Modifier.focusRequester(focus).focusable() else Modifier)
            }
            item("directory-status"){AsyncSurface(state,SkeletonShape.Directory) {}}
            if(page!=null){
                item("directory-office-status"){
                    AsyncSurface(offices,SkeletonShape.Directory) {}
                    if(state is AsyncState.Ready&&(!compactStaff||page.nextCursor==null)&&people.isEmpty()&&confirmedOffices!=null&&confirmedOffices.none{it.getJSONObject("target").getString("kind")=="office"&&(!parent||parentDirectoryContact(it))}){
                        Notice(stringResource(if(query.isBlank()) R.string.empty else R.string.directory_empty))
                    }
                }
            }
            for(group in groups){
                item("directory-group:"+group.key){
                    if(parent&&group.key=="office")Spacer(Modifier.heightIn(min=16.dp))
                    else Text(stringResource(group.title),Modifier.padding(top=24.dp,bottom=8.dp).semantics{heading()},style=MaterialTheme.typography.titleLarge)
                }
                itemsIndexed(group.rows,key={_,row->"contact:"+row.getString("id")}){index,row->
                    val id=row.getString("id")
                    val rowModifier=if(focusTarget=="contact:"+id)Modifier.focusRequester(focus) else Modifier
                    DirectoryGroupRow(index,group.rows.lastIndex,compactTeacher=compactStaff){
                        val canOpen=(!(admin||parent)||state is AsyncState.Ready)&&(!teacher||teacherDirectoryContact(row))&&(!parent||parentDirectoryContact(row)&&(row.getJSONObject("target").getString("kind")!="office"||offices is AsyncState.Ready))
                        DirectoryContactRow(row,language,opening,rowModifier,compactTeacher=compactStaff,enabled=canOpen){
                            if(opening==null&&canOpen){
                                opening=id;failed=false
                                scope.launch {
                                    try {
                                        val target=row.getJSONObject("target")
                                        if(target.getString("kind")=="office"){
                                            val thread=model.schoolCommand(attempts,"/threads","POST",JSONObject().put("target",target)).getString("threadId")
                                            if(currentScope==scopeKey)open(thread)
                                        } else {
                                            val detail=decodeData(model.schoolRequest("/directory/$id")) { it as JSONObject }.data
                                            if(currentScope!=scopeKey)return@launch
                                            if((admin||parent)&&detail.optString("id")!=id||teacher&&!teacherDirectoryContact(detail)||parent&&!parentDirectoryContact(detail))throw HttpFailure(404,"not_found")
                                            val existing=detail.optional("directThreadId")
                                            if(existing!=null&&model.session?.actor?.persona!=Persona.Admin)open(existing)
                                            else {
                                                val first=listState.layoutInfo.visibleItemsInfo.firstOrNull{it.index==listState.firstVisibleItemIndex}?.key as? String
                                                anchor=DirectoryBrowseAnchor(scopeKey,first,listState.firstVisibleItemScrollOffset,id)
                                                compose(detail)
                                            }
                                        }
                                    } catch(cancel:CancellationException){throw cancel}
                                    catch(_:Exception){if(currentScope==scopeKey)failed=true}
                                    finally{opening=null}
                                }
                            }
                        }
                    }
                }
            }
            if(failed)item("directory-open-error"){Text(stringResource(R.string.comms_open_failed),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)}
            page?.nextCursor?.let{cursor->
                item("directory-more") {
                    Submit(state is AsyncState.Ready,R.string.staff_more,success=null,busyLabel=stringResource(R.string.loading),variant=SchoolButtonVariant.Secondary) {
                        val next=directoryPage(model,query,view,cursor)
                        if((state as? AsyncState.Ready)?.content==page){
                            val existing=page.data.map{it.getString("id")}.toSet()
                            state=AsyncState.Ready(WirePage(page.data+next.data.filter{it.getString("id") !in existing},next.nextCursor))
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun DirectoryGroupRow(index:Int,last:Int,compactTeacher:Boolean=false,content:@Composable ()->Unit){
    val top=if(index==0)16.dp else 0.dp
    val bottom=if(index==last)16.dp else 0.dp
    Surface(Modifier.fillMaxWidth(),color=MaterialTheme.colorScheme.surface,
        shape=RoundedCornerShape(topStart=top,topEnd=top,bottomEnd=bottom,bottomStart=bottom)){
        Column{
            if(index>0)HorizontalDivider(Modifier.padding(start=if(compactTeacher)16.dp else 68.dp,end=16.dp))
            content()
        }
    }
}

@Composable
private fun DirectoryContactRow(row:JSONObject,language:String,opening:String?,modifier:Modifier=Modifier,compactTeacher:Boolean=false,enabled:Boolean=true,onClick:()->Unit){
    val office=row.getJSONObject("target").getString("kind")=="office"
    val contextArray=row.getJSONArray("contexts")
    val contexts=(0 until contextArray.length()).map { i ->
        isolate(contextArray.getJSONObject(i).getString(if(language=="de")"nameDe" else "nameAr"))
    }
    val minHeight=if(compactTeacher)if(contexts.isEmpty())56.dp else 64.dp else if(row.getJSONObject("target").getString("kind")=="office")56.dp else if(contexts.isEmpty())72.dp else 88.dp
    val active=opening==row.getString("id")
    val loading=stringResource(R.string.loading)
    Row(modifier.fillMaxWidth().heightIn(min=minHeight).clickable(enabled=opening==null&&enabled,role=Role.Button,onClick=onClick)
        .then(if(active)Modifier.semantics { stateDescription=loading } else Modifier).padding(horizontal=16.dp,vertical=8.dp),
        verticalAlignment=Alignment.CenterVertically){
        Row(Modifier.weight(1f),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
            if(!compactTeacher)ContactAvatar(row,language)
            Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(4.dp)){
                Text(isolate(if(office)title(row,language) else row.optional("displayName")?:title(row,language)),style=MaterialTheme.typography.titleMedium)
                if(!office){
                    Text(isolate(title(row,language)),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
                    if(contexts.isNotEmpty())Text(contexts.joinToString(" · "),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
        Spacer(Modifier.size(8.dp))
        Box(Modifier.size(24.dp),contentAlignment=Alignment.Center){
            if(active)CircularProgressIndicator(Modifier.size(20.dp).clearAndSetSemantics {},strokeWidth=2.dp)
            else Icon(painterResource(R.drawable.ic_messages),contentDescription=null,tint=MaterialTheme.colorScheme.primary)
        }
    }
}

@Composable
internal fun ColumnScope.FirstContactMessage(model:IdentityViewModel,row:JSONObject,language:String,open:(String)->Unit,openMedia:(String,String,Boolean)->Unit,close:()->Unit) {
    var body by remember(row.getString("id")) { mutableStateOf("") }
    var firstId by remember(row.getString("id")) { mutableStateOf(java.util.UUID.randomUUID().toString()) }
    var sending by remember { mutableStateOf(false) }
    var pendingAction by remember { mutableStateOf<String?>(null) }
    BackHandler(enabled=sending) {}
    val admin=model.session?.actor?.persona==Persona.Admin
    val personalOnly=row.optString("role")=="admin"
    var senderMode by remember(row.getString("id")){mutableStateOf(if(personalOnly)"personal" else "school")}
    var failureAction by remember { mutableStateOf<String?>(null) }
    var failureLabel by remember { mutableStateOf<Int?>(null) }
    var retryFocus by remember { mutableStateOf<String?>(null) }
    val attachmentsFocus=remember{FocusRequester()}
    val sendFocus=remember{FocusRequester()}
    val openFocus=remember{FocusRequester()}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val owner=model.session?.actor
    LaunchedEffect(retryFocus,sending,windowFocused){
        if(!sending&&windowFocused){
            val requester=when(retryFocus){
                "attachments"->attachmentsFocus
                "open"->openFocus
                "send","voice"->sendFocus
                else->return@LaunchedEffect
            }
            withFrameNanos{}
            if(runCatching{requester.requestFocus()}.getOrDefault(false))retryFocus=null
        }
    }
    fun clearFailure(){failureAction=null;failureLabel=null;retryFocus=null}
    fun selectSender(mode:String){
        if(senderMode!=mode){senderMode=mode;firstId=java.util.UUID.randomUUID().toString();clearFailure()}
    }
    val scope=rememberCoroutineScope()
    val attempts=remember { mutableMapOf<String,Pair<String,String>>() }
    fun send(media:Boolean,voice:Boolean=false,openOnly:Boolean=false) {
        if(sending||(!media&&!openOnly&&body.isBlank())) return
        sending=true;clearFailure()
        pendingAction=when { openOnly->"open"; voice->"voice"; media->"attachments"; else->"send" }
        val operation=pendingAction
        scope.launch {
            try {
                val payload=JSONObject().put("target",row.getJSONObject("target"))
                if(admin)payload.put("sendAs",senderMode)
                if(!media&&!openOnly)payload.put("firstMessage",JSONObject().put("clientMessageId",firstId).put("body",body.trim()))
                val thread=model.schoolCommand(attempts,"/threads","POST",payload).getString("threadId")
                if(model.session?.actor==owner){if(media)openMedia(thread,body,voice) else open(thread)}
            } catch(cancel:CancellationException){throw cancel}
              catch(error:Exception){
                  if(model.session?.actor==owner){
                      failureAction=operation
                      failureLabel=if(error is HttpFailure&&error.status in listOf(401,403,404))R.string.forbidden else R.string.comms_open_failed
                      retryFocus=operation
                  }
              }
              finally{sending=false;pendingAction=null}
        }
    }
    Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(16.dp)) {
    Row(Modifier.fillMaxWidth().heightIn(min=64.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
        IconButton(onClick=close,enabled=!sending,modifier=Modifier.size(48.dp)){
            Icon(painterResource(R.drawable.ic_comms_back),contentDescription=stringResource(R.string.back))
        }
        // Approved compact contact composer contains no avatar.
        Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(4.dp)){
            Text(isolate(row.optional("displayName")?:title(row,language)),style=MaterialTheme.typography.titleLarge,modifier=Modifier.semantics { heading() })
            Text(isolate(title(row,language)),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
    Text(stringResource(if(!admin||senderMode=="personal")R.string.first_contact_direct_context else R.string.first_contact_office_context),
        style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
    if(admin){
        Text(stringResource(R.string.chat_sender_mode),style=MaterialTheme.typography.labelLarge)
        FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
            if(!personalOnly)DirectoryViewChip(senderMode=="school",R.string.comms_administration,enabled=!sending){selectSender("school")}
            DirectoryViewChip(senderMode=="personal",R.string.chat_sender_personal,enabled=!sending){selectSender("personal")}
        }
        SchoolButton(label=stringResource(R.string.conversation_open),onClick={send(false,openOnly=true)},enabled=!sending,
            modifier=Modifier.focusRequester(openFocus),busy=pendingAction=="open",reserveBusy=true,busyLabel=stringResource(R.string.loading))
    }
    }
    Column(Modifier.fillMaxWidth().padding(top=12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
    failureLabel?.let{Text(stringResource(it),Modifier.semantics { liveRegion=LiveRegionMode.Polite },color=MaterialTheme.colorScheme.error)}
    Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
        val attachmentLabel=stringResource(R.string.comms_first_media)
        val loading=stringResource(R.string.loading)
        IconButton(enabled=!sending,onClick={send(true)},modifier=Modifier.size(48.dp).focusRequester(attachmentsFocus).semantics {
            contentDescription=attachmentLabel
            if(pendingAction=="attachments")stateDescription=loading
        }){
            if(pendingAction=="attachments")CircularProgressIndicator(Modifier.size(20.dp).clearAndSetSemantics {},strokeWidth=2.dp)
            else Icon(painterResource(R.drawable.ic_comms_add),contentDescription=null)
        }
        ChatInputField(body,!sending,tonal=true){if(body!=it){body=it;firstId=java.util.UUID.randomUUID().toString();clearFailure()}}
        ChatSendAction(!sending&&body.isNotBlank(),failureAction=="send"&&body.isNotBlank(),
            modifier=Modifier.focusRequester(sendFocus),
            onRecord=if(!sending&&body.isBlank()) ({send(true,voice=true)}) else null,
            voiceMode=body.isBlank(),busy=pendingAction=="send"||pendingAction=="voice",
            busyLabel=stringResource(if(pendingAction=="send")R.string.pending else R.string.loading)){send(false)}
    }
    }
}
@Composable
private fun ContactAvatar(row:JSONObject,language:String){
    SchoolAvatar(row.optional("displayName") ?: title(row,language))
}
private suspend fun directoryPage(model: IdentityViewModel, query: String, view: String, cursor: String?) =
    decodeData(model.schoolRequest("/directory?limit=30&view=$view&query=${Uri.encode(query)}" +
        (cursor?.let { "&cursor=${Uri.encode(it)}" } ?: ""))) { value ->
        val rows = value as JSONArray
        List(rows.length(),rows::getJSONObject)
    }

private fun title(row: JSONObject, language: String) = row.getString(if (language == "de") "titleDe" else "titleAr")
private fun JSONObject.optional(key: String) = if (isNull(key)) null else getString(key)
