package jp.icenorth.baseball.shared

/*
 * 年の節目の記事（NPBドラフトの結果・その年の総括）。
 *
 * ⚠ いしだ 2026-12-05「新聞の上の情報、これ新聞に書くべきじゃない？」。以前はホームの新聞の上に
 *    「○年目のNPBドラフト」「○年目のまとめ」の札を別に出していた。中身はそのまま記事にして紙面に載せる
 *    （札は手続きの画面に残す。契約更改のときに「今年は誰も抜かれなかった」も分かるよう）。
 * ⚠ PC 版（src/online/paper/yearNews.js）はこのファイルの写し。文を変えたら両方を直し、期待値を書き出し直す
 *    （`node mobile/tools/expect-paper.mjs`。答え合わせは FrontPageWebTest）
 */

internal const val DRAFT_KICKER = "NPBドラフト"

/** 総括の袖（1面に載せる記事の印。[splitFront]） */
internal const val SUMMARY_KICKER = "昨季の総括"

/** 「2位」「育成3位」。順位の分からない古い行は空 */
private fun pickRank(r: ProDrafted): String = r.round?.let { "${if (r.ikusei) "育成" else ""}${it}位" } ?: ""

/** 「福岡 克修（投手・19歳）」 */
private fun draftWho(r: ProDrafted): String = "${r.name}（${positionNoun(r.position)}${r.age?.let { "・${it}歳" } ?: ""}）"

/** 「日本ハムファイターズから2位指名」 */
private fun draftPick(r: ProDrafted): String = "${r.npbTeam}から${pickRank(r)}指名"

/**
 * その年のNPBドラフトの記事（指名から年度更新まで。指名が無い年は書かない）。
 * 地元紙は自球団の選手を先に（ご褒美のひと言も）、全国紙はリーグ全体を中立に。
 */
internal fun proDraftArticle(view: LeagueView, national: Boolean): FrontPage.Article? {
    val rows = proDraftOfYear(view.chronicle, view.year)
    if (rows.isEmpty()) return null
    val team = view.teamName ?: ""
    val me = view.teamShort(team)
    val n = rows.size
    if (national) {
        val one = rows[0]
        val title = if (n == 1) "${view.teamShort(one.team)}・${one.name}、${one.npbTeam}が${pickRank(one)}指名"
        else "独立リーグから${n}人 NPBドラフトで指名"
        val body = "10月下旬のNPBドラフトで、このリーグから${n}人が指名を受けた。" +
            rows.joinToString("") { "${view.teamShort(it.team)}の${draftWho(it)}は${draftPick(it)}。" }
        return FrontPage.Article(DRAFT_KICKER, title, body, LINK_GAMES)
    }
    val ours = rows.filter { it.team == team }
    val others = rows.filter { it.team != team }
    if (ours.isEmpty()) {
        val body = rows.joinToString("") { "${view.teamShort(it.team)}の${draftWho(it)}が${draftPick(it)}を受けた。" } +
            "${me}からの指名はなかった。"
        return FrontPage.Article(DRAFT_KICKER, "NPBドラフト リーグから${n}人", body, LINK_GAMES)
    }
    val o = ours[0]
    val title = if (ours.size == 1) "${o.name}、${o.npbTeam}が${pickRank(o)}指名" else "${me}から${ours.size}人がプロへ"
    val body = ours.joinToString("") { r ->
        "${draftWho(r)}は${draftPick(r)}。" + (r.reason?.takeIf { it.isNotBlank() }?.let { "「${it}」を買われた。" } ?: "")
    } +
        (if (others.isNotEmpty()) "ほかに${others.joinToString("、") { "${view.teamShort(it.team)}の${it.name}" }}も指名を受け、リーグからは計${n}人がNPBへ。" else "") +
        (proDraftReward(ours.size, me) ?: "")
    return FrontPage.Article(DRAFT_KICKER, title, body, LINK_GAMES)
}

/**
 * その年の総括（年度更新から開幕した月まで。地元紙だけ）。順位・入退団・主な出来事を文にする。
 * ⚠ 出す時期は札と同じ（[isYearSummaryTime]。手続きの最中は出さない）
 */
internal fun yearSummaryArticle(view: LeagueView, me: String): FrontPage.Article? {
    val s = view.yearSummary ?: return null
    if (view.phase != null || !isYearSummaryTime(s.year, view.year, view.currentDate?.month)) return null
    val place = s.rank?.let { "${s.league ?: ""}${it}位" }
    val title = place?.let { "${me}の${s.year}年目は${it}" } ?: "${me}、${s.year}年目を振り返る"
    val record = s.record?.let { "（${it.wins}勝${it.losses}敗${if (it.draws > 0) "${it.draws}分" else ""}）" } ?: ""
    fun names(list: List<YearSummaryMove>): String =
        list.take(4).joinToString("・") { it.name } + if (list.size > 4) "ら" else ""
    val moves = when {
        s.joined.isEmpty() && s.left.isEmpty() -> "入退団は無かった。"
        else -> "入団${s.joined.size}人" + (if (s.joined.isNotEmpty()) "（${names(s.joined)}）" else "") +
            "、退団${s.left.size}人" + (if (s.left.isNotEmpty()) "（${names(s.left)}）" else "") + "。"
    }
    val body = (place?.let { "${s.year}年目は${it}${record}で終えた。" } ?: "") +
        moves +
        (if (s.topics.isNotEmpty()) "主な出来事は、${s.topics.take(4).joinToString("、")}。" else "")
    return FrontPage.Article(SUMMARY_KICKER, title, body, LINK_GAMES)
}
