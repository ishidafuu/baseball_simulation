package jp.icenorth.baseball.app.ui

import androidx.compose.foundation.layout.Arrangement
import jp.icenorth.baseball.shared.idKey
import jp.icenorth.baseball.shared.abilityBarFraction
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.background
import jp.icenorth.baseball.shared.ABILITY_HELP
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.Alignment
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import jp.icenorth.baseball.shared.teamLabel
import jp.icenorth.baseball.shared.teamLabelText
import jp.icenorth.baseball.shared.teamShort
import jp.icenorth.baseball.shared.withoutPlaceholderHighSchool
import androidx.compose.material3.OutlinedButton
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import jp.icenorth.baseball.app.AppViewModel
import jp.icenorth.baseball.shared.CONDITION_TEXT
import jp.icenorth.baseball.shared.FORM_SHORT
import jp.icenorth.baseball.shared.PITCH_TYPE_NAMES
import jp.icenorth.baseball.shared.POSITION_LABELS
import jp.icenorth.baseball.shared.BATTERY_NOTE
import jp.icenorth.baseball.shared.Battery
import jp.icenorth.baseball.shared.BatteryLine
import jp.icenorth.baseball.shared.at
import jp.icenorth.baseball.shared.batteryDecimal
import jp.icenorth.baseball.shared.batteryInnings
import jp.icenorth.baseball.shared.batteryOf
import jp.icenorth.baseball.shared.batteryPercent
import jp.icenorth.baseball.shared.batteryRate
import jp.icenorth.baseball.shared.bool
import jp.icenorth.baseball.shared.detailReadable
import jp.icenorth.baseball.shared.formatGain
import jp.icenorth.baseball.shared.formatStat
import jp.icenorth.baseball.shared.int
import jp.icenorth.baseball.shared.list
import jp.icenorth.baseball.shared.localPeriods
import jp.icenorth.baseball.shared.num
import jp.icenorth.baseball.shared.obj
import jp.icenorth.baseball.shared.overviewGroup
import jp.icenorth.baseball.shared.positionLabel
import jp.icenorth.baseball.shared.str
import kotlinx.serialization.json.JsonObject
import kotlin.math.roundToInt
import jp.icenorth.baseball.shared.StatFormat
import jp.icenorth.baseball.shared.playerYearTable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.runtime.saveable.rememberSaveable

/** 選手の詳細（能力・守備適性・今季と通算の成績）。どの画面からでも同じシートで開く */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PlayerSheet(model: AppViewModel, player: JsonObject) {
    val state = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(onDismissRequest = { model.openPlayer = null }, sheetState = state) {
        PlayerDetail(model, player)
    }
}

/** 経歴の種類（Web 版 PlayerDetailBody の `CAREER_LABEL` と同じ） */
private val CAREER_TYPE_LABELS = mapOf(
    "highschool" to "高校", "university" to "大学", "independent" to "入団", "corporate_join" to "入社",
    "club_join" to "加入", "released" to "退団", "trade" to "トレード",
)

private fun hand(v: String?) = when (v) { "left" -> "左"; "switch" -> "両"; else -> "右" }

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PlayerDetail(model: AppViewModel, p: JsonObject) {
    val id = p.at("id").num()?.toLong()
    // ⚠ action=player は自球団の選手しか返さない（他球団・トレード相手・トライアウト候補は 404）。
    //    それ以外は球団の読み込みに載った期間を使う（Web 版 PlayerPerformance.jsx の Detail と同じ分け方）
    val ownRoster = model.raw?.at("roster").list().mapNotNull { it.obj() }
    val readable = remember(p, ownRoster) { detailReadable(p, ownRoster) }
    var periods by remember(id, readable) { mutableStateOf(if (readable) null else localPeriods(p)) }
    // 年ごとの能力・年齢・所属（サーバーの `years`）。自球団は action=player、他球団は球団の読み込みに載る
    var years by remember(id, readable) { mutableStateOf(p.at("years").list().mapNotNull { it.obj() }) }
    var failure by remember(id, readable) { mutableStateOf<String?>(null) }
    var attempt by remember(id, readable) { mutableStateOf(0) }
    LaunchedEffect(id, readable, attempt) {
        if (id == null || !readable) return@LaunchedEffect
        try {
            val info = model.read("player", mapOf("id" to id.toString()))
            periods = info.at("periods").list().mapNotNull { it.obj() }
            info.at("years").list().mapNotNull { it.obj() }.takeIf { it.isNotEmpty() }?.let { years = it }
        } catch (e: Exception) {
            // ⚠ 前の読み込みが取り消されたとき（ページを連打した・画面を離れた）は失敗として出さない
            if (e is kotlinx.coroutines.CancellationException) throw e
            failure = model.describe(e)
        }
    }
    val pitcher = p.at("position").str() == "pitcher"
    var openPeriods by remember(id) { mutableStateOf(setOf(0)) }
    Column(
        // 画面の見回り（ScreenTour）はこの印の上でスクロールする（シートは別の窓なので、画面の根を送っても動かない）
        Modifier.testTag("player-sheet").verticalScroll(rememberScrollState()).navigationBarsPadding().padding(horizontal = 20.dp).padding(bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column {
            Row(verticalAlignment = Alignment.CenterVertically) {
                // 新しい見た目: 帽子はその選手の球団（他球団の選手なら他球団の帽子）
                PlayerFace(
                    p.idKey(), p.at("age").int(), p.at("condition").int(), size = 64.dp,
                    // 自球団の選手は自球団、読み込んだ他球団の選手はその球団、候補（トライアウト・ドラフト）は所属なし。
                    // ⚠ 自球団を先に見る（トレードで来たばかりの選手は、読み込んだ名簿の前の球団が残っていることがある）
                    team = model.view?.teamName?.takeIf { id != null && ownRoster.any { it.at("id").num()?.toLong() == id } } ?: id?.let { model.rosterTeams[it] },
                    modifier = Modifier.padding(end = 10.dp),
                )
                Text(p.at("name").str().orEmpty(), style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                ProWatchChip(p.at("proWatch"), Modifier.padding(start = 8.dp))
            }
            val condition = p.at("condition").int()?.let { CONDITION_TEXT.getOrNull(it) }
            Muted(
                listOfNotNull(
                    "${p.at("age").int() ?: "-"}歳",
                    POSITION_LABELS[p.at("position").str()]?.let { "本職 $it" },
                    "${hand(p.at("physical", "throws").str())}投${hand(p.at("batting", "bats").str())}打",
                    if (pitcher) FORM_SHORT[p.at("pitching", "form").str()] else null,
                    // 重い球（生まれつきの低回転。Web 版 src/online/playerInfo.js の「球質」と同じ）
                    if (p.at("pitching", "heavyBall").bool() == true) "重い球" else null,
                    if (p.at("isTwoWay").bool() == true) "二刀流" else null,
                    condition?.let { "調子 $it" },
                    p.at("fatigue").int()?.let { "疲労 $it" },
                ).joinToString(" · "),
            )
            // 他球団の選手なら、この選手をもらう形でトレードを考え始められる（成績表・ニュースで気になった選手から）
            val team = id?.let { model.rosterTeams[it] }
            if (id != null && team != null && team != model.view?.teamName && ownRoster.none { it.at("id").num()?.toLong() == id }) {
                OutlinedButton(onClick = { model.startTradeFor(team, id) }, modifier = Modifier.padding(top = 6.dp).testTag("sheet-trade")) {
                    Text("この選手でトレードを考える（${model.view?.teamLabel(team) ?: team}）")
                }
            }
        }
        // ⚠ 能力は投打の両方を持つ（二刀流が売り。投手を野手で、野手を投手で起用できる）。本職を先に
        // ⚠ **効き方で分けて並べ、項目を押すと何にどう効くかを出す**（いしだ指摘 2026-11-08: 体幹などが
        //    何に効いているのか分からず、アプリでは見えもしなかった）。Web 版の並べ方・説明と同じ
        val pitchingBlock: @Composable () -> Unit = {
            AbilityGroup("投球") {
                Item("球速", p.at("pitching", "velocity").int(), velocity = true)
                Item("制球", p.at("pitching", "control").int())
                Item("スタミナ", p.at("pitching", "stamina").int(), stamina = true)
                Item("回転", p.at("pitching", "spinRate").int())
                Item("出どころ", p.at("deception").int())
                p.at("pitching", "arsenal").list().filter { it.at("type").str() != "straight" }.forEach { a ->
                    Column(Modifier.width(ABILITY_CELL)) {
                        AbilityNum("${PITCH_TYPE_NAMES[a.at("type").str()] ?: a.at("type").str()} ", a.at("level").int())
                        AbilityBar(a.at("level").int())
                    }
                }
            }
        }
        val battingBlock: @Composable () -> Unit = {
            AbilityGroup("打撃・守備") {
                Item("ミート", p.at("batting", "meet").int())
                Item("パワー", p.at("batting", "power").int())
                Item("選球眼", p.at("batting", "eye").int())
                Item("走力", p.at("physical", "speed").int())
                // ⚠ ほかの画面の1行（ミ パ 眼 走｜守 肩）と同じ並びを先に。盗塁・バントはその後ろ
                Item("守備", p.at("fielding", "defense").int())
                Item("肩", p.at("physical", "arm").int(), help = "肩力")
                Item("盗塁", p.at("batting", "steal").int(), help = "盗塁技術")
                Item("バント", p.at("batting", "bunt").int())
                if (p.at("position").str() == "catcher") Item("リード", p.at("catching", "lead").int(), help = "捕手リード")
                p.at("batterType").str()?.let { TextItem("打者型", it) }
            }
        }
        SheetHeading("能力")
        // ⚠ 本職でない側は畳んでおき、見出しを押して開く（いしだ 2026-11-11: シートが長い）。
        //    二刀流の選手は両方が本職なので、いつも両方を開いておく
        val twoWay = p.at("isTwoWay").bool() == true
        var otherOpen by remember(id) { mutableStateOf(false) }
        val (mainBlock, otherBlock) = if (pitcher) pitchingBlock to battingBlock else battingBlock to pitchingBlock
        mainBlock()
        if (twoWay || otherOpen) otherBlock()
        if (!twoWay) {
            Row(
                Modifier.fillMaxWidth().clickable { otherOpen = !otherOpen }.padding(vertical = 2.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Muted(if (pitcher) "打撃・守備の能力（本職でない）" else "投球の能力（本職でない）", Modifier.weight(1f))
                Text(if (otherOpen) "閉じる ▴" else "開く ▾", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        AbilityGroup("体力・精神") {
            Item("体力", p.at("physical", "bodyStamina").int())
            Item("回復", p.at("physical", "recovery").int())
            Item("精神力", p.at("personality", "mental").int())
        }
        AbilityGroup("成長の素質（試合には効かない）") {
            Item("体幹", p.at("physical", "muscle").int())
            Item("器用さ", p.at("physical", "dexterity").int())
            Item("プロ意識", p.at("personality", "discipline").int())
            // ⚠ **2つ並べる**（いしだ 2026-11-22「各選手の詳細能力の成長の素質に、
            //    成長係数を表示してください」）。成長係数は年齢を含まない素の個性、
            //    自然成長は年齢・出場量こみの「来季1能力あたり何点動くか」
            growthFactor(p)?.let { TextItem("成長係数", it) }
            naturalGrowth(p)?.let { TextItem("自然成長", it) }
        }
        val fitness = p.at("positionFitness").obj().orEmpty()
            .mapNotNull { (pos, v) -> v.int()?.let { pos to it } }
            .filter { (pos, v) -> pos != "pitcher" && v >= 60 }
            .sortedByDescending { it.second }
        if (fitness.isNotEmpty()) {
            // ⚠ 見出しと中身の間を詰める（ⓘ の押せる大きさ 48dp の行の下に、さらに列の間が入って大きく空いていた。
            //    毎晩の見回り 2026-12-03）
            Column {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    SheetHeading("守れる位置（適性）", Modifier.weight(1f))
                    ABILITY_HELP["守備適性"]?.let { InfoButton("守備適性", listOf(it)) }
                }
                Text(fitness.joinToString("  ") { (pos, v) -> "${positionLabel(pos)} $v" }, style = MaterialTheme.typography.bodyMedium)
            }
        }
        // ⚠ 経歴の球団は**内部名で記録されている**ので、表示名（参加した人が付けた球団名）に引き直す。
        //    先方指摘: 津田沼ラプリにいるのに、所属履歴が名前を変える前の「新潟ブルズ」と出ていた。
        //    並びと書き方は Web 版（PlayerDetailBody の CareerLine）と同じ: 新しい順・年目・（入団）など
        // ⚠ 名前の付いた高校と並んでいる仮の「高校卒」は出さない（古いリーグに残っている。Web 版と同じ）
        val history = withoutPlaceholderHighSchool(
            p.at("careerHistory").list().mapNotNull { it.obj() },
            { it.at("type").str() },
            { it.at("label").str() },
        )
        if (history.isNotEmpty()) Muted("経歴: " + history.reversed().joinToString(" ← ") { h ->
            // ⚠ 文の中の球団名も替える（「新潟ブルズ入団」など。`teamLabelText`）
            val label = h.at("label").str()?.let { model.view?.teamLabelText(it) ?: it }.orEmpty()
            val year = h.at("year").int()?.let { "${it}年目 " }.orEmpty()
            val type = CAREER_TYPE_LABELS[h.at("type").str()]?.let { "（$it）" }.orEmpty()
            year + label + type
        })

        YearsSection(model, p, years, periods.orEmpty())
        SheetHeading("成績")
        when {
            failure != null -> LoadFailed(failure.orEmpty(), onRetry = { failure = null; attempt += 1 }, title = "成績を読めませんでした")
            periods == null -> Muted("読み込み中…")
            periods!!.isEmpty() -> Muted("成績の記録がありません。")
            else -> periods!!.forEachIndexed { index, period ->
                // ⚠ 開いておくのは先頭（今季）だけ。ほかの期間は見出しを押して開く（全部を並べるとシートが長く、
                //    同じ並びの数字が3回続いて、どれが今季か見失った）
                val shown = index in openPeriods
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Row(
                        Modifier.fillMaxWidth().clickable { openPeriods = if (shown) openPeriods - index else openPeriods + index }.padding(vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        SheetSubHeading(period.at("label").str().orEmpty(), Modifier.weight(1f))
                        Text(if (shown) "閉じる ▴" else "開く ▾", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    if (!shown) return@Column
                    // 投手は投球を先に。打席に立っていれば打撃も出す
                    val sides = if (pitcher) listOf(false, true) else listOf(true, false)
                    sides.forEach { batting ->
                        val group = overviewGroup(batting)
                        val show = if (batting) !pitcher || (period.at("seasonStats", "batting", "plateAppearances").num() ?: 0.0) > 0
                        else pitcher || (period.at("seasonStats", "pitching", "games").num() ?: 0.0) > 0
                        if (show) {
                            Muted(if (batting) "打撃" else "投球")
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                group.columns.forEach { c ->
                                    Row {
                                        Text("${c.label} ", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.alignByBaseline())
                                        Text(formatStat(c, c.get(period)), fontSize = 13.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.alignByBaseline().width(ValueWidth))
                                    }
                                }
                            }
                        }
                    }
                    batteryOf(period)?.let { BatterySection(it) }
                    period.at("source").str()?.let { Muted(it) }
                }
            }
        }
    }
}

private val ValueWidth = 48.dp

/**
 * 選手の詳細の見出しは2段だけ: 大＝欄（能力・守れる位置・年ごとの推移・成績）、小＝欄の中の区切り（今季・通算などの期間）。
 * ⚠ 毎晩の見回り 2026-12-03: 子の「今季」（字の既定 16sp）が親の「成績」（titleSmall 14sp）より大きかった
 */
@Composable
private fun SheetHeading(text: String, modifier: Modifier = Modifier) {
    Text(text, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, modifier = modifier)
}

@Composable
private fun SheetSubHeading(text: String, modifier: Modifier = Modifier) {
    Text(text, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, modifier = modifier)
}

/**
 * 年ごとの推移（年・年齢・所属・成績・能力を1年1行。中身は shared の [playerYearTable]、Web 版 PlayerYears.jsx と同じ）。
 * ⚠ 先方指摘「どれだけ成長し、どれだけの成績を残したか確認できるように」。列が多いので表だけ横に送る。
 *    前の年からの差は上がりを緑・下がりを赤で小さく添える
 */
@Composable
private fun YearsSection(model: AppViewModel, player: JsonObject, years: List<JsonObject>, periods: List<JsonObject>) {
    var open by rememberSaveable(player.at("id").num()) { mutableStateOf(false) }
    val current = periods.firstOrNull { it.at("id").str() == "current" }?.at("year").int() ?: model.view?.year
    val table = remember(player, years, periods, current) { playerYearTable(player, years, periods, current) }
    if (table.rows.isEmpty()) return
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(Modifier.fillMaxWidth().clickable { open = !open }.padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            SheetHeading("年ごとの推移（能力・成績・所属）", Modifier.weight(1f))
            Text(if (open) "閉じる ▴" else "開く ▾", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if (!open) return@Column
        val head = Modifier.width(40.dp)
        Column(Modifier.horizontalScroll(rememberScrollState())) {
            Row {
                Text("年", Modifier.width(52.dp), fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text("齢", Modifier.width(28.dp), fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text("所属", Modifier.width(64.dp), fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                table.stats.forEach { Text(it.label, head, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1) }
                table.abilities.forEach { Text(it.label, head, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant) }
            }
            table.rows.forEach { row ->
                Row(Modifier.padding(vertical = 3.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("${row.year}年目", Modifier.width(52.dp), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    Text(row.age?.toString() ?: "—", Modifier.width(28.dp), fontSize = 12.sp)
                    Text(
                        if (row.teams.isEmpty()) "—" else row.teams.joinToString("→") { model.view?.teamShort(it) ?: it },
                        Modifier.width(64.dp), fontSize = 12.sp, maxLines = 1,
                    )
                    table.stats.forEach { c -> Text(formatStat(c, row.stats[c.id]), head, fontSize = 12.sp) }
                    table.abilities.forEach { a ->
                        val cell = row.abilities[a.key]
                        Row(head, verticalAlignment = Alignment.CenterVertically) {
                            // 数字は Web 版の AbilityGrade と同じく四捨五入。差は0.1刻み（丸めて0の差は playerYearTable が落とす）
                            AbilityNum(null, cell?.value?.roundToInt(), velocity = a.format == StatFormat.Velocity, stamina = a.format == StatFormat.Stamina)
                            cell?.diff?.let { d ->
                                Text(
                                    formatGain(d), fontSize = 9.sp, fontWeight = FontWeight.Bold,
                                    color = if (d > 0) androidx.compose.ui.graphics.Color(0xFF2E9E5B) else MaterialTheme.colorScheme.error,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

/**
 * 投手×捕手の組み合わせ（自球団の選手だけ。Web 版 BatteryStats.jsx と同じ中身）。
 * ⚠ 押したときだけ開く（行が多く、シートが長くなる）
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun BatterySection(b: Battery) {
    var open by remember(b) { mutableStateOf(false) }
    Row(
        Modifier.fillMaxWidth().clickable { open = !open }.padding(vertical = 4.dp).testTag("battery-toggle"),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            if (b.caught != null) "受けた投手ごとの成績" else "組んだ捕手ごとの成績",
            style = MaterialTheme.typography.labelLarge,
            color = MaterialTheme.colorScheme.primary,
            modifier = Modifier.weight(1f),
        )
        Text(if (open) "閉じる ▴" else "開く ▾", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
    b.caught?.let { c ->
        Muted("捕手として（マスクをかぶった時の投手成績）")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            listOf(
                "守備回" to batteryInnings(c.outs),
                "先発マスク" to "${c.starts}",
                "捕手防御率" to batteryDecimal(c.era),
                "読まれ率" to batteryPercent(c.readRate),
                "K/9" to batteryDecimal(c.k9),
                "BB/9" to batteryDecimal(c.bb9),
                "被打率" to batteryRate(c.avg),
            ).forEach { (label, value) ->
                Row {
                    Text("$label ", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.alignByBaseline())
                    Text(value, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.alignByBaseline())
                }
            }
        }
    }
    if (!open) return
    if (b.caught != null && b.pitchers.isNotEmpty()) BatteryTable("受けた投手", b.pitchers)
    if (b.catchers.isNotEmpty()) BatteryTable("捕手", b.catchers)
    Muted(BATTERY_NOTE)
}

@Composable
private fun BatteryTable(who: String, rows: List<BatteryLine>) {
    val header = listOf("回", "防御率", "K/9", "BB/9", "被打率", "読まれ率")
    Column(Modifier.testTag("battery-table")) {
        Row(Modifier.fillMaxWidth().padding(vertical = 2.dp)) {
            Text(who, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(2.2f))
            header.forEach { Text(it, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f)) }
        }
        rows.forEach { r ->
            val color = if (r.few) MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.6f) else MaterialTheme.colorScheme.onSurface
            Row(Modifier.fillMaxWidth().padding(vertical = 3.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(r.name + if (r.few) "（少）" else "", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = color, modifier = Modifier.weight(2.2f), maxLines = 1)
                listOf(
                    batteryInnings(r.outs), batteryDecimal(r.era), batteryDecimal(r.k9),
                    batteryDecimal(r.bb9), batteryRate(r.avg), batteryPercent(r.readRate),
                ).forEach { Text(it, fontSize = 12.sp, color = color, modifier = Modifier.weight(1f), maxLines = 1) }
            }
        }
    }
}

/** [AbilityGroup] の中の項目。押した項目の説明を、かたまりの下に出す */
private class AbilityScope(val open: String?, val toggle: (String) -> Unit)

/**
 * 能力の1かたまり（小さな見出しと数字の並び）。項目を押すと、何にどう効くか（[ABILITY_HELP]）を
 * 下に出す。もう一度押すと閉じる。
 * ⚠ 説明は押したときだけ出す（いつも出しておくと画面が長くなる。アプリの「添え書きを常に出さない」決まり）
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AbilityGroup(title: String, content: @Composable AbilityScope.() -> Unit) {
    var open by remember { mutableStateOf<String?>(null) }
    val scope = AbilityScope(open) { key -> open = if (open == key) null else key }
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Muted(title)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) { scope.content() }
        open?.let { key ->
            ABILITY_HELP[key]?.let { text ->
                Text(
                    "$key  $text",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 4.dp).testTag("ability-help"),
                )
            }
        }
    }
}

/**
 * 数字の項目。[help] は説明の見出し（Web 版の名前。アプリの短い表示名と違うときだけ渡す）。
 * ⚠ 数字の下にデータバーを添える（先方指摘 2026-11-16: 数字だけで見づらい）。長さは段位と同じ物差し
 *    （[abilityBarFraction]）、色は数字と同じ段位の色。幅をそろえて、バーが縦にそろうようにする
 */
@Composable
private fun AbilityScope.Item(label: String, value: Int?, help: String = label, velocity: Boolean = false, stamina: Boolean = false) {
    val known = ABILITY_HELP[help] != null
    Column(Modifier.width(ABILITY_CELL).clickable(enabled = known) { toggle(help) }) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (value != null) RankChip(value, velocity, stamina, Modifier.padding(end = 4.dp))
            AbilityNum("$label ", value, velocity, stamina)
        }
        AbilityBar(value, velocity, stamina)
    }
}

/** 能力の項目の幅（3つ並ぶ幅）。バーの長さを項目どうしで比べられるように固定する */
private val ABILITY_CELL = 96.dp

/** 能力のデータバー（数字の下の細い棒）。値が無ければ空の棒 */
@Composable
private fun AbilityBar(value: Int?, velocity: Boolean = false, stamina: Boolean = false) {
    Box(
        Modifier.padding(top = 2.dp).fillMaxWidth().height(4.dp)
            .clip(RoundedCornerShape(2.dp)).background(MaterialTheme.colorScheme.surfaceVariant),
    ) {
        if (value != null) {
            Box(
                Modifier.fillMaxWidth(abilityBarFraction(value, velocity, stamina)).height(4.dp)
                    .clip(RoundedCornerShape(2.dp)).background(abilityColor(value, velocity, stamina)),
            )
        }
    }
}

/** 文字の項目（打者型・自然成長） */
@Composable
private fun AbilityScope.TextItem(label: String, text: String, help: String = label) {
    Row(Modifier.clickable(enabled = ABILITY_HELP[help] != null) { toggle(help) }) {
        Text("$label ", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.alignByBaseline())
        Text(text, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Bold, modifier = Modifier.alignByBaseline())
    }
}

/**
 * 成長係数（Web 版と同じく 素質＋変動を 0.3〜1.8 に収め、小数2桁）。
 * ⚠ 他球団の選手には渡ってこない値なので、そのときは行ごと出さない。
 */
private fun growthFactor(p: JsonObject): String? {
    val base = p.at("growthPotential").num() ?: return null
    val value = (base + (p.at("growthModifier").num() ?: 0.0)).coerceIn(0.3, 1.8)
    val hundredths = kotlin.math.round(value * 100).toInt()
    return "${hundredths / 100}.${(hundredths % 100).toString().padStart(2, '0')}"
}

/**
 * 自然成長（Web 版と同じ。符号付き・小数2桁・「/年」付き）。
 *
 * ⚠ いしだ 2026-11-20「表示を自然成長の平均と合わせたい」。前は素質（`growthPotential`）＋
 *    出場の変動（`growthModifier`）を「成長係数」として出していたが、あれは**年齢が入らない**
 *    数字で、30代の選手でも 1.0 以上と出ていた。サーバーが出す `naturalGrowth`
 *    （`expectedNaturalGrowth`）は「来季の年度替わりに主な能力が1つあたり何点動くか」。
 * ⚠ 説明の鍵（`ABILITY_HELP`）も「自然成長」に替わっている。合わせること。
 */
private fun naturalGrowth(p: JsonObject): String? {
    val value = p.at("naturalGrowth").num() ?: return null
    val hundredths = kotlin.math.round(kotlin.math.abs(value) * 100).toInt()
    val body = "${hundredths / 100}.${(hundredths % 100).toString().padStart(2, '0')}"
    val sign = if (hundredths == 0) "±" else if (value > 0) "+" else "-"
    return "$sign$body/年"
}
