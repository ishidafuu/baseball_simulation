package jp.icenorth.baseball.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import jp.icenorth.baseball.shared.paperNameIndex
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import jp.icenorth.baseball.app.AppViewModel
import jp.icenorth.baseball.app.ResultNotifier
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.MoreVert
import android.Manifest
import android.content.Intent
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.material3.DropdownMenu
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import jp.icenorth.baseball.app.ShareImage
import kotlinx.coroutines.launch
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.runtime.mutableStateOf
import jp.icenorth.baseball.shared.packWaiting
import jp.icenorth.baseball.shared.CAMP_ROUNDS
import jp.icenorth.baseball.shared.PHASE_LABELS
import jp.icenorth.baseball.shared.at
import jp.icenorth.baseball.shared.proDraftOfYear
import jp.icenorth.baseball.shared.NameRef
import jp.icenorth.baseball.shared.bool
import jp.icenorth.baseball.shared.int
import jp.icenorth.baseball.shared.list
import jp.icenorth.baseball.shared.str
import kotlinx.serialization.json.JsonObject
import jp.icenorth.baseball.shared.GameResult
import jp.icenorth.baseball.shared.LeagueView
import jp.icenorth.baseball.shared.buildFrontPage
import jp.icenorth.baseball.shared.buildNationalPage
import jp.icenorth.baseball.shared.quickPending
import jp.icenorth.baseball.shared.sealedForQuick
import jp.icenorth.baseball.shared.BackIssue
import jp.icenorth.baseball.shared.TeamChronicle
import jp.icenorth.baseball.shared.historyPoints
import jp.icenorth.baseball.shared.ChronicleView
import jp.icenorth.baseball.shared.OwnerRecord
import jp.icenorth.baseball.shared.teamFaceLines
import jp.icenorth.baseball.shared.proDraftedHead
import jp.icenorth.baseball.shared.proDraftedBody
import jp.icenorth.baseball.shared.honorRows
import jp.icenorth.baseball.shared.proDraftedAfter
import jp.icenorth.baseball.shared.TEAM_RECORD_ROWS
import jp.icenorth.baseball.shared.careerRecordLine
import jp.icenorth.baseball.shared.historyLine
import jp.icenorth.baseball.shared.milestoneLine
import jp.icenorth.baseball.shared.retiredHead
import jp.icenorth.baseball.shared.teamMoveLine
import jp.icenorth.baseball.shared.seasonRecordLine
import jp.icenorth.baseball.shared.obj
import jp.icenorth.baseball.shared.teamShort
import jp.icenorth.baseball.shared.backIssueKey
import jp.icenorth.baseball.shared.backIssuesOf
import jp.icenorth.baseball.shared.Player
import jp.icenorth.baseball.shared.OnlineJson
import androidx.compose.material3.FilterChip
import androidx.compose.material3.AlertDialog
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.items
import jp.icenorth.baseball.shared.appVersionArticle
import jp.icenorth.baseball.shared.APP_DOWNLOAD_URL
import jp.icenorth.baseball.shared.LINK_APP_UPDATE
import androidx.compose.ui.platform.LocalUriHandler
import jp.icenorth.baseball.shared.loadOwnHistory
import jp.icenorth.baseball.shared.OWN_HISTORY_PAGE
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import androidx.compose.runtime.SideEffect
import jp.icenorth.baseball.shared.FrontPage
import jp.icenorth.baseball.shared.GAME_TIPS
import jp.icenorth.baseball.shared.LINK_GAMES
import jp.icenorth.baseball.shared.LINK_LINEUP
import jp.icenorth.baseball.shared.LINK_TIPS
import androidx.compose.material3.HorizontalDivider


@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(
    model: AppViewModel,
    onOpenLineup: () -> Unit,
    onOpenProcedures: () -> Unit,
    onRename: () -> Unit,
    onOpenGames: () -> Unit = {},
    onOpenTips: () -> Unit = {},
    /** 今のスタメン・ローテに当てはまるTIPSの数（メニューの「ゲームのTIPS」に添える） */
    tipsNow: Int = 0,
) {
    val view = model.view
    PullToRefreshBox(
        isRefreshing = model.refreshing,
        onRefresh = { model.reload(pull = true) },
        modifier = Modifier.fillMaxSize(),
    ) {
        if (view == null) {
            // ⚠ 読めなかったら理由と「読み直す」を出す（以前は「読み込み中…」のまま止まった）
            val failure = model.loadFailure
            Box(Modifier.fillMaxSize().padding(24.dp), contentAlignment = Alignment.Center) {
                if (failure != null) LoadFailed(failure, onRetry = { model.reload(pull = true) }) else Text("読み込み中…")
            }
            return@PullToRefreshBox
        }
        if (view.setupRequired || view.teamName == null) {
            NotJoined(model)
            return@PullToRefreshBox
        }
        val team = view.teamName.orEmpty() // 上で参加前（null）は返している
        // 1面の主役を書くため、自球団の最新の試合の詳細を読む（終わった試合は変わらないので一度読めば使い回す）。
        // 連勝・連敗と対戦成績のため、今季の自球団の試合も読む（ビューには直近の数試合しか無い）
        val last = view.results.lastOrNull { it.home == team || it.away == team }
        var lastGame by remember { mutableStateOf<JsonObject?>(null) }
        var history by remember { mutableStateOf<Pair<List<GameResult>, Boolean>?>(null) }
        // 次の相手の名簿（地元紙の「警戒警報」）。読めなければ記事を出さないだけ
        val next = view.nextGames.firstOrNull { it.home == team || it.away == team }
        val oppName = next?.let { if (it.home == team) it.away else it.home }
        var opponent by remember(oppName) { mutableStateOf<List<Player>?>(null) }
        LaunchedEffect(oppName, view.revision) {
            val name = oppName ?: return@LaunchedEffect
            opponent = runCatching {
                model.read("team", mapOf("team" to name)).at("roster").list().mapNotNull { e ->
                    runCatching { OnlineJson.decodeFromJsonElement(Player.serializer(), e) }.getOrNull()
                }
            }.onFailure { if (it is kotlinx.coroutines.CancellationException) throw it }.getOrNull()
        }
        // ⚠ 読み終わるまで紙面を作り直さない（詳細の無い紙面を出してから差し替えると、見出しが一瞬で変わって見えた）
        var ready by remember(last?.gameId) { mutableStateOf(last?.gameId == null) }
        LaunchedEffect(last?.gameId, view.year) {
            val id = last?.gameId ?: return@LaunchedEffect
            val year = "${view.year ?: ""}"
            // ⚠ 2つは同時に読む（順に読むと待ち時間が足し算になる）
            coroutineScope {
                val game = async {
                    runCatching { model.read("game", mapOf("id" to "$id", "year" to year)) }
                        .onFailure { if (it is kotlinx.coroutines.CancellationException) throw it }
                        .getOrNull()
                }
                val games = async {
                    runCatching {
                        loadOwnHistory(team) { page ->
                            model.read("games", mapOf("year" to year, "page" to "$page", "scope" to "own", "size" to "$OWN_HISTORY_PAGE"))
                        }
                    }
                        .onFailure { if (it is kotlinx.coroutines.CancellationException) throw it }
                        .getOrNull()
                }
                lastGame = game.await()
                history = games.await()
            }
            ready = true
        }
        // TIPS は紙面のコラムに1本（ホームを開くたびに選び直す。いしだの指定「ホームを表示するたびにランダムで1つ」）
        val tip = remember { GAME_TIPS.random() }
        val alerts = pendingAlerts(view, model.raw)
        // 入っているアプリが最新か（いしだの指定: 紙面の記事で知らせる）
        val app = remember(model.latestApp) { appVersionArticle(model.appBuild, model.latestApp) }
        var shown by remember { mutableStateOf<FrontPage?>(null) }
        val built = if (ready) {
            remember(view, model.raw, lastGame, history, tip, alerts, app, opponent) {
                buildFrontPage(
                    view, model.raw, lastGame, alerts,
                    column = FrontPage.Article("コラム", tip.title, tip.body, LINK_TIPS),
                    history = history?.first,
                    historyComplete = history?.second == true,
                    app = app,
                    opponent = opponent,
                )
            }
        } else null
        SideEffect { if (built != null) shown = built }
        val localPage = built ?: shown
        if (localPage == null) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { Text("紙面を刷っています…") }
            return@PullToRefreshBox
        }
        // 全国紙（リーグ全体を中立に）。題字の下の行は地元紙と同じ
        val national = remember(localPage, view, model.raw) { buildNationalPage(view, model.raw, localPage) }
        val paper = FrontPage.Paper.entries.firstOrNull { it.name == model.homePaper } ?: FrontPage.Paper.Local
        // 速報をまだ見ていない間は、紙面も結果を伏せる（いしだの決定 2026-11-15。速報は押して見るまで伏せる作り）
        val sealed = quickPending(view, model.quickSeen) != null
        val page = (if (paper == FrontPage.Paper.National) national else localPage).let { if (sealed) it.sealedForQuick() else it }
        // バックナンバー（その日の両紙の見出しを端末に残す）。球団ごとに分ける（別のアカウントの見出しを混ぜない）
        // ⚠ 伏せている間は残さない（バックナンバーから結果が分かってしまう）。見たあとに残す
        LaunchedEffect(localPage.headline, national.headline, sealed) {
            if (!sealed) backIssueKey(view)?.let { key -> model.recordBackIssue(BackIssue(key, localPage.issue, localPage.headline, national.headline, team)) }
        }
        var showBack by remember { mutableStateOf(false) }
        if (showBack) BackNumberDialog(backIssuesOf(model.backIssues, team), localPage.title) { showBack = false }
        var showChronicle by remember { mutableStateOf(false) }
        if (showChronicle) ChronicleDialog(model, team, view.teamShort(team)) { showChronicle = false }
        var showInbox by remember { mutableStateOf(false) }
        if (showInbox) InboxDialog(view) { showInbox = false }
        // 新しい見た目段4: 優勝・昇格などが決まったときの場面（1度だけ）と、社告の代わりの番記者のメモ。
        // ⚠ 速報を伏せている間は場面を出さず、番記者も話さない（決着・連勝から結果が分かってしまう）
        if (!sealed) EventSceneDialog(model, view)
        val reporterNote = rememberReporterNote(view, sealed)
        val style = homeStyleOf(model.homeStyle)
        val uriHandler = LocalUriHandler.current
        val names = remember(model.raw, team, lastGame, opponent, oppName) {
            paperNameIndex(model.raw, team, lastGame, oppName?.let { n -> opponent?.let { n to it } })
        }
        // ⚠ NPBドラフトの記事の名前は、指名した時点の能力の写し（`proDrafted[].player`）を開く。抜かれた選手は名簿に居ない
        //   （以前の紙面の上の札と同じ。写しの無い古い行・名簿の誰かと同じ名前は押せない）
        val draftShots = remember(view.chronicle, view.year) {
            proDraftOfYear(view.chronicle, view.year).mapNotNull { r -> r.player?.let { r.name to it } }.toMap()
        }
        val paperLinks = remember(names, draftShots) {
            val drafted = draftShots.keys.filter { it.length >= 2 && it !in names }.associateWith { NameRef(DRAFT_REF, null) }
            PaperLinks(names + drafted) { ref, name ->
                val shot = if (ref.team == DRAFT_REF) draftShots[name] else null
                if (shot != null) model.openPlayer = shot else model.openPlayerOf(ref.team, ref.id, name)
            }
        }
        // 紙面を画像で共有（D2）。紙面の描画をこの層にも描き、メニューから画像にして送る
        val shareLayer = rememberGraphicsLayer()
        val shareScope = rememberCoroutineScope()
        val shareContext = LocalContext.current
        val sharePaper: () -> Unit = {
            shareScope.launch {
                runCatching {
                    val picture = shareLayer.toImageBitmap().asAndroidBitmap()
                    ShareImage.share(shareContext, picture, "${page.title} ${page.headline}")
                }
            }
        }
        LazyColumn(
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 72.dp), // 右下の TIPS の印に隠れないよう
            verticalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier.fillMaxSize().statusBarsPadding(),
        ) {
            // ⚠ ホームは記事1枚にまとめる（いしだの指定）。球団名・順位・進行の残り時間・手続きの知らせも紙面の中に置く。
            //    数字の表（順位表・タイトル争い・リーグ便り）は試合タブ
            // 留守中のまとめ（前に開いたときからの変わったこと）と、見ていない試合の速報。紙面の外に置く（閉じれば消える）
            if (model.away != null) item(key = "away") { AwayCard(model, onOpenInbox = { showInbox = true }) }
            item(key = "quick") { QuickReplayCard(model, view) }
            // はじめての1週間（途中参戦した人。次にやることを1つだけ。開くと編成のその面へ）
            item(key = "firstWeek") { FirstWeekCard(model) { face -> model.planFaceRequest = face; onOpenLineup() } }
            // ⚠ 先方指摘「キャンプ結果は契約更改のあとではなく、キャンプ直後に」。キャンプを終えた年のうちは
            //    ホームの上に出す（閉じれば消え、次のキャンプまで出さない。Web 版 `CompletedCamp` の onHome と同じ）
            val camp = model.raw?.at("lastCamp").obj()
            val campKey = "$team:${camp?.at("year").int()}"
            // 開幕まで（シーズンに入ったら手続きの画面でだけ見る。Web 版と同じ）
            val opened = model.raw?.at("stage", "key").str() == "season"
            if (view.phase == null && !opened && camp != null && camp.at("year").int() == view.year && model.campSeen != campKey)
                item(key = "camp") {
                    Column {
                        CampGains(model, camp, model.raw?.at("roster").list().mapNotNull { it.obj() }, collapsed = true)
                        TextButton(onClick = { model.markCampSeen(campKey) }) { Text("キャンプ結果を閉じる") }
                    }
                }
            // ⚠ その年のNPBドラフトと「その年のまとめ」は**紙面の記事**にした（FrontPageYear.kt。いしだ 2026-12-05
            //    「新聞の上の情報、これ新聞に書くべきじゃない？」）。札は手続きの画面に残してある
            item(key = "paper") {
                PaperTabs(paper, localPage.title) { model.changeHomePaper(it.name) }
            }
            item(key = "page") {
                // 記事の中の選手名を押すと、その選手の詳細を開く（手元で分かる選手だけ）
                // ⚠ 共有の画像は、この紙面の描画を層に写したもの（[sharePaper]）
                Box(Modifier.drawWithContent { shareLayer.record { this@drawWithContent.drawContent() }; drawLayer(shareLayer) }) {
                CompositionLocalProvider(LocalPaperLinks provides paperLinks, LocalReporterNote provides reporterNote) {
                HomePage(
                    style = style,
                    page = page,
                    nextAdvanceAt = view.nextAdvanceAt,
                    menu = { HomeMenu(model, style, onRename, onOpenTips, tipsNow, onOpenBack = { showBack = true }, onOpenChronicle = { showChronicle = true }, onOpenInbox = { showInbox = true }, onShare = if (page.sealed) null else sharePaper) },
                    onLink = { link ->
                        when (link) {
                            LINK_LINEUP -> onOpenLineup()
                            LINK_GAMES -> onOpenGames()
                            LINK_TIPS -> onOpenTips()
                            LINK_APP_UPDATE -> runCatching { uriHandler.openUri(APP_DOWNLOAD_URL) }
                        }
                    },
                    onOpenProcedures = onOpenProcedures,
                )
                }
                }
            }
        }
    }
}

/** NPBドラフトの記事の名前（名簿に居ない、抜かれた選手）の印。球団名には使われない字 */
private const val DRAFT_REF = "\u0000draft"

/** 地元紙と全国紙の切り替え（紙面の上に小さく。どの見た目でも同じ） */
@Composable
private fun PaperTabs(paper: FrontPage.Paper, localTitle: String, onChange: (FrontPage.Paper) -> Unit) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        FrontPage.Paper.entries.forEach { p ->
            FilterChip(
                selected = p == paper,
                onClick = { onChange(p) },
                label = { Text(if (p == FrontPage.Paper.Local) "地元紙　$localTitle" else "全国紙　NEXT STAGE") },
            )
        }
    }
}

/** 紙面のバックナンバー（新しい日から。両紙の1面の見出し） */
@Composable
private fun BackNumberDialog(issues: List<BackIssue>, localTitle: String, onClose: () -> Unit) {
    AlertDialog(
        onDismissRequest = onClose,
        confirmButton = { TextButton(onClick = onClose) { Text("閉じる") } },
        title = { Text("過去の見出し") },
        text = {
            if (issues.isEmpty()) Text("まだありません。ホームを開くたびに、その日の1面の見出しを残します。")
            else LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(issues.asReversed(), key = { it.key }) { b ->
                    Column {
                        Text("${b.key / 10000}年目 ${b.issue}", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text("$localTitle：${b.local}", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold)
                        Text("NEXT STAGE：${b.national}", style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        },
    )
}

/** 歴代記録の1行。現役の選手（`id` あり）は押すと選手の詳細を開く（色を変えて押せると分かるように） */
@Composable
private fun RecordLine(text: String, row: jp.icenorth.baseball.shared.RecordRow, onOpen: (Long) -> Unit) {
    val id = row.id
    Text(
        text,
        style = MaterialTheme.typography.bodySmall,
        color = if (id != null) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
        modifier = if (id != null) Modifier.fillMaxWidth().clickable { onOpen(id) }.padding(vertical = 2.dp) else Modifier,
    )
}

/**
 * 球団史・記録（年表・歴代記録・引退した選手・節目）。「team」の窓口の chronicle を読む。
 * ⚠ 文と並びは PC の「球団史・記録」（src/online/Chronicle.jsx）と同じにすること
 */
@Composable
private fun ChronicleDialog(model: AppViewModel, team: String, short: String, onClose: () -> Unit) {
    var data by remember { mutableStateOf<TeamChronicle?>(null) }
    var failed by remember { mutableStateOf(false) }
    // ⚠ 欄はどれも折りたたむ（PC の Chronicle.jsx の Fold と同じ。いしだ 2026-11-18「情報量が多くて見づらい。
    //    必要な物を開いて見るように」）。開いた欄は球団を選び直しても開いたまま
    var openSections by remember { mutableStateOf(setOf<String>()) }
    fun toggle(id: String) { openSections = if (id in openSections) openSections - id else openSections + id }
    fun opened(id: String) = id in openSections
    LaunchedEffect(team) {
        runCatching {
            model.read("team", mapOf("team" to team)).at("chronicle").obj()?.let { OnlineJson.decodeFromJsonElement(TeamChronicle.serializer(), it) }
        }.onFailure { if (it is kotlinx.coroutines.CancellationException) throw it }
            .onSuccess { data = it ?: TeamChronicle() }
            .onFailure { failed = true }
    }
    AlertDialog(
        onDismissRequest = onClose,
        confirmButton = { TextButton(onClick = onClose) { Text("閉じる") } },
        title = { Text("${short}の球団史・記録") },
        text = {
            val c = data
            when {
                failed -> Text("読み込めませんでした。少し待ってから開き直してください。")
                c == null -> Text("読み込み中…")
                else -> LazyColumn(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    // 球団の歩み（折れ線）。年表の上に置く（先方要望 2026-11-20。PC の TeamHistoryChart.jsx と同じ）
                    val points = historyPoints(c.seasons, model.view, team)
                    if (points.isNotEmpty()) item { TeamHistoryChart(points, Modifier.fillMaxWidth().padding(bottom = 4.dp)) }
                    item { ChronicleHeading("年表", opened("seasons"), count = c.seasons.size) { toggle("seasons") } }
                    if (opened("seasons")) {
                        if (c.seasons.isEmpty()) item { Text("まだ終わったシーズンがありません。1年目を終えると、ここに年ごとの成績が並びます。", style = MaterialTheme.typography.bodySmall) }
                        items(c.seasons, key = { "s${it.year}" }) { s ->
                            Text(s.historyLine(), style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                    // 球団の顔（主将・永久欠番・在籍。Web 版 Chronicle.jsx の TeamFace と同じ文。決めるのは PC）
                    item { ChronicleHeading("球団の顔", opened("face")) { toggle("face") } }
                    if (opened("face")) {
                        items(teamFaceLines(c.face).withIndex().toList(), key = { "f${it.index}" }) { (_, line) ->
                            Text(line, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                    item { ChronicleHeading("歴代記録", opened("records")) { toggle("records") } }
                    if (opened("records")) {
                        if (c.records.isEmpty()) item { Text("記録がまだありません。", style = MaterialTheme.typography.bodySmall) }
                        // シーズン最多・球団通算とも上位10人（PC と同じ。いしだ 2026-11-18 に3人から10人へ）
                        items(c.records, key = { "r${it.stat}" }) { r ->
                            Column {
                                Text(r.label, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
                                if (r.season.isNotEmpty()) Text("シーズン最多", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                r.season.take(TEAM_RECORD_ROWS).forEachIndexed { i, x -> RecordLine(seasonRecordLine(i + 1, x), x) { onClose(); model.openPlayerOf(team, it, x.name) } }
                                if (r.career.isNotEmpty()) Text("球団通算", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                r.career.take(TEAM_RECORD_ROWS).forEachIndexed { i, x -> RecordLine(careerRecordLine(i + 1, x), x) { onClose(); model.openPlayerOf(team, it, x.name) } }
                            }
                        }
                    }
                    item { ChronicleHeading("節目の記録", opened("milestones"), count = c.milestones.size) { toggle("milestones") } }
                    if (opened("milestones")) {
                        if (c.milestones.isEmpty()) item { Text("まだありません。通算100安打・シーズン20本塁打などに届くと、ここに残ります。", style = MaterialTheme.typography.bodySmall) }
                        items(c.milestones.withIndex().toList(), key = { "m${it.index}" }) { (_, m) ->
                            Text(milestoneLine(m), style = MaterialTheme.typography.bodySmall)
                        }
                    }
                    // ⚠ 先方指摘「各チームの入退団履歴も、球団史・記録から見られるように」（Web 版 Chronicle.jsx の Moves と同じ中身）
                    item { ChronicleHeading("入退団履歴", opened("moves"), count = c.moves.size) { toggle("moves") } }
                    if (opened("moves")) {
                        if (c.moves.isEmpty()) item { Text("まだ入団・退団の記録がありません。", style = MaterialTheme.typography.bodySmall) }
                        items(c.moves.withIndex().toList(), key = { "v${it.index}" }) { (_, m) ->
                            Text(
                                teamMoveLine(m) { model.view?.teamShort(it) ?: it },
                                style = MaterialTheme.typography.bodySmall,
                                color = if (m.side == "in") MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                    // プロ入りした選手（この球団から）と、リーグ全体からプロへ（Web 版 Chronicle.jsx の ProDrafted と同じ）
                    item { ChronicleHeading("プロ入りした選手", opened("proDrafted"), count = c.proDrafted.size) { toggle("proDrafted") } }
                    if (opened("proDrafted")) {
                        if (c.proDrafted.isEmpty()) item { Text("この球団からプロ入りした選手はまだいません。指名されるとチームメイトのプロ意識と経験が上がります。", style = MaterialTheme.typography.bodySmall) }
                        items(c.proDrafted.withIndex().toList(), key = { "p${it.index}" }) { (_, r) ->
                            Column {
                                Text(proDraftedHead(r), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold)
                                Text(proDraftedBody(r), style = MaterialTheme.typography.bodySmall)
                                proDraftedAfter(r).forEach { Text(it, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                            }
                        }
                    }
                    // ⚠ リーグ全体の欄（オーナー名鑑・年間表彰・リーグからプロへ）は「試合」タブの「リーグ史」へ移した（PC と同じ）
                    item { ChronicleHeading("引退した選手", opened("retired"), count = c.retired.size) { toggle("retired") } }
                    if (opened("retired")) {
                        if (c.retired.isEmpty()) item { Text("この球団から引退した選手はまだいません。", style = MaterialTheme.typography.bodySmall) }
                        items(c.retired.withIndex().toList(), key = { "x${it.index}" }) { (_, r) ->
                            Column {
                                Text(retiredHead(r), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold)
                                Text(listOfNotNull(r.seasons.takeIf { it > 0 }?.let { "在籍${it}年" }, r.line, r.secondCareer?.let { "→ $it" }).joinToString("　"), style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                }
            }
        },
    )
}

@Composable
private fun ChronicleHeading(text: String, open: Boolean, count: Int? = null, onToggle: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onToggle).padding(top = 8.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(if (open) "▾" else "▸", color = MaterialTheme.colorScheme.primary, modifier = Modifier.width(18.dp))
        Text(text, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
        if (count != null) Text("　${count}件", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

/** 紙面の右上のメニュー（更新・名前の変更・TIPS・ホームの見た目・ログアウト） */
@Composable
private fun HomeMenu(model: AppViewModel, style: HomeStyle, onRename: () -> Unit, onOpenTips: () -> Unit, tipsNow: Int, onOpenBack: () -> Unit, onOpenChronicle: () -> Unit, onOpenInbox: () -> Unit, onShare: (() -> Unit)? = null) {
    var open by remember { mutableStateOf(false) }
    val context = LocalContext.current
    // メニューを開くたびに端末の許可を見直す（設定の画面で切り替えて戻ってきたとき）
    val notifyOn = remember(open, model.resultNotify) { model.resultNotify && ResultNotifier.permitted(context) }
    val askNotify = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        model.changeResultNotify(granted)
        if (!granted) model.message = "通知が許可されませんでした。端末の設定で許可すると届きます"
    }
    // ⚠ ログアウトは確かめてから（メニューの一番下で押し間違えやすく、戻るにはメールとパスワードを入れ直す）
    var askLogout by remember { mutableStateOf(false) }
    if (askLogout) {
        AlertDialog(
            onDismissRequest = { askLogout = false },
            title = { Text("ログアウトしますか") },
            text = { Text("もう一度使うときは、メールアドレスとパスワードでログインし直します。") },
            confirmButton = { TextButton(onClick = { askLogout = false; model.logout() }) { Text("ログアウト") } },
            dismissButton = { TextButton(onClick = { askLogout = false }) { Text("やめる") } },
        )
    }
    Box {
        IconButton(onClick = { open = true }) { Icon(Icons.Filled.MoreVert, contentDescription = "メニュー") }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            DropdownMenuItem(text = { Text("最新に更新") }, onClick = { open = false; model.reload(pull = true) })
            DropdownMenuItem(text = { Text("球団名・名前・ひとこと") }, onClick = { open = false; onRename() })
            DropdownMenuItem(text = { Text("あなたへのお知らせ" + (model.view?.inbox?.size?.takeIf { it > 0 }?.let { "（${it}件）" } ?: "")) }, onClick = { open = false; onOpenInbox() })
            // ⚠ 当てはまるTIPSがあれば数を添える（一覧の先頭に、当てはまる人と一緒に出る。左下の印は未読のときだけなので、
            //    読んだあとに「誰が疲れているか」を見直す入口はここ）
            DropdownMenuItem(text = { Text("ゲームのTIPS" + if (tipsNow > 0) "（いま当てはまる${tipsNow}件）" else "") }, onClick = { open = false; onOpenTips() })
            DropdownMenuItem(text = { Text("過去の見出し") }, onClick = { open = false; onOpenBack() })
            DropdownMenuItem(text = { Text("球団史・記録") }, onClick = { open = false; onOpenChronicle() })
            // 紙面を画像で共有（速報を見るまで伏せている間は出さない。結果が分かってしまう）
            onShare?.let { share -> DropdownMenuItem(text = { Text("紙面を画像で共有") }, onClick = { open = false; share() }) }
            HorizontalDivider()
            Text("ホームの見た目", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp))
            HomeStyle.entries.forEach { s ->
                DropdownMenuItem(
                    text = { Text((if (s == style) "● " else "○ ") + s.label) },
                    onClick = { open = false; model.changeHomeStyle(s.name) },
                )
            }
            HorizontalDivider()
            // ⚠ 球団ロゴの絵の作者の表示（絵の素材の利用条件）。消さない
            Text(
                LOGO_ICONS_CREDIT,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 12.dp).padding(vertical = 6.dp).testTag("logo-credit"),
            )
            HorizontalDivider()
            // 試合結果の通知（裏でおよそ15分ごとに確かめる。ResultNotifier）。端末が許していなければ「○」
            DropdownMenuItem(
                text = { Text((if (notifyOn) "● " else "○ ") + "通知（試合結果・手続き）") },
                onClick = {
                    open = false
                    when {
                        notifyOn -> model.changeResultNotify(false)
                        ResultNotifier.needsPermission(context) -> askNotify.launch(Manifest.permission.POST_NOTIFICATIONS)
                        !ResultNotifier.permitted(context) -> {
                            // 端末の設定で通知を切っている（許可の窓では入れられない）→ アプリの通知の設定を開く
                            model.changeResultNotify(true)
                            runCatching {
                                context.startActivity(
                                    Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName),
                                )
                            }
                        }
                        else -> model.changeResultNotify(true)
                    }
                },
            )
            HorizontalDivider()
            DropdownMenuItem(text = { Text("ログアウト") }, onClick = { open = false; askLogout = true })
        }
    }
}

/** 自分の番の手続き・初期メンバー選択・返事待ちのトレード */
private fun pendingAlerts(view: LeagueView, raw: JsonObject?): List<String> = buildList {
    // ⚠ 初期メンバーを待っている間は、リーグの手続きはCPUが決める（`Notices.kt` と同じ決まり）
    if (view.pendingPack != null) {
        // ⚠ 選び終えたら「いつ自分の球団になるか」を出す（Web 版のホームの「開幕待ち」と同じ）
        val waiting = packWaiting(raw)
        add(
            if (waiting != null) "開幕待ち: 「${waiting.packName}」で、${packStartText(waiting.joinsAt, waiting.estimated)}あなたの球団になります"
            else "初期メンバーを選んでください",
        )
    } else view.phase?.let { phase ->
        val due = formatDeadline(phase.deadline ?: view.phaseDeadline)
        val label = phase.kind?.let { PHASE_LABELS[it] } ?: phase.label ?: "手続き"
        val ready = raw?.at("phase", "submission", "ready").bool() == true
        val campDone = phase.kind == "camp" && (raw?.at("phase", "camp", "rounds").int() ?: 0) >= (raw?.at("phase", "camp", "total").int() ?: CAMP_ROUNDS)
        // ⚠ 指導者に任せた手続きはサーバーが決定を待たない（`Notices.kt` の pendingProcedure と同じ決まり）
        val delegated = raw?.at("phase", "delegated").bool() == true
        add(
            when {
                delegated -> "$label: 指導者に任せています"
                campDone -> "$label: 全クール終了（ほかの球団を待っています）"
                ready -> "$label: 決定済み（変更もできます）"
                // ⚠ 名前と「を」の間に空白を入れない（「契約更改 を決めてください」と出ていた。上の帯と同じ書き方）
                else -> "${label}を決めてください" + (due?.let { "（締め切り $it）" } ?: "")
            },
        )
    }
    // ⚠ シーズン後の手続きの合間・開幕待ちも知らせる（いしだ指摘: いまの段階と次に何が来るのかが分からない）
    if (view.pendingPack == null && view.phase == null && raw?.at("stage", "key").str().let { it != null && it != "season" })
        stageHeadText(raw)?.let { add("オフ: $it") }
    val waiting = raw?.at("trades").list().count { it.at("myTurn").bool() == true }
    if (waiting > 0) add("トレードの提案に返事が必要です（${waiting}件）")
}

@Composable
private fun NotJoined(model: AppViewModel) {
    val joinable = model.raw?.at("joinRequired").bool() == true
    Column(
        Modifier.fillMaxSize().statusBarsPadding().padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        if (joinable) {
            Text("リーグに参加する", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            Text(
                "空いている球団のうち、下の階層で一番弱いものを引き継ぎます。このあと初期メンバーのセットを選び、球団名とプレイヤー名を決めます。",
                textAlign = TextAlign.Center,
            )
            FilledTonalButton(onClick = { model.command("join", JsonObject(emptyMap()), label = "参加しています…", done = "リーグに参加しました") }) { Text("参加する") }
        } else {
            Text("リーグがまだありません", style = MaterialTheme.typography.titleMedium)
            Text("リーグの作成は管理者が Web 版で行います。作成後、下に引っ張ると更新されます。", textAlign = TextAlign.Center)
        }
        TextButton(onClick = model::logout) { Text("別のアカウントでログインし直す") }
    }
}

