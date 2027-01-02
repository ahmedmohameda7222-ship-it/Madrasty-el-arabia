package de.madrasty.app.school

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class GuardianHomeUpdatesTest {
    private fun entry(id:String,publishedAt:String,kind:String="news")=JSONObject()
        .put("id",id).put("kind",kind).put("publishedAt",publishedAt)
        .put("title","Same heading").put("body","Full content ".repeat(90))

    @Test fun `newest first and repeated identical identity displayed once without hiding distinct same-title publications`() {
        val first=entry("10000000-0000-4000-8000-000000000001","2026-12-30T12:00:00Z")
        val second=entry("10000000-0000-4000-8000-000000000002","2026-12-31T12:00:00Z")
        val oldest=entry("10000000-0000-4000-8000-000000000003","2026-12-29T12:00:00Z")
        val actual=guardianHomeUpdateRows(listOf(first,oldest,second,JSONObject(second.toString())))
        assertEquals(listOf(second.getString("id"),first.getString("id")),actual.map{it.getString("id")})
        assertEquals(second.getString("body"),actual.first().getString("body"))
    }

    @Test fun `distinct publication kinds do not collide even with the same id`() {
        val announcement=entry("10000000-0000-4000-8000-000000000001","2026-12-31T12:00:00Z","announcement")
        val news=entry(announcement.getString("id"),"2026-12-30T12:00:00Z")
        assertEquals(listOf("announcement","news"),guardianHomeUpdateRows(listOf(news,announcement)).map{it.getString("kind")})
    }

    @Test(expected=IllegalStateException::class) fun `inconsistent duplicate refuses arbitrary display`() {
        val first=entry("10000000-0000-4000-8000-000000000001","2026-12-31T12:00:00Z")
        guardianHomeUpdateRows(listOf(first,JSONObject(first.toString()).put("body","different")))
    }
}
