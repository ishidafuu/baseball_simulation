package jp.icenorth.baseball.app

import android.app.Application
import android.os.Looper
import androidx.activity.OnBackPressedDispatcher
import androidx.activity.compose.LocalOnBackPressedDispatcherOwner
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasAnyDescendant
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.runtime.Composable
import androidx.compose.ui.test.junit4.StateRestorationTester
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.material3.Typography
import androidx.compose.ui.text.font.FontSynthesis
import io.ktor.http.content.TextContent
import java.util.Collections
import kotlinx.coroutines.CompletableDeferred
import io.ktor.client.HttpClient
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.headersOf
import jp.icenorth.baseball.app.ui.BaseballTheme
import jp.icenorth.baseball.app.ui.OnlineApp
import jp.icenorth.baseball.app.ui.lookTypography
import jp.icenorth.baseball.shared.LatestApp
import jp.icenorth.baseball.shared.OnlineApi
import org.junit.Assume.assumeTrue
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.LooperMode
import androidx.compose.foundation.clickable
import androidx.compose.material3.Text
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import jp.icenorth.baseball.app.ui.LocalLook
import jp.icenorth.baseball.app.ui.LookState
import jp.icenorth.baseball.app.ui.StatTable
import jp.icenorth.baseball.shared.StatColumn
import jp.icenorth.baseball.shared.StatFormat
import jp.icenorth.baseball.app.ui.LookTypography

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
@LooperMode(LooperMode.Mode.PAUSED)
class AppUiTest {
    @get:Rule val rule = createComposeRule()
    private lateinit var model: AppViewModel
    private lateinit var client: HttpClient

    @After fun cleanup() {
        if (::model.isInitialized) rule.runOnIdle { model.logout() }
        if (::client.isInitialized) client.close()
    }

    /**
     * @param answer ビューのほかの窓口の答え（action ごと）。null ならビューと同じものを返す
     * @param gate 他球団の名簿（action "team"）の答えを、これが済むまで待たせる
     * @param restoration 端末を回したとき（画面の作り直し）を試すときに渡す
     */
    private fun open(
        extra: String,
        latest: LatestApp? = null,
        gate: CompletableDeferred<Unit>? = null,
        restoration: StateRestorationTester? = null,
        answer: (String) -> String? = { null },
    ) {
        val app = RuntimeEnvironment.getApplication()
        app.getSharedPreferences("online", 0).edit().clear().commit()
        client = HttpClient(MockEngine { request ->
            val action = request.url.parameters["action"].orEmpty()
            if (action == "command") commands += (request.body as TextContent).text
            if (action == "team") gate?.await()
            val text = if (action == "login")
                """{"userId":"a","accessToken":"token","sessionId":"session"}"""
            else answer(action) ?: """{"revision":1,"teamName":"team","writable":true,$extra}"""
            respond(text, headers = headersOf(HttpHeaders.ContentType, "application/json"))
        })
        rule.runOnIdle {
            model = AppViewModel(app, { latest }) { OnlineApi(it, client) }
            model.localLogin("player1")
        }
        rule.waitUntil(10_000) {
            shadowOf(Looper.getMainLooper()).idle()
            model.view != null && !model.busy
        }
        val content: @Composable () -> Unit = {
            back = LocalOnBackPressedDispatcherOwner.current?.onBackPressedDispatcher
            BaseballTheme { OnlineApp(model) }
        }
        if (restoration != null) restoration.setContent(content) else rule.setContent(content)
    }

    private var back: OnBackPressedDispatcher? = null
    /** 送った指示（本文） */
    private val commands: MutableList<String> = Collections.synchronizedList(mutableListOf())

    @Test fun tradeNoticeIsOnlyOnHomeAndProcedureNoticeOnOtherTabs() {
        open(""""pendingPack":{"chosen":null,"packs":[]},"trades":[{"id":"t1","myTurn":true,"mine":false,"fromTeam":"other"}]""")
        // ⚠ 届いた提案の帯はホームだけ（以前はどのタブでも上に出続けた。ほかのタブでは下のタブの数字で分かる）
        rule.onNodeWithTag("trade-notice").assertIsDisplayed()
        // ⚠ ホームでは手続きの帯を出さない（紙面の「お知らせ」に同じ文がある）。ほかのタブで確かめる
        rule.onNodeWithTag("procedure-notice").assertDoesNotExist()
        rule.onNodeWithTag("tab-Games").performClick()
        rule.onNodeWithTag("trade-notice").assertDoesNotExist()
        rule.onNodeWithTag("procedure-notice").assertIsDisplayed().performClick()
        rule.onNodeWithText("初期メンバー選択").assertIsDisplayed()
    }

    @Test fun tradeSearchHeadingFollowsTheChosenSlot() {
        val roster = """[{"id":1,"name":"遊撃の人","position":"short"},{"id":2,"name":"先発の人","position":"pitcher"}]"""
        open(""""roster":$roster,"lineup":{"battingOrder":[{"playerId":1,"position":"short","battingOrder":1}],"starters":[2]}""")
        rule.onNodeWithTag("tab-Procedures").performClick()
        rule.runOnIdle {
            model.procTrade = true
            model.tradeDraft = jp.icenorth.baseball.app.ui.TradeDraft(step = jp.icenorth.baseball.app.ui.TradeStep.Search, slot = "short")
        }
        rule.onNodeWithText("いまの遊撃: 遊撃の人", substring = true).assertExists()
        // ⚠ 以前は持ち場を替えても見出しが前の持ち場の選手のまま（「いまの先発: 遊撃の人」）だった
        rule.onNodeWithTag("chip-sp").performScrollTo().performClick()
        rule.onNodeWithText("いまの先発: 先発の人", substring = true).assertExists()
        rule.onNodeWithText("遊撃の人", substring = true).assertDoesNotExist()
    }

    @Test fun lastCampGainsCanBeReadAfterThePhaseHasFinished() {
        open(""""roster":[{"id":1,"name":"育成選手","position":"first"}],"lastCamp":{"year":1,"rounds":4,"last":{"round":4,"gains":{"1":{"batting.meet":1}}},"gains":{"1":{"batting.meet":4}}}""")
        rule.onNodeWithTag("tab-Procedures").performClick()
        rule.onNodeWithText("1年目のキャンプ結果").assertIsDisplayed()
        rule.onNodeWithText("選手ごとの総合上昇値（キャンプ通算）").assertIsDisplayed()
        rule.onNodeWithText("1人が伸びました").assertIsDisplayed()
    }

    @Test fun tryoutResultListsWhoJoined() {
        // ⚠ 先方指摘: トライアウト後に誰が入ったか分からなかった
        open(
            """"roster":[{"id":7,"name":"新入り一","position":"pitcher"}],"lastTryout":{"year":1,"total":2,""" +
                """"picks":[{"playerId":7,"name":"新入り一","position":"pitcher","age":24,"round":1,"wish":1},""" +
                """{"playerId":8,"name":"新入り二","position":"first","age":27,"round":2,"wish":null}],""" +
                """"lost":[{"playerId":9,"name":"取られ","position":"catcher","wish":2,"takenBy":"other"}]}""",
        )
        rule.onNodeWithTag("tab-Procedures").performClick()
        rule.onNodeWithText("1年目のトライアウトで入団した選手（2人）").performScrollTo().assertIsDisplayed()
        rule.onNodeWithText("新入り一").performScrollTo().assertIsDisplayed()
        rule.onNodeWithText("交渉1位").performScrollTo().assertIsDisplayed()
        rule.onNodeWithText("自動").performScrollTo().assertIsDisplayed()
    }

    @Test fun backGoesToHomeInsteadOfClosingTheApp() {
        open(""""roster":[]""")
        rule.onNodeWithTag("tab-Games").performClick()
        rule.onNodeWithTag("tab-Games").assertIsSelected()
        // ⚠ 以前は戻るでどのタブからでもアプリが閉じた
        rule.runOnIdle { back!!.onBackPressed() }
        rule.onNodeWithTag("tab-Home").assertIsSelected()
    }

    @Test fun choosingAPackInTheProcedureIsSavedRightAway() {
        val packs = """[{"id":"p1","name":"セットA","counts":{},"ranks":{},"players":[]},{"id":"p2","name":"セットB","counts":{},"ranks":{},"players":[]}]"""
        open(""""roster":[],"phase":{"id":"ph1","kind":"pack_select","packs":$packs,"submission":{"plan":{"packId":"p1"},"ready":false}}""")
        rule.onNodeWithTag("tab-Procedures").performClick()
        rule.onNodeWithTag("decision-bar").assertExists()
        rule.onNodeWithText("セットB").performScrollTo().performClick()
        // ⚠ 中身を見ている間は決定の帯を出さない（帯は選んでいるセットAを指したまま「この内容で決定」を出していた）
        rule.onNodeWithTag("decision-bar").assertDoesNotExist()
        rule.onNodeWithText("このセットにする").performScrollTo().performClick()
        rule.waitUntil(10_000) {
            shadowOf(Looper.getMainLooper()).idle()
            commands.isNotEmpty()
        }
        rule.onNodeWithTag("decision-bar").assertExists()
        // ⚠ 以前は未保存の編集になるだけで、「選択中」と出ても保存されなかった（途中参加の選択は押せば保存される）
        val sent = commands.single()
        assertTrue(sent, sent.contains("\"type\":\"submit\""))
        assertTrue(sent, sent.contains("\"packId\":\"p2\""))
        assertTrue(sent, sent.contains("\"ready\":false"))
    }

    @Test fun savingTheTryoutKeepsTheCandidateList() {
        val candidates = """[{"id":11,"name":"候補一","position":"pitcher"},{"id":12,"name":"候補二","position":"first"}]"""
        open(""""roster":[],"phase":{"id":"ph1","kind":"tryout","candidates":$candidates,"submission":{"plan":{"rankedIds":[11,12],"count":1},"ready":false}}""")
        rule.onNodeWithTag("tab-Procedures").performClick()
        // 候補の側に切り替える（切り替えの字と、候補の見出しの2つに「候補 2人」が出る）
        rule.onNodeWithText("候補 2人").performScrollTo().performClick()
        rule.onAllNodesWithText("候補 2人").assertCountEquals(2)
        rule.onNodeWithText("下書きを保存").performClick()
        rule.waitUntil(10_000) {
            shadowOf(Looper.getMainLooper()).idle()
            commands.isNotEmpty() && !model.busy
        }
        rule.waitForIdle()
        // ⚠ 以前は保存のたびに案を捨てて面を作り直し、候補の絞り込みや件数ごと「獲得予定」の側に戻っていた
        rule.onAllNodesWithText("候補 2人").assertCountEquals(2)
        assertTrue(model.phaseDraft?.dirty == false)
    }

    @Test fun backFromAGameKeepsTheListWhereItWas() {
        val games = (1..30).joinToString(",") { """{"gameId":$it,"date":{"month":5,"day":$it},"home":"team","away":"other","homeScore":1,"awayScore":0}""" }
        open(""""roster":[],"seasonYears":[1],"year":1""", answer = { action -> if (action == "games") """{"year":1,"count":30,"games":[$games]}""" else null })
        rule.onNodeWithTag("tab-Games").performClick()
        rule.onNodeWithText("5/25").performScrollTo().performClick()
        rule.onNodeWithText("‹ 試合結果へ戻る").assertIsDisplayed()
        rule.runOnIdle { back!!.onBackPressed() }
        // ⚠ 以前は一覧とスクロールの位置が詳細の分岐の後ろにあり、戻ると一覧の先頭に戻っていた
        rule.onNodeWithText("5/25").assertIsDisplayed()
    }

    @Test fun newLookIsAlwaysOn() {
        // 新しい見た目はいつも入（2026-11-29 いしだ「新しい見た目で確定、古い見た目削除」）。
        // 順位表に球団マーク、メニューに入／切の項目は無い
        open(
            """"roster":[],"standings":[{"team":"team","wins":2},{"team":"rival","wins":1}],""" +
                """"teamLabels":{"team":{"label":"札幌レッドスターズ","short":"札幌","city":"札幌","nickname":"レッドスターズ"},""" +
                """"rival":{"label":"那覇シーサーズ","short":"那覇","city":"那覇","nickname":"シーサーズ"}}""",
        )
        rule.onNodeWithTag("tab-Games").performClick()
        rule.onNodeWithTag("chip-standings").performClick()
        rule.onAllNodesWithTag("team-mark", useUnmergedTree = true).assertCountEquals(2)
        rule.onNodeWithTag("tab-Home").performClick()
        rule.onAllNodesWithContentDescription("メニュー").onFirst().performClick()
        rule.onAllNodesWithText("新しい見た目", substring = true).assertCountEquals(0)
        rule.onAllNodesWithTag("logo-credit", useUnmergedTree = true).assertCountEquals(1)
    }

    @Test fun oldLookSettingIsForgotten() {
        val prefs = RuntimeEnvironment.getApplication().getSharedPreferences("online", 0)
        prefs.edit().putBoolean("lookOn", false).commit()
        SessionStore(RuntimeEnvironment.getApplication()).forgetLookOn()
        assertTrue(!prefs.contains("lookOn"))
    }

    @Test fun teamLogosAreDrawnAsTeamMarks() {
        // 球団ロゴ: ビューの `teamLabels[].logo` が載っていれば、球団マークの場所にロゴを描く。
        // 形のおかしいロゴの球団は今までのマークのまま（画面は止まらない）
        val logo = """{"layers":[{"k":"shield","c":0,"o":2,"ow":3},{"k":"baseball-bat","y":46,"s":0.6,"c":3},""" +
            """{"k":"text","y":80,"s":0.3,"c":3,"t":"STARS","font":"alfa","arc":-30}],""" +
            """"mini":[{"k":"shield","c":0},{"k":"text","s":1.1,"c":3,"t":"S","font":"graduate"}],"colors":["#0b3d2e","#f4c430","#ffffff"]}"""
        open(
            """"roster":[],"standings":[{"team":"team","wins":2},{"team":"rival","wins":1}],""" +
                """"teamLabels":{"team":{"label":"札幌レッドスターズ","short":"札幌","city":"札幌","nickname":"レッドスターズ","logo":$logo},""" +
                """"rival":{"label":"那覇シーサーズ","short":"那覇","city":"那覇","nickname":"シーサーズ","logo":{"layers":"x"}}}""",
        )
        rule.onNodeWithTag("tab-Games").performClick()
        rule.onNodeWithTag("chip-standings").performClick()
        rule.onAllNodesWithTag("team-mark", useUnmergedTree = true).assertCountEquals(2)
        // 色を選んだ球団は、その色が球団の色になる
        val looks = jp.icenorth.baseball.shared.buildTeamLooks(model.view!!.teamLabels)
        assertEquals("#0b3d2e", looks.getValue("team").c1)
        assertEquals(3, looks.getValue("team").logo?.layers?.size)
        assertNull(looks.getValue("rival").logo)
        // 作者の表示はメニューに出ている
        rule.onNodeWithTag("tab-Home").performClick()
        rule.onAllNodesWithContentDescription("メニュー").onFirst().performClick()
        rule.onAllNodesWithTag("logo-credit", useUnmergedTree = true).assertCountEquals(1)
    }

    @Test fun logoIconsArePackagedWithCredit() {
        // 球団ロゴの絵の形は Web 版と同じファイルを assets に入れてある（`build.gradle.kts`）。作者の表示も一緒に入る
        val app = RuntimeEnvironment.getApplication()
        val icons = jp.icenorth.baseball.app.ui.readLogoIcons(app)
        assertNotNull(icons)
        assertTrue(icons!!.size >= 200)
        assertTrue(icons.getValue("baseball-bat").startsWith("M"))
        val license = app.assets.open("LICENSE-game-icons.txt").use { it.readBytes().decodeToString() }
        assertTrue(license.contains("CC BY 3.0"))
    }

    @Test fun newLookPutsGradeChipsOnStatTable() {
        // 新しい見た目: 成績の数字の頭に S〜F の札（リーグ平均比）。切のときは付けない
        val players = (1..3).map { i ->
            kotlinx.serialization.json.buildJsonObject {
                put("id", kotlinx.serialization.json.JsonPrimitive(i))
                put("name", kotlinx.serialization.json.JsonPrimitive("選手$i"))
                put("position", kotlinx.serialization.json.JsonPrimitive("catcher"))
            }
        }
        val avg = StatColumn("avg", "打率", StatFormat.Rate, get = { 0.25 + (it["id"].toString().toDouble()) / 100 })
        var on by mutableStateOf(true)
        rule.setContent {
            CompositionLocalProvider(LocalLook provides LookState(on = on)) {
                StatTable(
                    players = players,
                    columns = listOf(avg),
                    sortId = "avg",
                    ascending = false,
                    onSort = {},
                    onPlayer = {},
                    grade = { _, _, p -> if (p["id"].toString() == "1") null else 'A' },
                )
            }
        }
        rule.onAllNodesWithTag("rank-chip", useUnmergedTree = true).assertCountEquals(2)
        rule.runOnIdle { on = false }
        rule.onAllNodesWithTag("rank-chip", useUnmergedTree = true).assertCountEquals(0)
    }

    @Test fun turningTheNewLookOnKeepsTheScreenState() {
        // ⚠ 入／切で字の表を差しかえても、中の画面の状態（remember）は消えない（部品の並びを変えないため）
        var on by mutableStateOf(false)
        rule.setContent {
            CompositionLocalProvider(LocalLook provides LookState(on = on)) {
                LookTypography {
                    var count by remember { mutableIntStateOf(0) }
                    Text("押した回数 $count", Modifier.clickable { count++ })
                }
            }
        }
        rule.onNodeWithText("押した回数 0").performClick()
        rule.onNodeWithText("押した回数 1").assertIsDisplayed()
        rule.runOnIdle { on = true }
        rule.onNodeWithText("押した回数 1").assertIsDisplayed()
        rule.runOnIdle { on = false }
        rule.onNodeWithText("押した回数 1").assertIsDisplayed()
    }

    @Test fun newLookChangesOnlyTheFonts() {
        // 入のときの字: 見出しの型は見出しのフォント（太字を作らせない）、本文と札は本文のフォント（日本語＋数字）。大きさは変えない
        val base = Typography()
        val look = lookTypography(base)
        for ((b, l) in listOf(base.titleLarge to look.titleLarge, base.titleSmall to look.titleSmall, base.headlineSmall to look.headlineSmall)) {
            assertEquals(b.fontSize, l.fontSize)
            assertNotNull(l.fontFamily)
            assertEquals(FontSynthesis.None, l.fontSynthesis)
        }
        assertEquals(look.titleLarge.fontFamily, look.headlineMedium.fontFamily)
        assertNotNull(look.bodyMedium.fontFamily)
        assertNotEquals(look.titleLarge.fontFamily, look.bodyMedium.fontFamily)
        assertEquals(look.bodyMedium.fontFamily, look.labelLarge.fontFamily)
        assertEquals(base.bodyMedium.fontSize, look.bodyMedium.fontSize)
        assertNotEquals(base.titleLarge.fontFamily, look.titleLarge.fontFamily)
        assertNotEquals(base.bodyMedium.fontFamily, look.bodyMedium.fontFamily)
    }

    @Test fun backFromTeamPlayersReturnsToTheStandings() {
        open(""""roster":[],"standings":[{"team":"team","wins":2},{"team":"rival","wins":1}]""")
        rule.onNodeWithTag("tab-Games").performClick()
        rule.onNodeWithTag("chip-standings").performClick()
        rule.onNodeWithText("rival").performClick()
        rule.onNodeWithTag("tab-Players").assertIsSelected()
        rule.runOnIdle { assertEquals("rival", model.playersTeam) }
        rule.runOnIdle { back!!.onBackPressed() }
        // ⚠ 以前は戻るでホームへ行き、試合タブも「試合結果」から。見ている球団も他球団のまま残っていた
        rule.onNodeWithTag("tab-Games").assertIsSelected()
        rule.onNodeWithTag("chip-standings").assertIsSelected()
        rule.runOnIdle { assertNull(model.playersTeam) }
    }

    @Test fun turningTheDeviceWhileLoadingAnotherTeamsPlayerStillOpensIt() {
        val gate = CompletableDeferred<Unit>()
        val restoration = StateRestorationTester(rule)
        open(
            """"roster":[],"standings":[{"team":"team","wins":2},{"team":"rival","wins":1}]""",
            gate = gate,
            restoration = restoration,
        ) { action -> if (action == "team") """{"revision":1,"teamName":"rival","roster":[{"id":7,"name":"相手の投手","position":"pitcher"}]}""" else null }
        rule.runOnIdle { model.openPlayerOf("rival", 7, "相手の投手") }
        rule.runOnIdle { assertEquals("相手の投手", model.openingPlayer) }
        // 読み込みの途中で端末を回す（画面を作り直す）。タブは替わっていない
        restoration.emulateSavedInstanceStateRestore()
        gate.complete(Unit)
        // ⚠ 以前は作り直しで「タブを移った」ときと同じく読み込みをやめ、押し直すまで開かなかった
        rule.waitUntil(10_000) {
            shadowOf(Looper.getMainLooper()).idle()
            model.openPlayer != null
        }
        rule.runOnIdle { assertNull(model.openingPlayer) }
    }

    @Test fun situationTipsCanBeReadAgainFromTheMenu() {
        open(""""roster":[{"id":1,"name":"疲れた人","position":"first","fatigue":85}],"lineup":{"battingOrder":[{"playerId":1,"position":"first","battingOrder":1}],"starters":[]}""")
        // 未読なので左下に印が出る
        rule.onNodeWithTag("situation-tips").assertExists()
        rule.onAllNodesWithContentDescription("メニュー").onFirst().performClick()
        rule.onNodeWithText("ゲームのTIPS（いま当てはまる1件）").performClick()
        // ⚠ 印は未読のときだけ出す（いしだ決定）。読んだあとも、当てはまる人はTIPSの一覧の先頭で見直せる
        //    （以前は who を出す入口が印だけで、一度読むと同じ種類のTIPSでは二度と見られなかった）
        rule.onNodeWithText("いまの状態に当てはまるTIPS").assertExists()
        rule.onNodeWithText("疲れた人（疲労85）").assertExists()
        rule.runOnIdle { assertTrue("fielderRest" in model.seenSituationTips) }
    }

    @Test fun planBarKeepsUndoAndSaveAndTucksTheRestInAMenu() {
        open(""""roster":[{"id":1,"name":"選手","position":"first"}],"lineup":{"battingOrder":[{"playerId":1,"position":"first","battingOrder":1}],"starters":[]}""")
        rule.onNodeWithTag("tab-Plan").performClick()
        // ⚠ 以前は「元に戻す・やり直す・保存済み・変更を取り消す・保存」が1行に小さく並んでいた
        rule.onNodeWithText("↶ 元に戻す").assertIsDisplayed()
        rule.onNodeWithText("保存済み").assertIsDisplayed()
        rule.onNodeWithText("↷ やり直す").assertDoesNotExist()
        rule.onNodeWithTag("plan-more").performClick()
        rule.onNodeWithText("↷ やり直す").assertExists()
        rule.onNodeWithText("変更を取り消す").assertExists()
    }

    @Test fun delegatedProcedureShowsTheCoachPlanWithoutDecisions() {
        val roster = """[{"id":1,"name":"出す人","position":"first"},{"id":2,"name":"残す人","position":"second"}]"""
        open(
            """"roster":$roster,"lineup":{"battingOrder":[]},"phase":{"id":"ph1","kind":"contract","delegated":true,"submission":{"plan":{"releaseIds":[]},"ready":true}}""",
            answer = { action -> if (action == "defaults") """{"phaseId":"ph1","plan":{"releaseIds":[1]}}""" else null },
        )
        rule.onNodeWithTag("tab-Procedures").performClick()
        // ⚠ 任せた手続きはサーバーが指導者の案で決める。以前は編集・決定がそのまま出て「決定済み」と出るのに、案は使われなかった
        rule.onNodeWithTag("delegated-bar").assertExists()
        rule.onNodeWithTag("decision-bar").assertDoesNotExist()
        rule.onNodeWithText("この内容で決定").assertDoesNotExist()
        rule.onNodeWithText("下書きを保存").assertDoesNotExist()
        // 見せるのは指導者の案（標準案）。自分の提出（退団なし）ではない
        rule.onNodeWithText("解雇する選手（1人）").assertExists()
        rule.onNodeWithText("指導者の画面へ").performClick()
        rule.onNodeWithTag("tab-Plan").assertIsSelected()
        rule.onNodeWithTag("chip-Staff").assertIsSelected()
    }

    @Test fun delegatingAsTheLastOneAsksBeforeTheProcedureIsDecided() {
        val staff = """"staff":{"modeOptions":[{"value":"self","label":"自分で"},{"value":"advice","label":"意見を聞く"},{"value":"delegate","label":"任せる"}],""" +
            """"modes":[{"key":"tryout","label":"トライアウト","mode":"advice","effective":"advice","ownerLabel":"監督"}]}"""
        // 1人リーグのトライアウト（待たれているのは自分だけ）。任せると、サーバーはその場で指導者の案で決めて次へ進む
        // ⚠ 名簿は1人入れる。空だと編成タブは「名簿が決まると編集できます」だけになり、指導者の札が出ない
        val base = """"roster":[{"id":1,"name":"選手","position":"first"}],"lineup":{"battingOrder":[]},"members":[{"teamName":"team","ready":false}],$staff"""
        open(
            """$base,"phase":{"id":"ph1","kind":"tryout"}""",
            answer = { action -> if (action == "command") """{"view":{"revision":2,"teamName":"team","writable":true,$base}}""" else null },
        )
        rule.onNodeWithTag("tab-Plan").performClick()
        rule.onNodeWithTag("chip-Staff").performScrollTo().performClick()
        rule.onNodeWithText("任せる").performScrollTo().performClick()
        rule.onNodeWithText("任せ方を保存").performScrollTo().performClick()
        // ⚠ 以前は確認なしに送り、取り消せないトライアウトの指名がその場で決まっていた。知らせも「任せ方を変えました」だけ
        val question = "いま決めていないのはあなただけです。任せると、この場でトライアウトが指導者の案で決まり、取り消せません。任せますか？"
        rule.onNodeWithText(question).assertExists()
        rule.onNodeWithText("やめる").performClick()
        rule.onNodeWithText(question).assertDoesNotExist()
        rule.runOnIdle { assertTrue(commands.isEmpty()) }
        rule.onNodeWithText("任せ方を保存").performScrollTo().performClick()
        rule.onNodeWithTag("delegation-confirm").performClick()
        rule.waitUntil(10_000) {
            shadowOf(Looper.getMainLooper()).idle()
            rule.onAllNodesWithText("任せ方を変えました。トライアウトは指導者の案で決まりました").fetchSemanticsNodes().isNotEmpty()
        }
        val sent = commands.single()
        assertTrue(sent, sent.contains("\"type\":\"staffModes\""))
        assertTrue(sent, sent.contains("\"tryout\":\"delegate\""))
    }

    @Test fun coachPlanNoteShowsOnlyWhileThePlanIsTheCoaches() {
        val roster = """[{"id":1,"name":"出す人","position":"first"},{"id":2,"name":"残す人","position":"second"}]"""
        val note = "照屋監督の案です。変えてから決定できます"
        val defaults: (String) -> String? = { action -> if (action == "defaults") """{"phaseId":"ph1","plan":{"releaseIds":[1]}}""" else null }
        // 開いたとき（指導者の案のまま・まだ出していない）は出す
        open(""""roster":$roster,"lineup":{"battingOrder":[]},"phase":{"id":"ph1","kind":"contract","planBy":{"text":"$note"}}""", answer = defaults)
        rule.onNodeWithTag("tab-Procedures").performClick()
        rule.onNodeWithText("解雇する選手（1人）").assertExists()
        rule.onNodeWithText(note).assertExists()
    }

    @Test fun contractRowOpensWordedActionsBelow() {
        val roster = """[{"id":1,"name":"出す人","position":"first"},{"id":2,"name":"残す人","position":"second"}]"""
        open(
            """"roster":$roster,"lineup":{"battingOrder":[]},"phase":{"id":"ph1","kind":"contract"}""",
            answer = { action -> if (action == "defaults") """{"phaseId":"ph1","plan":{"releaseIds":[]}}""" else null },
        )
        rule.onNodeWithTag("tab-Procedures").performClick()
        rule.onNodeWithText("解雇する選手（0人）").assertExists()
        // ⚠ 以前は行の右に「解雇」「投C」「野C」の小さな札が並んでいた。行を押すと、下に操作が言葉で開く
        rule.onNodeWithTag("contract-actions").assertDoesNotExist()
        // ⚠ 行の右端の札は、テストの小さい画面では座標の performClick が当たらない（#85 から落ちていた）。押す動作で押す。
        //    ⚠ 印（contract-row-1）の付いた Row 自体には押す動作が無い（押せるのは外側の枠 `rowClick`）ので、
        //    印を中に持つ押せる枠を探して押す（2026-11-29 監査。印の node に OnClick を頼んで落ちていた）
        rule.onNode(hasClickAction() and hasAnyDescendant(hasTestTag("contract-row-1")), useUnmergedTree = true)
            .performSemanticsAction(SemanticsActions.OnClick)
        rule.onNodeWithText("投手コーチに打診").assertExists()
        rule.onNodeWithText("野手コーチに打診").assertExists()
        rule.onNodeWithText("解雇する").performSemanticsAction(SemanticsActions.OnClick)
        rule.onNodeWithText("解雇する選手（1人）").assertExists()
        rule.onNodeWithText("解雇予定").assertExists()
        rule.onNodeWithText("解雇を取り消す").assertExists()
        // もう一度行を押すと閉じる
        rule.onNode(hasClickAction() and hasAnyDescendant(hasTestTag("contract-row-1")), useUnmergedTree = true)
            .performSemanticsAction(SemanticsActions.OnClick)
        rule.onNodeWithTag("contract-actions").assertDoesNotExist()
    }

    @Test fun coachPlanNoteIsGoneAfterDeciding() {
        val roster = """[{"id":1,"name":"出す人","position":"first"},{"id":2,"name":"残す人","position":"second"}]"""
        val note = "照屋監督の案です。変えてから決定できます"
        // ⚠ 自分で選び直して決定したあとも残り、決定した中身が指導者の案に読めた（Web の再監査 F18 と同じ直し）
        open(
            """"roster":$roster,"lineup":{"battingOrder":[]},"phase":{"id":"ph1","kind":"contract","planBy":{"text":"$note"},"submission":{"plan":{"releaseIds":[]},"ready":true}}""",
            answer = { action -> if (action == "defaults") """{"phaseId":"ph1","plan":{"releaseIds":[1]}}""" else null },
        )
        rule.onNodeWithTag("tab-Procedures").performClick()
        rule.onNodeWithText("解雇する選手（0人）").assertExists()
        rule.onNodeWithText(note).assertDoesNotExist()
    }

    @Test fun homePaperTellsWhenANewerAppIsOut() {
        // 版の分からない所（git の無い手元）で作ったときは確かめない
        assumeTrue(BuildConfig.APP_COMMIT.isNotEmpty())
        open(""""roster":[]""", LatestApp("0".repeat(40), "2099-01-01T00:00:00Z"))
        rule.onNodeWithText("新しいアプリが出ています").assertExists()
    }

    @Test fun homePaperSaysNothingWhenTheAppIsLatest() {
        assumeTrue(BuildConfig.APP_COMMIT.isNotEmpty())
        open(""""roster":[]""", LatestApp(BuildConfig.APP_COMMIT, BuildConfig.APP_COMMIT_TIME))
        rule.onNodeWithText("新しいアプリが出ています").assertDoesNotExist()
        rule.onNodeWithText("試作版のアプリ").assertDoesNotExist()
    }
}
