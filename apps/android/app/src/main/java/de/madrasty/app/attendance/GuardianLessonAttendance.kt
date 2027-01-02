package de.madrasty.app.attendance

import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.documents.ScopedAttachmentDownload
import de.madrasty.app.documents.ScopedAttachmentPicker
import de.madrasty.app.documents.SelectedScopedDocument
import de.madrasty.app.documents.stageScopedDocument
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.scheduleRead
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.school.timetableDate
import de.madrasty.app.school.timetableObject
import de.madrasty.app.ui.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.time.LocalDate

@Composable
internal fun GuardianLessonHistoryEntry(model:IdentityViewModel,child:String,initialRow:String?,close:()->Unit,
    openExcuse:(String,String)->Unit,legacy:@Composable ()->Unit){
    val path="/children/"+Uri.encode(child)+"/attendance/lessons?"+(initialRow?.let{"rowId="+Uri.encode(it)}?:"period=current_month")+"&limit=1"
    LessonGate(model,path,{it.also{value->value.getBoolean("active")}},legacy){initial,ready->
        GuardianLessonHistory(model,child,initialRow,ready,close,openExcuse,initial.getBoolean("legacyAvailable"),initial.lessonString("cutoverDate"))
    }
}
@Composable
private fun GuardianLessonHistory(model:IdentityViewModel,child:String,initialRow:String?,gateReady:Boolean,close:()->Unit,openExcuse:(String,String)->Unit,
    legacyAvailable:Boolean,cutover:String?){
    val actor=model.session?.actor?:return
    val de=lessonLanguage();val scope=rememberCoroutineScope()
    var from by remember(actor,child){mutableStateOf("")};var to by remember(actor,child){mutableStateOf("")}
    var appliedRange by remember(actor,child){mutableStateOf<String?>(null)}
    var status by remember(actor,child){mutableStateOf<String?>(null)}
    var legacyMode by remember(actor,child){mutableStateOf(false)}
    var exactRow by remember(actor,child,initialRow){mutableStateOf(initialRow)}
    val legacyEnd=cutover?.let{LocalDate.parse(it).minusDays(1).toString()}
    val prefix="/children/"+Uri.encode(child)+"/attendance"
    val actualQuery=if(legacyMode&&legacyEnd!=null)prefix+"?to="+Uri.encode(legacyEnd)+"&limit=30"
        else prefix+"/lessons?"+(exactRow?.let{"rowId="+Uri.encode(it)}?:((appliedRange?: "period=current_month")+status?.let{"&status="+Uri.encode(it)}.orEmpty()))+"&limit=30"
    val revision=lessonResumeRevision(actor)+model.attendanceNetworkRevision
    val childRead=scheduleRead("/me/children/"+Uri.encode(child),revision,{url->model.timetableObject(url).also{check(it.getString("id")==child)}},retainConfirmed=true,retainedScope=actor)
    val childCurrent=childRead is AsyncState.Ready
    val childProfile=(childRead as? AsyncState.WithContent)?.content
    var state by remember(actor,child,actualQuery){mutableStateOf<AsyncState<JSONObject>>(AsyncState.InitialLoading())}
    var entries by remember(actor,child,actualQuery){mutableStateOf<List<JSONObject>>(emptyList())}
    var nextCursor by remember(actor,child,actualQuery){mutableStateOf<String?>(null)}
    var moreBusy by remember(actor,child,actualQuery){mutableStateOf(false)}
    var moreError by remember(actor,child,actualQuery){mutableStateOf(false)}
    var confirmedAt by remember(actor,child,actualQuery){mutableStateOf<String?>(null)}
    var retry by remember(actor,child,actualQuery){mutableIntStateOf(0)}
    val latestQuery by rememberUpdatedState(actualQuery)
    val latestRevision by rememberUpdatedState(revision)
    fun key(row:JSONObject)=row.getString(if(legacyMode)"id"else"rowId")
    fun decode(raw:String):Pair<JSONObject,String?>{
        val value=JSONObject(raw);val data=value.getJSONObject("data")
        if(!legacyMode)check(data.getBoolean("active"))
        val seen=mutableSetOf<String>()
        lessonRows(data,"entries").forEach{row->
            check(row.getString("studentId")==child&&seen.add(key(row)))
            if(!legacyMode&&exactRow!=null)check(row.getString("rowId")==exactRow)
            if(legacyMode)check(timetableDate(row.getString("schoolDate"))&&legacyEnd!=null&&row.getString("schoolDate")<=legacyEnd)
            else{
                validateLessonAttendance(row.getJSONObject("lesson"));check(row.getString("publication") in listOf("approved","pending_excuse","confirmed_arrival"))
                if(row.getString("publication")=="approved")check(row.getJSONObject("lesson").getString("state")=="approved")
                if(row.getString("publication")=="confirmed_arrival")check(row.lessonString("status") in listOf("present","late"))
            }
        }
        val cursor=value.optJSONObject("meta")?.lessonString("nextCursor")
        if(!legacyMode&&exactRow!=null)check(cursor==null)
        return data to cursor
    }
    LaunchedEffect(actor,child,actualQuery,revision,retry){
        val previous=(state as? AsyncState.WithContent)?.content
        state=if(previous!=null)AsyncState.Refreshing(previous,confirmedAt)else AsyncState.InitialLoading(SkeletonShape.Records)
        moreError=false
        try{
            val (value,firstCursor)=decode(model.schoolRequest(actualQuery))
            val target=entries.size
            var loaded=lessonRows(value,"entries")
            var cursor=firstCursor
            val visited=mutableSetOf<String>()
            while(cursor!=null&&loaded.size<target){
                val nextCursor=cursor
                check(visited.add(nextCursor))
                val (page,following)=decode(model.schoolRequest(actualQuery+"&cursor="+Uri.encode(nextCursor)))
                val items=lessonRows(page,"entries")
                check(items.isNotEmpty()||following==null)
                check((loaded+items).map(::key).distinct().size==loaded.size+items.size)
                loaded=loaded+items;cursor=following
            }
            if(model.session?.actor==actor&&latestQuery==actualQuery&&latestRevision==revision){state=AsyncState.Ready(value);confirmedAt=java.time.Instant.now().toString();entries=loaded;nextCursor=cursor}
        }catch(c:CancellationException){throw c}catch(e:HttpFailure){state=if(e.status in listOf(401,403,404)){entries=emptyList();nextCursor=null;AsyncState.Forbidden()}else if(previous!=null)AsyncState.Stale(previous,confirmedAt.orEmpty(),{retry++})else AsyncState.Error({retry++})}
        catch(_:Exception){state=if(previous!=null)AsyncState.Stale(previous,confirmedAt.orEmpty(),{retry++})else if(model.hasValidatedNetwork())AsyncState.Error({retry++})else AsyncState.Offline({retry++})}
    }
    val current=gateReady&&childCurrent&&state is AsyncState.Ready
    BackHandler(onBack=close)
    Column(Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
        PolishDetailHeader(R.string.history_title,close)
        AsyncSurface(childRead,SkeletonShape.Directory){Text(isolate(it.getString("displayName")),style=MaterialTheme.typography.titleLarge)}
        Text(if(legacyMode)lessonText(de,"Frühere Tagesaufzeichnungen","سجلات الأيام السابقة") else lessonText(de,"Anwesenheit je Unterrichtsstunde","الحضور لكل حصة"),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
        if(legacyAvailable&&legacyEnd!=null)TextButton(onClick={legacyMode=!legacyMode}){Text(if(legacyMode)lessonText(de,"Zu Unterrichtsstunden","إلى سجلات الحصص") else lessonText(de,"Frühere Tagesaufzeichnungen ansehen","عرض سجلات الأيام السابقة"))}
        if(!legacyMode&&exactRow!=null)TextButton(onClick={exactRow=null}){Text(lessonText(de,"Alle Unterrichtsstunden","كل الحصص"))}
        if(!legacyMode&&exactRow==null){
            TextButton(onClick={appliedRange=null;from="";to=""}){Text(lessonText(de,"Dieser Monat","هذا الشهر"))}
            PolishDateField(R.string.attendance_date,from,onChange={from=it})
            PolishDateField(R.string.attendance_date,to,onChange={to=it})
            Button(enabled=timetableDate(from)&&timetableDate(to)&&from<=to,onClick={appliedRange="from="+Uri.encode(from)+"&to="+Uri.encode(to)}){Text(lessonText(de,"Zeitraum anzeigen","عرض الفترة"))}
            FlowRow(horizontalArrangement=Arrangement.spacedBy(6.dp)){
                FilterChip(selected=status==null,onClick={status=null},label={Text(lessonText(de,"Alle","الكل"))})
                lessonMarkStates.forEach{mark->FilterChip(selected=status==mark,onClick={status=mark},label={Text(lessonMark(mark,de))})}
            }
        }
        AsyncSurface(if(childRead is AsyncState.Forbidden)AsyncState.Forbidden()else if(childProfile==null)AsyncState.InitialLoading(SkeletonShape.Records)else state,SkeletonShape.Records){value->
            if(!legacyMode&&exactRow==null)value.optJSONObject("summary")?.let{summary->
                val counts=lessonMarkStates.map{summary.getInt(it)};val total=counts.sum()
                if(total>0)Text(lessonText(de,"Anwesenheit","الحضور")+": "+(counts[0]+counts[1])+" / "+total)
                else Text(lessonText(de,"Noch keine bestätigten Einträge.","لا توجد سجلات معتمدة بعد."))
                lessonMarkStates.forEachIndexed{index,mark->Text(lessonMark(mark,de)+": "+counts[index],color=lessonStatusColor(mark))}
            }
            if(entries.isEmpty()&&nextCursor==null&&current)Text(if(exactRow!=null&&!legacyMode)lessonText(de,"Dieser Eintrag ist nicht verfügbar.","هذا السجل غير متاح.") else lessonText(de,"Keine Einträge in diesem Zeitraum.","لا توجد سجلات في هذه الفترة."))
            entries.groupBy{if(legacyMode)it.getString("schoolDate")else it.getJSONObject("lesson").getString("schoolDate")}.forEach{(date,items)->
                Text(isolate(date),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
                items.forEach{row->PolishGroup{Column(Modifier.padding(12.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                    if(legacyMode){
                        Text(isolate(row.getString("classCode")))
                        Text(if(row.getBoolean("cancelled"))lessonText(de,"Ausgefallen","ملغى")else lessonMark(row.lessonString("status"),de),color=lessonStatusColor(if(row.getBoolean("cancelled"))null else row.lessonString("status")))
                    }else{
                        val lesson=row.getJSONObject("lesson")
                        Text(isolate(lessonLabel(lesson,de)),style=MaterialTheme.typography.titleMedium)
                        Text(isolate(lessonDetails(lesson)))
                        Text(when(row.getString("publication")){
                            "pending_excuse"->lessonText(de,"Entschuldigung ausstehend","العذر قيد المراجعة")
                            "confirmed_arrival"->lessonText(de,"Ankunft bestätigt","تم تأكيد الوصول")+" · "+lessonMark(row.lessonString("status"),de)
                            else->lessonMark(row.lessonString("status"),de)
                        },color=lessonStatusColor(if(row.getString("publication")=="pending_excuse")"pending" else row.lessonString("status")))
                    }
                }}}
            }
            val cursor=nextCursor
            if(cursor!=null)TextButton(enabled=current&&!moreBusy,onClick={
                moreBusy=true;moreError=false;scope.launch{
                    try{val (next,newCursor)=decode(model.schoolRequest(actualQuery+"&cursor="+Uri.encode(cursor)));check(newCursor!=cursor)
                        if(model.session?.actor==actor&&latestQuery==actualQuery&&latestRevision==revision){val merged=(entries+lessonRows(next,"entries")).groupBy(::key);check(merged.values.all{rows->rows.all{it.toString()==rows.first().toString()}});entries=merged.values.map{it.first()};nextCursor=newCursor}
                    }catch(c:CancellationException){throw c}catch(e:HttpFailure){if(latestQuery==actualQuery){if(e.status in listOf(401,403,404)){entries=emptyList();nextCursor=null;state=AsyncState.Forbidden()}else moreError=true}}
                    catch(_:Exception){if(latestQuery==actualQuery)moreError=true}finally{if(latestQuery==actualQuery)moreBusy=false}
                }
            }){Text(lessonText(de,"Weitere anzeigen","عرض المزيد"))}
            if(moreError)Text(lessonText(de,"Weitere Einträge konnten nicht geladen werden.","تعذر تحميل المزيد من السجلات."))
        }
        if(!legacyMode)TextButton(enabled=current,onClick={openExcuse(child,"")}){Text(lessonText(de,"Abwesenheit entschuldigen","تقديم عذر"))}
    }
}
@Composable
internal fun GuardianLessonExcuseEntry(model:IdentityViewModel,child:String,initialDate:String?,close:()->Unit,legacy:@Composable ()->Unit){
    val path="/children/"+Uri.encode(child)+"/attendance/lesson-excuses"+initialDate?.takeIf(::timetableDate)?.let{"?date="+Uri.encode(it)}.orEmpty()
    LessonGate(model,path,{it.also{value->value.getBoolean("active");check(value.getJSONObject("child").getString("id")==child)}},legacy){initial,ready->
        GuardianLessonExcuse(model,child,initial,ready,close)
    }
}
@Composable
private fun GuardianLessonExcuse(model:IdentityViewModel,child:String,initial:JSONObject,gateReady:Boolean,close:()->Unit){
    val actor=model.session?.actor?:return
    val de=lessonLanguage();val scope=rememberCoroutineScope()
    val base="/children/"+Uri.encode(child)+"/attendance/lesson-excuses"
    var day by remember(actor,child){mutableStateOf(initial.getString("schoolDate"))}
    var mode by remember(actor,child,day){mutableStateOf("day")};var slot by remember(actor,child,day){mutableStateOf<String?>(null)}
    var reason by remember(actor,child,day){mutableStateOf("")};var note by remember(actor,child,day){mutableStateOf("")}
    var document by remember(actor,child,day){mutableStateOf<SelectedScopedDocument?>(null)}
    var busy by remember(actor,child){mutableStateOf(false)};var message by remember(actor,child){mutableStateOf<String?>(null)}
    var refresh by remember(actor,child){mutableIntStateOf(0)};var confirm by remember(actor,child,day){mutableStateOf(false)}
    var withdrawing by remember(actor,child,day){mutableStateOf<JSONObject?>(null)}
    val attempts=remember(actor,child){mutableMapOf<String,Pair<String,String>>()}
    val result=scheduleRead(base+"?date="+Uri.encode(day),refresh+lessonResumeRevision(actor)+model.attendanceNetworkRevision,{url->
        model.timetableObject(url).also{value->
            check(value.getJSONObject("child").getString("id")==child&&value.getString("schoolDate")==day)
            value.getBoolean("active")
            lessonRows(value,"lessons").forEach{validateLessonAttendance(it.getJSONObject("lesson"),day);it.getBoolean("eligible")}
            lessonRows(value,"receipts").forEach{receipt->check(receipt.getString("studentId")==child&&receipt.getString("schoolDate")==day)
                lessonRows(receipt,"targets").forEach{validateLessonAttendance(it.getJSONObject("lesson"),day)}}
        }
    },retainConfirmed=true,retainedScope=actor)
    val confirmed=(result as? AsyncState.Ready)?.content
    val ready=gateReady&&!busy&&confirmed?.getBoolean("active")==true
    val dates=(result as? AsyncState.WithContent)?.content?.optJSONArray("lessonDates")?.let{array->(0 until array.length()).map(array::getString)}.orEmpty()
    val eligible=confirmed?.let{lessonRows(it,"lessons").filter{row->row.getBoolean("eligible")}.map{row->row.getJSONObject("lesson")}}.orEmpty()
    val overlapping=confirmed?.let{lessonRows(it,"receipts").any{receipt->lessonRows(receipt,"targets").any{it.getString("state")=="pending"}}}==true
    val canSend=ready&&reason.isNotBlank()&&reason.length<=500&&note.length<=500&&eligible.isNotEmpty()&&
        (if(mode=="day")!overlapping else eligible.any{it.getString("slotId")==slot})
    if(busy)ActiveTask(preventBack=true)
    BackHandler{if(!busy)close()}
    fun execute(block:suspend ()->Unit){
        if(!ready||busy)return
        busy=true;message=null
        scope.launch{try{block();if(model.session?.actor==actor)refresh++}
            catch(c:CancellationException){throw c}catch(_:Exception){if(model.session?.actor==actor){message=lessonText(de,"Nicht bestätigt. Bitte erneut versuchen.","لم يتم التأكيد. حاول مرة أخرى.");refresh++}}
            finally{busy=false}}
    }
    Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
        PolishDetailHeader(R.string.excuse_title,close,backEnabled=!busy)
        AsyncSurface(result,SkeletonShape.Excuse){value->
            Text(isolate(value.getJSONObject("child").getString("displayName")),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
            PolishDateField(R.string.attendance_date,day,clearable=false,enabled=ready&&dates.isNotEmpty(),allowedDate={it.toString() in dates},onChange={if(it in dates)day=it})
            if(eligible.isEmpty()&&ready)Text(lessonText(de,"Keine entschuldbaren Unterrichtsstunden.","لا توجد حصص متاحة لتقديم عذر."))
            if(eligible.isNotEmpty()){
                FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                    FilterChip(selected=mode=="day",enabled=ready&&!overlapping,onClick={mode="day";slot=null},label={Text(lessonText(de,"Ganzer Tag","اليوم بالكامل"))})
                    FilterChip(selected=mode=="lesson",enabled=ready,onClick={mode="lesson"},label={Text(lessonText(de,"Einzelne Stunde","حصة واحدة"))})
                }
                if(overlapping)Text(lessonText(de,"Für diesen Tag besteht bereits eine Entschuldigung. Einzelne freie Stunden können zusätzlich entschuldigt werden.","يوجد عذر لهذا اليوم بالفعل. يمكن تقديم عذر للحصص الأخرى المتاحة."))
                if(mode=="lesson")eligible.forEach{lesson->
                    FilterChip(selected=slot==lesson.getString("slotId"),enabled=ready,onClick={slot=lesson.getString("slotId")},
                        label={Text(isolate(lessonLabel(lesson,de)+" · "+lessonDetails(lesson)))})
                }
                OutlinedTextField(value=reason,onValueChange={if(it.length<=500)reason=it},enabled=ready,label={Text(lessonText(de,"Grund","السبب"))},modifier=Modifier.fillMaxWidth())
                OutlinedTextField(value=note,onValueChange={if(it.length<=500)note=it},enabled=ready,label={Text(lessonText(de,"Notiz (optional)","ملاحظة (اختياري)"))},modifier=Modifier.fillMaxWidth())
                ScopedAttachmentPicker(model,if(de)"de"else"ar",document,null,ready,onSelected={document=it})
                Button(enabled=canSend,onClick={confirm=true}){Text(lessonText(de,"Entschuldigung senden","إرسال العذر"))}
            }
            Text(lessonText(de,"Gesendete Entschuldigungen","الأعذار المرسلة"),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
            lessonRows(value,"receipts").forEach{receipt->key(receipt.getString("id")){
                PolishGroup{Column(Modifier.padding(12.dp),verticalArrangement=Arrangement.spacedBy(5.dp)){
                    Text(isolate(receipt.getString("reason")),style=MaterialTheme.typography.titleMedium)
                    receipt.lessonString("note")?.let{Text(isolate(it))}
                    lessonRows(receipt,"targets").forEach{target->
                        val lesson=target.getJSONObject("lesson")
                        Text(isolate(lessonLabel(lesson,de)+" · "+lessonDetails(lesson)))
                        Text(lessonText(de,when(target.getString("state")){"pending"->"Ausstehend";"withdrawn"->"Zurückgezogen";"superseded"->"Erledigt";else->"Entfallen"},
                            when(target.getString("state")){"pending"->"قيد المراجعة";"withdrawn"->"مسحوب";"superseded"->"تمت المعالجة";else->"ملغى"}))
                    }
                    receipt.optJSONObject("document")?.let{ScopedAttachmentDownload(model,if(de)"de"else"ar","lesson-attendance",receipt.getString("id"),child,it,ready)}
                    if(receipt.getBoolean("withdrawable"))TextButton(enabled=ready,onClick={withdrawing=receipt}){Text(lessonText(de,"Zurückziehen","سحب العذر"))}
                }}
            }}
        }
        if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
        message?.let{Text(it,Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
    }
    if(confirm)AlertDialog(onDismissRequest={confirm=false},title={Text(lessonText(de,"Entschuldigung bestätigen?","تأكيد إرسال العذر؟"))},
        text={Text(if(mode=="day")lessonText(de,"Für alle entschuldbaren Stunden dieses Tages.","لكل الحصص المتاحة في هذا اليوم.")else lessonText(de,"Für die ausgewählte Unterrichtsstunde.","للحصة المختارة."))},
        confirmButton={TextButton(enabled=canSend,onClick={confirm=false;execute{
            val body=JSONObject().put("schoolDate",day).put("mode",mode).put("reason",reason.trim())
            if(mode=="lesson")body.put("slotId",slot)
            if(note.isNotBlank())body.put("note",note.trim())
            document?.let{body.put("documentId",stageScopedDocument(model,"lesson-attendance",child,day,it))}
            model.schoolCommand(attempts,base,"POST",body){receipt->check(receipt.getString("studentId")==child&&receipt.getString("schoolDate")==day&&receipt.getString("mode")==mode)}
            reason="";note="";document=null;message=lessonText(de,"Entschuldigung gesendet.","تم إرسال العذر.")
        }}){Text(lessonText(de,"Bestätigen","تأكيد"))}},dismissButton={TextButton(onClick={confirm=false}){Text(lessonText(de,"Abbrechen","إلغاء"))}})
    withdrawing?.let{receipt->AlertDialog(onDismissRequest={withdrawing=null},title={Text(lessonText(de,"Entschuldigung zurückziehen?","سحب العذر؟"))},
        confirmButton={TextButton(enabled=ready,onClick={withdrawing=null;execute{
            model.schoolCommand(attempts,base+"/"+receipt.getString("id")+"/withdraw","POST",JSONObject().put("revision",receipt.getInt("revision"))){check(it.getString("id")==receipt.getString("id"))}
            message=lessonText(de,"Entschuldigung zurückgezogen.","تم سحب العذر.")
        }}){Text(lessonText(de,"Bestätigen","تأكيد"))}},dismissButton={TextButton(onClick={withdrawing=null}){Text(lessonText(de,"Abbrechen","إلغاء"))}})}
}
