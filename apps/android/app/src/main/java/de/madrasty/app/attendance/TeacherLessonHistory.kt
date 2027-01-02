package de.madrasty.app.attendance
import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import androidx.compose.ui.semantics.*
import de.madrasty.app.R
import de.madrasty.app.academics.reportDate
import de.madrasty.app.api.decodeData
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.loadAccountSurface
import de.madrasty.app.ui.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject

private data class LessonHistoryPage(val active:Boolean,val cutover:String?,val legacyAvailable:Boolean,val rows:List<JSONObject>,val cursor:String?)
private fun rowKey(row:JSONObject)=row.getString("schoolDate")+"/"+row.getString("slotId")
private val historyOrder=compareByDescending<JSONObject>{it.getString("schoolDate")}.thenByDescending{it.getInt("start")}.thenByDescending{it.getString("slotId")}
private suspend fun readLessonHistory(model:IdentityViewModel,cursor:String?):LessonHistoryPage{
    val page=decodeData(model.schoolRequest("/attendance/lesson-history?limit=25"+cursor?.let{"&cursor="+Uri.encode(it)}.orEmpty())){it as JSONObject}
    val value=page.data
    val rows=lessonRows(value,"lessons")
    rows.forEach{row->validateLessonAttendance(row);check(row.getString("state")=="approved"&&!row.isNull("sheetId")&&!row.isNull("counts"))}
    check(rows.map(::rowKey).distinct().size==rows.size&&rows.sortedWith(historyOrder)==rows)
    check(page.nextCursor==null||page.nextCursor!=cursor&&rows.isNotEmpty())
    return LessonHistoryPage(value.getBoolean("active"),value.lessonString("cutoverDate"),value.getBoolean("legacyAvailable"),rows,page.nextCursor)
}
@Composable
internal fun TeacherLessonHistory(model:IdentityViewModel,openLesson:(String,String)->Unit,openLegacy:()->Unit){
    val actor=model.session?.actor?:return
    if(actor.persona!=Persona.Teacher){AsyncSurface<Nothing>(AsyncState.Forbidden()){};return}
    val de=lessonLanguage()
    val language=if(de)"de" else "ar"
    val revision=lessonResumeRevision(actor)+model.attendanceNetworkRevision
    var state by remember(actor,revision){mutableStateOf<AsyncState<LessonHistoryPage>>(AsyncState.InitialLoading())}
    var retry by remember(actor){mutableIntStateOf(0)}
    var moreBusy by remember(actor,revision){mutableStateOf(false)}
    var moreError by remember(actor,revision){mutableStateOf(false)}
    val scope=rememberCoroutineScope()
    LaunchedEffect(actor,revision,retry){
        state=AsyncState.InitialLoading()
        state=loadAccountSurface({retry++}){readLessonHistory(model,null)}
    }
    val current by rememberUpdatedState(state is AsyncState.Ready&&!moreBusy&&model.session?.actor==actor)
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
        Text(lessonText(de,"Bestätigte Anwesenheit","الحضور المعتمد"),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
        AsyncSurface(state,SkeletonShape.Records){page->
            if(page.rows.isEmpty())Text(lessonText(de,"Keine bestätigten Unterrichtsstunden.","لا توجد حصص حضور معتمدة."),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
            if(page.rows.isNotEmpty())PolishGroup{
                page.rows.forEachIndexed{index,row->key(rowKey(row)){
                    if(index>0)HorizontalDivider(Modifier.padding(horizontal=16.dp))
                    val counts=row.getJSONObject("counts")
                    val summary=listOf("present","late","absent_unexcused","absent_excused").joinToString(" · "){mark->lessonMark(mark,de)+": "+counts.getInt(mark)}
                    PolishRow(title=isolate(reportDate(row.getString("schoolDate"),language))+" · "+isolate(lessonLabel(row,de)),
                        subtitle=isolate(row.getString("classCode"))+" · "+isolate(lessonDetails(row))+"\n"+summary,enabled=current,
                        modifier=Modifier.testTag("teacher-attendance-history-"+rowKey(row)),
                        onClick={if(current)openLesson(row.getString("slotId"),row.getString("schoolDate"))})
                }}
            }
            if(page.cursor!=null)SchoolButton(lessonText(de,"Weitere Stunden","حصص أخرى"),enabled=current,onClick={
                if(!current)return@SchoolButton
                moreBusy=true;moreError=false
                scope.launch{
                    try{
                        val next=readLessonHistory(model,page.cursor)
                        check(next.active==page.active&&next.cutover==page.cutover&&next.legacyAvailable==page.legacyAvailable)
                        val combined=page.rows+next.rows
                        check(combined.map(::rowKey).distinct().size==combined.size&&combined.sortedWith(historyOrder)==combined)
                        if(model.session?.actor==actor)state=AsyncState.Ready(page.copy(rows=combined,cursor=next.cursor))
                    }catch(cancelled:CancellationException){throw cancelled}
                    catch(problem:de.madrasty.app.identity.HttpFailure){if(problem.status in setOf(401,403,404))retry++ else moreError=true}
                    catch(_:Exception){moreError=true}
                    finally{moreBusy=false}
                }
            })
            if(moreError)Text(lessonText(de,"Weitere Einträge konnten nicht geladen werden.","تعذر تحميل المزيد من السجلات."),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
            if(page.legacyAvailable)PolishGroup{
                PolishRow(title=lessonText(de,"Frühere Tagesaufzeichnungen","سجلات الأيام السابقة"),subtitle=lessonText(de,"Anwesenheit pro Tag","الحضور حسب اليوم"),enabled=current,onClick={if(current)openLegacy()})
            }
        }
    }
}
