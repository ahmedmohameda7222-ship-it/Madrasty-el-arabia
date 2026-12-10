package de.madrasty.app.finance

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

/** View preferences only, owned by the current account/persona navigation.
 * No family, payer or invoice payloads are cached across an authorized read. */
internal class FamilyFinanceNavigation {
    private val entries=mutableMapOf<Pair<String?,String?>,FamilyFinanceFilters>()
    fun filters(family:String?,initialPeriod:String?)=
        entries.getOrPut(family to initialPeriod){FamilyFinanceFilters(initialPeriod)}
}

@Stable
internal class FamilyFinanceFilters(initialPeriod:String?){
    var period by mutableStateOf(initialPeriod)
        private set
    var search by mutableStateOf("")
        private set
    var query by mutableStateOf("")
        private set
    var loadedRows by mutableIntStateOf(0)
        private set
    var childCursor by mutableStateOf<String?>(null)
        private set

    fun changePeriod(value:String){
        if(period==value)return
        period=value
        loadedRows=0
        childCursor=null
    }
    fun editSearch(value:String){search=value.take(100)}
    fun applySearch(){
        val next=search.trim()
        if(query==next)return
        query=next
        loadedRows=0
    }
    fun showChildPage(cursor:String?){childCursor=cursor}
    fun recordRows(expectedPeriod:String,expectedQuery:String,defaultPeriod:String,count:Int){
        if((period?:defaultPeriod)==expectedPeriod&&query==expectedQuery)loadedRows=count.coerceAtLeast(0)
    }
}
