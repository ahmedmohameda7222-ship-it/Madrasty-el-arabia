package de.madrasty.app.comms

import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.withFrameNanos
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.focusable
import androidx.compose.foundation.ScrollState
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.PolishDateField
import de.madrasty.app.ui.PolishDetailHeader
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import androidx.compose.material3.IconButton
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.academics.academicPages
import de.madrasty.app.academics.academicRead
import de.madrasty.app.academics.string
import de.madrasty.app.api.WirePage
import de.madrasty.app.api.decodeData
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SkeletonRegion
import de.madrasty.app.ui.SkeletonShape
import de.madrasty.app.ui.isolate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.text.NumberFormat
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.time.format.TextStyle as DayNameStyle
import java.util.Locale
import java.util.UUID

internal enum class PublicationSection(val endpoint:String,val heading:Int,val newLabel:Int){
    News("/news",R.string.school_news,R.string.publish_new_news),
    Events("/events",R.string.school_events,R.string.publish_new_event),
}
private data class PublishingClass(val id:String,val name:String,val canWrite:Boolean)
private data class PublishingCalendar(val date:LocalDate,val timezone:String,val schoolWide:Boolean,val classes:List<PublishingClass>,val notificationCounts:Map<String,Int> = emptyMap()){
    val canCompose get()=schoolWide||classes.any{it.canWrite}
}
internal typealias PublicationCreateExternalExit=(proceed:()->Unit,cancel:()->Unit)->Unit
private data class PendingPublicationCreateExit(val proceed:()->Unit,val cancel:()->Unit)

internal class PublicationFeedState(initialDay:String?=null,initialManaged:Boolean=false,initialClass:String?=null){
    var day by mutableStateOf(initialDay?.let{runCatching{LocalDate.parse(it)}.getOrNull()})
    var month by mutableStateOf(day?.let(YearMonth::from))
    var managed by mutableStateOf(initialManaged)
    var classId by mutableStateOf(initialClass.orEmpty())
    var selectedEventId by mutableStateOf<String?>(null)
    var returnEvent by mutableStateOf<String?>(null)
    var agendaQuery by mutableStateOf<String?>(null)
    var agendaCount by mutableIntStateOf(0)
    var tabOffset by mutableStateOf<Int?>(null)
    var newsReady=false
    var newsPath:String?=null
    var newsDepth=0
    var newsOffset=0
    var returnNews by mutableStateOf<String?>(null)
}

@Composable
internal fun SchoolPublicationScreen(model:IdentityViewModel,section:PublicationSection,initial:String?,close:()->Unit,initialCreate:Boolean=false,embedded:Boolean=false,initialManaged:Boolean=false,initialDay:String?=null,initialClass:String?=null,browse:PublicationFeedState?=null,browseScroll:ScrollState?=null,registerCreateExit:(PublicationCreateExternalExit?)->Unit={}){
    val language=LocalContext.current.resources.configuration.locales[0].language.let{if(it=="de")"de" else "ar"}
    val locale=Locale.forLanguageTag(language)
    val teacherCalendar=section==PublicationSection.Events&&model.session?.actor?.persona==Persona.Teacher
    val compactCalendar=section==PublicationSection.Events
    var localSelected by remember(model.session?.actor,initial){mutableStateOf(initial)}
    val embeddedBrowse=browse?.takeIf{embedded&&section==PublicationSection.Events}
    val selected=if(embeddedBrowse!=null)embeddedBrowse.selectedEventId else localSelected
    fun select(id:String?){if(embeddedBrowse!=null)embeddedBrowse.selectedEventId=id else localSelected=id}
    var editing by remember{mutableStateOf(false)}
    var creating by remember(initialCreate){mutableStateOf(initialCreate)}
    var eventPublished by remember(model.session?.actor){mutableStateOf(false)}
    var refresh by remember{mutableIntStateOf(0)}
    var editorExit by remember{mutableStateOf<(() -> Unit)?>(null)}
    var createBusy by remember{mutableStateOf(false)}
    val createBackFocus=remember{FocusRequester()}
    val eventCreateTask=section==PublicationSection.Events&&creating&&selected==null
    val eventEditTask=section==PublicationSection.Events&&editing&&selected!=null
    val eventTask=eventCreateTask||eventEditTask
    val newsCreateTask=section==PublicationSection.News&&creating&&selected==null
    val newsEditTask=section==PublicationSection.News&&editing&&selected!=null
    val publicationTask=eventTask||newsCreateTask||newsEditTask
    if(publicationTask)ActiveTask()
    var restoreNewsCreate by remember(model.session?.actor){mutableStateOf(false)}
    val newsCreateFocus=remember{FocusRequester()}
    val newsCreateFallbackFocus=remember{FocusRequester()}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val version=refresh+model.attendanceNetworkRevision
    val filter=browse?:remember(model.session?.actor,section,initialManaged,initialDay,initialClass){
        PublicationFeedState(initialDay,initialManaged,initialClass)
    }
    val readPartition=model.session?.actor
    val calendar=key(readPartition,language){academicRead("/school/publishing-options",version){path->
        val data=model.publishingObject(path)
        val choices=data.getJSONArray("classes")
        version to PublishingCalendar(LocalDate.parse(data.getString("schoolDate")),data.getString("timezone"),data.getBoolean("schoolWide"),
            List(choices.length()){i->
                val record=choices.getJSONObject(i)
                PublishingClass(record.getString("id"),isolate(record.getString("code"))+" · "+
                    isolate(record.getString(if(language=="de")"nameDe" else "nameAr")),record.getBoolean("canWrite"))
            },data.optJSONObject("notificationPreview")?.optJSONArray("counts")?.let{counts->
                (0 until counts.length()).mapNotNull{index->
                    val row=counts.optJSONObject(index)?:return@mapNotNull null
                    val count=row.optInt("eligibleCount",-1)
                    if(count<0||!row.has("classId"))null else (if(row.isNull("classId"))"school" else row.getString("classId")) to count
                }.toMap()
            }?:emptyMap())
    }}
    var lastCreateOptions by remember(readPartition,language,publicationTask){mutableStateOf<Pair<Int,PublishingCalendar>?>(null)}
    var lastCreateConfirmedAt by remember(readPartition,language,publicationTask){mutableStateOf<String?>(null)}
    var newsCreateAuthorizedPreviously by remember(readPartition,newsCreateTask){mutableStateOf(false)}
    LaunchedEffect(calendar,publicationTask){
        if(publicationTask)when(calendar){
            is AsyncState.Ready->if(calendar.content.first==version){
                lastCreateOptions=calendar.content
                lastCreateConfirmedAt=Instant.now().toString()
                if(newsCreateTask&&calendar.content.second.canCompose)newsCreateAuthorizedPreviously=true
            }
            is AsyncState.Forbidden->{lastCreateOptions=null;lastCreateConfirmedAt=null;newsCreateAuthorizedPreviously=false}
            else->Unit
        }
    }
    fun finishEditor(){
        val finishedDirectCreate=(eventCreateTask||newsCreateTask)&&initialCreate
        if(newsCreateTask&&!initialCreate)restoreNewsCreate=true
        editing=false;creating=false;editorExit=null;refresh++
        if(finishedDirectCreate)close()
    }
    fun back(){
        if(publicationTask&&createBusy)return
        if(editing||creating){editorExit?.invoke()?:finishEditor()}
        else if(selected!=null&&initial==null){select(null)}
        else close()
    }
    BackHandler(onBack=::back)
    val selectedEvent=section==PublicationSection.Events&&selected!=null&&!editing
    val selectedNews=section==PublicationSection.News&&selected!=null&&!editing
    val newsRoot=section==PublicationSection.News&&selected==null&&!creating&&!editing
    LaunchedEffect(newsRoot,calendar,version){
        val optionsRevision=(calendar as? AsyncState.Ready)?.content?.first
        if(section==PublicationSection.News&&(!newsRoot||optionsRevision!=version))filter.newsReady=false
    }
    val standaloneScroll=rememberScrollState()
    val activeScroll=if(embedded)browseScroll else standaloneScroll
    LaunchedEffect(selectedEvent,selectedNews,selected){
        if(selectedEvent||selectedNews)activeScroll?.scrollTo(0)
    }
    LaunchedEffect(newsEditTask){if(newsEditTask)activeScroll?.scrollTo(0)}
    val measure=when{
        publicationTask->Modifier.widthIn(max=640.dp)
        selectedEvent||selectedNews||newsRoot->Modifier.widthIn(max=760.dp)
        else->Modifier
    }
    BoxWithConstraints(Modifier.fillMaxWidth(),contentAlignment=Alignment.TopCenter){
        val gutter=when{
            !selectedEvent&&!selectedNews&&!publicationTask&&!newsRoot->20.dp
            maxWidth>=840.dp->32.dp
            maxWidth>=600.dp->24.dp
            else->16.dp
        }
        val frame=if(embedded)measure.fillMaxWidth() else measure.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(standaloneScroll).padding(gutter)
        Column(frame,
            verticalArrangement=Arrangement.spacedBy(8.dp)){
            if(eventPublished&&!publicationTask)Text(stringResource(R.string.publish_success),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.primary)
            if(eventCreateTask)PolishDetailHeader(R.string.publish_new_event,::back,backEnabled=!createBusy,backModifier=Modifier.focusRequester(createBackFocus))
            else if(newsCreateTask)PolishDetailHeader(R.string.publish_new_news,::back,backEnabled=!createBusy,backModifier=Modifier.focusRequester(createBackFocus))
            else if(eventEditTask||newsEditTask)PolishDetailHeader(R.string.publish_edit,::back,backEnabled=!createBusy,backModifier=Modifier.focusRequester(createBackFocus))
            else if(selectedEvent)PolishDetailHeader(if(compactCalendar)R.string.comms_calendar else R.string.school_events,::back)
            else if(selectedNews)PolishDetailHeader(R.string.school_news,::back)
            else{
                if(!embedded||selected!=null||creating||editing)TextButton(onClick=::back){Text(stringResource(R.string.back))}
                if(!embedded||selected==null&&!creating&&!editing)Text(stringResource(if(compactCalendar)R.string.comms_calendar else section.heading),
                    (if(newsRoot)Modifier.focusRequester(newsCreateFallbackFocus).focusable() else Modifier).semantics{heading()},style=MaterialTheme.typography.headlineMedium)
            }
            val retainedCreate=lastCreateOptions
            val retainedAt=lastCreateConfirmedAt
            val optionsSurface=when{
                calendar is AsyncState.Forbidden->AsyncState.Forbidden(if(selectedEvent||selectedNews||publicationTask)null else ::back)
                publicationTask&&calendar is AsyncState.Error&&retainedCreate!=null&&retainedAt!=null->
                    AsyncState.Stale(retainedCreate,retainedAt,calendar.retry)
                (newsCreateTask||newsEditTask)&&calendar is AsyncState.Error&&!model.hasValidatedNetwork()->AsyncState.Offline(calendar.retry)
                publicationTask&&calendar is AsyncState.Ready&&calendar.content.first!=version->
                    AsyncState.Refreshing(calendar.content,retainedAt)
                else->calendar
            }
            LaunchedEffect(calendar is AsyncState.Forbidden){
                if(calendar is AsyncState.Forbidden){
                    filter.returnEvent=null
                    filter.agendaQuery=null
                    filter.agendaCount=0
                    filter.tabOffset=null
                    filter.classId=""
                    filter.managed=false
                    filter.newsReady=false;filter.newsPath=null;filter.newsDepth=0;filter.newsOffset=0;filter.returnNews=null
                }
            }
            if((newsCreateTask||newsEditTask)&&optionsSurface is AsyncState.Stale&&!model.hasValidatedNetwork()){
                Text(stringResource(R.string.offline),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
            }
            AsyncSurface(optionsSurface,shape=when{selectedEvent||selectedNews->SkeletonShape.Detail;eventTask->SkeletonShape.Calendar;newsCreateTask||newsEditTask->SkeletonShape.Records;else->null}){(loadedRevision,options)->
                val id=selected
                val taskCreateOptionsCurrent=loadedRevision==version&&optionsSurface is AsyncState.Ready
                val newsOptionsCurrent=taskCreateOptionsCurrent
                LaunchedEffect(restoreNewsCreate,newsRoot,newsOptionsCurrent,options.canCompose,windowFocused){
                    if(restoreNewsCreate&&newsRoot&&newsOptionsCurrent&&windowFocused){
                        withFrameNanos{}
                        if(if(options.canCompose)newsCreateFocus.requestFocus() else newsCreateFallbackFocus.requestFocus())restoreNewsCreate=false
                    }
                }
                when{
                    id!=null->NativePublicationDetail(model,section,id,version,
                        loadedRevision.takeIf{optionsSurface is AsyncState.Ready},options,language,editing,
                        onEdit={editing=true},registerExit={editorExit=it},finishEditor={finishEditor()},
                        editBusy={createBusy=it},editBackFocus=createBackFocus,registerEditExit=registerCreateExit)
                    creating&&!teacherCalendar&&(options.canCompose||newsCreateTask&&newsCreateAuthorizedPreviously)->PublicationEditor(model,section,options,language,null,{editorExit=it},
                        initialDate=filter.day,createOptionsCurrent=taskCreateOptionsCurrent&&options.canCompose,reportCreateBusy={createBusy=it},createBackFocus=createBackFocus,registerCreateExit=registerCreateExit){persisted->if(persisted&&section==PublicationSection.News)filter.managed=true; if(persisted&&section==PublicationSection.Events)eventPublished=true;finishEditor()}
                    (eventCreateTask||newsCreateTask)->AsyncSurface<Unit>(AsyncState.Forbidden()){}
                    loadedRevision!=version&&section==PublicationSection.Events->AsyncSurface<Unit>(AsyncState.InitialLoading(),shape=SkeletonShape.Calendar){}
                    newsRoot&&!newsOptionsCurrent->AsyncSurface<Unit>(AsyncState.InitialLoading(),shape=SkeletonShape.Card){}
                    else->PublicationFeed(model,section,options,locale,version,filter,open=::select,compose={eventPublished=false;creating=true},
                        onEventReturn={filter.returnEvent=it;filter.tabOffset=activeScroll?.value},browseScroll=activeScroll,newsCreateFocus=newsCreateFocus,newsHeadingFocus=newsCreateFallbackFocus)
                }
            }
        }
    }
}

@Composable
private fun NativePublicationDetailRead(model:IdentityViewModel,section:PublicationSection,id:String,version:Int):Pair<Int?,AsyncState<JSONObject>>{
    val actor=model.session?.actor
    var retry by remember(actor,section,id){mutableIntStateOf(0)}
    var detailLoadedVersion by remember(actor,section,id){mutableStateOf<Int?>(null)}
    var state by remember(actor,section,id){mutableStateOf<AsyncState<JSONObject>>(AsyncState.InitialLoading())}
    var confirmedAt by remember(actor,section,id){mutableStateOf<String?>(null)}
    val reload={retry++;Unit}
    LaunchedEffect(actor,section,id,version,retry){
        if(actor==null){state=AsyncState.Forbidden();detailLoadedVersion=null;confirmedAt=null;return@LaunchedEffect}
        val previous=(state as? AsyncState.WithContent)?.content
        val previousAt=confirmedAt
        val teacherCalendar=actor.persona==Persona.Teacher&&section==PublicationSection.Events
        if(teacherCalendar)state=AsyncState.InitialLoading()
        else if(previous!=null)state=AsyncState.Refreshing(previous,previousAt)
        try{
            val entry=model.publishingObject(when(section){
                PublicationSection.Events->"/events/${Uri.encode(id)}"
                PublicationSection.News->"/news/${Uri.encode(id)}"
            })
            if(model.session?.actor!=actor)return@LaunchedEffect
            val wrongKind=when(section){
                PublicationSection.Events->entry.optString("kind")!="event"
                PublicationSection.News->entry.optString("kind")!="news"
            }
            if(wrongKind||entry.optString("id")!=id)throw HttpFailure(404,null)
            if(actor.persona==Persona.Teacher&&section==PublicationSection.Events&&entry.optString("state")!="published")throw HttpFailure(404,null)
            if(actor.persona in listOf(Persona.Guardian,Persona.Teacher)&&section==PublicationSection.News&&
                (entry.optString("state")!="published"||entry.optBoolean("canEdit",true)||runCatching{
                    Instant.parse(entry.getString("publishedAt"))
                    val original=entry.getJSONObject("copy").getJSONObject(entry.getString("sourceLocale"))
                    check(original.getString("title").isNotBlank()&&original.getString("body").isNotBlank())
                }.isFailure))throw HttpFailure(404,null)
            confirmedAt=Instant.now().toString()
            detailLoadedVersion=version
            state=AsyncState.Ready(entry)
        }catch(cancelled:CancellationException){throw cancelled}
        catch(error:Exception){
            if(model.session?.actor!=actor)return@LaunchedEffect
            detailLoadedVersion=null
            state=when{
                error is HttpFailure&&error.status in listOf(401,403,404)->{
                    confirmedAt=null
                    AsyncState.Forbidden()
                }
                !teacherCalendar&&!(actor.persona in listOf(Persona.Guardian,Persona.Teacher)&&section==PublicationSection.News)&&previous!=null&&previousAt!=null->AsyncState.Stale(previous,previousAt,reload)
                !model.hasValidatedNetwork()->AsyncState.Offline(reload)
                else->AsyncState.Error(reload)
            }
        }
    }
    return detailLoadedVersion to state
}

@Composable
private fun NativePublicationDetail(model:IdentityViewModel,section:PublicationSection,id:String,version:Int,optionsLoadedVersion:Int?,options:PublishingCalendar,language:String,
    editing:Boolean,onEdit:()->Unit,registerExit:((() -> Unit)?)->Unit,finishEditor:()->Unit,
    editBusy:(Boolean)->Unit,editBackFocus:FocusRequester,registerEditExit:(PublicationCreateExternalExit?)->Unit){
    val actor=model.session?.actor
    val (detailLoadedVersion,detailState)=NativePublicationDetailRead(model,section,id,version)
    val detailTitleFocus=remember(actor,section,id){FocusRequester()}
    val editFocus=remember(actor,section,id){FocusRequester()}
    var restoreEditFocus by remember(actor,section,id){mutableStateOf(false)}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val confirmed=detailLoadedVersion==version&&detailState is AsyncState.Ready&&optionsLoadedVersion==version
    val teacherCalendar=actor?.persona==Persona.Teacher&&section==PublicationSection.Events
    AsyncSurface(detailState,shape=SkeletonShape.Detail){entry->
        if(editing&&!teacherCalendar)key(actor,section,id){
            PublicationEditor(model,section,options,language,entry,registerExit,
                reportCreateBusy=editBusy,createBackFocus=editBackFocus,registerCreateExit=registerEditExit,editingConfirmed=confirmed){finishEditor()}
        }else{
            val guardianNews=actor?.persona in listOf(Persona.Guardian,Persona.Teacher)&&section==PublicationSection.News
            val editAllowed=confirmed&&entry.getBoolean("canEdit")&&!guardianNews&&!teacherCalendar
            if(guardianNews){
                PolishGroup {
                    Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                        GuardianNewsArticle(entry,language,options.timezone,Modifier.focusRequester(detailTitleFocus).focusable())
                        if(confirmed&&entry.optJSONObject("document")!=null)key(entry.getJSONObject("document").getString("id"),entry.getInt("revision")){
                            PublicationDocumentControl(model,section.endpoint,entry,language,compactReadOnly=true)
                        }
                    }
                }
            }else{
                NativePublicationDetailCard(section,entry,language,Modifier.focusRequester(detailTitleFocus).focusable(),guardianEvent=section==PublicationSection.Events&&(actor?.persona==Persona.Guardian||teacherCalendar))
                if(confirmed&&entry.optJSONObject("document")!=null)PublicationDocumentControl(model,section.endpoint,entry,language,compactReadOnly=teacherCalendar)
            }
            if(editAllowed)TextButton(onClick={restoreEditFocus=true;onEdit()},modifier=Modifier.focusRequester(editFocus).heightIn(min=48.dp)){
                Text(stringResource(R.string.publish_edit))
            }
            LaunchedEffect(restoreEditFocus,confirmed,editAllowed,windowFocused){
                if(restoreEditFocus&&confirmed&&windowFocused){
                    withFrameNanos{}
                    if(if(editAllowed)editFocus.requestFocus() else detailTitleFocus.requestFocus())restoreEditFocus=false
                }
            }
        }
    }
}

@Composable
private fun NativePublicationDetailCard(section:PublicationSection,entry:JSONObject,language:String,titleModifier:Modifier,guardianEvent:Boolean=false){
    val copy=entry.getJSONObject("copy")
    val selectedLanguageCopy=copy.optJSONObject(language)?:copy.getJSONObject(entry.getString("sourceLocale"))
    val audience=entry.getJSONObject("audience")
    val audienceLine=if(audience.getString("kind")=="school")stringResource(R.string.publish_whole_school)
        else entry.string(if(language=="de")"classDe" else "classAr")?.let(::isolate)
    PolishGroup {
        Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
            Text(isolate(selectedLanguageCopy.getString("title")),titleModifier.semantics{heading()},style=MaterialTheme.typography.headlineSmall)
            if(!guardianEvent||audience.getString("kind")=="class")audienceLine?.let{Text(it,style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)}
            val state=entry.getString("state")
            if(!guardianEvent)Text(stringResource(publicationState(state)),style=MaterialTheme.typography.labelLarge,
                color=if(state=="published")MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant)
            if(section==PublicationSection.Events)EventTimingLine(entry.getJSONObject("timing"),entry.getString("timezone"),language,guardian=guardianEvent)
            else entry.string("publishedAt")?.let{PublicationTimestamp(it,language)}
            Text(isolate(selectedLanguageCopy.getString("body")),style=MaterialTheme.typography.bodyLarge)
        }
    }
}

@Composable
private fun PublicationFeed(
    model:IdentityViewModel,section:PublicationSection,options:PublishingCalendar,locale:Locale,version:Int,
    filter:PublicationFeedState,open:(String)->Unit,compose:()->Unit,onEventReturn:(String)->Unit,browseScroll:ScrollState?,newsCreateFocus:FocusRequester,
    newsHeadingFocus:FocusRequester,
){
    val guardianNews=model.session?.actor?.persona==Persona.Guardian&&section==PublicationSection.News
    val guardianCalendar=section==PublicationSection.Events&&model.session?.actor?.persona==Persona.Guardian
    val teacherCalendar=section==PublicationSection.Events&&model.session?.actor?.persona==Persona.Teacher
    val adminCalendar=section==PublicationSection.Events&&model.session?.actor?.persona==Persona.Admin
    val compactCalendar=guardianCalendar||teacherCalendar||adminCalendar
    val month=filter.month?:YearMonth.from(options.date)
    var day by filter::day
    var managed by filter::managed
    var classId by filter::classId
    val confirmedManaged=managed&&options.canCompose&&!guardianNews&&!teacherCalendar&&!adminCalendar
    val confirmedClass=classId.takeIf{!teacherCalendar&&!adminCalendar&&options.classes.any{it.id==classId}&&(!guardianNews||options.classes.size>1)}.orEmpty()
    LaunchedEffect(managed,confirmedManaged,classId,confirmedClass){
        if(managed!=confirmedManaged||classId!=confirmedClass){
            filter.returnEvent=null;filter.tabOffset=null
            filter.returnNews=null;filter.newsPath=null;filter.newsDepth=0;filter.newsOffset=0
        }
        if(managed!=confirmedManaged)managed=confirmedManaged
        if(classId!=confirmedClass)classId=confirmedClass
    }
    val view=if(confirmedManaged)"managed" else "feed"
    val scope=if(confirmedClass.isEmpty())"" else "&classId=${Uri.encode(confirmedClass)}"
    val filterScope=rememberCoroutineScope()
    fun clearReturn(){
        filter.returnEvent=null;filter.tabOffset=null
        if(section==PublicationSection.News){
            filter.returnNews=null;filter.newsPath=null;filter.newsDepth=0;filter.newsOffset=0
            filterScope.launch{browseScroll?.scrollTo(0)}
        }
    }
    if(adminCalendar&&options.canCompose)SchoolButton("+ "+stringResource(R.string.publish_new_event),onClick=compose,variant=SchoolButtonVariant.Primary)
    if(options.canCompose&&!guardianNews&&!teacherCalendar&&!adminCalendar)FlowRow(horizontalArrangement=Arrangement.spacedBy(4.dp)){
        FilterChip(!confirmedManaged,onClick={clearReturn();managed=false},label={Text(stringResource(R.string.publish_feed))})
        FilterChip(confirmedManaged,onClick={clearReturn();managed=true},label={Text(stringResource(R.string.publish_managed))})
        TextButton(onClick=compose,modifier=if(section==PublicationSection.News)Modifier.focusRequester(newsCreateFocus).heightIn(min=48.dp) else Modifier){Text(stringResource(section.newLabel))}
    }
    if(!teacherCalendar&&!adminCalendar&&options.classes.isNotEmpty()&&(!guardianNews||options.classes.size>1)&&(!guardianCalendar||confirmedClass.isNotEmpty()||options.classes.size>1))FlowRow(horizontalArrangement=Arrangement.spacedBy(4.dp)){
        FilterChip(confirmedClass.isEmpty(),onClick={clearReturn();classId=""},label={Text(stringResource(R.string.publish_all_classes))})
        for(option in options.classes)FilterChip(confirmedClass==option.id,onClick={clearReturn();classId=option.id},label={Text(option.name)})
    }
    if(section==PublicationSection.Events){
        Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
            val previous=stringResource(R.string.publish_previous_month)
            val next=stringResource(R.string.publish_next_month)
            IconButton(modifier=Modifier.size(48.dp).semantics{contentDescription=previous},enabled=month.year>1||month.monthValue>1,onClick={clearReturn();filter.month=month.minusMonths(1);day=null}){
                Text(if(locale.language=="ar")"›" else "‹",Modifier.clearAndSetSemantics{},style=MaterialTheme.typography.headlineMedium)
            }
            Text(month.format(DateTimeFormatter.ofPattern("LLLL yyyy",locale)),modifier=Modifier.weight(1f),style=MaterialTheme.typography.titleMedium,textAlign=androidx.compose.ui.text.style.TextAlign.Center)
            IconButton(modifier=Modifier.size(48.dp).semantics{contentDescription=next},enabled=month.year<9999||month.monthValue<12,onClick={clearReturn();filter.month=month.plusMonths(1);day=null}){
                Text(if(locale.language=="ar")"‹" else "›",Modifier.clearAndSetSemantics{},style=MaterialTheme.typography.headlineMedium)
            }
        }
        FlowRow(horizontalArrangement=Arrangement.spacedBy(4.dp)){
            TextButton(onClick={clearReturn();filter.month=YearMonth.from(options.date);day=options.date}){Text(stringResource(R.string.publish_today))}
            if(day!=null)TextButton(onClick={clearReturn();day=null}){Text(stringResource(R.string.publish_this_month))}
        }
    }
    val page="${section.endpoint}?limit=${if(guardianNews)20 else 60}&view=$view$scope"+
        (if(section==PublicationSection.Events)"&month=$month"+(day?.let{"&day=$it"}?:"") else "")
    if(section==PublicationSection.News){
        NativeNewsFeed(model,page,version,locale.language,options.timezone,confirmedManaged,guardianNews,filter,browseScroll,newsHeadingFocus,open)
        return
    }
    val agendaHeading=remember{FocusRequester()}
    val isCalendar=section==PublicationSection.Events
    val summary=if(isCalendar){
        key(model.session?.actor,version){academicRead("/comms/calendar?month=$month&view=$view$scope",version){path->
            decodeData(model.schoolRequest(path)){it as org.json.JSONArray}.data
        }}
    }else null
    if(summary!=null){
        val confirmed = (summary as? AsyncState.Ready)?.content
        // Day cells and navigation stay available while the month summary is loading.
        // Never show stale event counts from a different month or scope.
        MonthGrid(locale,month,day,options.date,confirmed,guardianEvents=compactCalendar){clearReturn();day=it}
        when(summary){
            is AsyncState.Ready -> Unit
            is AsyncState.InitialLoading -> AsyncSurface(summary,shape=SkeletonShape.Calendar){}
            else -> AsyncSurface(summary){}
        }
        Text(day?.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.FULL).withLocale(locale))
            ?: stringResource(R.string.publish_this_month),style=MaterialTheme.typography.titleMedium,
            modifier=Modifier.focusRequester(agendaHeading).focusable().semantics{heading()})
    }
    val calendarLayoutSettled=summary !is AsyncState.InitialLoading
    SkeletonRegion(if(isCalendar)SkeletonShape.Calendar else SkeletonShape.Generic){
        academicPages(model,page,version,emptyMessage=if(isCalendar) stringResource(if(day==null)R.string.publish_empty_month else R.string.publish_empty_day) else null,
            preservePagination=isCalendar,restoredCount=if(filter.agendaQuery==page)filter.agendaCount else 0,
            onPageCount=if(isCalendar)({count->filter.agendaQuery=page;filter.agendaCount=count})else null){items->
            val selected=day
            val authorizedItems=if(compactCalendar)items.filter{it.optString("state")=="published"&&!it.isNull("publishedAt")} else items
            val visible=if(selected==null)authorizedItems else authorizedItems.filter{eventOn(it,selected)}
            if(items.isNotEmpty()&&visible.isEmpty()&&(selected!=null||teacherCalendar))Text(stringResource(if(selected==null)R.string.publish_empty_month else R.string.publish_empty_day))
            if(section==PublicationSection.Events){
                val tabOffset=filter.tabOffset
                LaunchedEffect(tabOffset,calendarLayoutSettled){
                    if(tabOffset!=null&&browseScroll!=null&&calendarLayoutSettled){
                        withFrameNanos{}
                        browseScroll.scrollTo(tabOffset)
                        filter.tabOffset=null
                    }
                }
                val windowFocused=LocalWindowInfo.current.isWindowFocused
                val returnEvent=filter.returnEvent
                LaunchedEffect(returnEvent,visible,windowFocused,calendarLayoutSettled){
                    if(windowFocused&&calendarLayoutSettled&&returnEvent!=null&&visible.none{it.getString("id")==returnEvent}){
                        withFrameNanos{}
                        if(agendaHeading.requestFocus())clearReturn()
                    }
                }
                visible.groupBy{item->selected?:maxOf(month.atDay(1),LocalDate.parse(item.getJSONObject("timing").getJSONObject("start").getString("date")))}.toSortedMap().forEach{(date,records)->
                    if(selected==null)Text(date.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.FULL).withLocale(locale)),style=MaterialTheme.typography.titleMedium,modifier=Modifier.semantics{heading()})
                    records.sortedBy{it.getJSONObject("timing").getJSONObject("start").string("time").orEmpty()}.forEach{item->
                        val itemId=item.getString("id")
                        key(itemId){
                            val timing=item.getJSONObject("timing")
                            val start=timing.getJSONObject("start")
                            val end=timing.optJSONObject("end")
                            val allDay=timing.getBoolean("allDay")
                            val from=LocalDate.parse(start.getString("date"))
                            val until=end?.let{LocalDate.parse(it.getString("date")).let{d->if(allDay)d.minusDays(1)else d}}?:from
                            val formatter=DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(locale)
                            val range=if(from!=until)from.format(formatter)+" – "+until.format(formatter) else ""
                            val time=if(allDay)stringResource(R.string.publish_all_day)else listOfNotNull(start.string("time"),end?.string("time")).joinToString(" – ")
                            val copy=item.getJSONObject("copy")
                            val content=copy.optJSONObject(locale.language)?:copy.getJSONObject(item.getString("sourceLocale"))
                            val audienceLabel=if(item.getJSONObject("audience").getString("kind")=="school")stringResource(R.string.publish_whole_school)else item.string(if(locale.language=="de")"classDe" else "classAr").orEmpty()
                            val itemFocus=remember{FocusRequester()}
                            LaunchedEffect(filter.returnEvent,windowFocused,calendarLayoutSettled){
                                if(filter.returnEvent==itemId&&windowFocused&&calendarLayoutSettled){withFrameNanos{};if(itemFocus.requestFocus())clearReturn()}
                            }
                            de.madrasty.app.ui.PolishRow(title=isolate(content.getString("title")),subtitle=listOf(if(compactCalendar)null else stringResource(R.string.schedule_event_type),audienceLabel.takeUnless{compactCalendar&&item.getJSONObject("audience").getString("kind")=="school"},range.takeIf{it.isNotBlank()}?.let(::isolate),time.takeIf{it.isNotBlank()}?.let(::isolate)).filterNotNull().filter{it.isNotBlank()}.joinToString(" · "),
                                modifier=Modifier.focusRequester(itemFocus),onClick={onEventReturn(itemId);open(itemId)})
                            HorizontalDivider()
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun NativeNewsFeed(model:IdentityViewModel,path:String,version:Int,language:String,timezone:String,managed:Boolean,guardianNews:Boolean,filter:PublicationFeedState,
    scroll:ScrollState?,parentHeading:FocusRequester,open:(String)->Unit){
    val actor=model.session?.actor
    val activeNewsScope by rememberUpdatedState(path)
    val activeVersion by rememberUpdatedState(version)
    var state by remember(actor,path){mutableStateOf<AsyncState<WirePage<List<JSONObject>>>>(AsyncState.InitialLoading())}
    var confirmedAt by remember(actor,path){mutableStateOf<String?>(null)}
    var retry by remember(actor,path){mutableIntStateOf(0)}
    var paging by remember(actor,path){mutableStateOf(false)}
    var moreError by remember(actor,path){mutableStateOf(false)}
    var remainingOffset by remember(actor,path){mutableStateOf(filter.newsOffset.takeIf{filter.newsPath==path})}
    val scope=rememberCoroutineScope()
    val feedHeading=remember{FocusRequester()}
    val heading=if(guardianNews)parentHeading else feedHeading
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val reload={retry++;Unit}
    suspend fun pageOf(url:String)=decodeData(model.schoolRequest(url)){
        val rows=it as JSONArray
        val items=List(rows.length(),rows::getJSONObject)
        if(guardianNews)items.also{records->records.forEach{row->
                check(row.getString("kind")=="news")
                check(!row.getBoolean("canEdit"))
                check(row.getString("state")=="published")
                Instant.parse(row.getString("publishedAt"))
                val copy=row.getJSONObject("copy")
                val content=copy.optJSONObject(language)?:copy.getJSONObject(row.getString("sourceLocale"))
                check(content.getString("title").isNotBlank()&&content.getString("body").isNotBlank())
            }}.distinctBy{it.getString("id")}
        else items.filter{row->row.optString("kind")=="news"}
    }
    LaunchedEffect(actor,path,version,retry){
        val previous=(state as? AsyncState.WithContent)?.content
        val at=confirmedAt
        filter.newsReady=false
        if(actor==null){state=AsyncState.Forbidden();return@LaunchedEffect}
        if(previous!=null)state=AsyncState.Refreshing(previous,at)
        moreError=false
        try{
            val depth=filter.newsDepth.takeIf{filter.newsPath==path}?:0
            var page=pageOf(path)
            while(page.data.size<depth&&page.nextCursor!=null){
                val cursor=page.nextCursor!!
                val next=pageOf("$path&cursor=${Uri.encode(cursor)}")
                check(next.nextCursor!=cursor)
                page=WirePage(if(guardianNews)(page.data+next.data).distinctBy{it.getString("id")}else page.data+next.data,next.nextCursor)
            }
            if(model.session?.actor!=actor||activeNewsScope!=path||activeVersion!=version)return@LaunchedEffect
            state=AsyncState.Ready(page);confirmedAt=Instant.now().toString()
            filter.newsReady=true;filter.newsPath=path;filter.newsDepth=page.data.size
        }catch(cancelled:CancellationException){throw cancelled}
        catch(error:Exception){
            if(model.session?.actor!=actor||activeNewsScope!=path||activeVersion!=version)return@LaunchedEffect
            state=when{
                error is HttpFailure&&error.status in listOf(401,403,404)->{
                    filter.newsPath=null;filter.newsDepth=0;filter.newsOffset=0;filter.returnNews=null
                    confirmedAt=null
                    AsyncState.Forbidden()
                }
                !guardianNews&&previous!=null&&at!=null->AsyncState.Stale(previous,at,reload)
                !model.hasValidatedNetwork()->AsyncState.Offline(reload)
                else->AsyncState.Error(reload)
            }
        }
    }
    if(!guardianNews)Text(stringResource(if(managed)R.string.publish_managed else R.string.publish_feed),
        Modifier.focusRequester(heading).focusable().semantics{heading()},style=MaterialTheme.typography.titleMedium)
    val ready=state is AsyncState.Ready
    LaunchedEffect(scroll,ready,remainingOffset){
        if(scroll!=null&&ready){
            remainingOffset?.let{offset->withFrameNanos{};scroll.scrollTo(offset);remainingOffset=null}
            snapshotFlow{scroll.value}.collect{filter.newsOffset=it}
        }
    }
    AsyncSurface(state,SkeletonShape.Card){page->
        val wanted=filter.returnNews
        LaunchedEffect(wanted,ready,windowFocused,page){
            if(wanted!=null&&ready&&windowFocused&&page.data.none{it.optString("id")==wanted}){
                withFrameNanos{};if(heading.requestFocus())filter.returnNews=null
            }
        }
        if(page.data.isEmpty())Text(stringResource(if(managed||filter.classId.isNotEmpty())R.string.filtered_empty else R.string.empty))
        else Column(verticalArrangement=Arrangement.spacedBy(12.dp)){
            for(record in page.data){
                val itemId=record.getString("id")
                key(itemId){
                    val newsCardFocus=remember{FocusRequester()}
                    LaunchedEffect(filter.returnNews,windowFocused,ready){
                        if(filter.returnNews==itemId&&windowFocused&&ready){
                            withFrameNanos{};if(newsCardFocus.requestFocus())filter.returnNews=null
                        }
                    }
                    PolishGroup {
                        Column(Modifier.fillMaxWidth().padding(if(guardianNews)12.dp else 16.dp),verticalArrangement=Arrangement.spacedBy(if(guardianNews)4.dp else 8.dp)){
                            if(guardianNews){
                                Column(Modifier.fillMaxWidth().testTag("guardian-news-article-$itemId"),verticalArrangement=Arrangement.spacedBy(4.dp)){
                                    GuardianNewsArticle(record,language,timezone,Modifier.focusRequester(newsCardFocus).focusable())
                                    if(record.optJSONObject("document")!=null&&ready)key(record.getJSONObject("document").getString("id"),record.getInt("revision")){
                                        PublicationDocumentControl(model,"/news",record,language,compactReadOnly=true)
                                    }
                                    // Older deployments omitted rather than confirmed no document.
                                    // Only that unknown shape retains a neutral exact detail action.
                                    else if(!record.has("document"))TextButton(enabled=ready,onClick={
                                        filter.returnNews=itemId;filter.newsOffset=scroll?.value?:0;open(itemId)
                                    }){Text(if(language=="de")"Details" else "التفاصيل")}
                                }
                            }else{
                                PublicationCard(record,language)
                                SchoolButton(stringResource(R.string.publish_open),{
                                    filter.returnNews=itemId;filter.newsOffset=scroll?.value?:0;open(itemId)
                                },modifier=Modifier.focusRequester(newsCardFocus),enabled=ready)
                            }
                        }
                    }
                }
            }
        }
        page.nextCursor?.let{cursor->
            SchoolButton(stringResource(R.string.staff_more),modifier=Modifier.fillMaxWidth(),enabled=ready,busy=paging,reserveBusy=true,onClick={
                val before=state
                if(!paging&&before is AsyncState.Ready){
                    paging=true;moreError=false
                    scope.launch{
                        try{
                            val next=pageOf("$path&cursor=${Uri.encode(cursor)}")
                            check(next.nextCursor!=cursor)
                            if(model.session?.actor==actor&&state===before&&activeNewsScope==path&&activeVersion==version){
                                val merged=WirePage(if(guardianNews)(page.data+next.data).distinctBy{it.getString("id")}else page.data+next.data,next.nextCursor)
                                state=AsyncState.Ready(merged);filter.newsDepth=merged.data.size
                            }
                        }catch(cancelled:CancellationException){throw cancelled}
                        catch(error:Exception){
                            if(model.session?.actor==actor&&state===before&&activeNewsScope==path&&activeVersion==version){
                                if(error is HttpFailure&&error.status in listOf(401,403,404)){
                                    state=AsyncState.Forbidden();filter.newsReady=false;filter.newsPath=null;filter.newsDepth=0;filter.newsOffset=0;filter.returnNews=null
                                }else moreError=true
                            }
                        }finally{paging=false}
                    }
                }
            })
        }
        if(moreError)Text(stringResource(if(model.hasValidatedNetwork())R.string.generic_error else R.string.offline))
    }
}

internal data class SchoolCalendarMonthFocus(
    val picker:FocusRequester,
    val restoreDate:LocalDate?,
    val pickerFocused:()->Unit,
    val onSchoolDateFocus:(LocalDate)->Unit,
    val restored:(Boolean)->Unit,
)

@Composable
private fun CalendarMonthCellFocus(date:LocalDate,enabled:Boolean,calendarFocus:SchoolCalendarMonthFocus?):Modifier{
    if(calendarFocus==null)return Modifier
    val requester=remember(date){FocusRequester()}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    LaunchedEffect(calendarFocus.restoreDate,date,enabled,windowFocused){
        if(calendarFocus.restoreDate==date&&enabled&&windowFocused){withFrameNanos{};calendarFocus.restored(requester.requestFocus())}
    }
    return Modifier.focusRequester(requester).onFocusChanged{if(it.isFocused)calendarFocus.onSchoolDateFocus(date)}
}

@Composable
internal fun MonthGrid(locale:Locale,month:YearMonth,day:LocalDate?,today:LocalDate,days:org.json.JSONArray?,
    schoolCalendar:Boolean=false,enabled:Boolean=true,allowedDate:(LocalDate)->Boolean={true},
    calendarFocus:SchoolCalendarMonthFocus?=null,guardianEvents:Boolean=false,pick:(LocalDate)->Unit){
    val calendar=DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(locale)
    val numbers=NumberFormat.getIntegerInstance(locale)
    val offset=month.atDay(1).dayOfWeek.value-1
    val weeks=(offset+month.lengthOfMonth()+6)/7
    val byDate=remember(days){ (0 until (days?.length()?:0)).mapNotNull{days?.optJSONObject(it)}.associateBy{it.getString("date")} }
    fun teachingStatus(info:JSONObject?)=info?.takeUnless{guardianEvents}?.let{if(it.isNull("teaching"))null else it.getBoolean("teaching")}
    @Composable fun dateDescription(date:LocalDate,info:JSONObject?):String{
        val teaching=teachingStatus(info)
        val count=info?.optInt("events")?:0
        return listOfNotNull(date.format(calendar),if(date==today)stringResource(R.string.publish_today)else null,
            teaching?.let{stringResource(if(it)R.string.comms_teaching_day else R.string.comms_free_day)},
            if(count>0)numbers.format(count)+" "+stringResource(R.string.school_events)else null,
            if(schoolCalendar&&info?.optBoolean("exception")==true)stringResource(R.string.school_exceptions)else null,
            if(schoolCalendar&&info?.optBoolean("scoped")==true)stringResource(R.string.school_class_exception)else null).joinToString(" · ")
    }
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val width=maxWidth
        val fontScale=LocalDensity.current.fontScale
        val gridFits=width>=(248*fontScale.coerceAtLeast(1f)).dp
        LaunchedEffect(calendarFocus?.restoreDate,month,gridFits,days){
            calendarFocus?.restoreDate?.let{date->
                if(YearMonth.from(date)!=month||!allowedDate(date)||(!gridFits&&byDate[date.toString()]==null))calendarFocus.restored(false)
            }
        }
        Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(4.dp)){
            if(schoolCalendar&&!gridFits){
                val agenda=byDate.values.sortedBy{it.getString("date")}
                val initialFocusIndex=agenda.indexOfFirst{it.getString("date")==calendarFocus?.restoreDate?.toString()}.coerceAtLeast(0)
                val agendaState=rememberLazyListState(initialFirstVisibleItemIndex=initialFocusIndex)
                LazyColumn(Modifier.fillMaxWidth().heightIn(max=480.dp),state=agendaState,verticalArrangement=Arrangement.spacedBy(4.dp)){
                    itemsIndexed(agenda,key={_,value->value.getString("date")}){_,info->
                        val date=LocalDate.parse(info.getString("date"))
                        val teaching=info.getBoolean("teaching")
                        val active=day==date
                        val status=stringResource(if(teaching)R.string.comms_teaching_day else R.string.comms_free_day)
                        val exception=if(info.optBoolean("exception"))stringResource(R.string.school_exceptions)else null
                        val scoped=if(info.optBoolean("scoped"))stringResource(R.string.school_class_exception)else null
                        val label=listOfNotNull(date.format(calendar),status,exception,scoped,if(today==date)stringResource(R.string.publish_today)else null).joinToString(" · ")
                        val dayFocus=CalendarMonthCellFocus(date,enabled&&allowedDate(date),calendarFocus)
                        TextButton(onClick={calendarFocus?.onSchoolDateFocus?.invoke(date);pick(date)},enabled=enabled&&allowedDate(date),
                            modifier=Modifier.fillMaxWidth().heightIn(min=48.dp).then(dayFocus).semantics{selected=active},
                            border=if(today==date)BorderStroke(1.dp,if(active)MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.primary)else null,
                            colors=ButtonDefaults.textButtonColors(containerColor=if(active)MaterialTheme.colorScheme.primary else androidx.compose.ui.graphics.Color.Transparent,
                                contentColor=if(active)MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface)){
                            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically){
                                Text(label,Modifier.weight(1f),style=MaterialTheme.typography.bodyMedium)
                                if(active)Text("✓",Modifier.clearAndSetSemantics{})
                            }
                        }
                    }
                }
            }
            if(!schoolCalendar&&!gridFits){
                for(index in 1..month.lengthOfMonth()){
                    val date=month.atDay(index)
                    val info=byDate[date.toString()]
                    if(date!=day&&date!=today&&(info?.optInt("events")?:0)==0&&teachingStatus(info)!=false)continue
                    val active=day==date
                    TextButton(onClick={pick(date)},enabled=enabled&&allowedDate(date),
                        modifier=Modifier.fillMaxWidth().heightIn(min=48.dp).semantics{selected=active},
                        border=if(date==today)BorderStroke(1.dp,if(active)MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.primary)else null,
                        colors=ButtonDefaults.textButtonColors(
                            containerColor=if(active)MaterialTheme.colorScheme.primary else androidx.compose.ui.graphics.Color.Transparent,
                            contentColor=if(active)MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface)){
                        Text(dateDescription(date,info),Modifier.fillMaxWidth(),style=MaterialTheme.typography.bodyMedium)
                    }
                }
            }
            if(!gridFits||(!guardianEvents&&width<360.dp)) {
                val selectInMonth=remember(month,allowedDate,schoolCalendar){ { value:LocalDate -> allowedDate(value)&&(schoolCalendar||YearMonth.from(value)==month) } }
                val pickerModifier=if(calendarFocus==null)Modifier else Modifier.focusRequester(calendarFocus.picker)
                    .onFocusChanged{if(it.isFocused)calendarFocus.pickerFocused()}
                PolishDateField(if(guardianEvents)R.string.profile_choose_date else R.string.attendance_date,day?.toString().orEmpty(),initialMonth=month.atDay(1),
                    clearable=false,allowedDate=selectInMonth,enabled=enabled,modifier=pickerModifier,
                    adaptiveDialog=schoolCalendar||!gridFits,restoreFocus=calendarFocus?.picker){value->
                    calendarFocus?.pickerFocused?.invoke();pick(LocalDate.parse(value))
                }
            }
            if(gridFits) {
                Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(4.dp)){
                    for(weekday in DayOfWeek.entries)Column(Modifier.weight(1f),horizontalAlignment=Alignment.CenterHorizontally){
                        Text(weekday.getDisplayName(DayNameStyle.NARROW,locale),style=MaterialTheme.typography.labelMedium)
                    }
                }
                repeat(weeks){week->
                    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(4.dp)){
                        for(column in 0..6){
                            val index=week*7+column-offset+1
                            if(index !in 1..month.lengthOfMonth())Spacer(Modifier.weight(1f))
                            else {
                                val date=month.atDay(index)
                                val info=byDate[date.toString()]
                                val amount=info?.optInt("events")?:0
                                val teaching=teachingStatus(info)
                                val exception=schoolCalendar&&info?.optBoolean("exception")==true
                                val scoped=schoolCalendar&&info?.optBoolean("scoped")==true
                                val description=dateDescription(date,info)
                                val selectedColor=MaterialTheme.colorScheme.primary
                                val selectedInk=MaterialTheme.colorScheme.onPrimary
                                val dayFocus=CalendarMonthCellFocus(date,enabled&&allowedDate(date),calendarFocus)
                                TextButton(modifier=Modifier.weight(1f).then(dayFocus).semantics{
                                    contentDescription=description
                                    selected=day==date
                                }.heightIn(min=48.dp),onClick={calendarFocus?.onSchoolDateFocus?.invoke(date);pick(date)},enabled=enabled&&allowedDate(date),contentPadding=PaddingValues(0.dp),
                                    border=if(date==today)BorderStroke(1.dp,if(day==date)selectedInk else MaterialTheme.colorScheme.primary)else null,
                                    colors=ButtonDefaults.textButtonColors(containerColor=if(day==date)selectedColor else androidx.compose.ui.graphics.Color.Transparent)){
                                    Column(horizontalAlignment=Alignment.CenterHorizontally){
                                        Text(numbers.format(index),color=if(day==date)selectedInk else if(teaching==true||date==today)MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,fontWeight=if(day==date||date==today)androidx.compose.ui.text.font.FontWeight.Bold else androidx.compose.ui.text.font.FontWeight.Normal)
                                        if(schoolCalendar&&day==date)Text("✓",Modifier.clearAndSetSemantics{},color=selectedInk,style=MaterialTheme.typography.labelSmall)
                                        val calendarException=exception||!schoolCalendar&&teaching==false
                                if(schoolCalendar&&!exception&&teaching!=null)Text(if(teaching)"●" else "○",Modifier.clearAndSetSemantics{},color=if(day==date)selectedInk else if(teaching)MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,style=MaterialTheme.typography.labelSmall)
                                if(calendarException)Text(if(teaching==true)"+" else "×",Modifier.clearAndSetSemantics{},color=if(day==date)selectedInk else if(teaching==true)MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error,style=MaterialTheme.typography.labelSmall)
                                        if(scoped)Text("•",Modifier.clearAndSetSemantics{},color=if(day==date)selectedInk else MaterialTheme.colorScheme.onSurfaceVariant,style=MaterialTheme.typography.labelSmall)
                                        if(amount>0)Text("●",Modifier.clearAndSetSemantics{},color=if(day==date)selectedInk else MaterialTheme.colorScheme.primary,style=MaterialTheme.typography.labelSmall)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

private fun eventOn(record:JSONObject,day:LocalDate):Boolean{
    val timing=record.optJSONObject("timing")?:return false
    val start=LocalDate.parse(timing.getJSONObject("start").getString("date"))
    if(start==day)return true
    val end=timing.optJSONObject("end")?:return false
    val until=LocalDate.parse(end.getString("date"))
    return day>start&&(day<until||day==until&&!timing.getBoolean("allDay")&&end.string("time")!="00:00")
}

internal fun guardianNewsDate(value:String,language:String,timezone:String):String?=runCatching{
    DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(Locale.forLanguageTag(language))
        .withZone(ZoneId.of(timezone)).format(Instant.parse(value))
}.getOrNull()

@Composable
private fun GuardianNewsArticle(entry:JSONObject,language:String,timezone:String,titleModifier:Modifier=Modifier){
    val copy=entry.getJSONObject("copy")
    val text=copy.optJSONObject(language)?:copy.getJSONObject(entry.getString("sourceLocale"))
    val date=remember(entry,language,timezone){
        guardianNewsDate(entry.getString("publishedAt"),language,timezone)
    }
    Text(isolate(text.getString("title")),titleModifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
    date?.let{Text(isolate(it),style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)}
    val audience=entry.getJSONObject("audience")
    if(audience.getString("kind")=="class"){
        val label=entry.string(if(language=="de")"classDe" else "classAr")?:entry.string(if(language=="de")"classAr" else "classDe")
        label?.let{Text(isolate(it),style=MaterialTheme.typography.labelMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)}
    }
    Text(isolate(text.getString("body")),style=MaterialTheme.typography.bodyMedium)
}

@Composable
private fun PublicationCard(entry:JSONObject,language:String){
    val copy=entry.getJSONObject("copy")
    val text=copy.optJSONObject(language)?:copy.getJSONObject(entry.getString("sourceLocale"))
    Text(isolate(text.getString("title")),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
    val audience=entry.getJSONObject("audience")
    if(audience.getString("kind")=="school")Text(stringResource(R.string.publish_whole_school))
    else entry.string(if(language=="de")"classDe" else "classAr")?.let{Text(isolate(it))}
    val state=entry.getString("state")
    if(state!="published")Text(stringResource(publicationState(state)))
    entry.string("publishedAt")?.let{PublicationTimestamp(it,language)}
}

@Composable
private fun PublicationTimestamp(value:String,language:String){
    val display=remember(value,language){
        runCatching{DateTimeFormatter.ofLocalizedDateTime(FormatStyle.SHORT).withLocale(Locale.forLanguageTag(language))
            .withZone(ZoneId.systemDefault()).format(Instant.parse(value))}.getOrNull()
    }
    display?.let{Text(stringResource(R.string.publish_publication_timestamp,isolate(it)),
        style=MaterialTheme.typography.bodySmall.copy(fontFeatureSettings="tnum"),color=MaterialTheme.colorScheme.onSurfaceVariant)}
}

@Composable
private fun EventTimingLine(timing:JSONObject,timezone:String,language:String,guardian:Boolean=false){
    val format=DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(Locale.forLanguageTag(language))
    fun label(moment:JSONObject)=LocalDate.parse(moment.getString("date")).format(format)+(moment.string("time")?.let{" · $it"}?:"")
    val first=label(timing.getJSONObject("start"))
    val end=timing.optJSONObject("end")?.let{if(timing.getBoolean("allDay"))LocalDate.parse(it.getString("date")).minusDays(1).format(format) else label(it)}
    Text(isolate(first)+(end?.let{" – "+isolate(it)}?:"")+
        (if(timing.getBoolean("allDay"))" · "+stringResource(R.string.publish_all_day)else if(!guardian)" · "+isolate(timezone)else ""))
}

private fun publicationState(value:String)=when(value){
    "published"->R.string.publish_published
    "withdrawn"->R.string.publish_withdrawn
    else->R.string.publish_draft
}


private data class ContentFields(val title:String="",val body:String=""){
    val empty get()=title.isBlank()&&body.isBlank()
    val complete get()=title.isNotBlank()&&body.isNotBlank()
    fun json()=JSONObject().put("title",title.trim()).put("body",body.trim())
    companion object{
        fun read(value:JSONObject?)=ContentFields(value?.optString("title").orEmpty(),value?.optString("body").orEmpty())
    }
}
private fun JSONObject.matchesNewsCopy(review:JSONObject?):Boolean {
    if(review==null)return false
    val audience=optJSONObject("audience")?:return false
    val expectedAudience=review.optJSONObject("audience")?:return false
    val copy=optJSONObject("copy")?:return false
    val expectedCopy=review.optJSONObject("copy")?:return false
    return audience.optString("kind")==expectedAudience.optString("kind")&&
        audience.optString("classId")==expectedAudience.optString("classId")&&
        optString("sourceLocale")==review.optString("sourceLocale")&&listOf("ar","de").all{locale->
            copy.optJSONObject(locale)?.let{ContentFields.read(it)}==expectedCopy.optJSONObject(locale)?.let{ContentFields.read(it)}
        }
}
private fun JSONObject.matchesEventTiming(review:JSONObject?):Boolean{
    val actual=optJSONObject("timing")?:return false
    val expected=review?.optJSONObject("timing")?:return false
    return actual.optBoolean("allDay")==expected.optBoolean("allDay")&&
        actual.optBoolean("reminderEnabled")==expected.optBoolean("reminderEnabled")&&listOf("start","end").all{field->
            val a=actual.optJSONObject(field);val b=expected.optJSONObject(field)
            (a==null&&b==null)||(a!=null&&b!=null&&a.optString("date")==b.optString("date")&&a.string("time")==b.string("time"))
        }
}
private data class SavedCommand(val path:String,val body:String,val id:String)
private fun localDate(value:String)=runCatching{LocalDate.parse(value)}.getOrNull()
private fun localTime(value:String)=runCatching{LocalTime.parse(value)}.getOrNull()
private fun moment(date:String,time:String,allDay:Boolean)=JSONObject().put("date",date)
    .put("time",if(allDay)JSONObject.NULL else time)
private fun nextDate(value:String)=localDate(value)?.plusDays(1)?.toString().orEmpty()

@Composable
private fun PublicationEditor(
    model:IdentityViewModel,section:PublicationSection,calendar:PublishingCalendar,language:String,record:JSONObject?,
    registerExit:((() -> Unit)?)->Unit,createOptionsCurrent:Boolean=true,reportCreateBusy:(Boolean)->Unit={},createBackFocus:FocusRequester?=null,registerCreateExit:(PublicationCreateExternalExit?)->Unit={},
    editingConfirmed:Boolean=true,initialDate:LocalDate?=null,dismiss:(Boolean)->Unit,
){
    val eventEditor=section==PublicationSection.Events
    val newEvent=eventEditor&&record==null
    val newsEditor=section==PublicationSection.News
    val newNews=newsEditor&&record==null
    val publicationEdit=record!=null
    val scope=rememberCoroutineScope()
    val options=calendar.classes.filter{it.canWrite}
    val existingClass=record?.optJSONObject("audience")?.string("classId")
    val initial=existingClass?:if(record?.optJSONObject("audience")?.optString("kind")=="school")"school" else null
    val initialTime=record?.optJSONObject("timing")
    val arValue=record?.optJSONObject("copy")?.optJSONObject("ar")
    val deValue=record?.optJSONObject("copy")?.optJSONObject("de")
    var original by remember{mutableStateOf(record?.optString("sourceLocale")?:language)}
    var editingLanguage by remember{mutableStateOf(if(section==PublicationSection.Events)record?.optString("sourceLocale")?:language else language)}
    var classKey by remember{mutableStateOf(initial)}
    var ar by remember{mutableStateOf(ContentFields.read(arValue))}
    var de by remember{mutableStateOf(ContentFields.read(deValue))}
    var allDay by remember{mutableStateOf(initialTime?.optBoolean("allDay")?:true)}
    var reminderEnabled by remember{mutableStateOf(initialTime?.optBoolean("reminderEnabled")?:false)}
    var hasEnd by remember{mutableStateOf(initialTime?.optJSONObject("end")!=null)}
    var startDate by remember{mutableStateOf(initialTime?.optJSONObject("start")?.optString("date")?:initialDate?.toString()?:calendar.date.toString())}
    var startTime by remember{mutableStateOf(initialTime?.optJSONObject("start")?.string("time")?:"09:00")}
    var endDate by remember{mutableStateOf(initialTime?.optJSONObject("end")?.optString("date")?.let{if(allDay)localDate(it)?.minusDays(1)?.toString()?:it else it}?:startDate)}
    var endTime by remember{mutableStateOf(initialTime?.optJSONObject("end")?.string("time")?:"10:00")}
    var preview by remember{mutableStateOf<JSONObject?>(null)}
    var saved by remember{mutableStateOf(record)}
    var reviewedSaved by remember{mutableStateOf(false)}
    var directNewsUncertain by remember{mutableStateOf(false)}
    var directNewsConfirmed by remember{mutableStateOf(false)}
    var attachmentPending by remember{mutableStateOf(false)}
    var request by remember{mutableStateOf<SavedCommand?>(null)}
    var status by remember{mutableStateOf<Int?>(null)}
    var alert by remember{mutableStateOf<Int?>(null)}
    var confirmation by remember{mutableStateOf(false)}
    var busy by remember{mutableStateOf(false)}
    var confirmDiscard by remember{mutableStateOf(false)}
    var externalCreateExit by remember{mutableStateOf<PendingPublicationCreateExit?>(null)}
    var httpCreateDenied by remember{mutableStateOf(false)}
    var publicationEditConflict by remember{mutableStateOf(false)}
    var newsCreateConflict by remember{mutableStateOf(false)}
    var draftReviewSnapshot by remember{mutableStateOf<PublicationDraftSnapshot?>(null)}
    var eventCreateError by remember{mutableStateOf<String?>(null)}
    var validationAttempt by remember{mutableIntStateOf(0)}
    var focusFormReturn by remember{mutableStateOf(false)}
    var focusExitReturn by remember{mutableStateOf(false)}
    val createTitleFocus=remember{FocusRequester()}
    val createBodyFocus=remember{FocusRequester()}
    val createPreviewFocus=remember{FocusRequester()}
    val createReceiptFocus=remember{FocusRequester()}
    val createIssueFocus=remember{FocusRequester()}
    val createKeepFocus=remember{FocusRequester()}
    val createWithdrawCancelFocus=remember{FocusRequester()}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val keyboard=androidx.compose.ui.platform.LocalSoftwareKeyboardController.current
    val existingAudienceAuthorized=publicationEdit&&editingConfirmed&&record?.optBoolean("canEdit")==true&&initial!=null
    val permittedAudience=(existingAudienceAuthorized&&classKey==initial)||(if(classKey=="school")calendar.schoolWide else options.any{it.id==classKey})
    val newAudienceAllowed=permittedAudience&&!httpCreateDenied
    val currentRevisionChanged=publicationEdit&&(record?.optInt("revision")?:0)>(saved?.optInt("revision")?:0)
    val editHasConflict=publicationEdit&&(publicationEditConflict||currentRevisionChanged)
    val publicationEditWritable=editingConfirmed&&record?.optBoolean("canEdit")==true&&saved?.optBoolean("canEdit")==true&&
        !editHasConflict&&!httpCreateDenied
    val taskAuthority=if(publicationEdit)publicationEditWritable else createOptionsCurrent&&!httpCreateDenied&&!newsCreateConflict&&
        (!(newNews||newEvent)||saved?.optBoolean("canEdit")!=false)
    val editFields=!busy&&!directNewsUncertain&&taskAuthority
    DisposableEffect(busy,directNewsUncertain){
        reportCreateBusy(busy||directNewsUncertain)
        onDispose{reportCreateBusy(false)}
    }
    fun snapshot()=PublicationDraftSnapshot(classKey,original,ar.title,ar.body,de.title,de.body,allDay,hasEnd,startDate,startTime,endDate,endTime,reminderEnabled)
    val exitGuard=remember{PublicationDraftExit(snapshot())}
    val draftFocus=LocalFocusManager.current
    fun showDiscard(){
        keyboard?.hide()
        draftFocus.clearFocus()
        confirmDiscard=true
    }
    val requestExit=rememberUpdatedState<()->Unit>({
        if(busy||directNewsUncertain)Unit
        else if(attachmentPending)showDiscard()
        else when(exitGuard.request(snapshot(),busy)){
            PublicationExit.Stay->Unit
            PublicationExit.ConfirmDiscard->showDiscard()
            PublicationExit.Leave->dismiss(!eventEditor&&saved!=null)
        }
    })
    // The single header Back and Android system Back use the same live guard.
    // Deregister when this editor leaves composition, never retain a stale draft.
    val externalHandler=rememberUpdatedState<PublicationCreateExternalExit>({proceed,cancel->
        if(confirmation)confirmation=false
        when(if(directNewsUncertain)PublicationExit.Stay else if(attachmentPending&&!busy)PublicationExit.ConfirmDiscard else exitGuard.request(snapshot(),busy)){
            PublicationExit.Stay->cancel()
            PublicationExit.ConfirmDiscard->{
                externalCreateExit?.cancel?.invoke()
                externalCreateExit=PendingPublicationCreateExit(proceed,cancel)
                showDiscard()
            }
            PublicationExit.Leave->{dismiss(!eventEditor&&saved!=null);proceed()}
        }
    })
    DisposableEffect(Unit){
        registerExit{requestExit.value()}
        registerCreateExit{proceed,cancel->externalHandler.value(proceed,cancel)}
        onDispose{
            registerExit(null)
            externalCreateExit?.cancel?.invoke();registerCreateExit(null)
        }
    }
    val timingAllowed=section==PublicationSection.News||
        localDate(startDate)!=null&&(allDay||localTime(startTime)!=null)&&(!hasEnd||
            localDate(endDate)!=null&&(allDay||localTime(endTime)!=null)&&
            (if(allDay)endDate>=startDate else (endDate+"T"+endTime)>(startDate+"T"+startTime)))

    fun chooseCreateError():String? {
        if(!newAudienceAllowed)return "audience"
        val needed=when{
            original=="ar"&&!ar.complete||!ar.empty&&!ar.complete->"ar" to ar
            original=="de"&&!de.complete||!de.empty&&!de.complete->"de" to de
            else->null
        }
        if(needed!=null)return needed.first+if(needed.second.title.isBlank())":title" else ":body"
        return if(!timingAllowed)"timing" else null
    }

    LaunchedEffect(validationAttempt,editingLanguage,windowFocused){
        val issue=eventCreateError
        if(validationAttempt>0&&issue!=null&&windowFocused){
            withFrameNanos{}
            when{
                issue.endsWith(":title")->createTitleFocus.requestFocus()
                issue.endsWith(":body")->createBodyFocus.requestFocus()
                else->createIssueFocus.requestFocus()
            }
        }
    }
    LaunchedEffect(preview,focusFormReturn,windowFocused){
        if(windowFocused){
            withFrameNanos{}
            if(preview!=null)createPreviewFocus.requestFocus()
            else if(focusFormReturn&&createTitleFocus.requestFocus())focusFormReturn=false
        }
    }
    LaunchedEffect(focusExitReturn,windowFocused){
        if(focusExitReturn&&windowFocused){
            withFrameNanos{}
            if(createBackFocus?.requestFocus()==true)focusExitReturn=false
        }
    }
    LaunchedEffect(status,alert,editHasConflict,windowFocused){
        if(windowFocused&&(status!=null||alert!=null||editHasConflict)){
            withFrameNanos{}
            createReceiptFocus.requestFocus()
        }
    }

    fun compose(){
        val audience=if(classKey=="school")JSONObject().put("kind","school")
            else JSONObject().put("kind","class").put("classId",classKey)
        val text=JSONObject()
        if(ar.complete)text.put("ar",ar.json())
        if(de.complete)text.put("de",de.json())
        val content=JSONObject().put("audience",audience).put("copy",text).put("sourceLocale",original)
        if(section==PublicationSection.Events){
            val timing=JSONObject().put("start",moment(startDate,startTime,allDay)).put("allDay",allDay).put("reminderEnabled",reminderEnabled)
                .put("end",if(hasEnd)moment(if(allDay)nextDate(endDate) else endDate,endTime,allDay)else JSONObject.NULL)
            content.put("timing",timing)
        }
        preview=content
        draftReviewSnapshot=snapshot()
        reviewedSaved=false;status=null;alert=null
    }
    fun reviewPublication(){
        if(!editFields)return
        eventCreateError=chooseCreateError()
        if(eventCreateError==null){keyboard?.hide();compose()}
        else{
            eventCreateError?.substringBefore(':')?.takeIf{it=="ar"||it=="de"}?.let{editingLanguage=it}
            validationAttempt++
        }
    }
    fun commitDirectNews(){
        if(!newsEditor||busy||directNewsConfirmed||attachmentPending||!taskAuthority||!newAudienceAllowed||draftReviewSnapshot!=snapshot())return
        val prepared=preview?:return
        val current=saved
        val body=JSONObject().put("content",JSONObject(prepared.toString()))
        if(current!=null)body.put("target",JSONObject().put("id",current.getString("id")).put("revision",current.getInt("revision")))
        val path="/news/publish"
        val encoded=body.toString()
        val previous=request
        if(directNewsUncertain&&(previous?.path!=path||previous?.body!=encoded))return
        val key=previous?.takeIf{it.path==path&&it.body==encoded}?.id?:UUID.randomUUID().toString()
        request=SavedCommand(path,encoded,key)
        val submitted=snapshot()
        val submissionActor=model.session?.actor?:return
        busy=true;status=null;alert=null
        scope.launch{
            try{
                val response=model.publishingObject(path,body,"POST",key)
                if(model.session?.actor!=submissionActor)return@launch
                if(response.optString("kind")!="news"||response.optString("state")!="published"||
                    runCatching{Instant.parse(response.getString("publishedAt"))}.isFailure||
                    runCatching{UUID.fromString(response.getString("id"))}.isFailure||
                    current!=null&&(response.optString("id")!=current.optString("id")||response.optInt("revision")<current.optInt("revision"))||
                    !response.matchesNewsCopy(prepared))throw IllegalStateException("Invalid direct publication receipt")
                saved=response;exitGuard.saved(submitted);request=null;reviewedSaved=true;directNewsConfirmed=true;directNewsUncertain=false;status=R.string.publish_success
            }catch(cancelled:CancellationException){throw cancelled}
            catch(problem:HttpFailure){
                if(model.session?.actor!=submissionActor)return@launch
                if(problem.status<500&&problem.status !in listOf(408,429)&&!directNewsUncertain){
                    directNewsUncertain=false;request=null
                    if(problem.status in listOf(401,403,404))httpCreateDenied=true
                    if(publicationEdit&&problem.status==409)publicationEditConflict=true
                    if(newNews&&problem.status==409)newsCreateConflict=true
                    alert=if(problem.status==409)R.string.conflict else if(httpCreateDenied)R.string.forbidden else R.string.generic_error
                }else{directNewsUncertain=true;alert=R.string.publish_retry_news_notice}
            }catch(_:Exception){if(model.session?.actor==submissionActor){directNewsUncertain=true;alert=R.string.publish_retry_news_notice}}
            finally{busy=false}
        }
    }

    fun commit(action:String){
        if(busy||!taskAuthority||directNewsUncertain&&action !in listOf("publish","publishNow"))return
        if((newEvent||newNews)&&(!createOptionsCurrent||!newAudienceAllowed))return
        if(publicationEdit&&!publicationEditWritable)return
        if(action=="publish"&&(!reviewedSaved||attachmentPending)||action=="publishNow"&&attachmentPending)return
        if((action=="save"||action=="publish"||action=="publishNow")&&(!newAudienceAllowed||draftReviewSnapshot!=snapshot()))return
        val current=saved
        if(action=="withdraw"&&(current?.optString("state")!="published"||!newAudienceAllowed))return
        val prepared=preview
        val directEvent=eventEditor&&action=="publishNow"
        if((action=="save"||directEvent)&&prepared==null||action!="save"&&!directEvent&&current==null)return
        val body=if(directEvent)JSONObject().put("content",checkNotNull(prepared)) else if(action=="save")JSONObject(checkNotNull(prepared).toString())else JSONObject()
        val path=if(directEvent)"/events/publish" else current?.let{"${section.endpoint}/${it.getString("id")}"}?:section.endpoint
        if(current!=null){
            if(directEvent)body.put("target",JSONObject().put("id",current.getString("id")).put("revision",current.getInt("revision")))
            else body.put("revision",current.getInt("revision")).put("action",action)
        }
        val encoded=body.toString()
        val submitted=snapshot()
        val submissionActor=model.session?.actor
        if(submissionActor==null)return
        if(directNewsUncertain&&(request?.path!=path||request?.body!=encoded))return
        val key=request?.takeIf{it.path==path&&it.body==encoded}?.id?:UUID.randomUUID().toString()
        request=SavedCommand(path,encoded,key)
        busy=true;status=null;alert=null
        scope.launch{
            try{
                val response=model.publishingObject(path,body,if(current==null||directEvent)"POST" else "PATCH",key)
                if(model.session?.actor!=submissionActor)return@launch
                val expectedKind=if(newsEditor)"news" else "event"
                val previousRevision=current?.optInt("revision")?:0
                val unchangedReviewedSave=action=="save"&&current?.matchesNewsCopy(prepared)==true
                if(newsEditor&&(response.optInt("revision")<previousRevision
                    ||response.optInt("revision")==previousRevision&&!unchangedReviewedSave
                    ||action=="save"&&(!response.matchesNewsCopy(prepared)||response.optString("state")!=(current?.optString("state")?:"draft"))))
                    throw IllegalStateException("Invalid News receipt")
                if(directEvent&&(!response.matchesNewsCopy(prepared)||!response.matchesEventTiming(prepared)||response.optString("state")!="published"||response.isNull("publishedAt")||response.optInt("revision")<previousRevision))
                    throw IllegalStateException("Invalid Event publication receipt")
                if(response.optString("kind")!=expectedKind||current!=null&&response.optString("id")!=current.optString("id")
                    ||runCatching{UUID.fromString(response.optString("id"))}.isFailure
                    ||!newsEditor&&publicationEdit&&response.optInt("revision")<(current?.optInt("revision")?:0)
                    ||action=="save"&&current==null&&response.optString("state")!="draft"
                    ||action=="publish"&&(response.optString("state")!="published"||newsEditor&&!response.matchesNewsCopy(prepared))
                    ||action=="withdraw"&&response.optString("state")!="withdrawn")throw IllegalStateException("Invalid publication receipt")
                saved=response
                if(action=="save"&&!eventEditor||directEvent)exitGuard.saved(submitted)
                request=null
                reviewedSaved=true
                if(newsEditor&&action=="publish"){directNewsConfirmed=true;directNewsUncertain=false}
                status=when(action){
                    "publish","publishNow"->R.string.publish_success
                    "withdraw"->R.string.publish_withdraw_success
                    else->if(eventEditor||newsEditor)null else R.string.saved
                }
                if(directEvent){directNewsUncertain=false;dismiss(true)}
            }catch(cancelled:CancellationException){throw cancelled}
            catch(problem:HttpFailure){
                if(model.session?.actor!=submissionActor)return@launch
                if(problem.status in listOf(401,403,404))httpCreateDenied=true
                if(publicationEdit&&problem.status==409)publicationEditConflict=true
                if(newNews&&problem.status==409)newsCreateConflict=true
                if((newsEditor&&action=="publish"||directEvent)&&(problem.status>=500||problem.status in listOf(408,429)||directNewsUncertain))directNewsUncertain=true
                alert=when{
                    directNewsUncertain->R.string.publish_retry_news_notice
                    httpCreateDenied->R.string.forbidden
                    problem.status==409->R.string.conflict
                    else->R.string.generic_error
                }
            }catch(_:Exception){
                if(model.session?.actor==submissionActor){
                    if(newsEditor&&action=="publish"||directEvent){directNewsUncertain=true;alert=R.string.publish_retry_news_notice}else alert=if(!model.hasValidatedNetwork())R.string.offline else R.string.generic_error
                }
            }
            finally{busy=false}
        }
    }

    val noticeModifier=Modifier.focusRequester(createReceiptFocus).focusable().semantics{liveRegion=LiveRegionMode.Polite}
    if(!eventEditor)saved?.let{if(!newsEditor||it.optString("state")!="draft")Text(stringResource(publicationState(it.getString("state"))))}
    val displayAlert=if(editHasConflict||newsCreateConflict)R.string.conflict else alert
    if(!editHasConflict&&!newsCreateConflict)status?.let{Text(stringResource(it),noticeModifier)}
    displayAlert?.let{Text(stringResource(it),noticeModifier,color=MaterialTheme.colorScheme.error)}
    if(editHasConflict){
        TextButton(enabled=!busy,onClick={requestExit.value()}){Text(stringResource(if(newsEditor)R.string.publish_reload_news else R.string.publish_reload_event))}
    }else if(publicationEdit&&!publicationEditWritable&&!httpCreateDenied){
        Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    }
    if(newNews&&!taskAuthority&&displayAlert==null){
        Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    }
    val value=preview
    if(value!=null){
        Text(stringResource(R.string.publish_preview),
            Modifier.focusRequester(createPreviewFocus).focusable().semantics{heading()},
            style=MaterialTheme.typography.titleLarge)
        if(!newAudienceAllowed&&!httpCreateDenied)Text(stringResource(R.string.forbidden),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)
        if(classKey=="school")Text(stringResource(R.string.publish_whole_school))
        else Text(options.firstOrNull{it.id==classKey}?.name?:isolate(record?.string(if(language=="de")"classDe" else "classAr").orEmpty()))
        value.optJSONObject("timing")?.let{EventTimingLine(it,calendar.timezone,language)}
        if(eventEditor)Text(stringResource(R.string.publish_event_direct_now))
        else if(!newsEditor){
            Text(stringResource(R.string.publish_preview_channel))
            Text(stringResource(if(saved?.optString("state")=="published")R.string.publish_preview_update_now else R.string.publish_preview_publish_now))
        }
        val eligible=calendar.notificationCounts[classKey]
        val countLabel=eligible?.let{java.text.NumberFormat.getIntegerInstance(Locale.forLanguageTag(language)).format(it)}
            ?:stringResource(R.string.publish_preview_count_unavailable)
        Text(stringResource(R.string.publish_preview_eligible_count)+" "+isolate(countLabel)+". "+stringResource(R.string.publish_preview_not_delivered))

        val versions=value.getJSONObject("copy")
        for(loc in listOf("ar","de"))versions.optJSONObject(loc)?.let{copy->
            val dir=if(loc=="ar")TextDirection.ContentOrRtl else TextDirection.ContentOrLtr
            Text(stringResource(if(loc=="ar")R.string.broadcast_arabic else R.string.broadcast_german))
            Text(isolate(copy.getString("title")),style=MaterialTheme.typography.titleMedium.copy(textDirection=dir))
            Text(isolate(copy.getString("body")),style=MaterialTheme.typography.bodyLarge.copy(textDirection=dir))
        }
        saved?.let{entry->
            PublicationDocumentControl(model,section.endpoint,entry,language,editable=(eventEditor||reviewedSaved)&&taskAuthority&&newAudienceAllowed&&entry.optString("state")=="draft"&&!directNewsUncertain&&!directNewsConfirmed,disabled=busy||directNewsUncertain,
                onBusy={busy=it},onPending={attachmentPending=it},onUpdated={updated->saved=updated;reviewedSaved=true;status=R.string.saved})
        }?:if(eventEditor&&!directNewsUncertain)SchoolButton(stringResource(R.string.publish_event_add_attachment),{commit("save")},enabled=taskAuthority&&newAudienceAllowed&&!busy) else if(!newsEditor&&!eventEditor)Text(if(language=="de")"Ein optionaler Anhang kann nach dem Speichern des Entwurfs hinzugefügt werden." else "يمكن إضافة مرفق اختياري بعد حفظ المسودة.") else Unit
        if(eventEditor){
            SchoolButton(stringResource(if(directNewsUncertain)R.string.publish_retry_same_news else if(saved?.optString("state")=="published")R.string.school_save else R.string.publish_commit),{commit("publishNow")},modifier=Modifier.fillMaxWidth(),
                variant=SchoolButtonVariant.Primary,enabled=taskAuthority&&newAudienceAllowed&&!attachmentPending,busy=busy,reserveBusy=true)
            TextButton(enabled=!busy&&!attachmentPending&&!directNewsUncertain,onClick={focusFormReturn=true;preview=null}){Text(stringResource(R.string.publish_edit))}
        }else if(newsEditor){
            if(!directNewsConfirmed)SchoolButton(stringResource(if(directNewsUncertain)R.string.publish_retry_same_news else R.string.publish_commit),{if(reviewedSaved&&saved?.optString("state")=="draft"&&saved?.matchesNewsCopy(value)==true)commit("publish")else commitDirectNews()},modifier=Modifier.fillMaxWidth(),
                variant=SchoolButtonVariant.Primary,enabled=taskAuthority&&newAudienceAllowed&&!attachmentPending,busy=busy,reserveBusy=true)
            if(!directNewsConfirmed&&!directNewsUncertain&&(saved==null||saved?.optString("state")=="draft"&&!reviewedSaved))SchoolButton(stringResource(R.string.publish_optional_attachment),{commit("save")},modifier=Modifier.fillMaxWidth(),enabled=!busy&&taskAuthority&&newAudienceAllowed)
            if(directNewsConfirmed)SchoolButton(stringResource(R.string.publish_done),{dismiss(true)},modifier=Modifier.fillMaxWidth(),variant=SchoolButtonVariant.Primary)
            else TextButton(enabled=!busy&&!attachmentPending&&!directNewsUncertain,onClick={focusFormReturn=true;preview=null}){Text(stringResource(R.string.publish_edit))}
        }else{
            if(!reviewedSaved)SchoolButton(stringResource(R.string.school_save),{commit("save")},modifier=Modifier.fillMaxWidth(),
                variant=SchoolButtonVariant.Primary,enabled=taskAuthority&&newAudienceAllowed,busy=busy,reserveBusy=true)
            if(reviewedSaved&&saved?.optString("state")!="published")SchoolButton(stringResource(R.string.publish_commit),{commit("publish")},modifier=Modifier.fillMaxWidth(),
                variant=SchoolButtonVariant.Primary,enabled=taskAuthority&&newAudienceAllowed&&!attachmentPending,busy=busy,reserveBusy=true)
            TextButton(enabled=!busy&&!attachmentPending,onClick={focusFormReturn=true;preview=null}){Text(stringResource(R.string.publish_edit))}
        }
    }else{
        Text(stringResource(R.string.broadcast_audience),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
        if(eventCreateError=="audience"&&!newAudienceAllowed)
            Text(stringResource(if(newsEditor)R.string.publish_choose_news_audience else R.string.publish_choose_audience),Modifier.focusRequester(createIssueFocus).focusable().semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)
        FlowRow(horizontalArrangement=Arrangement.spacedBy(4.dp)){
            if(calendar.schoolWide||existingAudienceAuthorized&&initial=="school")FilterChip(classKey=="school",enabled=editFields,onClick={classKey="school"},label={Text(stringResource(R.string.publish_whole_school))})
            if(existingClass!=null&&options.none{it.id==existingClass})FilterChip(classKey==existingClass,enabled=editFields&&existingAudienceAuthorized,onClick={classKey=existingClass},label={
                Text(isolate(record?.string(if(language=="de")"classDe" else "classAr").orEmpty()))
            })
            for(option in options)FilterChip(classKey==option.id,enabled=editFields,onClick={classKey=option.id},label={Text(option.name)})
        }
        if(!eventEditor){
        Text(stringResource(R.string.publish_original),style=MaterialTheme.typography.titleMedium)
        FlowRow(horizontalArrangement=Arrangement.spacedBy(4.dp)){
            FilterChip(original=="ar",enabled=editFields,onClick={original="ar"},label={Text(stringResource(R.string.broadcast_arabic))})
            FilterChip(original=="de",enabled=editFields,onClick={original="de"},label={Text(stringResource(R.string.broadcast_german))})
        }
        }
        FlowRow(horizontalArrangement=Arrangement.spacedBy(4.dp)){
            FilterChip(editingLanguage=="ar",enabled=editFields,onClick={if(eventEditor&&record==null&&((original=="ar"&&ar.empty)||(original=="de"&&de.empty)))original="ar";editingLanguage="ar"},label={Text(stringResource(R.string.broadcast_arabic)+(if(ar.complete)" ✓" else ""))})
            FilterChip(editingLanguage=="de",enabled=editFields,onClick={if(eventEditor&&record==null&&((original=="ar"&&ar.empty)||(original=="de"&&de.empty)))original="de";editingLanguage="de"},label={Text(stringResource(R.string.broadcast_german)+(if(de.complete)" ✓" else ""))})
        }
        val fieldIssue=eventCreateError?.takeIf{it.startsWith("$editingLanguage:")}
        val titleModifier=Modifier.focusRequester(createTitleFocus)
        val bodyModifier=Modifier.focusRequester(createBodyFocus)
        val advance:()->Unit={createBodyFocus.requestFocus();Unit}
        if(editingLanguage=="ar")LocalizedFields("ar",ar,editFields,fieldIssue,titleModifier,bodyModifier,advance){ar=it}
        else LocalizedFields("de",de,editFields,fieldIssue,titleModifier,bodyModifier,advance){de=it}
        if(section==PublicationSection.Events){
            Text(isolate(calendar.timezone))
            FlowRow(horizontalArrangement=Arrangement.spacedBy(4.dp)){
                FilterChip(allDay,enabled=editFields,onClick={allDay=!allDay},label={Text(stringResource(R.string.publish_all_day))})
                FilterChip(reminderEnabled,enabled=editFields,onClick={reminderEnabled=!reminderEnabled},label={Text(stringResource(R.string.publish_reminder))})
                FilterChip(hasEnd,enabled=editFields,onClick={hasEnd=!hasEnd},label={Text(stringResource(R.string.publish_add_end))})
            }
            if(eventCreateError=="timing"&&!timingAllowed)
                Text(stringResource(R.string.publish_check_timing),Modifier.focusRequester(createIssueFocus).focusable().semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)
            val dateLocale=Locale.forLanguageTag(language)
            PickDate(R.string.publish_start,startDate,calendar.date,editFields,dateLocale){startDate=it}
            if(!allDay)PickTime(R.string.publish_start,startTime,editFields,dateLocale){startTime=it}
            if(hasEnd)PickDate(R.string.publish_end,endDate,calendar.date,editFields,dateLocale){endDate=it}
            if(hasEnd&&!allDay)PickTime(R.string.publish_end,endTime,editFields,dateLocale){endTime=it}
        }
        SchoolButton(stringResource(R.string.publish_preview),::reviewPublication,modifier=Modifier.fillMaxWidth(),
            variant=SchoolButtonVariant.Primary,enabled=editFields)
    }
    val withdrawTriggerFocus=remember{FocusRequester()}
    var restoreWithdrawFocus by remember{mutableStateOf(false)}
    fun cancelWithdrawal(){confirmation=false;restoreWithdrawFocus=true}
    LaunchedEffect(restoreWithdrawFocus,windowFocused,taskAuthority){
        if(restoreWithdrawFocus&&windowFocused){
            withFrameNanos{}
            if(if(taskAuthority&&newAudienceAllowed&&saved?.optString("state")=="published")withdrawTriggerFocus.requestFocus()
                else createBackFocus?.requestFocus()==true)restoreWithdrawFocus=false
        }
    }
    if(saved?.optString("state")=="published")TextButton(enabled=!busy&&taskAuthority&&newAudienceAllowed&&!directNewsUncertain&&!directNewsConfirmed,
        modifier=Modifier.focusRequester(withdrawTriggerFocus).heightIn(min=48.dp),onClick={confirmation=true}){
        Text(stringResource(R.string.publish_withdraw))
    }
    if(confirmDiscard){
        fun keepDraft(){
            confirmDiscard=false
            val exit=externalCreateExit
            externalCreateExit=null
            exit?.cancel?.invoke()
            focusExitReturn=true
        }
        val title=stringResource(R.string.publish_unsaved_changes)
        val discard=stringResource(R.string.publish_discard_changes)
        val keep=stringResource(R.string.publish_keep_editing)
        AlertDialog(
            onDismissRequest=::keepDraft,
            title={Text(title)},
            confirmButton={TextButton(onClick={
                confirmDiscard=false
                val exit=externalCreateExit?.proceed
                externalCreateExit=null
                dismiss(!eventEditor&&saved!=null)
                exit?.invoke()
            }){Text(discard)}},
            dismissButton={
                val modalFocused=LocalWindowInfo.current.isWindowFocused
                LaunchedEffect(modalFocused){if(modalFocused){withFrameNanos{};createKeepFocus.requestFocus()}}
                TextButton(onClick=::keepDraft,modifier=Modifier.focusRequester(createKeepFocus)){Text(keep)}
            },
        )
    }
    if(confirmation)AlertDialog(
        onDismissRequest=::cancelWithdrawal,
        title={Text(stringResource(R.string.publish_confirm_withdraw))},
        confirmButton={
            SchoolButton(stringResource(R.string.publish_withdraw),{confirmation=false;commit("withdraw")},variant=SchoolButtonVariant.Destructive,enabled=taskAuthority&&newAudienceAllowed)
        },
        dismissButton={
            val modalFocused=LocalWindowInfo.current.isWindowFocused
            LaunchedEffect(modalFocused){if(modalFocused){withFrameNanos{};createWithdrawCancelFocus.requestFocus()}}
            TextButton(onClick=::cancelWithdrawal,modifier=Modifier.focusRequester(createWithdrawCancelFocus)){Text(stringResource(R.string.back))}
        },
    )
}

@Composable
private fun LocalizedFields(locale:String,copy:ContentFields,enabled:Boolean=true,issue:String?=null,
    titleModifier:Modifier=Modifier,bodyModifier:Modifier=Modifier,advance:(()->Unit)?=null,change:(ContentFields)->Unit){
    val dir=if(locale=="ar")TextDirection.ContentOrRtl else TextDirection.ContentOrLtr
    Text(stringResource(if(locale=="ar")R.string.broadcast_arabic else R.string.broadcast_german))
    val titleError=issue?.endsWith(":title")==true&&copy.title.isBlank()
    val bodyError=issue?.endsWith(":body")==true&&copy.body.isBlank()
    OutlinedTextField(copy.title,{change(copy.copy(title=it.take(180)))},titleModifier.fillMaxWidth(),enabled=enabled,isError=titleError,
        keyboardOptions=if(advance!=null)KeyboardOptions(imeAction=ImeAction.Next)else KeyboardOptions.Default,
        keyboardActions=if(advance!=null)KeyboardActions(onNext={advance()})else KeyboardActions.Default,
        supportingText=if(titleError)({Text(stringResource(R.string.broadcast_required))})else null,
        textStyle=TextStyle(textDirection=dir),label={Text(stringResource(R.string.broadcast_subject))},singleLine=true,shape=SchoolInputShape())
    OutlinedTextField(copy.body,{change(copy.copy(body=it.take(4000)))},bodyModifier.fillMaxWidth(),enabled=enabled,isError=bodyError,
        supportingText=if(bodyError)({Text(stringResource(R.string.broadcast_required))})else null,
        textStyle=TextStyle(textDirection=dir),label={Text(stringResource(R.string.broadcast_body))},minLines=3,shape=SchoolInputShape())
}
@Composable
private fun PickDate(label:Int,value:String,fallback:LocalDate,enabled:Boolean=true,locale:Locale?=null,choose:(String)->Unit){
    val context=LocalContext.current
    val dateLabel=locale?.let{localDate(value)?.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(it))}?:value
    TextButton(enabled=enabled,onClick={
        val date=localDate(value)?:fallback
        DatePickerDialog(context,{_,year,month,day->choose(LocalDate.of(year,month+1,day).toString())},
            date.year,date.monthValue-1,date.dayOfMonth).show()
    }){Text(stringResource(label)+" · "+isolate(dateLabel))}
}
@Composable
private fun PickTime(label:Int,value:String,enabled:Boolean=true,locale:Locale?=null,choose:(String)->Unit){
    val context=LocalContext.current
    val timeLabel=locale?.let{localTime(value)?.format(DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT).withLocale(it))}?:value
    TextButton(enabled=enabled,onClick={
        val time=localTime(value)?:LocalTime.of(9,0)
        TimePickerDialog(context,{_,hour,minute->choose("%02d:%02d".format(Locale.ROOT,hour,minute))},time.hour,time.minute,true).show()
    }){Text(stringResource(label)+" · "+isolate(timeLabel))}
}
private suspend fun IdentityViewModel.publishingObject(path:String,body:JSONObject?=null,method:String="GET",key:String?=null)=
    decodeData(schoolRequest(path,body,method,key)){it as JSONObject}.data
