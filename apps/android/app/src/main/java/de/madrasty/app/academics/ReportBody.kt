package de.madrasty.app.academics

import androidx.compose.material3.HorizontalDivider
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishRow
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.res.stringResource
import de.madrasty.app.R
import de.madrasty.app.ui.isolate
import java.text.NumberFormat
import java.util.Locale
import org.json.JSONObject

private val kindLabels=mapOf(
    "attendance" to R.string.report_attendance,"teaching" to R.string.report_teaching,"activity" to R.string.academic_activities,
    "homework" to R.string.homework_title,"evaluation" to R.string.evaluation_title,"exam" to R.string.exam_title,
)
private val statusLabels=mapOf(
    "present" to R.string.attendance_present,"late" to R.string.attendance_late,"absent_unexcused" to R.string.attendance_absent_unexcused,
    "absent_excused" to R.string.attendance_absent_excused,"cancelled" to R.string.history_cancelled,"oral" to R.string.exam_oral,
    "written" to R.string.exam_written,
)
private val inclusionLabels=mapOf(
    "approved_day" to R.string.report_approved_day,"cancelled_day" to R.string.report_cancelled_day,"unmarked_day" to R.string.report_unmarked_day,
    "delivered_lesson" to R.string.report_delivered,"missing_score" to R.string.report_missing,"recorded_score" to R.string.report_recorded,
    "published_evaluation" to R.string.evaluation_published,"published_result" to R.string.exam_result,
)
private val scaleLabels=mapOf("participation" to R.string.evaluation_participation,
    "understanding" to R.string.evaluation_understanding,"preparation" to R.string.evaluation_preparation)

@Composable
internal fun ReportBody(value:JSONObject,language:String,child:String?,sourceCurrent:Boolean,open:(ReportTarget)->Unit){
    val number=NumberFormat.getNumberInstance(Locale.forLanguageTag(language)).apply{maximumFractionDigits=4}
    if(child!=null){GuardianReportBody(value,language,child,sourceCurrent,open,number);return}
    val enrollments=value.getJSONArray("enrollments").reportObjects()
    if(enrollments.isNotEmpty())Text(stringResource(R.string.report_enrollments),style=MaterialTheme.typography.titleMedium)
    for(enrollment in enrollments){
        val label=enrollment.getString(if(language=="ar")"classNameAr" else "classNameDe")
        val dates=enrollment.getString("enrolledFrom")+" – "+enrollment.getString("enrolledUntil")
        Text(isolate(enrollment.getString("classCode"))+" · "+isolate(label)+" · "+isolate(dates))
    }
    ReportAttendance(value.getJSONObject("attendance"),number)
    val subjects=value.getJSONArray("subjects").reportObjects().associateBy{it.getString("id")}
    for(group in value.getJSONArray("groups").reportObjects()){
        val name=subjects[group.getString("subjectId")]?.getString(if(language=="ar")"nameAr" else "nameDe")?:continue
        SubjectSummary(name,group,number)
    }
    Text(stringResource(R.string.report_sources),style=MaterialTheme.typography.titleLarge)
    val sources=value.getJSONArray("sources").reportObjects()
    if(sources.isEmpty()&&sourceCurrent)Text(stringResource(R.string.report_no_period_records))
    val courses=enrollments.associateBy{it.getString("enrollmentId")}
    for(source in sources){
        val course=courses[source.getString("enrollmentId")]
        val subject=source.string("subjectId")?.let{subjects[it]}
        ReportSourceRow(source,course,subject,language,number,child,sourceCurrent,open)
    }
}
@Composable
private fun ReportAttendance(attendance:JSONObject,number:NumberFormat){
    HorizontalDivider()
    Text(stringResource(R.string.report_attendance),style=MaterialTheme.typography.titleLarge)
    ReportValue(stringResource(R.string.report_approved_days),number.format(attendance.getInt("days")))
    for((status,label) in statusLabels){
        if(attendance.has(status))ReportValue(stringResource(label),number.format(attendance.getInt(status)))
    }
}
@Composable
private fun SubjectSummary(label:String,value:JSONObject,number:NumberFormat){
    HorizontalDivider()
    Text(isolate(label),style=MaterialTheme.typography.titleLarge)
    Text(stringResource(R.string.report_teaching)+" · "+isolate(number.format(value.getInt("teachingCount"))))
    val homework=value.getJSONObject("homework")
    Text(stringResource(R.string.report_assigned)+" · "+isolate(number.format(homework.getInt("assigned"))))
    Text(stringResource(R.string.report_graded)+" · "+isolate(number.format(homework.getInt("scored"))))
    val mean=if(homework.isNull("mean"))stringResource(R.string.report_no_marks) else isolate(number.format(homework.getDouble("mean")))
    Text(stringResource(R.string.report_homework_mean)+" · "+mean)
    SummaryPoints(R.string.academic_activities,value.getJSONObject("activities"),number)
    SummaryPoints(R.string.exam_title,value.getJSONObject("exams"),number)
    Text(stringResource(R.string.evaluation_title),style=MaterialTheme.typography.titleMedium)
    val evaluations=value.getJSONObject("evaluations")
    for((scale,description) in scaleLabels){
        val dimension=evaluations.getJSONObject(scale)
        val content=if(dimension.isNull("average"))stringResource(R.string.report_no_marks) else {
            isolate(number.format(dimension.getDouble("average"))+" / "+number.format(5)+" · "+number.format(dimension.getInt("count")))
        }
        Text(stringResource(description)+" · "+content)
    }
}
@Composable
private fun SummaryPoints(label:Int,total:JSONObject,number:NumberFormat){
    val count=total.getInt("count")
    val text=if(count==0)stringResource(R.string.report_no_marks)else
        isolate(number.format(total.getDouble("earned"))+" / "+number.format(total.getDouble("possible"))+" · "+number.format(count))
    Text(stringResource(label)+" · "+text)
}
@Composable
private fun ReportSourceRow(source:JSONObject,course:JSONObject?,subject:JSONObject?,language:String,number:NumberFormat,
    child:String?,sourceCurrent:Boolean,open:(ReportTarget)->Unit,
){
    HorizontalDivider()
    val kind=source.getString("kind")
    val titleKey=if(language=="ar")"titleAr" else "titleDe"
    val fallback=if(language=="ar")"titleDe" else "titleAr"
    val title=source.string(titleKey)?.takeIf(String::isNotBlank)?:source.string(fallback)
    Text(listOfNotNull(stringResource(kindLabels.getValue(kind)),title?.let(::isolate)).joinToString(" · "),
        style=MaterialTheme.typography.titleMedium)
    val date=source.getString("date")
    val label=source.string("periodFrom")?.let{reportDate(it,language)+" – "+reportDate(date,language)}?:reportDate(date,language)
    val name=subject?.getString(if(language=="ar")"nameAr" else "nameDe")
    Text(listOfNotNull(label,course?.getString("classCode"),name).joinToString(" · ",transform=::isolate))
    source.string("status")?.let{statusLabels[it]}?.let{Text(stringResource(it))}
    Text(stringResource(inclusionLabels.getValue(source.getString("inclusionReason"))))
    if(!source.isNull("numerator")&&!source.isNull("maximum")){
        Text(isolate(number.format(source.getDouble("numerator"))+" / "+number.format(source.getDouble("maximum"))))
    }
    for((scale,scaleLabel) in scaleLabels)if(!source.isNull(scale)){
        Text(stringResource(scaleLabel)+" · "+isolate(number.format(source.getInt(scale))+" / "+number.format(5)))
    }
    Text(stringResource(R.string.report_revision)+" · "+isolate(number.format(source.getInt("revision"))))
    source.string("resourceId")?.let{id->
        TextButton(enabled=sourceCurrent,onClick={if(sourceCurrent)open(ReportTarget(kind,id,child))}){Text(stringResource(R.string.report_open))}
    }
}

@Composable
private fun GuardianReportBody(value:JSONObject,language:String,child:String,sourceCurrent:Boolean,open:(ReportTarget)->Unit,number:NumberFormat){
    val a=value.getJSONObject("attendance")
    val ar=language=="ar"
    val days=a.getInt("days")
    fun n(v:Int)=number.format(v)
    Text(stringResource(R.string.report_attendance),style=MaterialTheme.typography.titleLarge)
    Text(if(days==0){if(ar)"لا توجد أيام بحضور معتمد خلال هذه السنة." else "Für dieses Schuljahr sind keine bestätigten Anwesenheitstage erfasst."}
         else if(ar)"تم تسجيل ${n(days)} يومًا معتمدًا: حضور ${n(a.getInt("present"))}، تأخر ${n(a.getInt("late"))}، غياب بعذر ${n(a.getInt("absent_excused"))}، وغياب دون عذر ${n(a.getInt("absent_unexcused"))}."
         else "Es sind ${n(days)} bestätigte Tage erfasst: anwesend ${n(a.getInt("present"))}, verspätet ${n(a.getInt("late"))}, entschuldigt abwesend ${n(a.getInt("absent_excused"))} und unentschuldigt abwesend ${n(a.getInt("absent_unexcused"))}.")
    Text(if(ar)"الأيام الملغاة خارج الإجمالي: ${n(a.getInt("cancelled"))}." else "Ausgefallene Tage außerhalb der Summe: ${n(a.getInt("cancelled"))}.")
    val subjects=value.getJSONArray("subjects").reportObjects().associateBy{it.getString("id")}
    Text(if(ar)"المواد" else "Fächer",style=MaterialTheme.typography.titleLarge)
    val noMarks=if(ar)"لا توجد درجات مسجلة" else "Keine erfassten Wertungen"
    val groups=value.getJSONArray("groups").reportObjects()
    if(groups.isEmpty())Text(stringResource(R.string.empty))
    for(group in groups){
        val title=subjects[group.getString("subjectId")]?.getString(if(ar)"nameAr" else "nameDe")?:continue
        val h=group.getJSONObject("homework")
        val activity=group.getJSONObject("activities")
        val exam=group.getJSONObject("exams")
        fun points(o:JSONObject)=if(o.getInt("count")==0)noMarks else number.format(o.getDouble("earned"))+" / "+number.format(o.getDouble("possible"))+" ("+n(o.getInt("count"))+")"
        HorizontalDivider()
        Text(isolate(title),style=MaterialTheme.typography.titleMedium)
        Text(if(ar)"الدروس المسجلة: ${n(group.getInt("teachingCount"))}. الواجبات المكلف بها: ${n(h.getInt("assigned"))}؛ المسجل لها درجات: ${n(h.getInt("scored"))}." else "Dokumentierte Unterrichtsstunden: ${n(group.getInt("teachingCount"))}. Aufgegebene Hausaufgaben: ${n(h.getInt("assigned"))}; davon bewertet: ${n(h.getInt("scored"))}.")
        Text((if(ar)"متوسط الواجبات: " else "Hausaufgabendurchschnitt: ")+(if(h.isNull("mean"))noMarks else number.format(h.getDouble("mean"))+" / 20")+".")
        Text((if(ar)"الأنشطة: " else "Aktivitäten: ")+points(activity)+(if(ar)". الامتحانات: " else ". Prüfungen: ")+points(exam)+".")
        val evaluations=group.getJSONObject("evaluations")
        val labels=if(ar)listOf("المشاركة","الفهم","التحضير") else listOf("Beteiligung","Verständnis","Vorbereitung")
        Text(listOf("participation","understanding","preparation").mapIndexed{index,k->val scale=evaluations.getJSONObject(k);labels[index]+": "+(if(scale.isNull("average"))noMarks else number.format(scale.getDouble("average"))+" / 5 ("+n(scale.getInt("count"))+")")}.joinToString("; ")+".")
    }
    val enrollments=value.getJSONArray("enrollments").reportObjects()
    val sources=value.getJSONArray("sources").reportObjects()
    val courses=enrollments.associateBy{it.getString("enrollmentId")}
    var openSources by rememberSaveable{mutableStateOf(false)}
    PolishGroup{
        PolishRow(title=stringResource(R.string.report_sources),trailing={Text(if(openSources)"⌄" else "›")},onClick={openSources=!openSources})
        if(openSources){
            if(sources.isEmpty()&&sourceCurrent)Text(stringResource(R.string.report_no_year_records),Modifier.padding(16.dp))
            for(source in sources)Column(Modifier.padding(16.dp)){
                ReportSourceRow(source,courses[source.getString("enrollmentId")],source.string("subjectId")?.let{subjects[it]},language,number,child,sourceCurrent,open)
            }
        }
    }
}
@Composable
private fun ReportValue(label:String,value:String){
    Row(Modifier.fillMaxWidth().heightIn(min=56.dp).padding(horizontal=12.dp,vertical=8.dp),
        horizontalArrangement=Arrangement.spacedBy(12.dp),verticalAlignment=Alignment.CenterVertically){
        Text(label,Modifier.weight(1f),style=MaterialTheme.typography.bodyMedium)
        Text(isolate(value),Modifier.weight(1f),style=MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings="tnum"),textAlign=androidx.compose.ui.text.style.TextAlign.End)
    }
}
private fun pointSummary(total:JSONObject,number:NumberFormat)=if(total.getInt("count")==0)"—" else
    number.format(total.getDouble("earned"))+" / "+number.format(total.getDouble("possible"))+" · "+number.format(total.getInt("count"))
