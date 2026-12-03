package jp.icenorth.baseball.shared

import kotlin.test.Test
import kotlin.test.assertEquals

/** 経歴の仮の「高校卒」（Web 版 `src/utils/careerHistory.js` と同じ決まり） */
class CareerHistoryTest {
    private fun strip(vararg entries: Pair<String, String>) =
        withoutPlaceholderHighSchool(entries.toList(), { it.first }, { it.second }).map { it.second }

    @Test
    fun dropsPlaceholderNextToNamedHighSchool() {
        // 古いリーグに残っている「〇〇高 → 高校卒 → 入団」
        assertEquals(
            listOf("札幌第一高", "三陸"),
            strip("highschool" to "札幌第一高", "highschool" to "高校卒", "join" to "三陸"),
        )
    }

    @Test
    fun keepsPlaceholderWhenItIsTheOnlyHighSchool() {
        assertEquals(listOf("高校卒", "三陸"), strip("highschool" to "高校卒", "join" to "三陸"))
    }

    @Test
    fun relabelsTeamNamesInsideCareerText() {
        // 名前を変えた球団が、経歴の「〇〇入団」で古い名前のまま出ていた（いしだ 2026-11-30。Web 版の teamLabelText と同じ）
        val view = LeagueView(
            teamLabels = mapOf(
                "新潟ブルズ" to TeamLabel(label = "津田沼ラプリ"),
                "新潟" to TeamLabel(label = "新潟"),
            ),
        )
        assertEquals("津田沼ラプリ", view.teamLabelText("新潟ブルズ"))
        assertEquals("津田沼ラプリ入団", view.teamLabelText("新潟ブルズ入団"))
        assertEquals("札幌第一高", view.teamLabelText("札幌第一高"))
        // 監査 2026-12-02: 替えた後の表示名に別の球団の名前が入っていても、もう一度替えない
        val swapped = LeagueView(
            teamLabels = mapOf(
                "新潟ブルズ" to TeamLabel(label = "大阪タイガ"),
                "大阪タイガ" to TeamLabel(label = "神戸ベアーズ"),
            ),
        )
        assertEquals("大阪タイガから神戸ベアーズへ", swapped.teamLabelText("新潟ブルズから大阪タイガへ"))
    }
}
