package de.madrasty.app.academics

import de.madrasty.app.school.studentReference
import de.madrasty.app.ui.SkeletonShape
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.LiveRegionMode
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.school.scheduleRead
import de.madrasty.app.school.Submit
import de.madrasty.app.ui.LocalGuardianSelection
import de.madrasty.app.ui.PolishDetailHeader
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.FilterChip
import de.madrasty.app.ui.GuardianChildPicker
import de.madrasty.app.ui.SchoolAvatar
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishRow
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import de.madrasty.app.R
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.Field
import de.madrasty.app.school.records
import de.madrasty.app.school.timetableDate
import de.madrasty.app.school.timetableObject
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.PolishDateField
import de.madrasty.app.ui.PolishScopeSelector
import de.madrasty.app.ui.ScopeOption
import de.madrasty.app.ui.isolate
import org.json.JSONArray
import org.json.JSONObject

data class ReportTarget(val kind:String,val id:String,val child:String?)

private data class DateSpan(val from:String="",val to:String=""){
    val valid get()=timetableDate(from)&&timetableDate(to)&&from<=to
    val query get()="from=$from&to=$to"
}

/** School date and offering year ranges are authoritative. A school-year end
 * is exclusive. Never infer a period from the device clock or ambiguous years. */
private fun currentTeacherReportPeriod(day:String?,offerings:List<JSONObject>):DateSpan? {
    if(day==null||!timetableDate(day))return null
    val ranges=mutableMapOf<String,Pair<String,String>>()
    for(item in offerings){
        val id=item.optString("yearId")
        val start=item.optString("yearStart")
        val end=item.optString("yearEnd")
        if(id.isBlank()||!timetableDate(start)||!timetableDate(end)||start>=end)return null
        val range=start to end
        val prior=ranges[id]
        if(prior!=null&&prior!=range)return null
        ranges[id]=range
    }
    val chosen=ranges.values.filter{(start,end)->start<=day&&day<end}.singleOrNull()?:return null
    return DateSpan(chosen.first,day)
}

private data class NativeReportClaim(val report:JSONObject,val revision:Int)
private data class NativeReportChild(val id:String,val current:Boolean)
private fun nativeReportChild(items:List<JSONObject>,selected:String?,remembered:String?):JSONObject? =
    if(selected!=null)items.find{it.getString("id")==selected}
    else items.find{it.getString("id")==remembered}?:items.firstOrNull()
private fun nativeReportYear(items:List<JSONObject>,selected:String?):JSONObject? =
    if(selected!=null)items.find{it.getString("id")==selected}
    else items.find{it.optBoolean("current")}?:items.maxByOrNull{it.getString("startsOn")}
private fun nativeReportYearPeriod(year:JSONObject)=DateSpan(year.getString("startsOn"),LocalDate.parse(year.getString("endsExclusive")).minusDays(1).toString())
private fun matchingNativeReport(report:JSONObject,pupil:String,period:DateSpan,subject:String?,year:String?):Boolean =
    report.getJSONObject("student").optString("id")==pupil&&report.optString("from")==period.from&&report.optString("to")==period.to&&
        report.string("subjectId")==subject&&(year==null||listOf("enrollments","sources").all{name->
            report.getJSONArray(name).reportObjects().all{it.optString("yearId")==year}
        })
@Composable
private fun reportSnapshot(model:IdentityViewModel,pupil:String,period:DateSpan,subject:String?,year:String?,version:Int,ready:Boolean):AsyncState<NativeReportClaim>{
    val actor=model.session?.actor
    val query=if(year!=null)"yearId=${Uri.encode(year)}" else period.query+(subject?.let{"&subjectId=${Uri.encode(it)}"}.orEmpty())
    val path="/academics/reports/students/${Uri.encode(pupil)}?$query"
    var lease by remember(actor,path){mutableStateOf<Int?>(null)}
    LaunchedEffect(ready,version){if(ready)lease=version}
    val confirmed=lease
    return scheduleRead(if(confirmed!=null)path else null,confirmed?:version,fetch={target->
        val value=model.timetableObject(target)
        if(!matchingNativeReport(value,pupil,period,subject,year))throw HttpFailure(404,"not_found")
        NativeReportClaim(value,confirmed?:version)
    },retainConfirmed=true,retainedScope=actor)
}

@Composable
fun AcademicReportScreen(model:IdentityViewModel,persona:Persona,initial:String?,open:(ReportTarget)->Unit,close:()->Unit,initialYear:String?=null,rememberReport:(String,String)->Unit={_,_->}){
    val actor=model.session?.actor
    val language=if(LocalConfiguration.current.locales[0].language=="de")"de" else "ar"
    var version by remember(actor){mutableStateOf(0)}
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    DisposableEffect(lifecycle,actor){
        val observer=LifecycleEventObserver{_,event->if(event==Lifecycle.Event.ON_RESUME)version++}
        lifecycle.addObserver(observer)
        onDispose{lifecycle.removeObserver(observer)}
    }
    LaunchedEffect(actor,model.attendanceNetworkRevision){if(model.attendanceNetworkRevision>0)version++}
    BackHandler(onBack=close)
    BoxWithConstraints(Modifier.fillMaxSize(),contentAlignment=Alignment.TopCenter){
        val spacing=when{maxWidth>=840.dp->32.dp;maxWidth>=600.dp->24.dp;else->16.dp}
        Column(Modifier.widthIn(max=820.dp).fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()).padding(spacing),
            verticalArrangement=Arrangement.spacedBy(8.dp)){
            PolishDetailHeader(R.string.report_title,close)
            if(actor?.persona==persona)key(actor){
                if(persona==Persona.Teacher||persona==Persona.Guardian)ReportFilters(model,persona,language,initial,version,open,{version++},initialYear,rememberReport)
                else AsyncSurface<Nothing>(AsyncState.Forbidden()){}
            }
        }
    }
}

@Composable
private fun ReportFilters(model:IdentityViewModel,persona:Persona,language:String,initial:String?,version:Int,open:(ReportTarget)->Unit,refresh:()->Unit,initialYear:String?,rememberReport:(String,String)->Unit){
    var draft by remember{mutableStateOf(DateSpan())}
    var dates by remember{mutableStateOf<DateSpan?>(null)}
    var pupil by remember(initial){mutableStateOf(initial)}
    if(persona==Persona.Guardian){
        val child=LinkedReportChild(model,pupil,version){pupil=it}
        if(child!=null)key(child.id){GuardianYearReport(model,language,child.id,version,initialYear.takeIf{initial==child.id},child.current,open,refresh,rememberReport)}
        return
    }
    var editedPeriod by remember{mutableStateOf(false)}
    val defaultNeeded=dates==null&&!editedPeriod
    val actor=model.session?.actor
    val schoolDay=scheduleRead("/school/timetable?view=today".takeIf{defaultNeeded},version,
        {model.timetableObject(it)},retainedScope=actor)
    val offerings=scheduleRead("/academics/offerings".takeIf{defaultNeeded},version,
        {model.records(it)},retainedScope=actor)
    val currentDay=(schoolDay as? AsyncState.Ready)?.content?.string("date")
    val catalog=(offerings as? AsyncState.Ready)?.content
    val suggestedPeriod=if(defaultNeeded&&catalog!=null)currentTeacherReportPeriod(currentDay,catalog)else null
    LaunchedEffect(suggestedPeriod,defaultNeeded){
        if(defaultNeeded&&!editedPeriod&&suggestedPeriod!=null){draft=suggestedPeriod;dates=suggestedPeriod}
    }
    if(defaultNeeded)AsyncSurface(schoolDay,SkeletonShape.Detail){
        AsyncSurface(offerings,SkeletonShape.Detail){
            if(suggestedPeriod==null)Text(if(language=="ar")"لا تتوفر فترة دراسية حالية مؤكدة؛ اختر التاريخين لعرض التقرير." else
                "Kein bestätigter aktueller Schulzeitraum. Wählen Sie beide Daten für den Bericht.",Modifier.semantics{liveRegion=LiveRegionMode.Polite})
        }
    }
    PolishDateField(R.string.history_from,draft.from,adaptiveDialog=true){editedPeriod=true;draft=draft.copy(from=it)}
    PolishDateField(R.string.history_to,draft.to,adaptiveDialog=true,
        errorMessage=if(timetableDate(draft.from)&&timetableDate(draft.to)&&!draft.valid)stringResource(R.string.history_invalid_range)else null){editedPeriod=true;draft=draft.copy(to=it)}
    TextButton(enabled=draft.valid,onClick={if(draft.valid){editedPeriod=true;if(dates!=null&&dates!=draft)pupil=null;dates=draft;refresh()}}){Text(stringResource(R.string.report_show_period))}
    val period=dates?:return
    key(period){ReportPupilSearch(model,language,period,pupil,version){pupil=it}}
    val selected=pupil
    if(selected!=null&&examUuid.matches(selected))key(selected,period){FilteredReport(model,language,selected,period,version,open,refresh)}
}

@Composable
private fun GuardianYearReport(model:IdentityViewModel,language:String,child:String,version:Int,initialYear:String?,childCurrent:Boolean,
    open:(ReportTarget)->Unit,refresh:()->Unit,rememberReport:(String,String)->Unit){
    val actor=model.session?.actor
    var selectedYear by remember(child,initialYear){mutableStateOf(initialYear)}
    var lease by remember(child,actor){mutableStateOf<Int?>(null)}
    LaunchedEffect(childCurrent,version){if(childCurrent)lease=version}
    val confirmed=lease
    val years=scheduleRead(if(confirmed!=null)"/academics/reports/students/${Uri.encode(child)}/years" else null,confirmed?:version,
        {VersionedAcademicScope(model.records(it),confirmed?:version)},retainConfirmed=true,retainedScope=actor)
    val yearCurrent=childCurrent&&(years as? AsyncState.Ready)?.content?.revision==version
    AsyncSurface(years,SkeletonShape.Detail){snapshot->
        val options=snapshot.rows
        val selection=nativeReportYear(options,selectedYear)
        if(options.isEmpty()&&yearCurrent)AsyncSurface<Nothing>(AsyncState.Empty()){}
        if(options.isNotEmpty()){
            val number=java.text.NumberFormat.getIntegerInstance(Locale.forLanguageTag(language)).apply{isGroupingUsed=false}
            fun title(year:JSONObject)=number.format(year.getString("startsOn").take(4).toInt())+"/"+number.format(year.getString("endsExclusive").take(4).toInt())
            val id=selection?.string("id")
            LaunchedEffect(yearCurrent,id){if(yearCurrent&&selectedYear==null&&id!=null)selectedYear=id}
            Text(if(language=="de")"Schuljahr" else "السنة الدراسية",Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
            if(yearCurrent)PolishScopeSelector(options.map{ScopeOption(it.getString("id"),title(it))},id){chosen->
                if(yearCurrent&&options.any{it.getString("id")==chosen})selectedYear=chosen
            }
            else Text(stringResource(R.string.read_only))
            if(selection==null&&yearCurrent&&selectedYear!=null)AsyncSurface<Nothing>(AsyncState.Forbidden()){}
            if(selection!=null&&id!=null)key(id){
                val period=nativeReportYearPeriod(selection)
                val report=reportSnapshot(model,child,period,null,id,version,yearCurrent)
                val nativeReportSourceCurrent=yearCurrent&&(report as? AsyncState.Ready)?.content?.revision==version
                Text(title(selection),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
                TextButton(onClick=refresh){Text(stringResource(R.string.report_refresh))}
                AsyncSurface(report,SkeletonShape.Detail){claim->
                    if(!nativeReportSourceCurrent)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
                    ReportBody(claim.report,language,child,nativeReportSourceCurrent){target->
                        if(nativeReportSourceCurrent){rememberReport(child,id);open(target)}
                    }
                }
            }
        }
    }
}

@Composable
private fun LinkedReportChild(model:IdentityViewModel,selected:String?,version:Int,choose:(String)->Unit):NativeReportChild?{
    val actor=model.session?.actor
    val remembered=LocalGuardianSelection.current
    val links=scheduleRead("/me/children?limit=100",version,{readAcademicChildCatalog(model,version)},retainConfirmed=true,retainedScope=actor)
    val current=(links as? AsyncState.Ready)?.content?.revision==version
    val items=(links as? AsyncState.WithContent)?.content?.rows.orEmpty()
    val id=nativeReportChild(items,selected,remembered.id)?.string("id")
    LaunchedEffect(current,id,remembered.id){if(current&&id!=null&&remembered.id!=id)remembered.remember(id)}
    AsyncSurface(links,SkeletonShape.Roster){snapshot->
        if(snapshot.rows.isNotEmpty())GuardianChildPicker(snapshot.rows.map{row->ScopeOption(row.getString("id"),row.getString("displayName"),
            row.optJSONObject("currentClass")?.optString("code"))},id,stringResource(R.string.evaluation_pupil),enabled=current){next->
            if(current&&next!=id&&items.any{it.getString("id")==next})choose(next)
        }
        if(current&&id==null){
            if(selected!=null)AsyncSurface<Nothing>(AsyncState.Forbidden()){}
            else AsyncSurface<Nothing>(AsyncState.Empty()){}
        }
    }
    return id?.let{NativeReportChild(it,current)}
}

@Composable
private fun ReportPupilSearch(model:IdentityViewModel,language:String,period:DateSpan,pupil:String?,version:Int,choose:(String?)->Unit){
    val actor=model.session?.actor
    var room by remember(actor){mutableStateOf<String?>(null)}
    var text by remember(actor){mutableStateOf("")}
    var activeQuery by remember(actor){mutableStateOf("")}
    val offerings=scheduleRead("/academics/offerings",version,{VersionedAcademicScope(model.records(it),version)},retainConfirmed=true,retainedScope=actor)
    val courses=(offerings as? AsyncState.WithContent)?.content?.rows.orEmpty()
    val scopeCurrent=(offerings as? AsyncState.Ready)?.content?.revision==version
    val missing=room!=null&&courses.none{it.getString("classId")==room}
    AsyncSurface(offerings,SkeletonShape.Roster){snapshot->
        FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
            FilterChip(room==null,enabled=scopeCurrent,onClick={room=null;choose(null)},label={Text(stringResource(R.string.report_all_classes))})
            snapshot.rows.distinctBy{it.getString("classId")}.forEach{item->
                val id=item.getString("classId")
                FilterChip(room==id,enabled=scopeCurrent,onClick={room=id;choose(null)},label={Text(offeringLabel(item,language))})
            }
        }
    }
    if(scopeCurrent&&missing)AsyncSurface<Nothing>(AsyncState.Forbidden()){}
    Field(R.string.report_search,text){text=it.take(120)}
    TextButton(enabled=scopeCurrent&&!missing,onClick={activeQuery=text.trim();choose(null)}){Text(stringResource(R.string.report_find))}
    val filter=room?.let{"&classId=${Uri.encode(it)}"}.orEmpty()+activeQuery.takeIf(String::isNotEmpty)?.let{"&query=${Uri.encode(it)}"}.orEmpty()
    val desired="/academics/reports/students?${period.query}&limit=30$filter"
    var lease by remember(actor,desired){mutableStateOf<Int?>(null)}
    LaunchedEffect(scopeCurrent,missing,version){if(scopeCurrent&&!missing)lease=version}
    val begun=lease
    val history=teachingPager(model,desired,room.orEmpty(),begun?:version,begun!=null&&scopeCurrent&&!missing,validate={it})
    val reportPupilCurrent=scopeCurrent&&!missing&&begun==version&&history.current&&!history.moreError&&!history.morePending
    if(begun!=null&&!missing)AsyncSurface(history.state,SkeletonShape.Roster){page->
        if(!reportPupilCurrent&&page.data.isNotEmpty())Text(stringResource(R.string.read_only))
        if(reportPupilCurrent&&page.data.isEmpty())AsyncSurface<Nothing>(AsyncState.Empty()){}
        for(item in page.data)key(item.getString("id")){
            val id=item.getString("id")
            PolishGroup{PolishRow(title=isolate(item.getString("displayName")),subtitle=isolate(item.studentReference()),
                selected=pupil==id,enabled=reportPupilCurrent,onClick={if(reportPupilCurrent)choose(id)})}
        }
        if(page.nextCursor!=null)Submit(scopeCurrent&&begun==version&&history.current&&!history.morePending,R.string.staff_more,success=null){history.more()}
        if(history.moreError)Text(stringResource(R.string.generic_error),color=MaterialTheme.colorScheme.error)
    }
}

@Composable
private fun FilteredReport(model:IdentityViewModel,language:String,pupil:String,period:DateSpan,version:Int,open:(ReportTarget)->Unit,refresh:()->Unit){
    var subject by remember{mutableStateOf<String?>(null)}
    val state=reportSnapshot(model,pupil,period,subject,null,version,true)
    val nativeReportSourceCurrent=(state as? AsyncState.Ready)?.content?.revision==version
    TextButton(onClick=refresh){Text(stringResource(R.string.report_refresh))}
    if(subject!=null&&state !is AsyncState.Ready)TextButton(onClick={subject=null}){Text(stringResource(R.string.report_all_subjects))}
    AsyncSurface(state,SkeletonShape.Detail){claim->
        val value=claim.report
        val child=value.getJSONObject("student")
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(12.dp),verticalAlignment=Alignment.CenterVertically){
            SchoolAvatar(child.getString("displayName"),48.dp)
            Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(4.dp)){
                Text(isolate(child.getString("displayName")),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
                Text(isolate(child.studentReference())+" · "+isolate(reportDate(period.from,language)+" – "+reportDate(period.to,language)),style=MaterialTheme.typography.bodySmall)
                val contexts=value.getJSONArray("enrollments").reportObjects().distinctBy{it.getString("classId")}
                if(contexts.isNotEmpty())Text((if(language=="ar")"الفصول في التقرير: " else "Klassen im Bericht: ")+contexts.joinToString(" · "){
                    isolate(it.getString("classCode")+" · "+it.getString(if(language=="ar")"classNameAr" else "classNameDe"))
                },style=MaterialTheme.typography.bodySmall)
            }
        }
        if(!nativeReportSourceCurrent)Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
        val options=value.getJSONArray("subjects").reportObjects()
        if(options.isNotEmpty())FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
            FilterChip(subject==null,enabled=nativeReportSourceCurrent,onClick={subject=null},label={Text(stringResource(R.string.report_all_subjects))})
            options.forEach{item->
                val id=item.getString("id")
                FilterChip(subject==id,enabled=nativeReportSourceCurrent,onClick={subject=id},label={Text(isolate(item.getString(if(language=="ar")"nameAr" else "nameDe")))})
            }
        }
        ReportBody(value,language,null,nativeReportSourceCurrent,open)
    }
}
internal fun JSONArray.reportObjects()=List(length(),::getJSONObject)

internal fun reportDate(value:String,language:String):String=runCatching{LocalDate.parse(value).format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(Locale.forLanguageTag(language)))}.getOrDefault(value)
