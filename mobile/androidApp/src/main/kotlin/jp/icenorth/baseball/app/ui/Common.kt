package jp.icenorth.baseball.app.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.gestures.animateScrollBy
import androidx.compose.ui.draw.drawWithContent
import kotlinx.coroutines.launch
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Badge
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import jp.icenorth.baseball.shared.PITCH_TYPE_NAMES
import jp.icenorth.baseball.shared.StatColumn
import jp.icenorth.baseball.shared.at
import jp.icenorth.baseball.shared.formatStat
import jp.icenorth.baseball.shared.int
import jp.icenorth.baseball.shared.list
import jp.icenorth.baseball.shared.obj
import jp.icenorth.baseball.shared.positionLabel
import jp.icenorth.baseball.shared.statRank
import jp.icenorth.baseball.shared.str
import kotlinx.serialization.json.JsonObject
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

private val Tokyo = ZoneId.of("Asia/Tokyo")
private val DeadlineFormat = DateTimeFormatter.ofPattern("M/d(E) H:mm", Locale.JAPANESE)

/** 締め切りなどの日時（日本時間） */
fun formatDeadline(iso: String?): String? =
    iso?.let { runCatching { formatDateTime(Instant.parse(it).toEpochMilli()) }.getOrNull() }

/** 日時（日本時間。「11/12(木) 0:00」）。締め切りと同じ書き方 */
fun formatDateTime(epochMillis: Long): String = DeadlineFormat.format(Instant.ofEpochMilli(epochMillis).atZone(Tokyo))

/**
 * 保存・提出などの間、画面全体を塞ぐ。
 * ⚠ 押せないだけでなく、スクロールや戻る操作も止める（途中で別の画面に移ると、
 *    送り終えた結果を受け取る画面が無くなり、保存できたのか分からなくなる）。
 */
@Composable
fun BusyOverlay(label: String) {
    BackHandler(enabled = true) {}
    Box(
        Modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = 0.5f))
            .pointerInput(Unit) {
                awaitPointerEventScope {
                    while (true) awaitPointerEvent().changes.forEach { it.consume() }
                }
            },
        contentAlignment = Alignment.Center,
    ) {
        Surface(shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.surfaceContainerHigh, tonalElevation = 6.dp) {
            Row(Modifier.padding(horizontal = 24.dp, vertical = 20.dp), verticalAlignment = Alignment.CenterVertically) {
                CircularProgressIndicator(Modifier.size(28.dp), strokeWidth = 3.dp)
                Text(label.ifEmpty { "保存中…" }, style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(start = 16.dp))
            }
        }
    }
}

/**
 * 画面の下に重ねる小さな「読み込んでいます…」（操作は塞がない。他球団の選手の詳細を開く間など）。
 * 塞ぐのは保存・提出の間だけ（[BusyOverlay]）
 */
@Composable
fun LoadingPill(text: String, modifier: Modifier = Modifier) {
    Surface(
        shape = RoundedCornerShape(20.dp),
        color = MaterialTheme.colorScheme.inverseSurface,
        contentColor = MaterialTheme.colorScheme.inverseOnSurface,
        tonalElevation = 6.dp,
        modifier = modifier.testTag("loading-pill"),
    ) {
        Row(Modifier.padding(horizontal = 16.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            CircularProgressIndicator(Modifier.size(18.dp), color = MaterialTheme.colorScheme.inverseOnSurface, strokeWidth = 2.dp)
            Text(text, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(start = 10.dp))
        }
    }
}

@Composable
fun Section(title: String? = null, modifier: Modifier = Modifier, trailing: (@Composable () -> Unit)? = null, content: @Composable () -> Unit) {
    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainer), modifier = modifier.fillMaxWidth()) {
        Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (title != null || trailing != null) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(title.orEmpty(), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                    trailing?.invoke()
                }
            }
            content()
        }
    }
}

@Composable
fun Muted(text: String, modifier: Modifier = Modifier) {
    Text(text, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = modifier)
}

@Composable
fun Caption(text: String) {
    Text(
        text,
        style = MaterialTheme.typography.labelLarge,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.padding(top = 12.dp, bottom = 2.dp, start = 4.dp),
    )
}

/** 能力値。⚠ 文字のランクだけにせず、数字をランクの色で出す（以前の指摘） */
@Composable
fun AbilityNum(label: String?, value: Int?, velocity: Boolean = false, stamina: Boolean = false) {
    // 字の見出しと数字はベースラインでそろえる（下ぞろえだと大きさの違う字の高さがずれる）
    Row {
        if (label != null) Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.alignByBaseline())
        Text(
            value?.toString() ?: "—",
            style = MaterialTheme.typography.bodySmall,
            fontWeight = FontWeight.Bold,
            color = value?.let { abilityColor(it, velocity, stamina) } ?: MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.alignByBaseline(),
        )
    }
}

/**
 * 読み込みに失敗したときの知らせと「読み直す」（試合・選手・成績・指導者・ホームで同じ形）。
 * ⚠ 以前は画面ごとに「読み込めませんでした: …」だけを出していて、読み直すには画面を離れて戻るしかなかった
 */
@Composable
fun LoadFailed(message: String, onRetry: () -> Unit, modifier: Modifier = Modifier, title: String = "読み込めませんでした") {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text("$title: $message", color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium)
        OutlinedButton(onClick = onRetry) { Text("読み直す") }
    }
}

/**
 * 選手の能力を1行で。**どの画面でも同じ並び**（スタメンの行 [FielderRow] と同じ。いしだ 2026-11-13: 画面ごとに能力の出し方がまちまち）。
 * 野手は 打撃（ミ パ 眼 走）｜守備（守 肩）、投手は 速 制 ス 回転 と変化球。
 * ⚠ 以前はトレード・キャンプ・トライアウトだけ「ミ パ 走 守」で、選球眼と肩が出ていなかった
 */
@Composable
fun AbilityLine(p: JsonObject) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        if (p.at("position").str() == "pitcher") {
            PitchingCells(
                p.at("pitching", "velocity").int(), p.at("pitching", "control").int(), p.at("pitching", "stamina").int(),
                p.at("pitching", "spinRate").int(),
                pitchesShort(p.at("pitching", "arsenal").list().mapNotNull { it.obj() }.map { it.at("type").str() to it.at("level").int() }),
            )
        } else {
            BattingCells(
                p.at("batting", "meet").int(), p.at("batting", "power").int(), p.at("batting", "eye").int(), p.at("physical", "speed").int(),
                p.at("fielding", "defense").int(), p.at("physical", "arm").int(),
            )
        }
    }
}

/** 能力1つ（幅をそろえて、行が変わっても同じ能力が縦に並ぶように） */
@Composable
fun AbilityCell(label: String, value: Int?, width: Int = 32, velocity: Boolean = false, stamina: Boolean = false) {
    Box(Modifier.width(width.dp)) { AbilityNum(label, value, velocity, stamina) }
}

/** 区切り線（打撃と守備の間） */
@Composable
fun CellDivider() {
    Box(Modifier.padding(horizontal = 4.dp).width(1.dp).height(14.dp).background(MaterialTheme.colorScheme.outlineVariant))
}

/** 野手の能力の並び（ミ パ 眼 走 ｜ 守 肩）。スタメン・トレード・キャンプなどで共通 */
@Composable
fun BattingCells(meet: Int?, power: Int?, eye: Int?, speed: Int?, defense: Int?, arm: Int?) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        AbilityCell("ミ", meet)
        AbilityCell("パ", power)
        AbilityCell("眼", eye)
        AbilityCell("走", speed)
        CellDivider()
        AbilityCell("守", defense)
        AbilityCell("肩", arm)
    }
}

/** 投手の能力の並び（速 制 ス 回転 ＋ 変化球）。投手起用・トレード・キャンプなどで共通 */
@Composable
fun PitchingCells(velocity: Int?, control: Int?, stamina: Int?, spin: Int?, pitches: List<Pair<String, Int?>>) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        AbilityCell("速", velocity, width = 40, velocity = true)
        AbilityCell("制", control)
        AbilityCell("ス", stamina, width = 38, stamina = true)
        // ⚠「回」だけだとキャンプのカードの「回復」と紛らわしいので「回転」。持たない一覧（初期メンバーの組など）では出さない
        if (spin != null) AbilityCell("回転", spin, width = 44)
        // ⚠ 変化球も**能力と同じ色付きの数字**で出す（いしだ 2026-11-13: 灰色の小さな字で「…」と切れ、目立たなかった。
        //    持ち球は防御率を0.4〜0.8動かすほど効く）。良い球から順に、丸ごと入るぶんだけ（途中で切らない）
        if (pitches.isNotEmpty()) {
            CellDivider()
            FittingRow(Modifier.weight(1f), alignEnd = false, gapDp = 6) {
                pitches.forEach { (label, level) -> AbilityNum(label, level) }
            }
        }
    }
}

/** 変化球を短い名前と変化量で、良い順に（「スラ」78。直球は全員が持っているので外す） */
fun pitchesShort(arsenal: List<Pair<String?, Int?>>): List<Pair<String, Int?>> =
    arsenal.filter { (type, _) -> type != null && type != "straight" }
        .sortedByDescending { it.second ?: 0 }
        .map { (type, level) -> (PITCH_TYPE_NAMES[type] ?: type.orEmpty()).take(2) to level }

/** 名前・年齢・守備位置の1行（押すと選手の詳細） */
@Composable
fun PlayerName(p: JsonObject, onOpen: ((JsonObject) -> Unit)?, modifier: Modifier = Modifier, bold: Boolean = true) {
    val (text, inline) = conditionName(p.at("condition").int(), p.at("name").str().orEmpty())
    Text(
        text,
        inlineContent = inline,
        fontWeight = if (bold) FontWeight.SemiBold else FontWeight.Normal,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
        modifier = modifier.then(if (onOpen != null) Modifier.clickable { onOpen(p) } else Modifier),
    )
}

@Composable
fun PlayerSummary(p: JsonObject, onOpen: ((JsonObject) -> Unit)?, trailing: (@Composable () -> Unit)? = null) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                PlayerName(p, onOpen, Modifier.weight(1f, fill = false))
                Muted("  ${p.at("age").int() ?: "-"}歳 ${positionLabel(p.at("position").str())}")
            }
            AbilityLine(p)
        }
        trailing?.invoke()
    }
}

/**
 * 選択肢が数個のものはボタンを並べる（PC版の共通のルール。開かないと何があるか分からないものにしない）。
 * 幅が足りなければ折り返す。
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ChoiceRow(options: List<Pair<String, String>>, selected: String?, enabled: Boolean = true, onSelect: (String) -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(0.dp)) {
        options.forEach { (key, label) ->
            FilterChip(selected = key == selected, onClick = { onSelect(key) }, enabled = enabled, label = { Text(label) })
        }
    }
}

/**
 * 区分のチップ（成績の区分など）。横に流す。画面のいちばん上の切り替えは [SectionTabs]（下線のタブ）にし、
 * その下の段だけをチップにする（形を分けて、何段も重なったときにどれが上の段か分かるように。UI総点検 A3）
 */
@Composable
fun ChipTabs(
    options: List<Pair<String, String>>,
    selected: String,
    onSelect: (String) -> Unit,
    modifier: Modifier = Modifier,
    counts: Map<String, Int> = emptyMap(),
    /** 右の余白（右に別の物を並べるときは詰める） */
    endPadding: androidx.compose.ui.unit.Dp = 12.dp,
) {
    ScrollFadeRow(modifier, endPadding, Arrangement.spacedBy(6.dp)) {
        options.forEach { (key, label) ->
            val count = counts[key] ?: 0
            FilterChip(
                selected = key == selected,
                onClick = { onSelect(key) },
                label = { Text(label) },
                // 画面の見回り（ScreenTour）が文字ではなく鍵で押す（「野手」の文字は一括のボタンにも当たる）
                modifier = Modifier.testTag("chip-$key"),
                // 未完了の数（下のタブの数字と同じ数え方）
                trailingIcon = if (count > 0) ({ Badge { Text("$count") } }) else null,
            )
        }
    }
}

/**
 * 画面のいちばん上の切り替え（下線のタブ）。並べ方・鍵（`chip-<鍵>`）・数の出し方は [ChipTabs] と同じで、形だけが違う。
 * ⚠ 2段目からは [ChipTabs]。同じ形のチップが4段重なり、どれが上の段か分かりにくかった（UI総点検 A3）
 */
@Composable
fun SectionTabs(
    options: List<Pair<String, String>>,
    selected: String,
    onSelect: (String) -> Unit,
    modifier: Modifier = Modifier,
    counts: Map<String, Int> = emptyMap(),
    endPadding: androidx.compose.ui.unit.Dp = 12.dp,
) {
    val line = MaterialTheme.colorScheme.outlineVariant
    val accent = MaterialTheme.colorScheme.primary
    ScrollFadeRow(
        modifier.drawBehind {
            val h = 1.dp.toPx()
            drawRect(line, Offset(0f, size.height - h), Size(size.width, h))
        },
        endPadding,
        Arrangement.spacedBy(2.dp),
    ) {
        options.forEach { (key, label) ->
            val on = key == selected
            val count = counts[key] ?: 0
            Row(
                Modifier
                    .testTag("chip-$key")
                    .selectable(selected = on, role = androidx.compose.ui.semantics.Role.Tab, onClick = { onSelect(key) })
                    .drawBehind {
                        if (on) {
                            val h = 3.dp.toPx()
                            drawRect(accent, Offset(0f, size.height - h), Size(size.width, h))
                        }
                    }
                    .height(44.dp)
                    .padding(horizontal = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    label,
                    fontWeight = if (on) FontWeight.Bold else FontWeight.Medium,
                    color = if (on) accent else MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    softWrap = false,
                )
                if (count > 0) Badge(Modifier.padding(start = 4.dp)) { Text("$count") }
            }
        }
    }
}

/**
 * 横に流す段。右に続きがあるときは右の端をぼかし、小さな矢印を出す（押すと先へ送る）。
 * ⚠ 以前は右が途中で切れているだけで、続きがあることに気づきにくかった（UI総点検 A3）
 */
@Composable
private fun ScrollFadeRow(
    modifier: Modifier,
    endPadding: androidx.compose.ui.unit.Dp,
    arrangement: Arrangement.Horizontal,
    content: @Composable androidx.compose.foundation.layout.RowScope.() -> Unit,
) {
    val scroll = rememberScrollState()
    val more = scroll.canScrollForward
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    Box(modifier) {
        Row(
            Modifier
                .graphicsLayer(compositingStrategy = androidx.compose.ui.graphics.CompositingStrategy.Offscreen)
                .drawWithContent {
                    drawContent()
                    if (more) {
                        val w = 36.dp.toPx()
                        drawRect(
                            androidx.compose.ui.graphics.Brush.horizontalGradient(
                                listOf(Color.Transparent, Color.Black),
                                startX = size.width - w,
                                endX = size.width,
                            ),
                            blendMode = androidx.compose.ui.graphics.BlendMode.DstOut,
                        )
                    }
                }
                .horizontalScroll(scroll)
                .padding(start = 12.dp, end = endPadding),
            horizontalArrangement = arrangement,
            verticalAlignment = Alignment.CenterVertically,
            content = content,
        )
        if (more) {
            Text(
                "›",
                fontSize = 20.sp,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier
                    .align(Alignment.CenterEnd)
                    .clickable { scope.launch { scroll.animateScrollBy(scroll.viewportSize * 0.6f) } }
                    .padding(horizontal = 4.dp),
            )
        }
    }
}

private val RowHeight = 40.dp
private val NameWidth = 118.dp

/**
 * ドラフトの気配の札（黄色。「西武注目」「中日接触」）。サーバーが名簿の選手に付ける `proWatch`
 * （server/proDraft.mjs の proWatchList。噂の出た日から指名の日まで）。⚠ Web 版は `ProWatchBadge`（同じ文）
 */
@Composable
fun ProWatchChip(watch: kotlinx.serialization.json.JsonElement?, modifier: Modifier = Modifier) {
    val npb = watch.at("npb").str() ?: return
    val hot = watch.at("level").str() == "hot"
    Text(
        npb + if (hot) "接触" else "注目",
        modifier = modifier
            .background(if (hot) Color(0xFFFFB300) else Color(0xFFF5C518), RoundedCornerShape(3.dp))
            .padding(horizontal = 4.dp),
        fontSize = 9.sp,
        lineHeight = 12.sp,
        fontWeight = FontWeight.Bold,
        color = Color(0xFF3A2C00),
        maxLines = 1,
    )
}

/**
 * 成績の表（PC版の「成績一覧」と同じ1つの形）。名前の列は固定し、数字の列だけ横に流す。
 * 見出しを押すと並べ替え（もう一度押すと逆順）。名前を押すと選手の詳細。
 */
@Composable
fun StatTable(
    players: List<JsonObject>,
    columns: List<StatColumn>,
    sortId: String?,
    ascending: Boolean,
    onSort: (StatColumn) -> Unit,
    onPlayer: (JsonObject) -> Unit,
    highlight: (JsonObject) -> Boolean = { false },
    sub: (JsonObject) -> String = { positionLabel(it.at("position").str()) },
    /** 1人もいないときの文（なぜいないのかは呼ぶ側が知っている） */
    empty: String = "該当する選手がいません",
    /** 右端に固定する列（契約更改の「解雇」ボタンなど）。数字の列と一緒に横へ流れない */
    trailing: (@Composable (JsonObject) -> Unit)? = null,
    trailingHeader: String = "",
    trailingWidth: Dp = 76.dp,
    /**
     * 新しい見た目: 成績の数字の段位（S〜F、リーグ平均比。`statGrade`）。渡さなければ付けない。
     * ⚠ 入のときだけ使う（切のときは今までと同じ表）
     */
    grade: ((StatColumn, Double?, JsonObject) -> Char?)? = null,
    /** 行（名前の列より右）を押したとき。名前は [onPlayer]（選手の詳細）のまま */
    onRow: ((JsonObject) -> Unit)? = null,
    /** この行の下に [expansion] を横いっぱいに開く（契約更改の操作など）。開くのは1行だけ */
    expanded: (JsonObject) -> Boolean = { false },
    expansion: (@Composable (JsonObject) -> Unit)? = null,
) {
    val divider = MaterialTheme.colorScheme.outlineVariant
    // 新しい見た目（Web の `look/feel.css` 案2〜4と同じ考え）: 見出しの下に球団色の線・1行おきの縞・
    // 数字の頭に S〜F の札・並べ替えた列の棒（左から伸びる）・並べ替え／項目を変えたら行が上から順に浮かぶ
    val look = LocalLook.current
    val lookLine = if (look.on) lookColor(look.teamLook(look.capTeam)?.c2) ?: divider else null
    val sortColumn = if (look.on) columns.firstOrNull { it.id == sortId } else null
    val barOf: ((Double?) -> Float?)? = sortColumn?.let { c ->
        val values = players.mapNotNull { c.get(it)?.takeIf { v -> v.isFinite() } }
        val min = values.minOrNull()
        val max = values.maxOrNull()
        if (values.size < 2 || min == null || max == null || max == min) null
        else { v: Double? -> v?.takeIf { it.isFinite() }?.let { ((if (c.ascending) max - it else it - min) / (max - min)).toFloat() } }
    }
    val enter = androidx.compose.runtime.remember(sortId, ascending, columns.map { it.id }) {
        androidx.compose.animation.core.Animatable(if (look.on) 0f else 1f)
    }
    androidx.compose.runtime.LaunchedEffect(enter) {
        if (look.on) enter.animateTo(1f, androidx.compose.animation.core.tween(420))
    }
    /**
     * i 行目の浮かび方（0〜1）。上の行から少しずつ遅れて。
     * ⚠ 遅れは12行目で頭打ちにする（以前は17行目より下が最後まで薄いまま、41行目より下は見えなかった）
     */
    fun rise(i: Int): Float = if (!look.on) 1f else ((enter.value * 1.6f) - minOf(i, 12) * 0.04f).coerceIn(0f, 1f)
    fun Modifier.lookRow(i: Int, highlighted: Boolean): Modifier =
        if (!look.on) this
        else this
            .graphicsLayer {
                val k = rise(i)
                alpha = k
                translationY = (1f - k) * 6.dp.toPx()
            }
            .then(if (!highlighted && i % 2 == 1) Modifier.background(Color.White.copy(alpha = 0.03f)) else Modifier)
    val hScroll = rememberScrollState()
    // ⚠ 行の高さは文字の大きさの設定に合わせて伸ばす。dp で固定のままだと、端末の文字を大きくしている人では
    //    名前＋「守備 年齢」の2行が行に入りきらず、はみ出した下の行（年齢）に次の行の色付きの背景が重なって切れて見えた
    val rowHeight = RowHeight * androidx.compose.ui.platform.LocalDensity.current.fontScale.coerceAtLeast(1f)
    val colWidth: (StatColumn) -> Dp = { c -> if (c.label.length >= 4) 64.dp else 52.dp }
    val rowClick: (JsonObject) -> Modifier = { p -> onRow?.let { f -> Modifier.clickable { f(p) } } ?: Modifier }
    // 表の一部（rows の行だけ）。開いた行があるときは、その行までと、開いた中身と、その下の行に分けて描く
    // ⚠ 横に流す位置（hScroll）は分けた表どうしで同じものを使う（片方だけ流れて列がずれないように）
    @Composable
    fun Part(rows: List<IndexedValue<JsonObject>>, header: Boolean) {
    Row(Modifier.fillMaxWidth()) {
        Column(Modifier.width(NameWidth)) {
            if (header) HeaderCell("選手", NameWidth, TextAlign.Start, null, lookLine)
            rows.forEach { (i, p) ->
                Row(
                    Modifier
                        .lookRow(i, highlight(p))
                        .height(rowHeight)
                        .fillMaxWidth()
                        .background(if (highlight(p)) MaterialTheme.colorScheme.primary.copy(alpha = 0.14f) else Color.Transparent)
                        .clickable { onPlayer(p) }
                        .padding(start = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column {
                        val (nameText, nameInline) = conditionName(p.at("condition").int(), p.at("name").str().orEmpty(), gap = "")
                        Text(
                            nameText,
                            inlineContent = nameInline,
                            fontSize = 13.sp,
                            // ⚠ 行の高さを決めて詰める。既定（本文の24sp）のままだと2行で行の高さを超え、
                            //    下の「守備 年齢」が次の行に食い込んでいた
                            lineHeight = 17.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            color = MaterialTheme.colorScheme.primary,
                        )
                        // ⚠ 名前の列は 118dp。札（「ソフトバンク接触」）を切らないよう、先に縮むのは守備位置・投打の文（監査 2026-11-21）
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(sub(p), fontSize = 10.sp, lineHeight = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                            ProWatchChip(p.at("proWatch"), Modifier.padding(start = 4.dp))
                        }
                    }
                }
            }
        }
        Column(Modifier.weight(1f).horizontalScroll(hScroll)) {
            if (header) Row {
                columns.forEach { c ->
                    val mark = if (c.id == sortId) (if (ascending) "▲" else "▼") else ""
                    HeaderCell(c.label + mark, colWidth(c), TextAlign.End, { onSort(c) }, lookLine)
                }
            }
            rows.forEach { (i, p) ->
                Row(
                    Modifier
                        .lookRow(i, highlight(p))
                        .then(rowClick(p))
                        .height(rowHeight)
                        .background(if (highlight(p)) MaterialTheme.colorScheme.primary.copy(alpha = 0.14f) else Color.Transparent),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    columns.forEach { c ->
                        val v = c.get(p)
                        val rank = statRank(c, v)
                        if (!look.on) {
                            Text(
                                formatStat(c, v),
                                fontSize = 13.sp,
                                textAlign = TextAlign.End,
                                fontWeight = if (rank != null) FontWeight.Bold else FontWeight.Normal,
                                color = rank?.let { rankColor(it) } ?: MaterialTheme.colorScheme.onSurface,
                                modifier = Modifier.width(colWidth(c)).padding(end = 6.dp),
                            )
                        } else {
                            val graded = grade?.invoke(c, v, p)
                            val chip = rank ?: graded
                            val bar = if (c.id == sortId) barOf?.invoke(v) else null
                            Row(
                                Modifier
                                    .width(colWidth(c))
                                    .fillMaxHeight()
                                    .then(
                                        if (bar == null) Modifier
                                        else Modifier.drawBehind {
                                            // 行の下端に3dpの棒（Web の並べ替えた列の棒と同じ。左から伸びる）
                                            val h = 3.dp.toPx()
                                            val y = size.height - 5.dp.toPx()
                                            val left = 4.dp.toPx()
                                            val w = size.width - left - 6.dp.toPx()
                                            drawRect(Color.White.copy(alpha = 0.1f), Offset(left, y), Size(w, h))
                                            drawRect(LookBarColor, Offset(left, y), Size(w * bar * enter.value, h))
                                        },
                                    )
                                    .padding(end = 6.dp),
                                horizontalArrangement = Arrangement.End,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                if (chip != null) RankLetterChip(chip, Modifier.padding(end = 3.dp), size = 13.dp)
                                Text(
                                    formatStat(c, v),
                                    fontSize = 13.sp,
                                    maxLines = 1,
                                    softWrap = false,
                                    fontWeight = if (chip != null) FontWeight.Bold else FontWeight.Normal,
                                    color = chip?.let { rankColor(it) } ?: MaterialTheme.colorScheme.onSurface,
                                )
                            }
                        }
                    }
                }
            }
        }
        if (trailing != null) {
            Column(Modifier.width(trailingWidth)) {
                if (header) HeaderCell(trailingHeader, trailingWidth, TextAlign.Start, null, lookLine)
                rows.forEach { (i, p) ->
                    Box(
                        Modifier
                            .lookRow(i, highlight(p))
                            .then(rowClick(p))
                            .height(rowHeight)
                            .fillMaxWidth()
                            .background(if (highlight(p)) MaterialTheme.colorScheme.primary.copy(alpha = 0.14f) else Color.Transparent),
                        contentAlignment = Alignment.Center,
                    ) { trailing(p) }
                }
            }
        }
    }
    }
    val all = players.withIndex().toList()
    val open = if (expansion == null) -1 else all.indexOfFirst { expanded(it.value) }
    if (open < 0) {
        Part(all, header = true)
    } else {
        Part(all.subList(0, open + 1), header = true)
        expansion!!(all[open].value)
        if (open + 1 < all.size) Part(all.subList(open + 1, all.size), header = false)
    }
    if (players.isEmpty()) Muted(empty, Modifier.padding(12.dp))
    Box(Modifier.fillMaxWidth().height(1.dp).border(1.dp, divider))
}

/** 並べ替えた列の棒の色（Web の `look/feel.css` と同じ水色） */
private val LookBarColor = Color(0xFF67E8F9)

/** @param line 新しい見た目の見出しの下の線（球団の色）。切のときは null */
@Composable
private fun HeaderCell(text: String, width: Dp, align: TextAlign, onClick: (() -> Unit)?, line: Color? = null) {
    Box(
        Modifier
            .width(width)
            .height(32.dp)
            .then(
                if (line == null) Modifier
                else Modifier.drawBehind {
                    val h = 2.dp.toPx()
                    drawRect(line, Offset(0f, size.height - h), Size(size.width, h))
                },
            )
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .padding(horizontal = 4.dp),
        contentAlignment = if (align == TextAlign.End) Alignment.CenterEnd else Alignment.CenterStart,
    ) {
        Text(text, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, fontWeight = FontWeight.SemiBold)
    }
}

/** 小さな札（「スタメン」「ローテ」「退団予定」など） */
@Composable
fun Tag(text: String, color: Color = MaterialTheme.colorScheme.secondary) {
    Text(
        text,
        fontSize = 10.sp,
        color = color,
        fontWeight = FontWeight.Bold,
        // 札の中で折り返さない（狭いと2行の札になって行の高さが崩れた）
        maxLines = 1,
        softWrap = false,
        modifier = Modifier.border(1.dp, color.copy(alpha = 0.6f), RoundedCornerShape(4.dp)).padding(horizontal = 4.dp, vertical = 1.dp),
    )
}

/**
 * 説明書き・注意書きを開く「ⓘ」。**画面に常に出さず、ここに詰める**（いしだ指定: アプリは狭いので場所が大事。
 * 操作のしかた・決まりごとの説明はここ。画面には数字と状態だけを置く）
 */
@Composable
fun InfoButton(title: String, lines: List<String>, modifier: Modifier = Modifier) {
    var open by rememberSaveable { mutableStateOf(false) }
    // ⚠ 押せる大きさは 48dp（以前は 32dp で、見出しの横の小さな印を押しそこねた）
    Box(
        modifier.size(48.dp).clickable { open = true },
        contentAlignment = Alignment.Center,
    ) {
        Text("ⓘ", fontSize = 18.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
    if (open) {
        androidx.compose.material3.AlertDialog(
            onDismissRequest = { open = false },
            confirmButton = { androidx.compose.material3.TextButton(onClick = { open = false }) { Text("閉じる") } },
            title = { Text(title) },
            text = {
                Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    lines.forEach { Text(it, style = MaterialTheme.typography.bodyMedium) }
                }
            },
        )
    }
}

