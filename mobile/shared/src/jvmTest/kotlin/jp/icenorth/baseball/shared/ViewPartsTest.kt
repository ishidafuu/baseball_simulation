package jp.icenorth.baseball.shared

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** 軽いビューの「開いたときに取りに行く」部分（Web 版の `src/online/viewParts.js`・`PackSelect.jsx` の写し） */
class ViewPartsTest {
    private fun obj(json: String): JsonObject = Json.parseToJsonElement(json).jsonObject

    @Test
    fun lazyOnlyWhenListed() {
        val lite = obj("""{"lazyParts":["careerLeaders","packs"],"phase":{"packs":[{"id":"a"}]}}""")
        assertTrue(isLazyPart(lite, "careerLeaders"))
        assertTrue(isLazyPart(lite, "packs"))
        assertFalse(isLazyPart(lite, "abilityLeaders"))
        // 古いサーバー（lazyParts が無い）はビューの中を読む
        val old = obj("""{"careerLeaders":[{"id":"avg"}],"phase":{"packs":[{"id":"a","players":[]}]}}""")
        assertFalse(isLazyPart(old, "careerLeaders"))
        assertEquals("avg", viewPartIn(old, "careerLeaders").list().first().at("id").str())
        assertEquals("a", viewPartIn(old, "packs").list().first().at("id").str())
        assertNull(viewPartIn(old, "pendingPacks"))
    }

    @Test
    fun packPlayersAreMergedById() {
        val summaries = listOf(obj("""{"id":"a","name":"A","takenBy":"x","ages":[19,24]}"""), obj("""{"id":"b","name":"B","ages":[20,32]}"""))
        // 取り終えるまでは要約のまま。年齢は要約の幅
        assertEquals(summaries, withPackPlayers(summaries, null))
        assertEquals(listOf(19, 24, 20, 32), packAges(summaries))
        // 取りに行った答えは少し古いことがある。要約（取った人）はビューの方を正にする
        val full = listOf(obj("""{"id":"b","players":[{"age":21},{"age":30}]}"""), obj("""{"id":"a","takenBy":null,"players":[{"age":22}]}"""))
        val merged = withPackPlayers(summaries, full)
        assertEquals("x", merged[0].at("takenBy").str())
        assertEquals(listOf(22), merged[0].at("players").list().mapNotNull { it.at("age").int() })
        assertEquals(2, merged[1].at("players").list().size)
        assertEquals(listOf(22, 21, 30), packAges(merged))
    }

    @Test
    fun packSignatureFollowsTheShownSets() {
        val a = obj("""{"phase":{"packs":[{"id":"p1","name":"A","averageAge":23.1,"score":100}]}}""")
        val b = obj("""{"phase":{"packs":[{"id":"p1","name":"A","averageAge":23.1,"score":100,"takenBy":"x"}]},"revision":5}""")
        val c = obj("""{"phase":{"packs":[{"id":"p1","name":"B","averageAge":23.1,"score":100}]}}""")
        // 取った人・版が変わっても同じセット（読み直さない）。セットが替われば別
        assertEquals(viewPartSignature(a, "packs"), viewPartSignature(b, "packs"))
        assertTrue(viewPartSignature(a, "packs") != viewPartSignature(c, "packs"))
        assertTrue("packs" in STABLE_VIEW_PARTS && "careerLeaders" !in STABLE_VIEW_PARTS)
    }
}
