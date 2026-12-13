package de.madrasty.app.academics

import de.madrasty.app.ui.SkeletonShape
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.FilterChip
import androidx.compose.material3.AlertDialog
import androidx.compose.foundation.layout.fillMaxWidth
import de.madrasty.app.ui.GuardianChildPicker
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishRow
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale
import androidx.compose.material3.Button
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

@Composable
fun AcademicReportScreen(model:IdentityViewModel,persona:Persona,initial:String?,open:(ReportTarget)->Unit,close:()->Unit,initialYear:String?=null,rememberReport:(String,String)->Unit={_,_->}){
    val language=if(LocalConfiguration.current.locales[0].language=="de")"de" else "ar"
    var version by remember{mutableStateOf(0)}
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    DisposableEffect(lifecycle){
        val observer=LifecycleEventObserver{_,event->if(event==Lifecycle.Event.ON_RESUME)version++}
        lifecycle.addObserver(observer)
        onDispose{lifecycle.removeObserver(observer)}
    }
    BackHandler(onBack=close)
    Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement=Arrangement.spacedBy(8.dp)){
        TextButton(onClick=close){Text(stringResource(R.string.back))}
        Text(stringResource(R.string.report_title),style=MaterialTheme.typography.headlineMedium)
        ReportFilters(model,persona,language,initial,version,open,{version++},initialYear,rememberReport)
    }
}

@Composable
private fun ReportFilters(model:IdentityViewModel,persona:Persona,language:String,initial:String?,version:Int,open:(ReportTarget)->Unit,refresh:()->Unit,initialYear:String?,rememberReport:(String,String)->Unit){
    var draft by remember{mutableStateOf(DateSpan())}
    var dates by remember{mutableStateOf<DateSpan?>(null)}
    var pupil by remember(initial){mutableStateOf(initial)}
    val guardian=persona==Persona.Guardian
    // Hide a report and its identity while a new authorization result is pending.
    // Keep only the committed year choice in memory so a normal refresh does not
    // silently change the year when the same scope is confirmed again.
    var selectedYear by remember(pupil){mutableStateOf(initialYear.takeIf{initial==pupil})}
    val current=if(guardian)LinkedReportChild(model,pupil,version){pupil=it} else pupil
    if(guardian){
        current?.let{child->key(child){GuardianYearReport(model,language,child,version,selectedYear,{selectedYear=it},open,refresh,rememberReport)}}
        return
    }else{
        Field(R.string.history_from,draft.from){draft=draft.copy(from=it.take(10))}
        Field(R.string.history_to,draft.to){draft=draft.copy(to=it.take(10))}
        TextButton(enabled=draft.valid,onClick={dates=draft;refresh()}){Text(stringResource(R.string.report_show_period))}
    }
    val period=dates?:return
    if(!guardian)ReportPupilSearch(model,language,period,pupil,version){pupil=it}
    if(current!=null)key(current,period){FilteredReport(model,language,current,period,guardian,version,open,refresh)}
}

@Composable
private fun GuardianYearReport(model:IdentityViewModel,language:String,child:String,version:Int,selectedYear:String?,selectYear:(String)->Unit,open:(ReportTarget)->Unit,refresh:()->Unit,rememberReport:(String,String)->Unit){
    val years=academicRead("/academics/reports/students/$child/years",version){model.records(it)}
    AsyncSurface(years){options->
        if(options.isEmpty()){
            Text(if(language=="de")"Für dieses Kind ist kein Schuljahr eingetragen." else "لا توجد سنة دراسية مسجلة لهذا الطالب.")
        }else{
            val chosen=selectedYear?:options.firstOrNull{it.optBoolean("current")}?.getString("id")?:options.first().getString("id")
            val selection=options.firstOrNull{it.getString("id")==chosen}
            var expanded by remember{mutableStateOf(false)}
            fun title(y:JSONObject)=y.getString("startsOn").take(4)+"/"+y.getString("endsExclusive").take(4)
            PolishGroup{PolishRow(title=if(language=="de")"Schuljahr" else "السنة الدراسية",subtitle=selection?.let(::title)?:stringResource(R.string.choose),onClick={expanded=true})}
            if(expanded)de.madrasty.app.ui.PolishScopeSheet(options.map{ScopeOption(it.getString("id"),title(it),null)},chosen,{expanded=false},selectYear)
            if(selection!=null){
                Text((if(language=="de")"Schuljahr " else "السنة الدراسية ")+title(selection),style=MaterialTheme.typography.titleLarge)
                TextButton(onClick=refresh){Text(stringResource(R.string.report_refresh))}
                val report=academicRead("/academics/reports/students/$child?yearId=$chosen",version){model.timetableObject(it)}
                AsyncSurface(report,SkeletonShape.Detail){value->ReportBody(value,language,child){target->rememberReport(child,chosen);open(target)}}
            }
        }
    }
}

@Composable
private fun LinkedReportChild(model:IdentityViewModel,selected:String?,version:Int,choose:(String)->Unit):String?{
    val links=key(model.session?.actor,version){
        academicRead("/me/children?limit=100",version){model.records(it)}
    }
    val active=(links as? AsyncState.Ready)?.content.orEmpty()
    val id=selected?:active.firstOrNull()?.getString("id")
    AsyncSurface(links){items->
        if (items.isNotEmpty()) {
            GuardianChildPicker(items.map { item -> ScopeOption(
                item.getString("id"), item.getString("displayName"), item.optJSONObject("currentClass")?.optString("code"),
            ) }, id, stringResource(R.string.evaluation_pupil), choose)
        }
        if(items.isEmpty())Text(stringResource(R.string.empty))
        if(selected!=null&&items.none{it.getString("id")==selected})AsyncSurface<Unit>(AsyncState.Forbidden()){}
    }
    return id?.takeIf{value->active.any{it.getString("id")==value}}
}
@Composable
private fun ReportPupilSearch(model:IdentityViewModel,language:String,period:DateSpan,pupil:String?,version:Int,choose:(String?)->Unit){
    var room by remember{mutableStateOf<String?>(null)}
    var text by remember{mutableStateOf("")}
    var activeQuery by remember{mutableStateOf("")}
    val offerings=academicRead("/academics/offerings",version){model.records(it)}
    AsyncSurface(offerings){options->
        FilterChip(room==null,onClick={room=null;choose(null)},label={Text(stringResource(R.string.report_all_classes))})
        options.distinctBy{it.getString("classId")}.forEach{item->
            val id=item.getString("classId")
            FilterChip(room==id,onClick={room=id;choose(null)},label={Text(offeringLabel(item,language))})
        }
    }
    Field(R.string.report_search,text){text=it.take(120)}
    TextButton(onClick={activeQuery=text.trim();choose(null)}){Text(stringResource(R.string.report_find))}
    val filter=room?.let{"&classId=$it"}.orEmpty()+"&query=${Uri.encode(activeQuery)}"
    academicPages(model,"/academics/reports/students?${period.query}&limit=30$filter",version){pupils->
        pupils.forEach{item->
            val id=item.getString("id")
            FilterChip(pupil==id,onClick={choose(id)},label={Text(isolate(item.getString("displayName"))+" · "+isolate(item.getString("studentNumber")))})
        }
    }
}
@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
@Composable
private fun FilteredReport(model:IdentityViewModel,language:String,pupil:String,period:DateSpan,guardian:Boolean,version:Int,open:(ReportTarget)->Unit,refresh:()->Unit){
    var subject by remember{mutableStateOf<String?>(null)}
    val filter=subject?.let{"&subjectId=$it"}.orEmpty()
    val state=academicRead("/academics/reports/students/$pupil?${period.query}$filter",version){model.timetableObject(it)}
    TextButton(onClick=refresh){Text(stringResource(R.string.report_refresh))}
    if(subject!=null&&state !is AsyncState.Ready)TextButton(onClick={subject=null}){Text(stringResource(R.string.report_all_subjects))}
    AsyncSurface(state){value->
        val child=value.getJSONObject("student")
        if(!guardian){
            Text(isolate(child.getString("displayName")),style=MaterialTheme.typography.titleLarge)
            Text(isolate(child.getString("studentNumber"))+" · "+isolate(value.getString("from")+" – "+value.getString("to")))
        }else Text(isolate(reportDate(value.getString("from"),language)+" – "+reportDate(value.getString("to"),language)),style=MaterialTheme.typography.bodySmall)
        val options=value.getJSONArray("subjects").reportObjects()
        if(guardian&&options.isNotEmpty()){
            var subjectsOpen by remember{mutableStateOf(false)}
            val all=stringResource(R.string.report_all_subjects)
            val chosen=options.firstOrNull{it.getString("id")==subject}
            PolishGroup{PolishRow(title=if(language=="de")"Fach" else "المادة",
                subtitle=chosen?.getString(if(language=="ar")"nameAr" else "nameDe")?:all,onClick={subjectsOpen=true})}
            if(subjectsOpen)de.madrasty.app.ui.PolishScopeSheet(
                listOf(ScopeOption("",all,null))+options.map{ScopeOption(it.getString("id"),it.getString(if(language=="ar")"nameAr" else "nameDe"),null)},
                subject.orEmpty(),{subjectsOpen=false},{subject=it.takeIf(String::isNotEmpty)})
        }else{
            if(options.isNotEmpty())FilterChip(subject==null,onClick={subject=null},label={Text(stringResource(R.string.report_all_subjects))})
            options.forEach{item->
                val id=item.getString("id")
                FilterChip(subject==id,onClick={subject=id},label={Text(isolate(item.getString(if(language=="ar")"nameAr" else "nameDe")))})
            }
        }
        ReportBody(value,language,if(guardian)pupil else null,open)
    }
}
internal fun JSONArray.reportObjects()=List(length(),::getJSONObject)

internal fun reportDate(value:String,language:String):String=runCatching{LocalDate.parse(value).format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(Locale.forLanguageTag(language)))}.getOrDefault(value)
