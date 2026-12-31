package de.madrasty.app.school

import android.net.Uri
import androidx.compose.foundation.focusable
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextDirection
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.PolishDateField
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.ScopeOption
import de.madrasty.app.ui.SkeletonShape
import java.time.LocalDate

import de.madrasty.app.ui.SchoolStepCaption
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.isolate
import de.madrasty.app.ui.SchoolToggleRow
import de.madrasty.app.ui.PolishRow
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.identity.IdentityViewModel
import kotlinx.coroutines.CancellationException
import org.json.JSONArray
import org.json.JSONObject

@Composable
internal fun fm(de:String,ar:String):String=if(LocalConfiguration.current.locales[0].language=="ar")ar else de

@Composable
internal fun FamilyChoice(label:String,value:String,options:List<Pair<String,String>>,enabled:Boolean=true,select:(String)->Unit){
    var expanded by remember{mutableStateOf(false)}
    LaunchedEffect(enabled){if(!enabled)expanded=false}
    Box(Modifier.fillMaxWidth()){
        OutlinedButton(onClick={expanded=true},enabled=enabled,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){
            Text(label+" · "+(options.firstOrNull{it.first==value}?.second?:"—"))
        }
        DropdownMenu(expanded=expanded&&enabled,onDismissRequest={expanded=false}){
            options.forEach{(id,name)->PolishRow(title=name,selected=id==value,onClick={select(id);expanded=false})}
        }
    }
}

private data class Adult(val name:String="",val email:String="",val phone:String="",val language:String="de",val birth:String="",val address:String="",val existing:String?=null)
private data class Child(val name:String="",val birth:String="",val classroom:String="",val existing:String?=null,val links:Map<Int,Pair<String,String>> = emptyMap(),val payer:Int?=null,val metadata:Map<String,String> = emptyMap())
internal fun validFamilyBirth(value:String)=value.isBlank()||runCatching{val d=java.time.LocalDate.parse(value);d>=java.time.LocalDate.of(1900,1,1)&&d<=java.time.LocalDate.now()}.getOrDefault(false)
private fun nullable(s:String):Any=s.trim().takeIf{it.isNotEmpty()}?:JSONObject.NULL
@Composable
internal fun familyLinkLabel(value:String)=when(value){"approved"->stringResourceCompat(R.string.approved_link);"pending"->stringResourceCompat(R.string.pending_link);"revoked"->stringResourceCompat(R.string.revoked_link);else->fm("Nicht verknüpft","غير مرتبط")}
@Composable private fun stringResourceCompat(id:Int)=androidx.compose.ui.res.stringResource(id)

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun FamilyWizard(model:IdentityViewModel,canBill:Boolean,requests:MutableMap<String,Pair<String,String>>,gate:NativeStudentEditGate,done:(String)->Unit){
    ActiveTask()
    val actor=model.session?.actor
    val locale=if(LocalConfiguration.current.locales[0].language=="ar")"ar" else "de"
    var step by remember(actor){mutableIntStateOf(0)}
    var name by remember(actor){mutableStateOf("")}
    var situation by remember(actor){mutableStateOf("unknown")}
    var adults by remember(actor){mutableStateOf(listOf(Adult(language=locale)))}
    var children by remember(actor){mutableStateOf(listOf(Child()))}
    var pickAdult by remember(actor){mutableStateOf<Int?>(null)}
    var pickChild by remember(actor){mutableStateOf<Int?>(null)}
    var pickerOpener by remember(actor){mutableStateOf<FocusRequester?>(null)}
    var years by remember(actor){mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading(SkeletonShape.List))}
    var year by remember(actor){mutableStateOf("")}
    var yearExplicit by remember(actor){mutableStateOf(false)}
    var classes by remember(actor,year){mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.Empty())}
    var yearsRetry by remember(actor){mutableIntStateOf(0)}
    var classesRetry by remember(actor,year){mutableIntStateOf(0)}
    val currentYear by rememberUpdatedState(year)
    var confirmed by remember(actor){mutableStateOf(false)}
    var createdFamilyReceipt by remember(actor){mutableStateOf<JSONObject?>(null)}
    val wizardHeading=remember{FocusRequester()}
    val headingPlacement=remember{BringIntoViewRequester()}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val keyboard=LocalInputModeManager.current.inputMode==InputMode.Keyboard
    val interactive=!gate.pending
    val relationOptions=listOf("unspecified" to fm("Nicht angegeben","غير محدد"),"father" to fm("Vater","الأب"),
        "mother" to fm("Mutter","الأم"),"legal" to fm("Gesetzliche Vertretung","الوصي القانوني"),"other" to fm("Andere","أخرى"))
    fun adult(i:Int,value:Adult){confirmed=false;adults=adults.mapIndexed{j,v->if(i==j)value else v}}
    fun child(i:Int,value:Child){confirmed=false;children=children.mapIndexed{j,v->if(i==j)value else v}}
    fun adultDirty(a:Adult)=a.existing!=null||a.name.isNotBlank()||a.email.isNotBlank()||a.phone.isNotBlank()||a.birth.isNotBlank()||a.address.isNotBlank()||a.language!=locale
    fun childDirty(c:Child)=c.existing!=null||c.name.isNotBlank()||c.birth.isNotBlank()||c.classroom.isNotBlank()||c.payer!=null||c.links.values.any{it.first!="none"}||c.metadata.values.any{it.isNotBlank()}
    SideEffect{
        gate.dirty=createdFamilyReceipt==null&&(name.isNotBlank()||situation!="unknown"||adults.size!=1||children.size!=1||adults.any(::adultDirty)||children.any(::childDirty)||confirmed)
    }
    fun returnPicker(){
        val origin=pickerOpener
        pickAdult=null;pickChild=null;pickerOpener=null
        gate.restore=origin
    }
    fun clearPicker(){pickAdult=null;pickChild=null;pickerOpener=null}
    fun openAdult(i:Int,origin:FocusRequester){
        if(pickAdult==i){returnPicker();return}
        clearPicker();pickerOpener=origin;pickAdult=i
    }
    fun openChild(i:Int,origin:FocusRequester){
        if(pickChild==i){returnPicker();return}
        clearPicker();pickerOpener=origin;pickChild=i
    }
    LaunchedEffect(step,windowFocused,keyboard){
        if(windowFocused){
            withFrameNanos{}
            if(keyboard)runCatching{wizardHeading.requestFocus()}
            headingPlacement.bringIntoView()
        }
    }
    suspend fun load(path:String,retry:()->Unit):AsyncState<List<JSONObject>>{
        if(actor==null)return AsyncState.Forbidden()
        return try{
            val rows=model.records(path)
            if(model.session?.actor==actor)AsyncState.Ready(rows)else AsyncState.Forbidden()
        }catch(error:CancellationException){throw error}
        catch(error:HttpFailure){if(error.status in listOf(401,403,404))AsyncState.Forbidden()else AsyncState.Error(retry)}
        catch(_:Exception){if(!model.hasValidatedNetwork())AsyncState.Offline(retry)else AsyncState.Error(retry)}
    }
    LaunchedEffect(actor,yearsRetry){
        years=AsyncState.InitialLoading(SkeletonShape.List)
        val loaded=load("/school/years"){yearsRetry++}
        years=loaded
        if(loaded is AsyncState.Ready){
            val activeYears=loaded.content.filter{it.optString("state")=="active"}
            if(activeYears.size==1&&!yearExplicit&&year.isBlank())year=activeYears[0].getString("id")
        }
    }
    LaunchedEffect(actor,year,classesRetry){
        if(year.isBlank())return@LaunchedEffect
        val selected=year
        classes=AsyncState.InitialLoading(SkeletonShape.List)
        val loaded=load("/school/classes?yearId=${Uri.encode(selected)}&limit=100"){classesRetry++}
        if(model.session?.actor==actor&&currentYear==selected)classes=loaded
    }
    createdFamilyReceipt?.let { receipt->
        Text(fm("Die Familie mit ihren Kindern wurde gespeichert.","تم حفظ الأسرة والأطفال."),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
        Text(fm("Erfasste Kinder der Familie","الأطفال المسجلون في الأسرة"),style=MaterialTheme.typography.titleMedium)
        PolishGroup {
            receipt.getJSONArray("children").tableRows().forEachIndexed { index, child->
                if(index>0)HorizontalDivider(Modifier.padding(start=16.dp))
                Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(4.dp)) {
                    Text(isolate(child.getString("displayName")),style=MaterialTheme.typography.titleMedium)
                    Text(isolate(child.studentReference()))
                    val outcome=receipt.optJSONArray("registrationResults")?.tableRows()?.firstOrNull{it.optString("studentId")==child.optString("id")}
                    val placement=outcome?.optJSONObject("placement")
                    Text(placement?.let{isolate(classLabel(it,locale))+" · "+isolate(it.getString("effectiveFrom"))}
                        ?:child.optJSONObject("currentClass")?.let{isolate(classLabel(it,locale))}
                        ?:if(outcome!=null)fm("Keine neue Einschreibung bei dieser Registrierung","لم يُنشأ قيد جديد في هذا التسجيل")
                        else fm("Einschreibung im Familienprofil prüfen","راجع القيد في ملف الأسرة"))
                    if(outcome!=null){
                        Text((if(outcome.optString("profile")=="created")fm("Profil angelegt","ملف جديد")else fm("Vorhandenes Profil","ملف موجود"))+" · "+fm("Bestätigte Verknüpfungen","روابط معتمدة")+": "+outcome.getInt("approvedLinks")+" · "+fm("Ausstehend","قيد المراجعة")+": "+outcome.getInt("pendingLinks"))
                        Text(if(outcome.optString("payer")=="designated")fm("Zahler festgelegt","تم تحديد مسؤول السداد")else fm("Kein Zahler in dieser Registrierung festgelegt","لم يُحدد مسؤول سداد ضمن هذا التسجيل"))
                        Text(fm("Bei dieser Registrierung keine Gebühren ausgestellt und keine Einladung gesendet","لم تصدر رسوم ولم ترسل دعوة في هذا التسجيل"))
                    }
                }
            }
        }
        Text(fm("Öffnen Sie das Familienprofil, um eine Einladung vorzubereiten, die E-Mail zu korrigieren, ein Kind hinzuzufügen oder Gebühren zu prüfen.","افتح ملف الأسرة لتجهيز الدعوة أو تصحيح البريد أو إضافة طفل أو مراجعة الرسوم."))
        Text(fm("Einladungen werden nicht automatisch gesendet.","لا تُرسل الدعوات تلقائيًا."))
        SchoolButton(fm("Familie öffnen","فتح ملف الأسرة"),variant=SchoolButtonVariant.Primary,modifier=Modifier.fillMaxWidth(),
            enabled=!gate.pending,onClick={done(receipt.getString("familyId"))})
        return
    }
    val availableYears=(years as? AsyncState.Ready)?.content.orEmpty().filter{it.optString("state")!="closed"}
    val availableClasses=(classes as? AsyncState.Ready)?.content.orEmpty()
    val headings=listOf(fm("Familie und Personen","الأسرة والأشخاص"),fm("Zuordnung und Prüfung","الروابط والمراجعة"))
    Column(Modifier.fillMaxWidth().bringIntoViewRequester(headingPlacement).focusRequester(wizardHeading).focusable()){
        SchoolStepCaption(headings[step],step+1,headings.size)
    }
    val earliest=remember{LocalDate.of(1900,1,1)}
    val latest=LocalDate.now()
    when(step){
        0->{
            Field(R.string.family_name,name,editable=interactive){name=it.take(200)}
            FamilyChoice(fm("Familiensituation (optional)","الحالة الأسرية (اختياري)"),situation,
                listOf("unknown" to fm("Keine Angabe","غير محدد"),"together" to fm("Zusammen","معًا"),"separated" to fm("Getrennt","منفصلان"),
                    "divorced" to fm("Geschieden","مطلقان"),"single" to fm("Alleinerziehend","ولي أمر واحد"),"other" to fm("Andere","أخرى")),
                enabled=interactive){situation=it}
            Text(fm("Die Familiensituation ändert keine Zugriffsrechte.","الحالة الأسرية لا تمنح أو تلغي أي صلاحية."))
            adults.forEachIndexed{i,a->key(i){
                val opener=remember{FocusRequester()}
                val dateFocus=remember{FocusRequester()}
                val browse=remember(actor){NativeStudentBrowse()}
                PolishGroup{Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                    Text(fm("Sorgeberechtigte Person","ولي الأمر")+" "+(i+1),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
                    SchoolButton(fm("Vorhandene Person wählen","اختيار ولي أمر موجود"),modifier=Modifier.focusRequester(opener),
                        enabled=interactive,onClick={openAdult(i,opener)})
                    if(pickAdult==i){
                        NativeGroupMemberPicker(model,"guardian",browse,adults.mapNotNull{it.existing}.toSet(),interactive,a.existing){row->
                            gate.requestLocal(opener,a.existing==null&&adultDirty(a)){
                                adult(i,Adult(row.getString("displayName"),
                                    row.optString("contactEmail").takeUnless{it=="null"}?:"",
                                    row.optString("contactPhone").takeUnless{it=="null"}?:"",
                                    row.optString("correspondenceLocale",locale),existing=row.getString("id")))
                                returnPicker()
                            }
                        }
                        SchoolButton(stringResource(R.string.close),onClick={returnPicker()},enabled=interactive)
                    }
                    Field(R.string.family_name,a.name,editable=a.existing==null&&interactive){adult(i,a.copy(name=it.take(200)))}
                    if(a.existing==null){
                        WizardContact(R.string.guardian_email,a.email,KeyboardType.Email,interactive){adult(i,a.copy(email=it.take(254)))}
                        WizardContact(R.string.family_optional_phone,a.phone,KeyboardType.Phone,interactive){adult(i,a.copy(phone=it.take(48)))}
                        PolishDateField(R.string.family_optional_birth,a.birth,allowedDate={it in earliest..latest},
                            modifier=Modifier.focusRequester(dateFocus),enabled=interactive,adaptiveDialog=true,restoreFocus=dateFocus,
                            onChange={adult(i,a.copy(birth=it))})
                        Field(R.string.family_optional_address,a.address,editable=interactive){adult(i,a.copy(address=it.take(500)))}
                        FamilyChoice(fm("Sprache","اللغة"),a.language,listOf("de" to "Deutsch","ar" to "العربية"),enabled=interactive){adult(i,a.copy(language=it))}
                    }else SchoolButton(fm("Neue Person eingeben","إدخال شخص جديد"),enabled=interactive,onClick={
                        gate.requestLocal(opener,true){adult(i,Adult(language=locale))}
                    })
                    if(adults.size>1&&i==adults.lastIndex)SchoolButton(fm("Entfernen","إزالة"),enabled=interactive,onClick={
                        gate.requestLocal(opener,adultDirty(a)){
                            adults=adults.dropLast(1);children=children.map{it.copy(links=it.links-i,payer=it.payer?.takeUnless{p->p==i})};clearPicker()
                        }
                    })
                }}
            }}
            if(adults.size<8)SchoolButton(fm("+ Sorgeberechtigte Person","+ ولي أمر"),enabled=interactive,onClick={adults=adults+Adult(language=locale)})
            AsyncSurface(years,SkeletonShape.List){}
            if(year.isNotBlank())AsyncSurface(classes,SkeletonShape.List){}
            NativeStudentScope(fm("Schuljahr","السنة الدراسية"),
                listOf(ScopeOption("",fm("Ohne Zuordnung","بدون تحديد")))+availableYears.map{ScopeOption(it.getString("id"),it.optString("startsOn")+" – "+it.optString("endsExclusive"))},
                year,enabled=interactive&&years is AsyncState.Ready){next->
                if(next!=year)gate.requestLocal(wizardHeading,children.any{it.classroom.isNotBlank()}){
                    yearExplicit=true;year=next;children=children.map{it.copy(classroom="")}
                }
            }
            children.forEachIndexed{i,c->key(i){
                val opener=remember{FocusRequester()}
                val dateFocus=remember{FocusRequester()}
                val browse=remember(actor){NativeStudentBrowse()}
                PolishGroup{Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                    Text(fm("Kind","الطفل")+" "+(i+1),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
                    SchoolButton(fm("Vorhandenes Kind wählen","اختيار طفل موجود"),modifier=Modifier.focusRequester(opener),
                        enabled=interactive,onClick={openChild(i,opener)})
                    if(pickChild==i){
                        NativeGroupMemberPicker(model,"student",browse,children.mapNotNull{it.existing}.toSet(),interactive,c.existing){row->
                            gate.requestLocal(opener,c.existing==null&&childDirty(c)){
                                child(i,Child(name=row.getString("displayName"),existing=row.getString("id")));returnPicker()
                            }
                        }
                        SchoolButton(stringResource(R.string.close),onClick={returnPicker()},enabled=interactive)
                    }
                    Field(R.string.family_name,c.name,editable=c.existing==null&&interactive){child(i,c.copy(name=it.take(200)))}
                    if(c.existing==null){
                        NativeStudentScope(fm("Klasse","الفصل"),listOf(ScopeOption("",fm("Ohne Klasse","بدون فصل")))+
                            availableClasses.map{ScopeOption(it.getString("id"),classLabel(it,locale))},c.classroom,
                            enabled=interactive&&classes is AsyncState.Ready){child(i,c.copy(classroom=it))}
                        PolishDateField(R.string.family_optional_birth,c.birth,allowedDate={it in earliest..latest},
                            modifier=Modifier.focusRequester(dateFocus),enabled=interactive,adaptiveDialog=true,restoreFocus=dateFocus,
                            onChange={child(i,c.copy(birth=it))})
                        var metadataExpanded by remember(i){mutableStateOf(false)}
                        TextButton(onClick={metadataExpanded=!metadataExpanded},enabled=interactive){Text(fm("Weitere Schülerdaten (optional)","بيانات الطالب الإضافية (اختياري)"))}
                        if(metadataExpanded)nativeStudentMetadataFields.forEach{(key,label,max)->
                            StudentMetadataInput(key,label,c.metadata[key].orEmpty(),interactive){child(i,c.copy(metadata=c.metadata+(key to it.take(max))))}
                        }
                    }else SchoolButton(fm("Neues Kind eingeben","إدخال طفل جديد"),enabled=interactive,onClick={
                        gate.requestLocal(opener,true){child(i,Child())}
                    })
                    if(children.size>1&&i==children.lastIndex)SchoolButton(fm("Entfernen","إزالة"),enabled=interactive,onClick={
                        gate.requestLocal(opener,childDirty(c)){children=children.dropLast(1);clearPicker()}
                    })
                }}
            }}
            if(children.size<25)SchoolButton(fm("+ Kind","+ طفل"),enabled=interactive,onClick={children=children+Child()})
        }
        1->{
            Text(fm("Nur ausdrücklich bestätigte Verknüpfungen gewähren Zugriff. Bestehende Rechte werden hier nicht widerrufen.","فقط الروابط المعتمدة صراحة تمنح الوصول. لا يتم إلغاء الصلاحيات الحالية هنا."))
            children.forEachIndexed{i,c->PolishGroup{
                Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                    Text(isolate(c.name),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
                    if(c.existing==null)nativeStudentMetadataFields.forEach{(key,label,_)->c.metadata[key]?.takeIf{it.isNotBlank()}?.let{Text(stringResource(label)+" · "+isolate(it))}}
                    adults.forEachIndexed{j,a->
                        val link=c.links[j]?:("none" to "unspecified")
                        Text(isolate(a.name))
                        FamilyChoice(fm("Verknüpfung","الربط"),link.first,
                            listOf("none" to fm("Nicht neu verknüpfen","عدم إنشاء رابط جديد"),"pending" to fm("Prüfung ausstehend","قيد المراجعة"),
                                "approved" to fm("Bestätigt","معتمد")),enabled=interactive){v->
                            child(i,c.copy(links=c.links+(j to(v to link.second)),payer=c.payer?.takeUnless{it==j&&v!="approved"}))
                        }
                        if(link.first!="none")FamilyChoice(fm("Beziehung","صلة القرابة"),link.second,relationOptions,enabled=interactive){v->
                            child(i,c.copy(links=c.links+(j to(link.first to v))))
                        }
                    }
                    if(canBill&&c.existing==null)FamilyChoice(fm("Zahlungspflichtige Person","مسؤول السداد"),c.payer?.toString()?:"",
                        listOf("" to fm("Später festlegen","تحديد لاحقًا"))+adults.mapIndexedNotNull{j,a->if(c.links[j]?.first=="approved")j.toString() to isolate(a.name) else null},
                        enabled=interactive){child(i,c.copy(payer=it.toIntOrNull()))}
                }
            }}
            Text(isolate(name),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
            children.forEach{c->PolishGroup{
                Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                    Text(isolate(c.name),style=MaterialTheme.typography.titleMedium)
                    if(c.existing==null)Text(availableClasses.firstOrNull{it.getString("id")==c.classroom}?.let{isolate(classLabel(it,locale))}
                        ?:fm("Ohne Klasse","بدون فصل"))
                    adults.forEachIndexed{j,a->
                        val link=c.links[j]
                        val relation=relationOptions.firstOrNull{it.first==link?.second}?.second
                        val state=familyLinkLabel(link?.first?:"none")
                        Text(isolate(a.name)+" · "+if(link==null||link.first=="none"||relation==null)state else "$relation · $state")
                    }
                    if(canBill&&c.existing==null)c.payer?.let{index->adults.getOrNull(index)?.let{Text(fm("Zahlung: ","السداد: ")+isolate(it.name))}}
                }
            }}
            SchoolToggleRow(fm("Ich habe die Angaben und Berechtigungen geprüft.","راجعت البيانات والصلاحيات."),confirmed,
                enabled=interactive,modifier=Modifier.testTag("native-family-confirm-review")){confirmed=it}
            Text(fm("Einladungen werden nicht automatisch gesendet.","لا تُرسل الدعوات تلقائيًا."))
        }
    }
    val classSelectionValid=children.all{child->child.classroom.isBlank()||year.isNotBlank()&&years is AsyncState.Ready&&classes is AsyncState.Ready&&availableClasses.any{it.getString("id")==child.classroom}}
    val identityValid=name.trim().length in 1..200&&adults.all{it.name.trim().length in 1..200&&it.phone.length<=48&&it.address.length<=500&&validFamilyBirth(it.birth)&&
            (it.email.isBlank()||android.util.Patterns.EMAIL_ADDRESS.matcher(it.email.trim()).matches())}&&
            adults.map{it.email.trim().lowercase()}.filter{it.isNotBlank()}.let{it.distinct().size==it.size}&&children.all{it.name.trim().length in 1..200&&validFamilyBirth(it.birth)}&&classSelectionValid
    val linksValid=children.all{c->c.links.values.any{it.first=="approved"}&&c.links.values.all{it.first=="none"||it.second!="unspecified"}}
    val valid=identityValid&&(step==0||linksValid)
    if(!classSelectionValid)Text(fm("Die Klassenauswahl ist nicht bestätigt. Bitte prüfen.","اختيار الفصل غير مؤكد. راجع الفصل قبل الحفظ."),color=MaterialTheme.colorScheme.error)
    val expectedStep=step
    FlowRow(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(12.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
        if(step>0)SchoolButton(fm("Zurück","عودة"),enabled=interactive,modifier=Modifier.testTag("family-wizard-previous"),onClick={
            if(step==expectedStep&&!gate.pending){clearPicker();step=expectedStep-1;confirmed=false}
        })
        if(step==0)SchoolButton(fm("Weiter","التالي"),enabled=interactive&&valid,variant=SchoolButtonVariant.Primary,onClick={
            if(step==expectedStep&&!gate.pending){clearPicker();step=expectedStep+1;confirmed=false}
        })
        if(step==1)Submit(confirmed&&interactive&&valid,label=R.string.school_save,success=null,modifier=Modifier.fillMaxWidth().testTag("native-family-wizard-save")){
            gate.guardedWrite{
                val body=JSONObject().put("displayName",name.trim()).put("situation",situation)
                    .put("guardians",JSONArray(adults.map{a->JSONObject().put("displayName",a.name.trim()).put("contactEmail",nullable(a.email))
                        .put("contactPhone",nullable(a.phone)).put("correspondenceLocale",a.language).apply{
                            if(a.existing!=null)put("existingId",a.existing)
                            else{put("birthDate",nullable(a.birth));put("emergencyAddress",nullable(a.address))}
                        }}))
                    .put("children",JSONArray(children.map{c->JSONObject().put("displayName",c.name.trim()).apply{
                        if(c.existing!=null)put("existingId",c.existing)else{
                            put("birthDate",nullable(c.birth));put("classId",nullable(c.classroom))
                            c.metadata.forEach{(key,value)->put(key,studentMetadataValue(key,value))}
                            if(canBill)c.payer?.let{put("payerGuardianIndex",it)}
                        }
                        put("guardianLinks",JSONArray(c.links.filterValues{it.first!="none"}.map{(i,l)->
                            JSONObject().put("guardianIndex",i).put("approved",l.first=="approved").put("relationship",l.second)}))
                    }}))
                val result=model.schoolCommand(requests,"/school/families","POST",body)
                check(result.optString("familyId").isNotBlank()&&result.getJSONArray("children").length()==children.size)
                gate.dirty=false
                if(model.session?.actor==actor)createdFamilyReceipt=result
            }
        }
    }
}

@Composable
private fun WizardContact(label:Int,value:String,type:KeyboardType,enabled:Boolean,change:(String)->Unit){
    OutlinedTextField(value,change,Modifier.fillMaxWidth(),label={Text(stringResource(label))},
        textStyle=LocalTextStyle.current.copy(textDirection=TextDirection.Ltr),shape=SchoolInputShape(),
        singleLine=true,enabled=enabled,keyboardOptions=KeyboardOptions(keyboardType=type))
}
