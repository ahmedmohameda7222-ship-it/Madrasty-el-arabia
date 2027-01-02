package de.madrasty.app.school

import android.net.Uri
import androidx.compose.foundation.focusable
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.ScrollState
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextDirection
import de.madrasty.app.R
import de.madrasty.app.api.decodeData
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.PolishDateField
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.ui.SchoolIconButton
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SkeletonShape
import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.ScopeOption
import de.madrasty.app.ui.isolate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate

internal data class NativeFamilyGroupMemberCaller(val group:String,val kind:String,val person:String,val scroll:Int,val keyboard:Boolean)
private enum class GroupMode { Edit, CreateStudent, CreateGuardian }
private data class GroupPanel(val mode:GroupMode,val revision:Int,val opener:FocusRequester)
private fun JSONArray.members()=List(length(),::getJSONObject)

@Composable
internal fun FamilyGroupScreen(model:IdentityViewModel,id:String,requests:MutableMap<String,Pair<String,String>>,
    gate:NativeStudentEditGate,rootScroll:ScrollState?,returningMember:NativeFamilyGroupMemberCaller?,memberRestored:()->Unit,
    creationConfirmed:Boolean=false,creationResult:JSONObject?=null,creationAcknowledged:()->Unit={},initialAction:String?=null,initialActionAcknowledged:()->Unit={},
    openPerson:(String,String)->Unit,
){
    val actor=model.session?.actor
    val locale=if(LocalConfiguration.current.locales[0].language=="ar")"ar" else "de"
    var generation by remember(actor,id){mutableIntStateOf(0)}
    var confirmed by remember(actor,id){mutableStateOf<JSONObject?>(null)}
    var confirmedAt by remember(actor,id){mutableStateOf("")}
    var result by remember(actor,id){mutableStateOf<AsyncState<JSONObject>>(AsyncState.InitialLoading(SkeletonShape.Profile))}
    var panel by remember(actor,id,gate.reset){mutableStateOf<GroupPanel?>(null)}
    var receipt by remember(actor,id){mutableStateOf(false)}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val keyboard=LocalInputModeManager.current.inputMode==InputMode.Keyboard
    val groupMemberFocus=remember{FocusRequester()}
    val createChildFocus=remember{FocusRequester()}
    val createGuardianFocus=remember{FocusRequester()}
    val receiptFocus=remember{FocusRequester()}
    var focusMember by remember(actor,id){mutableStateOf<Pair<String,String>?>(null)}
    val active=panel
    if(active!=null)ActiveTask()
    LaunchedEffect(actor,id,generation){
        if(actor==null){result=AsyncState.Forbidden();return@LaunchedEffect}
        val previous=confirmed
        result=if(previous!=null&&confirmedAt.isNotBlank())AsyncState.Refreshing(previous,confirmedAt)else AsyncState.InitialLoading(SkeletonShape.Profile)
        val next=try{
            val row=decodeData(model.schoolRequest("/school/families/$id")){it as JSONObject}.data
            if(model.session?.actor!=actor||row.optString("id")!=id)AsyncState.Forbidden()
            else{confirmed=row;confirmedAt=Instant.now().toString();AsyncState.Ready(row)}
        }catch(error:CancellationException){throw error}
        catch(error:HttpFailure){
            if(error.status in listOf(401,403,404))AsyncState.Forbidden()
            else if(previous!=null&&confirmedAt.isNotBlank())AsyncState.Stale(previous,confirmedAt){generation++}
            else if(!model.hasValidatedNetwork())AsyncState.Offline{generation++}else AsyncState.Error({generation++})
        }catch(_:Exception){
            if(previous!=null&&confirmedAt.isNotBlank())AsyncState.Stale(previous,confirmedAt){generation++}
            else if(!model.hasValidatedNetwork())AsyncState.Offline{generation++}else AsyncState.Error({generation++})
        }
        if(model.session?.actor==actor){
            if(next is AsyncState.Forbidden){
                confirmed=null;confirmedAt="";gate.abandon();receipt=false;memberRestored()
            }
            result=next
        }
    }
    val ready=(result as? AsyncState.Ready)?.content
    LaunchedEffect(ready,returningMember,windowFocused){
        val member=returningMember?:return@LaunchedEffect
        val group=ready?.takeIf{it.optString("id")==member.group}?:return@LaunchedEffect
        if(!windowFocused)return@LaunchedEffect
        val key=if(member.kind=="students")"children" else "guardians"
        val current=group.getJSONArray(key).members().any{it.getString("id")==member.person}
        if(current&&rootScroll!=null&&member.scroll>0){
            withTimeoutOrNull(1_000){snapshotFlow{rootScroll.maxValue}.first{it in 1 until Int.MAX_VALUE}}
            rootScroll.scrollTo(member.scroll.coerceAtMost(rootScroll.maxValue))
        }
        if(member.keyboard)focusMember=if(current)member.kind to member.person else "heading" to id
        memberRestored()
    }
    LaunchedEffect(focusMember,windowFocused){
        if(focusMember!=null&&windowFocused){withFrameNanos{};runCatching{groupMemberFocus.requestFocus()};focusMember=null}
    }
    LaunchedEffect(receipt,windowFocused,keyboard){
        if(receipt&&windowFocused&&keyboard){withFrameNanos{};runCatching{receiptFocus.requestFocus()}}
    }
    var creationReceipt by remember(actor,id){mutableStateOf<JSONObject?>(null)}
    LaunchedEffect(creationConfirmed,creationResult,ready){
        if(creationConfirmed&&ready?.optString("id")==id&&creationResult?.optString("familyId")==id){creationReceipt=creationResult;creationAcknowledged()}
    }
    fun begin(mode:GroupMode,opener:FocusRequester,revision:Int){
        if(panel?.mode==mode)return
        gate.requestLocal(opener,gate.dirty){gate.dirty=false;receipt=false;panel=GroupPanel(mode,revision,opener)}
    }
    LaunchedEffect(initialAction,ready,gate.pending){
        val current=ready?.takeIf{it.optString("id")==id}?:return@LaunchedEffect
        if(gate.pending)return@LaunchedEffect
        when(initialAction){
            "child"->begin(GroupMode.CreateStudent,createChildFocus,current.getInt("revision"))
            "guardian"->begin(GroupMode.CreateGuardian,createGuardianFocus,current.getInt("revision"))
            else->return@LaunchedEffect
        }
        initialActionAcknowledged()
    }
    fun finish(){
        gate.dirty=false;panel=null;receipt=true;generation++
    }
    fun close(current:GroupPanel,origin:FocusRequester){
        gate.requestLocal(origin,gate.dirty){gate.dirty=false;panel=null;gate.restore=current.opener}
    }
    AsyncSurface(result,SkeletonShape.Profile){g->
        val readyGroup=ready?.optString("id")==id
        val canAct=readyGroup&&!gate.pending
        val groupRevision=g.getInt("revision")
        val adults=g.getJSONArray("guardians").members()
        val children=g.getJSONArray("children").members()
        val displayName=g.getString("displayName")
        val editFocus=remember{FocusRequester()}
        var optionsOpen by remember(actor,id){mutableStateOf(false)}
        LaunchedEffect(canAct){if(!canAct)optionsOpen=false}
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically){
            Text(isolate(displayName),Modifier.weight(1f).semantics{heading()}.then(
                if(focusMember==("heading" to id))Modifier.focusRequester(groupMemberFocus).focusable() else Modifier),
                style=MaterialTheme.typography.headlineSmall)
            Box{
                SchoolIconButton(onClick={optionsOpen=true},modifier=Modifier.focusRequester(editFocus),enabled=canAct){
                    Icon(painterResource(R.drawable.ic_more),fm("Familienoptionen","خيارات الأسرة"))
                }
                DropdownMenu(expanded=optionsOpen&&canAct,onDismissRequest={optionsOpen=false}){
                    DropdownMenuItem(text={Text(fm("Familie bearbeiten","تعديل الأسرة"))},onClick={optionsOpen=false;begin(GroupMode.Edit,editFocus,groupRevision)})
                }
            }
        }
        creationReceipt?.let{registration->
            var expanded by remember(id){mutableStateOf(false)}
            PolishGroup{Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                Text(stringResource(R.string.admission_saved),Modifier.testTag("native-family-creation-receipt").semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.titleMedium)
                val outcomes=registration.optJSONArray("registrationResults")?.members()
                if(outcomes!=null&&outcomes.isNotEmpty()&&outcomes.all{it.optString("fees")=="not_issued"&&it.optString("invitation")=="not_sent"}){
                    Text(stringResource(R.string.admission_no_invite_fee),style=MaterialTheme.typography.bodyMedium)
                    TextButton(onClick={expanded=!expanded}){Text(stringResource(R.string.admission_details))}
                    if(expanded)Column(Modifier.fillMaxWidth().testTag("native-family-registration-details"),verticalArrangement=Arrangement.spacedBy(4.dp)){registration.getJSONArray("children").members().forEachIndexed{index,child->
                        if(index>0)HorizontalDivider(Modifier.padding(vertical=4.dp))
                        val outcome=outcomes.singleOrNull{it.getString("studentId")==child.getString("id")}
                        if(outcome!=null){
                            Column(Modifier.fillMaxWidth().testTag("admission-receipt-child-"+child.getString("id")),verticalArrangement=Arrangement.spacedBy(4.dp)){
                            Text(isolate(child.getString("displayName")),style=MaterialTheme.typography.titleMedium)
                            Text(isolate(child.studentReference()))
                            Text(outcome.optJSONObject("placement")?.let{isolate(classLabel(it,locale))+" · "+isolate(it.getString("effectiveFrom"))}
                                ?:fm("Keine neue Einschreibung bei dieser Registrierung","لم يُنشأ قيد جديد في هذا التسجيل"))
                            Text(fm("Profil angelegt","ملف جديد")+" · "+fm("Bestätigte Verknüpfungen","روابط معتمدة")+": "+outcome.getInt("approvedLinks")+" · "+fm("Ausstehend","قيد المراجعة")+": "+outcome.getInt("pendingLinks"))
                            Text(if(outcome.getString("payer")=="designated")fm("Zahler festgelegt","تم تحديد مسؤول السداد")else fm("Kein Zahler in dieser Registrierung festgelegt","لم يُحدد مسؤول سداد ضمن هذا التسجيل"))
                            }
                        }
                    }}
                }
            }}
        }
        Text(fm("Kinder","الأطفال"),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
        if(children.isEmpty())Text(stringResource(R.string.empty))
        else PolishGroup{
            children.forEachIndexed{index,c->
                val childId=c.getString("id")
                val childName=c.getString("displayName")
                val opener=remember(childId){FocusRequester()}
                if(index>0)HorizontalDivider(Modifier.padding(start=16.dp,end=16.dp))
                PolishRow(title=isolate(childName),subtitle="\u2066${c.studentReference()}\u2069",trailing={Icon(painterResource(R.drawable.ic_comms_back),null,Modifier.size(16.dp).rotate(180f))},
                    modifier=Modifier.focusRequester(if(focusMember==("students" to childId))groupMemberFocus else opener),
                    enabled=canAct){gate.request(opener){openPerson("students",childId)}}

            }
        }
        SchoolButton(fm("+ Kind hinzufügen","+ إضافة طفل"),onClick={begin(GroupMode.CreateStudent,createChildFocus,groupRevision)},
            modifier=Modifier.focusRequester(createChildFocus),enabled=canAct)
        Text(fm("Sorgeberechtigte","أولياء الأمور"),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
        if(adults.isEmpty())Text(stringResource(R.string.empty))
        else PolishGroup{
            adults.forEachIndexed{index,a->
                val guardian=a.getString("id")
                val adultName=a.getString("displayName")
                val opener=remember(guardian){FocusRequester()}
                if(index>0)HorizontalDivider(Modifier.padding(start=16.dp,end=16.dp))
                PolishRow(title=isolate(adultName),
                    subtitle=if(a.optBoolean("linkedAccount"))fm("Konto verbunden","حساب مرتبط")else fm("Kein Konto","بدون حساب"),
                    trailing={Icon(painterResource(R.drawable.ic_comms_back),null,Modifier.size(16.dp).rotate(180f))},
                    modifier=Modifier.focusRequester(if(focusMember==("guardians" to guardian))groupMemberFocus else opener),
                    enabled=canAct){gate.request(opener){openPerson("guardians",guardian)}}

            }
        }
        SchoolButton(fm("+ Sorgeberechtigten hinzufügen","+ إضافة ولي أمر"),onClick={begin(GroupMode.CreateGuardian,createGuardianFocus,groupRevision)},
            modifier=Modifier.focusRequester(createGuardianFocus),enabled=canAct)
        if(active!=null)key(active.mode,active.revision){
            val closeFocus=remember{FocusRequester()}
            val taskHeading=remember{FocusRequester()}
            val taskPlacement=remember{BringIntoViewRequester()}
            val taskReady=canAct&&active.revision==groupRevision
            val title=when(active.mode){
                GroupMode.Edit->fm("Familie bearbeiten","تعديل الأسرة")
                GroupMode.CreateStudent->fm("Kind zur Familie hinzufügen","إضافة طفل للأسرة")
                GroupMode.CreateGuardian->fm("Sorgeberechtigten zur Familie hinzufügen","إضافة ولي أمر للأسرة")
            }
            LaunchedEffect(active){
                withFrameNanos{};taskPlacement.bringIntoView()
                if(keyboard)runCatching{taskHeading.requestFocus()}
            }
            PolishGroup{
                Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                    Text(title,Modifier.bringIntoViewRequester(taskPlacement).focusRequester(taskHeading).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
                    if(active.revision!=groupRevision)Text(stringResource(R.string.conflict),color=MaterialTheme.colorScheme.error)
                    when(active.mode){
                        GroupMode.Edit->{
                            val oldName=g.getString("displayName")
                            val oldSituation=g.optString("situation","unknown")
                            var name by remember{mutableStateOf(oldName)}
                            var situation by remember{mutableStateOf(oldSituation)}
                            Field(R.string.family_name,name,editable=taskReady){name=it.take(200);gate.dirty=name!=oldName||situation!=oldSituation}
                            FamilyChoice(fm("Familiensituation","الحالة الأسرية"),situation,
                                listOf("unknown" to fm("Keine Angabe","غير محدد"),"together" to fm("Zusammen","معًا"),"separated" to fm("Getrennt","منفصلان"),
                                    "divorced" to fm("Geschieden","مطلقان"),"single" to fm("Alleinerziehend","ولي أمر واحد"),"other" to fm("Andere","أخرى")),enabled=taskReady){
                                situation=it;gate.dirty=name!=oldName||situation!=oldSituation
                            }
                            Submit(taskReady&&name.trim().length in 1..200,success=null){
                                gate.guardedWrite{
                                    model.schoolCommand(requests,"/school/families/$id","PATCH",JSONObject().put("displayName",name.trim())
                                        .put("situation",situation).put("revision",active.revision))
                                    finish()
                                }
                            }
                        }
                        GroupMode.CreateStudent,GroupMode.CreateGuardian->NewGroupMember(model,
                            if(active.mode==GroupMode.CreateStudent)"student" else "guardian",g,active.revision,adults,requests,taskReady,gate,::finish)
                    }
                    SchoolButton(stringResource(R.string.cancel),onClick={close(active,closeFocus)},
                        modifier=Modifier.focusRequester(closeFocus),enabled=!gate.pending)
                }
            }
        }
        if(receipt)Text(stringResource(R.string.saved),Modifier.testTag("native-family-group-receipt")
            .focusRequester(receiptFocus).focusable().semantics{liveRegion=LiveRegionMode.Polite})
    }
}

@Composable
private fun NewGroupMember(model:IdentityViewModel,kind:String,g:JSONObject,groupRevision:Int,adults:List<JSONObject>,
    requests:MutableMap<String,Pair<String,String>>,ready:Boolean,gate:NativeStudentEditGate,done:()->Unit){
    val actor=model.session?.actor
    val locale=LocalConfiguration.current.locales[0].language
    val selectedDefault=if(locale=="ar")"ar" else "de"
    var name by remember{mutableStateOf("")}
    var birth by remember{mutableStateOf("")}
    var officialNumber by remember{mutableStateOf("")}
    var nationality by remember{mutableStateOf("")}
    var numberConflict by remember{mutableStateOf(false)}
    val numberCheck=rememberOfficialNumberCheck(model,if(kind=="student")listOf(officialNumber)else emptyList())
    var email by remember{mutableStateOf("")}
    var phone by remember{mutableStateOf("")}
    var address by remember{mutableStateOf("")}
    var language by remember{mutableStateOf(selectedDefault)}
    var links by remember{mutableStateOf(emptyMap<String,Pair<String,String>>())}
    var year by remember{mutableStateOf("")}
    var classroom by remember{mutableStateOf("")}
    var years by remember(actor){mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading(SkeletonShape.List))}
    var classes by remember(actor,year){mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.Empty())}
    var yearsRetry by remember(actor){mutableIntStateOf(0)}
    var classesRetry by remember(actor,year){mutableIntStateOf(0)}
    val currentYear by rememberUpdatedState(year)
    val dateFocus=remember{FocusRequester()}
    val earliest=remember{LocalDate.of(1900,1,1)}
    val today=LocalDate.now()
    SideEffect{
        gate.dirty=name.isNotBlank()||birth.isNotBlank()||email.isNotBlank()||phone.isNotBlank()||address.isNotBlank()||
            language!=selectedDefault||classroom.isNotBlank()||officialNumber.isNotBlank()||nationality.isNotBlank()||links.values.any{it.first!="none"}
    }
    suspend fun load(path:String,retry:()->Unit):AsyncState<List<JSONObject>>{
        if(actor==null)return AsyncState.Forbidden()
        return try{
            val available=model.records(path)
            if(actor==model.session?.actor)AsyncState.Ready(available)else AsyncState.Forbidden()
        }catch(error:CancellationException){throw error}
        catch(error:HttpFailure){if(error.status in listOf(401,403,404))AsyncState.Forbidden()else AsyncState.Error(retry)}
        catch(_:Exception){if(!model.hasValidatedNetwork())AsyncState.Offline(retry)else AsyncState.Error(retry)}
    }
    LaunchedEffect(actor,kind,yearsRetry){
        if(kind=="student"){years=AsyncState.InitialLoading(SkeletonShape.List);years=load("/school/years"){yearsRetry++}}
    }
    LaunchedEffect(actor,kind,year,classesRetry){
        if(kind!="student"||year.isBlank())return@LaunchedEffect
        val selected=year
        classes=AsyncState.InitialLoading(SkeletonShape.List)
        val loaded=load("/school/classes?yearId=${Uri.encode(selected)}&limit=100"){classesRetry++}
        if(actor==model.session?.actor&&currentYear==selected)classes=loaded
    }
    Field(R.string.family_name,name,editable=ready){name=it.take(200)}
    if(kind=="student")PolishDateField(R.string.profile_birth,birth,allowedDate={it in earliest..today},modifier=Modifier.focusRequester(dateFocus),
        enabled=ready,adaptiveDialog=true,restoreFocus=dateFocus,onChange={birth=it})
    if(kind=="guardian"){
        val contactStyle=LocalTextStyle.current.copy(textDirection=TextDirection.Ltr)
        OutlinedTextField(email,{email=it.take(254)},Modifier.fillMaxWidth(),label={Text(stringResource(R.string.guardian_email))},
            textStyle=contactStyle,shape=SchoolInputShape(),singleLine=true,enabled=ready,keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Email))
        OutlinedTextField(phone,{phone=it.take(48)},Modifier.fillMaxWidth(),label={Text(stringResource(R.string.guardian_phone))},
            textStyle=contactStyle,shape=SchoolInputShape(),singleLine=true,enabled=ready,keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Phone))
        Field(R.string.profile_address,address,editable=ready){address=it.take(500)}
        FamilyChoice(fm("Sprache","اللغة"),language,listOf("de" to "Deutsch","ar" to "العربية"),enabled=ready){language=it}
        Text(fm("Zugriff wird erst nach bestätigter Verknüpfung gewährt.","الوصول لا يُمنح إلا بعد اعتماد الرابط."))
    }else{
        Field(R.string.student_metadata_nationality,nationality,editable=ready){nationality=it.take(100)}
        OfficialNumberField(officialNumber,ready,numberCheck,"existing-family-new-student-number"){if(officialNumber.trim()!=it.trim())numberConflict=false;officialNumber=it}
        if(numberConflict)Text(stringResource(R.string.admission_student_number_taken),color=MaterialTheme.colorScheme.error)
        AsyncSurface(years,SkeletonShape.List){}
        if(year.isNotBlank())AsyncSurface(classes,SkeletonShape.List){}
        val availableYears=(years as? AsyncState.Ready)?.content.orEmpty().filter{it.optString("state")!="closed"}
        val availableClasses=(classes as? AsyncState.Ready)?.content.orEmpty()
        NativeStudentScope(fm("Schuljahr","السنة الدراسية"),listOf(ScopeOption("",fm("Ohne Zuordnung","بدون تحديد")))+
            availableYears.map{ScopeOption(it.getString("id"),it.optString("startsOn")+" – "+it.optString("endsExclusive"))},year,
            enabled=ready&&years is AsyncState.Ready){if(year!=it){year=it;classroom=""}}
        NativeStudentScope(fm("Klasse","الفصل"),listOf(ScopeOption("",fm("Ohne Klasse","بدون فصل")))+
            availableClasses.map{ScopeOption(it.getString("id"),classLabel(it,locale))},classroom,
            enabled=ready&&classes is AsyncState.Ready){classroom=it}
        adults.forEach{a->
            val id=a.getString("id")
            val link=links[id]?:("none" to "unspecified")
            Text(isolate(a.getString("displayName")),style=MaterialTheme.typography.titleMedium)
            FamilyChoice(fm("Zugang","الوصول"),link.first,listOf("none" to fm("Kein Zugang","بدون وصول"),"pending" to fm("Zur Prüfung","قيد المراجعة"),
                    "approved" to fm("Bestätigt","معتمد")),enabled=ready){links=links+(id to (it to link.second))}
                if(link.first!="none")FamilyChoice(fm("Beziehung","العلاقة"),link.second,listOf("unspecified" to fm("Keine Angabe","غير محدد"),
                    "father" to fm("Vater","الأب"),"mother" to fm("Mutter","الأم"),"legal" to fm("Gesetzliche Vertretung","الوصي القانوني"),
                    "other" to fm("Andere","أخرى")),enabled=ready){links=links+(id to (link.first to it))}
        }
    }
    val confirmedClasses=(classes as? AsyncState.Ready)?.content.orEmpty()
    val valid=name.trim().length in 1..200&&(kind=="guardian"||validFamilyBirth(birth))&&if(kind=="guardian")
        phone.length<=48&&address.length<=500&&(email.isBlank()||android.util.Patterns.EMAIL_ADDRESS.matcher(email.trim()).matches())
    else numberCheck.canSubmit&&!numberConflict&&links.values.any{it.first=="approved"}&&links.values.all{it.first=="none"||it.second!="unspecified"}&&
        (classroom.isBlank()||year.isNotBlank()&&years is AsyncState.Ready&&classes is AsyncState.Ready&&confirmedClasses.any{it.getString("id")==classroom})
    Submit(valid&&ready,success=null,onHttpFailure={error->if(kind=="student"&&isOfficialNumberConflict(error)){numberConflict=true;numberCheck.retry();true}else false}){
        gate.guardedWrite{
            fun nullable(v:String):Any=v.trim().takeIf{it.isNotEmpty()}?:JSONObject.NULL
            val body=JSONObject().put("displayName",name.trim()).put("revision",groupRevision).apply{if(kind=="student")put("birthDate",nullable(birth))}
            if(kind=="guardian")body.put("contactEmail",nullable(email)).put("contactPhone",nullable(phone))
                .put("emergencyAddress",nullable(address)).put("correspondenceLocale",language)
            else body.put("classId",nullable(classroom)).put("guardianLinks",JSONArray(links.filterValues{it.first!="none"}.map{(id,l)->
                JSONObject().put("guardianId",id).put("approved",l.first=="approved").put("relationship",l.second)})).apply{
                    if(officialNumber.isNotBlank())put("officialNumber",officialNumber.trim())
                    if(nationality.isNotBlank())put("nationality",nationality.trim())
                }
            model.schoolCommand(requests,"/school/families/"+g.getString("id")+(if(kind=="guardian")"/new-guardian" else "/new-child"),"POST",body){result->
                val id=result.getString("id")
                check(java.util.UUID.fromString(id).toString()==id&&result.getString("displayName")==name.trim())
                if(kind=="student"){
                    check(result.getString("studentNumber").matches(Regex("MA-[0-9]{6,}")))
                    if(officialNumber.isNotBlank())check(result.getString("officialNumber")==officialNumber.trim())
                }
            }
            if(model.session?.actor==actor)done()
        }
    }
}
