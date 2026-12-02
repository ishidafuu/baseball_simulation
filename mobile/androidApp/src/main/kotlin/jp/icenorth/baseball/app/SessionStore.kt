package jp.icenorth.baseball.app

import android.content.Context
import jp.icenorth.baseball.shared.AuthSession
import jp.icenorth.baseball.shared.OnlineJson

/**
 * ログイン情報と最後に読んだビューを端末に残す。
 * 起動直後は前回のビューをすぐ出し、裏で最新に入れ替える（待ち時間を見せないため）。
 *
 * ⚠ 試作ではアプリ専用の SharedPreferences（他のアプリからは読めない）に置いている。
 *    ストア公開までに暗号化した保存（Android Keystore）へ移す。
 */
class SessionStore(context: Context) {
    private val prefs = context.getSharedPreferences("online", Context.MODE_PRIVATE)

    var endpoint: String?
        get() = prefs.getString("endpoint", null)
        set(value) = prefs.edit().putString("endpoint", value).apply()

    var auth: AuthSession?
        get() = prefs.getString("auth", null)?.let { runCatching { OnlineJson.decodeFromString<AuthSession>(it) }.getOrNull() }
        set(value) = prefs.edit().apply {
            // ⚠ 試合結果の通知の印もログインごと（別の人・別の球団で入り直したら、最初は印を付けるだけ）
            if (value == null) remove("auth").remove("view").remove("shownDigest").remove("shownAt").remove("quickSeen").remove("seenResults").remove("notifiedResults").remove("notifiedEvents") else putString("auth", OnlineJson.encodeToString(AuthSession.serializer(), value))
            // ログインし直した・ログアウトした → 裏の確認を止めていた印（[authBroken]）も下ろす
            remove("authBroken")
        }.apply()

    /**
     * トークンを更新したあとのログイン情報を、**書き終わるまで待って**残す（apply ではなく commit）。
     * ⚠ 本番の Supabase の更新トークンは1回きり。apply は裏で書くので、書き終わる前にプロセスが
     *    止まる（裏の確認の直後に端末が落とすなど）と、次の起動で使い終わった古い更新トークンを使い、
     *    ログインごと無効になる。更新できたので [authBroken] も下ろす
     */
    fun commitAuth(value: AuthSession): Boolean =
        prefs.edit().putString("auth", OnlineJson.encodeToString(AuthSession.serializer(), value)).remove("authBroken").commit()

    /**
     * 裏の確認（ResultWorker）でトークンの更新を断られた（400 / 401。ログインが切れている）。
     * 立っている間は裏の確認を休む（同じ切れたログインで15分ごとに読み続けない）。
     * アプリでログインし直す・アプリが更新できたら下ろす（[auth] の書き込み・[commitAuth]）。
     * ⚠ 裏の確認ではログアウトしない（ログインの切れはアプリを開いたときに画面が扱う）
     */
    var authBroken: Boolean
        get() = prefs.getBoolean("authBroken", false)
        set(value) = prefs.edit().putBoolean("authBroken", value).apply()

    var tryoutWeights: Map<String, Int>?
        get() = prefs.getString("tryoutWeights", null)?.let { text ->
            runCatching { OnlineJson.decodeFromString<Map<String, Int>>(text) }.getOrNull()
        }
        set(value) = prefs.edit().putString("tryoutWeights", value?.let { OnlineJson.encodeToString(it) }).apply()

    /** ホームの見た目（新聞風・ネットニュース風・通常）。端末に覚える */
    var homeStyle: String?
        get() = prefs.getString("homeStyle", null)
        set(value) = prefs.edit().putString("homeStyle", value).apply()

    /**
     * 前に新しい見た目の入／切を覚えていた鍵を消す。⚠ 2026-11-29 から見た目はいつも新しい見た目
     * （いしだ「新しい見た目で確定、古い見た目削除」）なので読まない
     */
    fun forgetLookOn() {
        if (prefs.contains("lookOn")) prefs.edit().remove("lookOn").apply()
    }

    /** スタメンの行に能力まで出すか（既定は成績だけ。いしだ 2026-11-13）。端末に覚える */
    var lineupDetail: Boolean
        get() = prefs.getBoolean("lineupDetail", false)
        set(value) = prefs.edit().putBoolean("lineupDetail", value).apply()

    /** 状況に応じたTIPSを最後に読んだときに出ていたTIPSの id（読んだら点滅を止めるため） */
    var seenSituationTips: Set<String>
        get() = prefs.getStringSet("seenSituationTips", null)?.toSet().orEmpty()
        set(value) = prefs.edit().putStringSet("seenSituationTips", value).apply()

    /** 知らせ終えた届いたトレードの提案（[jp.icenorth.baseball.app.ui.tradeNoticeKeys]） */
    var seenTrades: Set<String>
        get() = prefs.getStringSet("seenTrades", null)?.toSet().orEmpty()
        set(value) = prefs.edit().putStringSet("seenTrades", value).apply()

    /** はじめての1週間（済んだ手順の id と閉じたか）。鍵は [jp.icenorth.baseball.shared.firstWeekKey] */
    var firstWeekKey: String?
        get() = prefs.getString("firstWeekKey", null)
        set(value) = prefs.edit().putString("firstWeekKey", value).apply()
    var firstWeekDone: Set<String>
        get() = prefs.getStringSet("firstWeekDone", null)?.toSet().orEmpty()
        set(value) = prefs.edit().putStringSet("firstWeekDone", value).apply()
    var firstWeekClosed: Boolean
        get() = prefs.getBoolean("firstWeekClosed", false)
        set(value) = prefs.edit().putBoolean("firstWeekClosed", value).apply()

    /** ホームのキャンプ結果を閉じた年（「球団名:年」）。閉じたら次のキャンプまで出さない */
    var campSeen: String?
        get() = prefs.getString("campSeen", null)
        set(value) = prefs.edit().putString("campSeen", value).apply()

    /** 新しい見た目段4: 見た球団の出来事の場面（[jp.icenorth.baseball.shared.EventScene.key]。新しい順に20まで） */
    // ⚠ JSON で持つ（鍵には球団名が入る。区切りの字を決めると、その字を含む名前で覚えられなくなる）
    var lookSeen: List<String>
        get() = prefs.getString("lookSeen", null)?.let { text ->
            runCatching { OnlineJson.decodeFromString<List<String>>(text) }.getOrNull()
        }.orEmpty()
        set(value) = prefs.edit().putString("lookSeen", OnlineJson.encodeToString(value)).apply()

    /** ホームで開く新聞（地元紙・全国紙。[jp.icenorth.baseball.shared.FrontPage.Paper] の名前） */
    var homePaper: String?
        get() = prefs.getString("homePaper", null)
        set(value) = prefs.edit().putString("homePaper", value).apply()

    /** 紙面のバックナンバー（JSON。[jp.icenorth.baseball.shared.BackIssue] の並び） */
    var backIssues: String?
        get() = prefs.getString("backIssues", null)
        set(value) = prefs.edit().putString("backIssues", value).apply()

    var viewJson: String?
        get() = prefs.getString("view", null)
        set(value) = prefs.edit().putString("view", value).apply()

    /**
     * 画面に出した最後のビューの要点（[jp.icenorth.baseball.shared.awayDigest]）と、その時刻。留守中のまとめに使う。
     * ⚠ [viewJson] とは別に持つ。裏の試合結果の確認（ResultWorker）も [viewJson] を書き換えるので、
     *    それと比べると「15分前から」のまとめになってしまう
     */
    var shownDigest: String?
        get() = prefs.getString("shownDigest", null)
        set(value) = prefs.edit().putString("shownDigest", value).putLong("shownAt", System.currentTimeMillis()).apply()

    val shownAt: Long
        get() = prefs.getLong("shownAt", 0L)

    /** 速報再生で見た（または結果だけ見た）自球団の試合の id。null はまだ印が無い */
    var quickSeen: Set<String>?
        get() = prefs.getStringSet("quickSeen", null)?.toSet()
        set(value) = prefs.edit().putStringSet("quickSeen", value).apply()

    /** 試合結果を通知するか（ホームのメニュー）。既定はする。端末の通知の許可が無ければ出ない */
    var resultNotify: Boolean
        get() = prefs.getBoolean("resultNotify", true)
        set(value) = prefs.edit().putBoolean("resultNotify", value).apply()

    /** 通知の許可を一度お願いしたか（Android 13 以降。断られたら二度と自分からは聞かない） */
    var notifyAsked: Boolean
        get() = prefs.getBoolean("notifyAsked", false)
        set(value) = prefs.edit().putBoolean("notifyAsked", value).apply()

    /**
     * アプリで見た自球団の直近の試合（[jp.icenorth.baseball.shared.resultKeys]）。null はまだ印が無い。
     * 通知はここに無い試合をまとめて出す（開かずにいた間の試合を1つの通知に）
     */
    var seenResults: Set<String>?
        get() = prefs.getStringSet("seenResults", null)?.toSet()
        set(value) = prefs.edit().putStringSet("seenResults", value).apply()

    /** 通知を出し終えた試合（同じ試合で二度鳴らさない） */
    var notifiedResults: Set<String>?
        get() = prefs.getStringSet("notifiedResults", null)?.toSet()
        set(value) = prefs.edit().putStringSet("notifiedResults", value).apply()

    /** 知らせ終えた手続き・トレード・手続きの結果（[jp.icenorth.baseball.shared.EventNotice.key]）。null はまだ印が無い */
    var notifiedEvents: Set<String>?
        get() = prefs.getStringSet("notifiedEvents", null)?.toSet()
        set(value) = prefs.edit().putStringSet("notifiedEvents", value).apply()
}
