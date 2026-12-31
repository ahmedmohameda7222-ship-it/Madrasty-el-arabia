package de.madrasty.app.school

import org.junit.Test
import org.junit.Assert.assertEquals

class HomeLessonPriorityTest {
    private data class Lesson(val id:String,val start:Int,val end:Int)
    private val a=Lesson("a",600,660)
    private val b=Lesson("b",660,720)
    private fun choose(rows:List<Lesson>,minute:Int)=prioritizeHomeLessons(rows,minute,Lesson::start,Lesson::end)

    @Test fun currentLessonWinsAndEndIsExclusive(){
        for((minute,expected) in listOf(595 to HomeLessonChoice(HomeLessonKind.Next,listOf(a)),600 to HomeLessonChoice(HomeLessonKind.Current,listOf(a)),605 to HomeLessonChoice(HomeLessonKind.Current,listOf(a)),659 to HomeLessonChoice(HomeLessonKind.Current,listOf(a)),660 to HomeLessonChoice(HomeLessonKind.Current,listOf(b)),720 to HomeLessonChoice(HomeLessonKind.None,emptyList()))){
            assertEquals(expected,choose(listOf(a,b),minute))
        }
    }
    @Test fun allSimultaneousChoicesRemainVisible(){
        val overlap=Lesson("c",615,645)
        assertEquals(HomeLessonChoice(HomeLessonKind.Current,listOf(overlap,a)),choose(listOf(b,overlap,a),620))
        val simultaneous=Lesson("d",600,630)
        assertEquals(HomeLessonChoice(HomeLessonKind.Next,listOf(simultaneous,a)),choose(listOf(simultaneous,b,a),590))
        assertEquals(HomeLessonChoice<Lesson>(HomeLessonKind.None,emptyList()),choose(emptyList(),600))
    }
}
