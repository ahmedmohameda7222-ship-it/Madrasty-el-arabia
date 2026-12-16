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

internal data class FamilyChildBrowseAnchor(val child:String,val action:String)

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
    private var browseOffset=0
    private var browsePeriod:String?=null
    private var browseQuery=""
    var focusedFamily by mutableStateOf<String?>(null)
        private set

    fun storeBrowse(offset:Int,period:String,query:String,family:String?){
        browseOffset=offset.coerceAtLeast(0)
        browsePeriod=period
        browseQuery=query
        focusedFamily=family
    }
    fun restoreBrowse(period:String,query:String)=if(browsePeriod==period&&browseQuery==query)browseOffset else 0
    fun consumeBrowseFocus(){focusedFamily=null}
    private fun clearBrowse(){
        browseOffset=0;browsePeriod=null;browseQuery="";focusedFamily=null
    }

    private var childScroll=0
    private var childPeriod:String?=null
    private var childAfter:String?=null
    private var childAnchor:FamilyChildBrowseAnchor?=null
    fun storeChildDetail(period:String,after:String?,scroll:Int,anchor:FamilyChildBrowseAnchor?){
        childPeriod=period;childAfter=after;childScroll=scroll.coerceAtLeast(0);childAnchor=anchor
    }
    fun restoreChildDetail(period:String,after:String?):Pair<Int,FamilyChildBrowseAnchor?> =
        if(childPeriod==period&&childAfter==after)childScroll to childAnchor else 0 to null
    fun consumeChildDetailFocus(){childAnchor=null}
    private fun clearChildDetail(){childPeriod=null;childAfter=null;childScroll=0;childAnchor=null}

    fun changePeriod(value:String){
        if(period==value)return
        period=value
        loadedRows=0
        childCursor=null
        clearChildDetail()
        clearBrowse()
    }
    fun editSearch(value:String){search=value.take(100)}
    fun applySearch(){
        val next=search.trim()
        if(query==next)return
        query=next
        loadedRows=0
        clearBrowse()
    }
    fun showChildPage(cursor:String?){if(cursor!=childCursor){childCursor=cursor;clearChildDetail()}}
    fun recordRows(expectedPeriod:String,expectedQuery:String,defaultPeriod:String,count:Int){
        if((period?:defaultPeriod)==expectedPeriod&&query==expectedQuery)loadedRows=count.coerceAtLeast(0)
    }
}
