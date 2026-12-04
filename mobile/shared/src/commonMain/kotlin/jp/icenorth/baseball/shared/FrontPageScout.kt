package jp.icenorth.baseball.shared

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/*
 * 4面「スカウト面」（いしだ 2026-12-03「どの選手がプロ（NPB）から評価されているか、その選手の**どこが**
 * 評価されているかを、スカウト評のコメントで読める新聞面が欲しい」）。
 * リーグ全体の注目選手（ビューの `proWatch`）を並べ、1人ずつスカウト評（長所→課題→締め）を付ける。
 * 評の元（`good`・`weak`・`band`）はサーバーが Web の `src/online/paper/scoutNotes.js` の表で付ける。
 * 古いサーバー（項目が無い）の行は一覧だけで評は書かない。注目が1人もいない日は面を作らない。
 *
 * ⚠ PC 版（src/online/paper/scout.js）はこのファイルの写し。文を変えたら両方を直し、期待値を書き出し直す
 *    （`node mobile/tools/expect-paper.mjs`。答え合わせは FrontPageWebTest）
 */

/** 4面の1人。[teamName] と [id] は選手の詳細を開くため。[band] は「上位候補」など（古いサーバーは null） */
data class ScoutRow(
    val id: Long?,
    val teamName: String,
    val name: String,
    val team: String,
    val age: Int?,
    val position: String?,
    val npb: String,
    val hot: Boolean,
    val band: String?,
    val mine: Boolean,
    val comment: String?,
)

/** 4面（スカウト面） */
data class ScoutPage(val section: String, val headline: String, val lead: String, val rows: List<ScoutRow>)

const val SCOUT_SECTION = "NPB スカウト通信"
internal const val SCOUT_INDEX = "4面 スカウト通信"

private val BAND_ORDER = mapOf("top" to 0, "mid" to 1, "dev" to 2)
private val BAND_LABELS = mapOf("top" to "上位候補", "mid" to "中位候補", "dev" to "育成候補")

private class ScoutSource(
    val id: Long?,
    val name: String,
    val team: String,
    val npb: String,
    val hot: Boolean,
    val pos: String?,
    val age: Int?,
    val throws: String?,
    val bats: String?,
    val good: List<String>,
    val weak: String?,
    val band: String?,
)

private fun scoutRow(o: JsonObject?): ScoutSource? {
    o ?: return null
    val name = o.at("name").str() ?: return null
    val npb = o.at("npb").str() ?: return null
    val band = o.at("band").str()
    return ScoutSource(
        id = o.at("id").long(),
        name = name,
        team = o.at("team").str().orEmpty(),
        npb = npb,
        hot = o.at("level").str() == "hot",
        pos = o.at("pos").str(),
        age = o.at("age").int(),
        throws = o.at("throws").str(),
        bats = o.at("bats").str(),
        good = o.at("good").list().mapNotNull { (it as? JsonPrimitive)?.takeIf { p -> p.isString }?.content },
        weak = o.at("weak").str(),
        band = band?.takeIf { it in BAND_ORDER },
    )
}

/** 一覧に出す守備位置（投手は「右腕」「左腕」、野手は左打・両打を添える）。分からなければ null */
private fun positionLabel(r: ScoutSource): String? {
    val pos = r.pos ?: return null
    if (pos == "pitcher") return if (r.throws == "left") "左腕" else "右腕"
    val noun = positionNoun(pos)
    return when (r.bats) {
        "left" -> "${noun}・左打"
        "switch" -> "${noun}・両打"
        else -> noun
    }
}

/** 長所の1文（知らない印は null） */
private fun goodLine(token: String, pen: Pen, salt: Int): String? {
    val parts = token.split(':')
    val k = parts[0]
    val v = parts.getOrNull(1)
    return when (k) {
        "velo" -> {
            val km = v?.takeIf { Regex("\\d{1,3}").matches(it) }?.toInt() ?: 0
            if (km <= 0) null
            else if (km >= 150) pen.pick(listOf("最速${km}kmの直球は力強い。", "最速${km}kmの真っすぐはプロでも通用する。", "最速${km}kmの速球で押せるのが最大の武器だ。"), salt)
            else pen.pick(listOf("${km}kmの速球に勢いがある。", "${km}kmの真っすぐで打者を押し込む。"), salt)
        }
        "control" -> pen.pick(listOf("狙ったところへ投げ切る制球力がある。", "制球が安定していて、四球で崩れない。"), salt)
        "breaking" -> pen.pick(listOf("変化球のキレが良く、空振りが取れる。", "決め球の変化球は一級品だ。"), salt)
        "stamina" -> pen.pick(listOf("長い回を投げ切るスタミナがある。", "球数を重ねても球威が落ちない。"), salt)
        "power" -> pen.pick(listOf("打球の速さはリーグで頭一つ抜けている。", "逆方向にも放り込める長打力が魅力だ。"), salt)
        "meet" -> pen.pick(listOf("バットコントロールが巧みで、簡単には三振しない。", "どんな球にも合わせる確実性がある。"), salt)
        "eye" -> pen.pick(listOf("選球眼が良く、ボール球に手を出さない。", "球をじっくり見極められる。"), salt)
        "speed" -> pen.pick(listOf("足の速さは一級品だ。", "一塁までの速さが目を引く。"), salt)
        "defense" -> pen.pick(listOf("守備範囲が広く、守りで計算が立つ。", "グラブさばきが柔らかい。"), salt)
        "arm" -> pen.pick(listOf("強肩で、送球の強さが光る。", "肩の強さはプロでも上位だ。"), salt)
        else -> null
    }
}

/** 課題の1文（知らない印は null） */
private fun weakLine(k: String, pen: Pen, salt: Int): String? = when (k) {
    "control" -> pen.pick(listOf("制球にばらつきがあるのが課題だ。", "四球を減らせるかが鍵になる。"), salt)
    "breaking" -> pen.pick(listOf("変化球の精度はまだ物足りない。", "決め球になる変化球が欲しい。"), salt)
    "stamina" -> pen.pick(listOf("スタミナには不安が残る。", "長い回を投げる体力はこれから。"), salt)
    "meet" -> pen.pick(listOf("確実性はまだ低い。", "三振の多さが課題だ。"), salt)
    "power" -> pen.pick(listOf("力強さはまだ足りない。", "長打は多くない。"), salt)
    "eye" -> pen.pick(listOf("早打ちで、ボール球に手を出しがちだ。", "球の見極めが課題だ。"), salt)
    "defense" -> pen.pick(listOf("守備は粗い。", "守りには課題が残る。"), salt)
    "speed" -> pen.pick(listOf("足は速くない。", "走塁は平凡だ。"), salt)
    "arm" -> pen.pick(listOf("肩の強さは物足りない。", "送球の弱さが気になる。"), salt)
    else -> null
}

/** 締めの1文（評価の重さで。NPB 球団の略称まで。実在のスカウトの名前は出さない） */
private fun closeLine(r: ScoutSource, pen: Pen, salt: Int, hasWeak: Boolean): String {
    val npb = r.npb
    return when (r.band) {
        "top" -> if (hasWeak) pen.pick(listOf("それでも${npb}のスカウトは「上位で消える選手」と言い切る。", "それを差し引いても、${npb}は上位指名の候補に挙げている。"), salt)
        else pen.pick(listOf("${npb}のスカウトは「上位で消える選手」と言い切る。", "${npb}は上位指名の候補に挙げている。"), salt)
        "mid" -> pen.pick(listOf("${npb}のスカウトは「中位で獲れれば面白い」と話す。", "${npb}は中位指名の候補にリストアップした。"), salt)
        else -> pen.pick(listOf("${npb}のスカウトは「育成からでも欲しい素材」と話す。", "育成枠での指名も視野に入る。${npb}がもう一段の成長を待っている。"), salt)
    }
}

/** 1人のスカウト評（2〜3文）。評の元が無い（古いサーバー）行は null */
private fun scoutComment(r: ScoutSource, base: Int): String? {
    if (r.band == null) return null
    val pen = Pen(base * 31 + r.name.hashCode())
    val goods = r.good.mapIndexedNotNull { i, g -> goodLine(g, pen, 70 + i) }
    val weak = r.weak?.let { weakLine(it, pen, 72) }
    val first = goods.firstOrNull() ?: pen.pick(listOf("素材の良さを買われている。", "伸びしろの大きさが評価されている。"), 73)
    val second = weak ?: goods.getOrNull(1)
    return listOfNotNull(first, second, closeLine(r, pen, 74, weak != null)).joinToString("")
}

/**
 * 4面。注目が1人もいない（または `proWatch` の無い古いサーバー）ときは null。
 * @param national 全国紙（リーグ全体の番付として扱う）。地元紙は自球団の選手を先頭に
 */
internal fun buildScoutPage(view: LeagueView, raw: JsonObject?, national: Boolean): ScoutPage? {
    val rows = raw?.get("proWatch").list().mapNotNull { scoutRow(it.obj()) }
    if (rows.isEmpty()) return null
    val team = view.teamName ?: ""
    val me = view.teamShort(team)
    val date = view.currentDate
    val base = dayKey(view.year ?: 0, date?.month ?: 0, date?.day ?: 0)
    val pen = Pen(base + if (national) 11 else 5)
    // 評価の重い順（同じなら接触が先、その次は元の並び＝点の高い順）。地元紙は自球団の選手を先頭に
    fun order(r: ScoutSource) = (if (national || r.team != team) 1 else 0) * 100 + (BAND_ORDER[r.band] ?: 3) * 10 + (if (r.hot) 0 else 1)
    val sorted = rows.sortedBy { order(it) }
    val hot = rows.count { it.hot }
    val npbs = rows.map { it.npb }.toSet().size
    val ours = rows.filter { it.team == team }
    val lead = sorted[0]
    val headline = when {
        !national && ours.isNotEmpty() -> {
            val o = ours[0]
            when {
                ours.size >= 2 -> pen.pick(listOf("${me}から${ours.size}人 プロの目", "${me}勢${ours.size}人にNPBが熱視線"), 80)
                o.hot -> pen.pick(listOf("${o.npb}、${me}の${o.name}に本腰", "${o.name}に${o.npb}が接触"), 81)
                else -> pen.pick(listOf("${o.npb}が${me}の${o.name}を追う", "${me}の${o.name}にスカウトの目"), 82)
            }
        }
        hot >= 2 -> pen.pick(listOf("${hot}人に指名の気配 NPB${npbs}球団が動く", "ドラフト戦線 接触は${hot}人"), 83)
        hot == 1 -> {
            val h = rows.first { it.hot }
            pen.pick(listOf("${h.npb}、${view.teamShort(h.team)}の${h.name}に接触", "${h.name}（${view.teamShort(h.team)}）に${h.npb}が本腰"), 84)
        }
        else -> pen.pick(listOf("NPB${npbs}球団が視察 注目は${rows.size}人", "スカウト${npbs}球団、独立リーグへ"), 85)
    }
    val leadText = "このリーグでプロが追う選手は${rows.size}人" +
        (if (hot > 0) "、うち接触は${hot}人。" else "。") +
        (if (!national && ours.isNotEmpty()) "${me}からは${ours.size}人が名を連ねる。" else "") +
        (if (lead.band == "top") "中でも${view.teamShort(lead.team)}の${lead.name}は上位指名の声も上がる。" else "")
    return ScoutPage(
        section = SCOUT_SECTION,
        headline = headline,
        lead = leadText,
        rows = sorted.map { r ->
            ScoutRow(
                id = r.id,
                teamName = r.team,
                name = r.name,
                team = view.teamShort(r.team),
                age = r.age,
                position = positionLabel(r),
                npb = r.npb,
                hot = r.hot,
                band = r.band?.let { BAND_LABELS[it] },
                mine = r.team == team,
                comment = scoutComment(r, base),
            )
        },
    )
}
