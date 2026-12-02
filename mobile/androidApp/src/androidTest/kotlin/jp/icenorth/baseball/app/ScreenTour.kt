package jp.icenorth.baseball.app

import android.graphics.Bitmap
import android.util.Log
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.isRoot
import android.Manifest
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.rule.GrantPermissionRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeUp
import androidx.compose.ui.test.swipeDown
import androidx.lifecycle.ViewModelProvider
import androidx.test.espresso.Espresso
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import jp.icenorth.baseball.app.ui.TradeDraft
import jp.icenorth.baseball.app.ui.TradeStep
import jp.icenorth.baseball.shared.at
import jp.icenorth.baseball.shared.list
import jp.icenorth.baseball.shared.obj
import jp.icenorth.baseball.shared.str
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/**
 * 画面の見回り（CI の screens ジョブ）。開発サーバー（server/dev.mjs）に「プレイヤー1」で入り、
 * 全タブ・シート・手続きを開いてスクショを撮る。撮れなかった所は飛ばして続ける（落とさない）。
 *   引数 stage … 撮る場面の名前（ファイル名の頭に付く。pack / camp / running / contract / tryout）
 * スクショはアプリの files/shots/ に置き、ワークフローが run-as で取り出す。
 */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class ScreenTour {
    // ⚠ 通知の許可を先に与えておく（ログインのあとに許可の窓が出て、スクショを隠すため）
    @get:Rule(order = 0)
    val notify: GrantPermissionRule = GrantPermissionRule.grant(Manifest.permission.POST_NOTIFICATIONS)

    @get:Rule(order = 1)
    val rule = createAndroidComposeRule<MainActivity>()

    private val stage = InstrumentationRegistry.getArguments().getString("stage") ?: "running"
    private val endpoint = InstrumentationRegistry.getArguments().getString("endpoint") ?: "http://10.0.2.2:3002/"
    private var count = 0
    private lateinit var model: AppViewModel

    private fun pause(ms: Long = 1200) {
        rule.waitForIdle()
        Thread.sleep(ms)
        rule.waitForIdle()
    }

    private fun shot(name: String) {
        pause(600)
        val bitmap = InstrumentationRegistry.getInstrumentation().uiAutomation.takeScreenshot() ?: return
        val dir = File(rule.activity.filesDir, "shots").apply { mkdirs() }
        val file = File(dir, "%s-%02d-%s.png".format(stage, ++count, name))
        file.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
        Log.i("ScreenTour", "shot ${file.name}")
    }

    /** 失敗しても見回りを続ける（どこで撮れなかったかはログに残す） */
    private fun step(label: String, block: () -> Unit) {
        runCatching(block).onFailure { Log.w("ScreenTour", "skip $label: ${it.message}") }
    }

    private fun tab(name: String) {
        rule.onNodeWithTag("tab-$name").performClick()
        pause(2500)
    }

    private fun click(text: String, substring: Boolean = false) {
        rule.onAllNodesWithText(text, substring = substring).onFirst().performClick()
        pause()
    }

    /** @param tag 送る所。シート（別の窓）は画面の根を送っても動かないので、その中の印で送る */
    private fun scroll(times: Int = 1, tag: String? = null) {
        repeat(times) {
            val node = if (tag != null) rule.onAllNodesWithTag(tag).onFirst() else rule.onAllNodes(isRoot()).onFirst()
            node.performTouchInput { swipeUp(startY = bottom * 0.75f, endY = top + height * 0.2f) }
            pause(500)
        }
    }

    /** 小分けの切り替え（ChipTabs）を鍵で押す。⚠ 文字で押すと同じ字を含むボタンに当たる（「野手」→一括の「野手 打撃練習」） */
    private fun chip(key: String) {
        rule.onAllNodesWithTag("chip-$key").onFirst().performScrollTo().performClick()
        pause()
    }

    /** いちばん上まで戻す（長いホームを下まで撮ったあと、上のメニューに触れるように） */
    private fun toTop() {
        repeat(4) {
            rule.onAllNodes(isRoot()).onFirst().performTouchInput { swipeDown(startY = top + height * 0.2f, endY = bottom * 0.75f) }
            pause(300)
        }
    }

    private fun back() {
        Espresso.pressBackUnconditionally()
        pause()
    }

    /** 上から順に撮り、数回スクロールして下も撮る */
    private fun page(name: String, scrolls: Int = 2, tag: String? = null) {
        shot(name)
        repeat(scrolls) { i ->
            step("$name scroll") { scroll(tag = tag); shot("$name-${i + 2}") }
        }
    }

    @Test
    fun tour() {
        model = ViewModelProvider(rule.activity)[AppViewModel::class.java]
        rule.runOnUiThread { model.logout() }
        pause()
        if (stage == "pack") shot("login")
        rule.runOnUiThread {
            model.changeEndpoint(endpoint)
            model.localLogin("player1")
        }
        rule.waitUntil(90_000) { model.view != null && !model.busy }
        pause(3000)
        val view = model.view!!

        rule.runOnUiThread { model.changeHomeStyle("Paper"); model.changeHomePaper("Local") }
        pause()
        // 速報再生（結果を伏せたカード → 回ごとに点を出す → 最後まで）。カードが無い段（試合前）は飛ばす
        // ⚠ 紙面より先に見る。速報を見るまでは紙面も結果を伏せる（home-sealed）ので、先に見ないと紙面の写真が伏せたままになる
        step("quick replay") {
            if (jp.icenorth.baseball.shared.quickPending(model.view!!, model.quickSeen) == null) return@step
            toTop()
            shot("home-sealed")
            click("速報で見る")
            pause(2500)
            shot("home-quick-replay")
            click("最後まで")
            shot("home-quick-replay-end")
            back()
            pause()
        }
        page("home", scrolls = 3)
        // 新聞風の2面（チーム面）・3面（記録面）。試合の無い段（面の切り替えが無い）は飛ばす
        listOf("2面 チーム" to "home-page2", "3面 記録" to "home-page3").forEach { (tab, name) ->
            step(name) {
                toTop()
                click(tab)
                pause(1200)
                page(name, scrolls = 3)
            }
        }
        step("home-page1") { toTop(); click("1面"); pause() }
        // 全国紙（リーグ全体の紙面）
        step("home-national") {
            rule.runOnUiThread { model.changeHomePaper("National") }
            pause(1500)
            toTop()
            page("home-national", scrolls = 2)
            rule.runOnUiThread { model.changeHomePaper("Local") }
            pause()
            toTop()
        }
        // ホームの見た目の切り替え（新聞風・ネットニュース風・通常。中身は同じ記事）
        listOf("Web" to "home-web", "Plain" to "home-plain").forEach { (style, name) ->
            step(name) {
                rule.runOnUiThread { model.changeHomeStyle(style) }
                pause(1500)
                toTop()
                page(name, scrolls = 2)
            }
        }
        rule.runOnUiThread { model.changeHomeStyle("Paper") }
        pause()
        // ⚠ 下まで撮ったままだと題字のメニューが画面の外で押せず、続く「戻る」でアプリが閉じて以降が撮れなかった
        step("menu") { toTop(); rule.onAllNodes(androidx.compose.ui.test.hasContentDescription("メニュー")).onFirst().performClick(); shot("home-menu"); back() }
        step("back-issues") { toTop(); rule.onAllNodes(androidx.compose.ui.test.hasContentDescription("メニュー")).onFirst().performClick(); pause(); click("過去の見出し"); shot("home-back-issues"); back() }
        // あなたへのお知らせ（トレードの返事・挑戦状・おるすばんなど）
        step("inbox") { toTop(); rule.onAllNodes(androidx.compose.ui.test.hasContentDescription("メニュー")).onFirst().performClick(); pause(); click("あなたへのお知らせ", substring = true); shot("home-inbox"); back() }

        when (stage) {
            "running" -> {
                tab("Games")
                page("games", scrolls = 1)
                step("game detail") {
                    // ⚠ 一覧は「続きを表示」で長くなったので、下へ送ったあとは1行目が画面の外にある。先に見える所へ送る
                    rule.onAllNodesWithTag("game-row").onFirst().performScrollTo().performClick()
                    pause(2500)
                    page("game-detail", scrolls = 2)
                    back()
                }
                // ⚠ 詳細から戻ると一覧は開く前の位置のまま（先頭には戻らない）。上の切り替えは画面の外なので先に上まで戻す
                step("league games") { toTop(); click("リーグ全体"); pause(2000); shot("games-league") }
                step("standings") { click("順位表"); page("games-standings", scrolls = 1) }
                step("leaders") { click("タイトル"); shot("games-leaders") }
                step("news") { click("リーグ便り"); shot("games-news") }
                // リーグ史（過去の順位・プロ入り・取引・通算と能力のランキング・表彰。先方要望 2026-11-20）
                step("league history") {
                    // ⚠ 切り替えは一覧の上（送った後は画面の外）。先に上まで戻す
                    toTop(); chip("history"); pause(1500); page("games-history-standings", scrolls = 1)
                    listOf("pro", "moves", "careers", "ability", "honors").forEach { key ->
                        step("league history $key") { chip(key); pause(2500); page("games-history-$key", scrolls = 1) }
                    }
                    chip("results")
                }

                // 選手タブ＝チーム分析（能力のレーダー・スタメン・守備・今季・通算・年齢）
                tab("Players")
                page("players-overview", scrolls = 2)
                step("players lineup") { chip("Lineup"); pause(1500); page("players-lineup", scrolls = 1) }
                step("players defense") { chip("Defense"); pause(1500); page("players-defense", scrolls = 1) }
                step("players ages") { chip("Ages"); pause(1500); page("players-ages", scrolls = 1) }
                chip("Season")
                page("players-batting", scrolls = 1)
                step("pitching stats") { click("投球"); page("players-pitching", scrolls = 1) }
                step("player sheet") {
                    // ⚠ 名前の文字を押して開くと、撮れていなかった（同じ名前の別の表示に当たる）。モデルから直接開く
                    val first = model.raw?.at("roster").list().mapNotNull { it.obj() }.first { it.at("position").str() != "pitcher" }
                    rule.runOnUiThread { model.openPlayer = first }
                    pause(2500)
                    // ⚠ 以前は画面の根を送っていて、シートが動かず同じ絵が3枚撮れていた
                    page("player-sheet", scrolls = 2, tag = "player-sheet")
                    // 能力を押すと、何にどう効くかが出る（いしだ指摘 2026-11-08）
                    step("ability help") { click("体幹", substring = true); shot("player-sheet-help") }
                    rule.runOnUiThread { model.openPlayer = null }
                    pause()
                }
                step("career") { chip("Career"); pause(2500); page("players-career", scrolls = 1) }

                // 選手の詳細から「この選手でトレードを考える」（他球団の選手）
                step("sheet trade") {
                    chip("Season")
                    val other = model.raw!!.at("teamNames").list().mapNotNull { it.str() }.first { it != view.teamName }
                    rule.runOnUiThread { model.playersTeam = other }
                    pause(3500)
                    val id = model.rosterTeams.entries.firstOrNull { it.value == other }?.key
                    if (id != null) rule.runOnUiThread { model.openPlayerOf(other, id, null) }
                    pause(2500)
                    shot("player-sheet-other")
                    rule.runOnUiThread { model.openPlayer = null; model.playersTeam = null }
                    pause()
                }

                tab("Plan")
                // 既定は名前と成績の2段。「成績のみ」を押すと能力の段も出る（いしだ 2026-11-13）
                page("plan-order", scrolls = 3)
                step("order detail") {
                    repeat(5) { rule.onAllNodes(isRoot()).onFirst().performTouchInput { swipeDown(startY = top + height * 0.25f, endY = bottom * 0.85f) } }
                    pause()
                    rule.onAllNodesWithTag("lineup-detail").onFirst().performClick()
                    pause()
                    page("plan-order-detail", scrolls = 1)
                    repeat(3) { rule.onAllNodes(isRoot()).onFirst().performTouchInput { swipeDown(startY = top + height * 0.25f, endY = bottom * 0.85f) } }
                    pause()
                    rule.onAllNodesWithTag("lineup-detail").onFirst().performClick()
                    pause()
                }
                // 行を選ぶと、ほかの行に入れ替えたときの適性が出る（別のシートは開かない）
                step("order pick") {
                    repeat(5) { rule.onAllNodes(isRoot()).onFirst().performTouchInput { swipeDown(startY = top + height * 0.25f, endY = bottom * 0.85f) } }
                    pause()
                    val first = model.plan?.present?.slots?.firstOrNull()?.playerId
                    val name = view.roster.firstOrNull { it.id == first }?.name
                    if (name != null) click(name, substring = true)
                    page("plan-order-picked", scrolls = 3)
                    click("やめる")
                }
                step("pitching") { click("投手起用"); page("plan-pitching", scrolls = 2) }
                step("role sheet") {
                    repeat(3) { rule.onAllNodes(isRoot()).onFirst().performTouchInput { swipeDown(startY = top + height * 0.25f, endY = bottom * 0.85f) } }
                    pause()
                    val starter = model.plan?.present?.pitching?.starters?.firstOrNull()
                    val name = view.roster.firstOrNull { it.id == starter }?.name
                    if (name != null) click(name, substring = true)
                    shot("plan-role-sheet")
                    back()
                }
                step("tactics") { click("方針・采配"); page("plan-tactics", scrolls = 2) }
                // 指導者（首脳陣・任せ方・采配の実際の動き）。以前は撮っていなかった
                step("staff") { chip("Staff"); pause(2000); page("plan-staff", scrolls = 3) }
                // 指導者の人物の小窓（名前を押す。詳細能力・これまでの指導チームと役職・主な指導選手）
                step("coach dialog") {
                    toTop()
                    rule.onAllNodesWithTag("coach-name").onFirst().performScrollTo().performClick()
                    pause()
                    page("plan-staff-coach", scrolls = 2, tag = "coach-dialog")
                    back()
                }

                tab("Procedures")
                page("procedures", scrolls = 4)
                // トレード: 補強から探す → 候補 → 選手 → 確認の段（送らずに閉じる）
                step("trade") {
                    rule.runOnUiThread { model.procTrade = true }
                    pause(6000) // 各球団の名簿を読む
                    page("trade", scrolls = 1)
                    toTop()
                    rule.onAllNodesWithTag("slot-short").onFirst().performScrollTo().performClick()
                    pause(2500)
                    page("trade-search-short", scrolls = 1)
                    chip("sp")
                    pause(1500)
                    shot("trade-search-sp")
                    chip("surplus")
                    pause(1500)
                    shot("trade-surplus")
                    // 球団から選ぶ流れ
                    rule.runOnUiThread { model.tradeDraft = TradeDraft() }
                    pause(1500)
                    shot("trade-partner")
                    val partner = model.raw!!.at("teamNames").list().mapNotNull { it.str() }.first { it != view.teamName }
                    rule.runOnUiThread { model.tradeDraft = TradeDraft(partner = partner, step = TradeStep.Players) }
                    pause(3000)
                    // 相手の投手の1人目をもらい、起用していない自球団の投手を出す
                    click("値")
                    val usage = jp.icenorth.baseball.shared.TeamUsage.from(view.lineup)
                    val give = view.roster.firstOrNull { it.isPitcher && it.id !in usage.lineupIds }?.id
                    if (give != null) rule.runOnUiThread { model.tradeDraft = model.tradeDraft?.copy(give = setOf(give)) }
                    pause(1500)
                    shot("trade-players")
                    click("確認へ")
                    page("trade-confirm", scrolls = 2)
                    rule.runOnUiThread { model.tradeDraft = null; model.procTrade = false }
                    pause()
                }
                // 練習試合（挑戦状）と予告先発
                step("exhibition") {
                    rule.runOnUiThread { model.procFace = "Exhibition" }
                    pause(2000)
                    toTop()
                    page("procedures-exhibition", scrolls = 1)
                }
                step("starters") {
                    rule.runOnUiThread { model.procFace = "Starters" }
                    pause(2000)
                    toTop()
                    page("procedures-starters", scrolls = 1)
                }
                rule.runOnUiThread { model.procFace = "Current" }
                pause()
            }
            else -> {
                tab("Procedures")
                page("procedures", scrolls = 5)
                // ⚠ 以前は「野手」の文字で押していて、一括の「野手 打撃練習」に当たり、野手のカードが撮れていなかった
                if (stage == "camp") step("camp group") { chip("infield"); page("procedures-camp-fielders", scrolls = 1) }
                if (stage == "tryout") step("tryout weights") { click("開く"); page("procedures-tryout-weights", scrolls = 1) }
                // 候補の側（獲得予定と切り替える）・初期メンバーのセットの中身
                if (stage == "tryout") step("tryout pool") { click("候補 ", substring = true); page("procedures-tryout-pool", scrolls = 1) }
                if (stage == "pack") step("pack detail") { rule.onAllNodesWithText("セット2").onFirst().performScrollTo().performClick(); pause(); page("procedures-pack-detail", scrolls = 1); back() }
                tab("Games")
                step("news") { click("リーグ便り"); page("games-news", scrolls = 1) }
                tab("Plan")
                page("plan-order", scrolls = 0)
                tab("Players")
                page("players", scrolls = 0)
            }
        }
        step("rename") {
            tab("Home")
            toTop()
            rule.onAllNodes(androidx.compose.ui.test.hasContentDescription("メニュー")).onFirst().performClick()
            pause()
            click("球団名", substring = true)
            shot("rename-dialog")
            back()
        }
        // 球団史・記録（上に球団の歩みの折れ線。先方要望 2026-11-20）
        if (stage == "running") step("chronicle") {
            rule.onAllNodes(androidx.compose.ui.test.hasContentDescription("メニュー")).onFirst().performClick()
            pause()
            click("球団史・記録")
            pause(2500)
            rule.onAllNodesWithTag("history-chart").onFirst().performClick()
            shot("home-chronicle")
            back()
        }
        // 新しい見た目（いつも入）: 球団マーク・選手と指導者の顔・調子の顔・段位の字・今日の一戦・打席速報。主な画面を撮る
        if (stage == "running") step("look") {
            rule.runOnUiThread { model.changeHomeStyle("Paper") }
            tab("Home")
            toTop()
            shot("look-home")
            step("look menu") { rule.onAllNodes(androidx.compose.ui.test.hasContentDescription("メニュー")).onFirst().performClick(); shot("look-home-menu"); back() }
            tab("Games")
            step("look games") { toTop(); chip("results"); pause(1500); shot("look-games") }
            step("look game detail") {
                rule.onAllNodesWithTag("game-row").onFirst().performScrollTo().performClick()
                pause(2500)
                shot("look-game-detail")
                // 打席速報（版20からの試合だけ）。3打席送って撮る
                step("look game live") {
                    click("打席速報")
                    pause(1500)
                    repeat(3) { rule.onAllNodesWithText("次の打席 ▶").onFirst().performScrollTo().performClick(); pause(400) }
                    toTop()
                    page("look-game-live", scrolls = 1)
                }
                back()
            }
            step("look standings") { toTop(); click("順位表"); shot("look-standings") }
            tab("Players")
            step("look players") { chip("Season"); pause(1500); shot("look-players-batting") }
            step("look player sheet") {
                val first = model.raw?.at("roster").list().mapNotNull { it.obj() }.first { it.at("position").str() != "pitcher" }
                rule.runOnUiThread { model.openPlayer = first }
                pause(2500)
                page("look-player-sheet", scrolls = 1, tag = "player-sheet")
                rule.runOnUiThread { model.openPlayer = null }
                pause()
            }
            tab("Plan")
            step("look order") { toTop(); page("look-plan-order", scrolls = 1) }
            step("look pitching") { toTop(); click("投手起用"); shot("look-plan-pitching") }
            step("look staff") { chip("Staff"); pause(2000); page("look-plan-staff", scrolls = 1) }
            pause()
        }
        Log.i("ScreenTour", "done $stage: $count shots")
    }

}
