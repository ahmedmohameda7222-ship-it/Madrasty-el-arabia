package de.madrasty.app.school

// Keep the raw printed reference; only numeric comparison follows the server key.
internal fun officialNumberComparisonKey(raw:String):String{
    val trimmed=raw.trim()
    val ascii=trimmed.map{c->when(c){in '٠'..'٩'->'0'+(c-'٠');in '۰'..'۹'->'0'+(c-'۰');else->c}}.joinToString("")
    return if(ascii.isNotEmpty()&&ascii.all{it in '0'..'9'})ascii.trimStart('0').ifEmpty{"0"}else trimmed
}
internal fun localDuplicateOfficialNumbers(values:List<String>):Set<String>{
    val entered=values.map(String::trim).filter(String::isNotEmpty)
    val repeated=entered.groupingBy(::officialNumberComparisonKey).eachCount().filterValues{it>1}.keys
    return entered.filter{officialNumberComparisonKey(it) in repeated}.toSet()
}
