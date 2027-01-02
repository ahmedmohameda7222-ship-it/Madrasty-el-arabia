package de.madrasty.app.finance

import de.madrasty.app.ui.SkeletonShape
import de.madrasty.app.ui.SkeletonRegion
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolSearchField
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import de.madrasty.app.ui.AsyncState
import java.util.UUID
import android.net.Uri
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.unit.dp
import androidx.compose.ui.platform.LocalConfiguration
import de.madrasty.app.school.scheduleRead
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import de.madrasty.app.R
import de.madrasty.app.academics.academicPages
import de.madrasty.app.academics.academicRead
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.isolate
import org.json.JSONObject

private fun nativeFamilyBrowseMatches(items:List<JSONObject>,period:String):Boolean=
    items.map{it.optString("id")}.toSet().size==items.size&&items.all{item->
        val id=item.optString("id")
        item.optString("period")==period&&(id=="unassigned"||runCatching{UUID.fromString(id).toString()==id}.getOrDefault(false))
    }

private fun nativeFamilyDetailMatches(body:JSONObject,family:String,period:String,after:String?):Boolean{
    if(body.optString("id")!=family||body.optString("period")!=period)return false
    val children=body.financeRows("children")
    val ids=children.map{it.optString("id")}
    val next=body.optString("nextChildCursor").takeUnless{it.isBlank()||it=="null"}
    return children.size<=body.optInt("childCount")&&ids.all{it.isNotBlank()}&&ids.toSet().size==ids.size&&
        (after==null||ids.all{it>after})&&
        (next==null||next!=after&&children.lastOrNull()?.optString("id")==next)
}

@Composable
internal fun FamilyFinanceScreen(
    model:IdentityViewModel, family:String?, filters:FamilyFinanceFilters, close:()->Unit,
    openGroup:(String,String)->Unit, allInvoices:(String?,String,String)->Unit,
    childInvoices:(String,String,String)->Unit, payer:((String)->Unit)?, issue:((String,String)->Unit)?,
    automatic:(()->Unit)?,
){
    val actor=model.session?.actor?:return
    val settings=academicRead("/finance/billing-options",0){model.financeObject(it)}
    val schoolMonth=(settings as? AsyncState.Ready)?.content?.optString("schoolMonth").orEmpty()
    val expectedPeriod=filters.period?:schoolMonth
    val browseList=rememberScrollState(initial=filters.restoreBrowse(expectedPeriod,filters.query))
    val familyReturnFocus=remember{FocusRequester()}
    val childDetailScroll=rememberScrollState(initial=filters.restoreChildDetail(expectedPeriod,filters.childCursor).first)
    val detailActionFocus=remember{FocusRequester()}
    val childListFocus=remember{FocusRequester()}
    val titleFocus=remember{FocusRequester()}
    val saveBrowse:(String?)->Unit={id->
        if(family==null&&validBillingMonth(expectedPeriod)&&model.session?.actor==actor)
            filters.storeBrowse(browseList.value,expectedPeriod,filters.query,id)
    }
    fun captureDetail(anchor:FamilyChildBrowseAnchor?=null){
        if(family!=null&&validBillingMonth(expectedPeriod)&&model.session?.actor==actor)
            filters.storeChildDetail(expectedPeriod,filters.childCursor,childDetailScroll.value,anchor)
    }
    FinancePage(R.string.family_finance,close,contentScroll=if(family==null)browseList else childDetailScroll,
        headingModifier=Modifier.focusRequester(titleFocus).focusable()){
        AsyncSurface(settings,SkeletonShape.Settings){options->
            val defaultPeriod=options.getString("schoolMonth")
            val period=filters.period?:defaultPeriod
            val query=filters.query
            val after=filters.childCursor
            FlowRow{
                TextButton(onClick={saveBrowse(null);captureDetail();allInvoices(family,period,"")},enabled=validBillingMonth(period)){Text(stringResource(R.string.family_finance_all))}
                TextButton(onClick={saveBrowse(null);captureDetail();allInvoices(family,period,"open")},enabled=validBillingMonth(period)){Text(stringResource(R.string.family_finance_open))}
                automatic?.let{TextButton(onClick={saveBrowse(null);captureDetail();it()}){Text(stringResource(R.string.family_finance_automatic))}}
            }
            FinanceMonthPicker(period,defaultPeriod=defaultPeriod){if(it!=period){filters.changePeriod(it);if(family==null)filters.consumeBrowseFocus()}}
            if(validBillingMonth(period)){
                if(family==null){
                    SchoolSearchField(R.string.family_finance_search,filters.search,filters::editSearch,
                        onSearch=filters::applySearch,onClear={filters.editSearch("");filters.applySearch()})
                    SchoolButton(stringResource(R.string.family_finance_find),onClick=filters::applySearch)
                    var attempt by remember(actor,period,query){mutableIntStateOf(0)}
                    val filtered=if(query.isBlank())null else stringResource(R.string.finance_family_filtered_empty)
                    var positionReady by remember(actor,period,query){mutableStateOf(false)}
                    SkeletonRegion(SkeletonShape.Records){
                        val rows=academicPages(model,"/finance/families?limit=25&period=$period&q="+Uri.encode(query),model.attendanceNetworkRevision+attempt,
                            emptyMessage=filtered,preservePagination=true,restoredCount=filters.loadedRows.coerceAtMost(100),
                            onPageCount={count->filters.recordRows(period,query,defaultPeriod,count)}){items->
                            val filterMismatch=!nativeFamilyBrowseMatches(items,period)
                            if(filterMismatch){
                                Text(stringResource(R.string.generic_error),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
                                SchoolButton(stringResource(R.string.retry),onClick={attempt++})
                            }else if(items.isNotEmpty())PolishGroup{
                                Column{
                                    items.forEach{item->
                                        val id=item.getString("id")
                                        val subtitles=buildList{
                                            add(stringResource(R.string.family_finance_children,item.getInt("childCount")))
                                            val totals=item.financeRows("totals")
                                            if(totals.isEmpty())add(stringResource(R.string.family_finance_empty))
                                            else totals.forEach{total->
                                                add(stringResource(R.string.family_finance_balance,financeMoney(total.getLong("balanceMinor"),total.getString("currency")),total.getInt("openCount")))
                                            }
                                        }
                                        key(id){
                                            val focus=if(filters.focusedFamily==id)Modifier.focusRequester(familyReturnFocus) else Modifier
                                            PolishRow(title=familyLabel(item),subtitle=subtitles.joinToString("\n"),
                                                modifier=focus.testTag("finance-family-"+id),onClick={
                                                    if(model.session?.actor==actor){
                                                        filters.storeBrowse(browseList.value,period,query,id)
                                                        openGroup(id,period)
                                                    }
                                                })
                                        }
                                    }
                                }
                            }
                        }
                        LaunchedEffect(rows,filters.focusedFamily){
                            val target=filters.focusedFamily
                            if(rows!=null&&nativeFamilyBrowseMatches(rows,period)){
                                withFrameNanos{}
                                if(!positionReady){browseList.scrollTo(filters.restoreBrowse(period,query).coerceAtMost(browseList.maxValue));positionReady=true}
                                if(target!=null){
                                    val focus=if(rows.any{it.optString("id")==target})familyReturnFocus else titleFocus
                                    if(runCatching{focus.requestFocus()}.getOrDefault(false))filters.consumeBrowseFocus()
                                }
                            }
                        }
                    }
                }else{
                    val path="/finance/families/"+Uri.encode(family)+"?period=$period"+(after?.let{"&childCursor="+Uri.encode(it)}?:"")
                    val detail=scheduleRead(path,model.attendanceNetworkRevision,{target->
                        model.financeObject(target).also{check(nativeFamilyDetailMatches(it,family,period,after))}
                    },retainConfirmed=true,retainedScope=actor)
                    val detailCurrent=detail is AsyncState.Ready&&model.session?.actor==actor
                    AsyncSurface(detail,SkeletonShape.Records){item->
                        val children=item.financeRows("children")
                        val locale=LocalConfiguration.current.locales[0]
                        val formatted=YearMonth.parse(period).format(DateTimeFormatter.ofPattern("LLLL yyyy",locale))
                        val saved=filters.restoreChildDetail(period,after)
                        var detailPositionReady by remember(family,period,after){mutableStateOf(false)}
                        LaunchedEffect(detailCurrent,detailPositionReady){
                            if(detailCurrent&&!detailPositionReady){
                                withFrameNanos{}
                                childDetailScroll.scrollTo(saved.first.coerceAtMost(childDetailScroll.maxValue))
                                val requested=saved.second
                                if(requested!=null){
                                    val child=children.firstOrNull{it.optString("id")==requested.child}
                                    val available=child!=null&&(requested.action=="invoices"||requested.action=="payer"&&payer!=null||
                                        requested.action=="issue"&&issue!=null&&child.optString("state")=="active")
                                    val target=if(available)detailActionFocus else childListFocus
                                    runCatching{target.requestFocus()}
                                    filters.consumeChildDetailFocus()
                                }else if(after!=null)runCatching{childListFocus.requestFocus()}
                                detailPositionReady=true
                            }
                        }
                        FinanceDocumentGroup{
                            Text(familyLabel(item),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
                            Text(stringResource(R.string.family_finance_children,item.getInt("childCount"))+" · "+isolate(formatted))
                            FamilyFinanceTotals(item,true)
                        }
                        Text(stringResource(R.string.finance_family_selected_children),Modifier.focusRequester(childListFocus).focusable().semantics{heading()},
                            style=MaterialTheme.typography.titleMedium)
                        if(children.isEmpty())AsyncSurface<JSONObject>(AsyncState.Empty(),SkeletonShape.Records){}
                        else PolishGroup{
                            Column{
                                children.forEachIndexed{index,child->
                                    if(index>0)HorizontalDivider()
                                    val id=child.getString("id")
                                    key(id){Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                                        Text(isolate(child.getString("studentName"))+" · "+isolate(child.getString("studentNumber")),style=MaterialTheme.typography.titleMedium)
                                        val status=when{
                                            child.getString("state")!="active"->R.string.family_finance_inactive
                                            child.getBoolean("stopped")->R.string.family_finance_stopped
                                            child.getBoolean("enrolled")->R.string.family_finance_enrolled
                                            else->R.string.family_finance_unenrolled
                                        }
                                        Text(stringResource(status),color=MaterialTheme.colorScheme.onSurfaceVariant)
                                        val guardians=child.financeRows("approvedGuardians")
                                        val designated=guardians.find{g->g.getString("id")==child.optString("payerId")}
                                        Text(stringResource(R.string.family_finance_payer,designated?.getString("displayName")?.let(::isolate)?:stringResource(R.string.family_finance_missing)))
                                        if(designated?.optBoolean("activeAccount")==false)Text(stringResource(R.string.fee_payer_inactive),style=MaterialTheme.typography.bodySmall)
                                        Text(stringResource(R.string.family_finance_guardians,guardians.joinToString(" · "){isolate(it.getString("displayName"))}.ifBlank{"—"}))
                                        fun focus(kind:String)=if(saved.second==FamilyChildBrowseAnchor(id,kind))Modifier.focusRequester(detailActionFocus) else Modifier
                                        FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                                            if(detailCurrent)payer?.let{action->
                                                TextButton(modifier=focus("payer"),onClick={
                                                    if(model.session?.actor==actor){captureDetail(FamilyChildBrowseAnchor(id,"payer"));action(id)}
                                                }){Text(stringResource(R.string.family_finance_set_payer))}
                                            }
                                            if(detailCurrent&&child.getString("state")=="active")issue?.let{action->
                                                Button(modifier=focus("issue").testTag("finance-family-issue-"+id),onClick={
                                                    if(model.session?.actor==actor){captureDetail(FamilyChildBrowseAnchor(id,"issue"));action(id,period)}
                                                }){Text(stringResource(R.string.fee_issue))}
                                            }
                                            TextButton(modifier=focus("invoices"),onClick={
                                                if(model.session?.actor==actor){captureDetail(FamilyChildBrowseAnchor(id,"invoices"));childInvoices(family,id,period)}
                                            }){Text(stringResource(R.string.family_finance_child_invoices))}
                                        }
                                    }}
                                }
                            }
                        }
                        val next=item.optString("nextChildCursor").takeUnless{it.isBlank()||it=="null"}
                        FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp)){
                            if(next!=null&&next!=after)SchoolButton(stringResource(R.string.staff_more),enabled=detailCurrent,onClick={filters.showChildPage(next)})
                            if(after!=null)SchoolButton(stringResource(R.string.family_finance_first),enabled=detailCurrent,onClick={filters.showChildPage(null)})
                        }
                    }

                }
            }
        }
    }
}

@Composable
private fun familyLabel(item:JSONObject):String=if(item.isNull("displayName"))stringResource(R.string.family_finance_unassigned)else isolate(item.getString("displayName"))

@Composable
private fun FamilyFinanceTotals(item:JSONObject,full:Boolean){
    val totals=item.financeRows("totals")
    if(totals.isEmpty())Text(stringResource(R.string.family_finance_empty))
    totals.forEach{total->
        val currency=total.getString("currency")
        if(full)Text(stringResource(R.string.family_finance_total,financeMoney(total.getLong("issuedMinor"),currency),financeMoney(total.getLong("allocatedMinor"),currency)))
        Text(stringResource(R.string.family_finance_balance,financeMoney(total.getLong("balanceMinor"),currency),total.getInt("openCount")),style=MaterialTheme.typography.titleMedium.copy(fontFeatureSettings="tnum"))
    }
}
