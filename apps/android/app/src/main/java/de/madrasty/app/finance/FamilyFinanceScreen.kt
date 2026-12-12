package de.madrasty.app.finance

import de.madrasty.app.ui.SkeletonShape
import android.net.Uri
import androidx.compose.foundation.layout.FlowRow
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
import de.madrasty.app.school.Field
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.isolate
import org.json.JSONObject

@Composable
internal fun FamilyFinanceScreen(
    model:IdentityViewModel, family:String?, filters:FamilyFinanceFilters, close:()->Unit,
    openGroup:(String,String)->Unit, allInvoices:(String?,String,String)->Unit,
    childInvoices:(String,String,String)->Unit, payer:((String)->Unit)?, issue:((String,String)->Unit)?,
    automatic:(()->Unit)?,
){
    val settings=academicRead("/finance/billing-options",0){model.financeObject(it)}
    FinancePage(R.string.family_finance,close){
        AsyncSurface(settings,SkeletonShape.Settings){options->
            val defaultPeriod=options.getString("schoolMonth")
            val period=filters.period?:defaultPeriod
            val query=filters.query
            val after=filters.childCursor
            FlowRow{
                TextButton(onClick={allInvoices(family,period,"")},enabled=validBillingMonth(period)){Text(stringResource(R.string.family_finance_all))}
                TextButton(onClick={allInvoices(family,period,"open")},enabled=validBillingMonth(period)){Text(stringResource(R.string.family_finance_open))}
                automatic?.let{TextButton(onClick=it){Text(stringResource(R.string.family_finance_automatic))}}
            }
            FinanceMonthPicker(period,defaultPeriod=defaultPeriod,onChange=filters::changePeriod)
            if(validBillingMonth(period)){
                if(family==null){
                    Field(R.string.family_finance_search,filters.search,edit=filters::editSearch)
                    TextButton(onClick=filters::applySearch){Text(stringResource(R.string.family_finance_find))}
                    academicPages(model,"/finance/families?limit=25&period=$period&q="+Uri.encode(query),model.attendanceNetworkRevision,
                        preservePagination=true,restoredCount=filters.loadedRows,onPageCount={count->filters.recordRows(period,query,defaultPeriod,count)}){rows->
                        rows.forEach{item->
                            HorizontalDivider()
                            TextButton(onClick={openGroup(item.getString("id"),period)},modifier=Modifier.testTag("finance-family-"+item.getString("id"))){Text(familyLabel(item),style=MaterialTheme.typography.titleMedium)}
                            Text(stringResource(R.string.family_finance_children,item.getInt("childCount")))
                            FamilyFinanceTotals(item,false)
                        }
                    }
                }else{
                    val path="/finance/families/"+Uri.encode(family)+"?period=$period"+(after?.let{"&childCursor="+Uri.encode(it)}?:"")
                    val detail=academicRead(path,model.attendanceNetworkRevision){model.financeObject(it)}
                    AsyncSurface(detail,SkeletonShape.Records){item->
                        Text(familyLabel(item),style=MaterialTheme.typography.titleLarge)
                        Text(stringResource(R.string.family_finance_children,item.getInt("childCount")))
                        FamilyFinanceTotals(item,true)
                        item.financeRows("children").forEach{child->
                            HorizontalDivider()
                            Text(isolate(child.getString("studentName"))+" · "+isolate(child.getString("studentNumber")),style=MaterialTheme.typography.titleMedium)
                            val status=when{
                                child.getString("state")!="active"->R.string.family_finance_inactive
                                child.getBoolean("stopped")->R.string.family_finance_stopped
                                child.getBoolean("enrolled")->R.string.family_finance_enrolled
                                else->R.string.family_finance_unenrolled
                            }
                            Text(stringResource(status))
                            val guardians=child.financeRows("approvedGuardians")
                            val designated=guardians.find{it.getString("id")==child.optString("payerId")&&it.getBoolean("activeAccount")}
                            Text(stringResource(R.string.family_finance_payer,designated?.getString("displayName")?:stringResource(R.string.family_finance_missing)))
                            Text(stringResource(R.string.family_finance_guardians,guardians.joinToString(", "){it.getString("displayName")}.ifBlank{"—"}))
                            FlowRow{
                                payer?.let{TextButton(onClick={it(child.getString("id"))}){Text(stringResource(R.string.family_finance_set_payer))}}
                                if(child.getString("state")=="active")issue?.let{Button(onClick={it(child.getString("id"),period)},modifier=Modifier.testTag("finance-family-issue-"+child.getString("id"))){Text(stringResource(R.string.fee_issue))}}
                                TextButton(onClick={childInvoices(family,child.getString("id"),period)}){Text(stringResource(R.string.family_finance_child_invoices))}
                            }
                        }
                        if(!item.isNull("nextChildCursor"))TextButton(onClick={filters.showChildPage(item.getString("nextChildCursor"))}){Text(stringResource(R.string.staff_more))}
                        if(after!=null)TextButton(onClick={filters.showChildPage(null)}){Text(stringResource(R.string.family_finance_first))}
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
