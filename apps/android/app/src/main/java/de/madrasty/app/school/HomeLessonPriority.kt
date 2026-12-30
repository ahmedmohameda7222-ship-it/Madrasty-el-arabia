package de.madrasty.app.school

internal enum class HomeLessonKind { Current, Next, None }
internal data class HomeLessonChoice<T>(val kind:HomeLessonKind,val lessons:List<T>)

/** W02: school-local minutes, inclusive start/exclusive end, no silent choice
 * between overlapping assignments. Keep this contract in sync with web. */
internal fun <T> prioritizeHomeLessons(lessons:List<T>,minute:Int,start:(T)->Int,end:(T)->Int):HomeLessonChoice<T>{
    val current=lessons.filter{start(it)<=minute&&minute<end(it)}
    if(current.isNotEmpty())return HomeLessonChoice(HomeLessonKind.Current,current)
    val future=lessons.filter{start(it)>minute}
    val nextStart=future.minOfOrNull(start)?:return HomeLessonChoice(HomeLessonKind.None,emptyList())
    return HomeLessonChoice(HomeLessonKind.Next,future.filter{start(it)==nextStart})
}
