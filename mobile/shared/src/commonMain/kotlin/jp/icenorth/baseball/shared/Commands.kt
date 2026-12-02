package jp.icenorth.baseball.shared

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject

/**
 * 指示（command）の中身。形はサーバー（server/leagueService.mjs）と Web 版の画面に合わせる。
 * 画面から直接組み立てず、ここを通す（ローカルの開発サーバーでの検査も同じ関数を使う）。
 */
object Commands {
    private fun ids(list: Collection<Long>) = JsonArray(list.map { JsonPrimitive(it) })

    /** 手続きの提出。`base` は編集を始めたときの提出（無ければ null）。サーバーが別の操作との食い違いを見る */
    fun submit(phaseId: String, plan: JsonObject, ready: Boolean, base: JsonElement?): JsonObject = buildJsonObject {
        put("phaseId", phaseId)
        put("plan", plan)
        put("ready", ready)
        put("baseSubmission", base ?: JsonNull)
    }

    /** キャンプの1クール。⚠ round は「次のクール」（実行済み＋1）。同じクールは2回走らない */
    fun campRound(
        round: Int,
        mode: String,
        direction: String,
        phase: String,
        players: Map<Long, Wish>,
        main: Map<Long, String>,
        sub: Map<Long, String>,
        /** サブ練習の対象（新球種・磨く球種・守る位置）。⚠ campTargetsToSend で、いまのサブ練習に合うものだけにして渡す */
        subTarget: Map<Long, String> = emptyMap(),
    ): JsonObject = buildJsonObject {
        put("round", round)
        putJsonObject("policy") { put("mode", mode); put("direction", direction); put("phase", phase) }
        // 選手ごとの方針の上書き（「合わせる」）
        putJsonObject("players") {
            players.forEach { (id, w) -> putJsonObject(id.toString()) { put("direction", w.direction); put("phase", w.phase) } }
        }
        putJsonObject("main") { main.forEach { (id, key) -> put(id.toString(), key) } }
        putJsonObject("sub") { sub.forEach { (id, key) -> put(id.toString(), key) } }
        putJsonObject("subTarget") { subTarget.forEach { (id, key) -> put(id.toString(), key) } }
    }

    /**
     * 送る練習の対象。**いまのサブ練習で選べるものだけ**（Web 版 CampPlanner.jsx の execute と同じ）。
     * ⚠ 練習を変えたあとに前の対象が残っていると、サーバーが「対象を選べない練習に対象が付いています」と断る。
     */
    fun campTargetsToSend(roster: List<JsonObject>, subOf: (JsonObject) -> String, target: Map<Long, String>): Map<Long, String> =
        roster.mapNotNull { p ->
            val value = target[p.pid]?.takeIf { it.isNotEmpty() } ?: return@mapNotNull null
            if (campSubTargetChoices(subOf(p), p).any { it.key == value }) p.pid to value else null
        }.toMap()

    fun pack(packId: String): JsonObject = buildJsonObject { put("packId", packId) }

    /**
     * 球団名を地域名とチーム名に分けて送る（Web の「名前を変える」・はじめの名前の欄と同じ形。先方要望 #13）。
     * 地方（region）は送らない（サーバーは送られなければ今のまま残す）。
     * ⚠ ひとこと（comment）は null なら送らない（いまのひとことのまま）。空の文字列を送ると消える
     */
    fun profileSplit(cityName: String, nickname: String, playerName: String, comment: String? = null): JsonObject = buildJsonObject {
        put("cityName", cityName.trim())
        put("nickname", nickname.trim())
        put("playerName", playerName.trim())
        if (comment != null) put("comment", comment.trim())
    }

    /**
     * 球団名をまるごと1つで送る古い形（要望 #13 より前）。⚠ 画面はもう使わない（`profileSplit`）。
     * サーバーは今も受けるので、その確かめ（LocalFlowTest）のために残す
     */
    fun profile(teamName: String, playerName: String, comment: String? = null): JsonObject = buildJsonObject {
        put("teamName", teamName.trim())
        put("playerName", playerName.trim())
        if (comment != null) put("comment", comment.trim())
    }

    /** 新しい提案。offer＝自分が出す、want＝相手からもらう。note は人の球団へのひとこと（空なら送らない） */
    fun tradeOffer(to: String, give: Collection<Long>, get: Collection<Long>, note: String? = null): JsonObject = buildJsonObject {
        put("to", to)
        put("offer", ids(give))
        put("want", ids(get))
        note?.trim()?.takeIf { it.isNotEmpty() }?.let { put("note", it) }
    }

    /**
     * 提案への返事（accept / reject / counter）。
     * ⚠ 逆提案の offer はいつも**提案した側**が出す選手。自分が提案した側か（mine）で向きを直す。
     */
    fun tradeRespond(
        tradeId: String,
        action: String,
        mine: Boolean = false,
        give: Collection<Long>? = null,
        get: Collection<Long>? = null,
        note: String? = null,
    ): JsonObject = buildJsonObject {
        put("tradeId", tradeId)
        put("action", action)
        if (action == "counter" && give != null && get != null) {
            put("offer", ids(if (mine) give else get))
            put("want", ids(if (mine) get else give))
            note?.trim()?.takeIf { it.isNotEmpty() }?.let { put("note", it) }
        }
    }

    /** 予告先発の指名（playerId が null なら指名を外して、ローテの順に戻す） */
    fun starterPick(gameId: Long, playerId: Long?): JsonObject = buildJsonObject {
        put("gameId", gameId)
        put("playerId", playerId?.let(::JsonPrimitive) ?: JsonNull)
    }

    /** 練習試合を申し込む（相手は人の球団だけ） */
    fun challenge(toTeam: String, note: String = ""): JsonObject = buildJsonObject {
        put("toTeam", toTeam)
        put("note", note.trim())
    }

    /** 練習試合の申し込みへの返事（accept / decline / withdraw） */
    fun challengeRespond(id: String, action: String): JsonObject = buildJsonObject {
        put("id", id)
        put("action", action)
    }

    /**
     * 任せ方を変える（area: lineup / pitching / tactics / tryout / release / camp、mode: self / advice / delegate）。
     * ⚠ 変えた分野をまとめて1回で送る（`staffModeChanges`。1つ押すたびに保存しない）
     */
    fun staffModes(modes: Map<String, String>): JsonObject = buildJsonObject {
        putJsonObject("modes") { modes.forEach { (area, mode) -> put(area, mode) } }
    }

    /** 指導者の人事（キャンプの間だけ）。action: release / hire / swap */
    fun staff(action: String, role: String, other: String? = null, coachId: String? = null): JsonObject = buildJsonObject {
        put("action", action)
        put("role", role)
        if (other != null) put("other", other)
        if (coachId != null) put("coachId", coachId)
    }

    fun withReleases(plan: JsonObject, ids: Collection<Long>) = JsonObject(plan + ("releaseIds" to ids(ids)))
    fun withRanked(plan: JsonObject, ids: List<Long>) = JsonObject(plan + ("rankedIds" to ids(ids)))
    /**
     * 契約更改のコーチ打診（`coachOffers`: 役職 → 選手id。Web 版 ContractPlanner の `offer`）。
     * 同じ選手を押し直すと取り消し、別の役職・解雇と重なっていれば外す
     */
    fun withCoachOffer(plan: JsonObject, id: Long, role: String): JsonObject {
        val now = (plan["coachOffers"] as? JsonObject)?.filterValues { (it as? JsonPrimitive)?.content?.toLongOrNull() != id }.orEmpty()
        val was = (plan["coachOffers"] as? JsonObject)?.get(role)?.let { (it as? JsonPrimitive)?.content?.toLongOrNull() } == id
        val next = if (was) now else now + (role to JsonPrimitive(id))
        val releases = (plan["releaseIds"] as? kotlinx.serialization.json.JsonArray)?.mapNotNull { (it as? JsonPrimitive)?.content?.toLongOrNull() }.orEmpty()
        return JsonObject(plan + ("coachOffers" to JsonObject(next)) + ("releaseIds" to ids(releases.filter { it != id })))
    }
    /**
     * 契約更改の指導者の異動（`staffMoves`: 役職 → leave / pitching / batting。Web 版 ContractPlanner の `StaffMoves`）。
     * `to` が null なら続投（その役職を外す）。監督に上げたコーチの退任は外す（サーバーも弾く）。
     * 1つも無ければ `staffMoves` ごと外す
     */
    fun withStaffMove(plan: JsonObject, role: String, to: String?): JsonObject {
        val now = (plan["staffMoves"] as? JsonObject).orEmpty().toMutableMap()
        if (to == null) now.remove(role) else now[role] = JsonPrimitive(to)
        if (role == "manager" && to != null && to != "leave") now.remove(to)
        val base = plan - "staffMoves"
        return JsonObject(if (now.isEmpty()) base else base + ("staffMoves" to JsonObject(now)))
    }
    /** 解雇を切り替える（打診と重なっていれば打診を外す） */
    fun withRelease(plan: JsonObject, id: Long, on: Boolean): JsonObject {
        val releases = (plan["releaseIds"] as? kotlinx.serialization.json.JsonArray)?.mapNotNull { (it as? JsonPrimitive)?.content?.toLongOrNull() }.orEmpty()
        val offers = (plan["coachOffers"] as? JsonObject)?.filterValues { (it as? JsonPrimitive)?.content?.toLongOrNull() != id }
        val base = withReleases(plan, if (on) releases + id else releases - id)
        return if (on && offers != null) JsonObject(base + ("coachOffers" to JsonObject(offers))) else base
    }
    /** トライアウトの希望を出す形にそろえる（交渉する選手・取りにいく人数・獲得する人数）。Web 版 TryoutPlanner と同じ */
    fun withTryout(plan: JsonObject, ids: List<Long>, total: Int) = JsonObject(
        withRanked(plan, ids) + ("count" to JsonPrimitive(wishedCount(ids, total))) + ("total" to JsonPrimitive(total)),
    )
    fun withPack(plan: JsonObject, packId: String) = JsonObject(plan + ("packId" to JsonPrimitive(packId)))
}

/**
 * サブ練習の「対象」の選択肢。対象を取らない練習は空。Web 版 CampPlanner.jsx の subTargetChoices と同じ決まり。
 * ⚠ 新球種は**まだ持っていない球種**、変化球練習は**持っている球種**（取り違えると1クール捨てる）。
 * ⚠ 極めた球種（100）は外す（選んでも伸びず、黙って分配に戻る）。
 * ⚠ サブポジはいまの守備位置を除き、適性を添える（どこなら現実的か分からない）。
 */
fun campSubTargetChoices(subKey: String?, player: JsonObject): List<Choice> {
    val arsenal = player.at("pitching", "arsenal").list().mapNotNull { it.obj() }
    val owned = arsenal.mapNotNull { it.at("type").str() }.filter { it != "straight" }
    val name = { type: String -> PITCH_TYPE_NAMES[type] ?: type }
    return when (campTargetKind(subKey, player)) {
        "pitch" -> CAMP_PITCH_TYPES.filter { it !in owned }.map { Choice(it, name(it)) }
        "ownPitch" -> arsenal.filter { (it.at("type").str() ?: "") in owned && (it.at("level").num() ?: 0.0) < 100 }
            .map { pitch ->
                val type = pitch.at("type").str().orEmpty()
                Choice(type, name(type) + (pitch.at("level").num()?.let(::plainNumber) ?: ""))
            }
        // ⚠ フォーム改造・打席変更は、いまの形を除く（Web 版と同じ「サイドへ」「両打へ」）
        "form" -> CAMP_FORMS.filter { it != (player.at("pitching", "form").str() ?: "threeQuarter") }
            .map { Choice(it, "${FORM_SHORT[it] ?: it}へ") }
        // ⚠ 野手のフォーム改造＝打撃フォーム（いしだ 2026-11-23。Web 版 batterZone.js の BATTING_STANCES）
        "stance" -> CAMP_STANCES.filter { it != battingStanceOf(player) }
            .map { Choice(it, "${BATTING_STANCE_NAMES[it] ?: it}へ") }
        "bats" -> CAMP_BATS.filter { it != currentBats(player) }.map { Choice(it, "${BATS_SHORT[it] ?: it}へ") }
        "position" -> CONVERT_POSITIONS.filter { it != "pitcher" && it != player.at("position").str() }
            .map { pos -> Choice(pos, (POSITION_NAMES[pos] ?: pos) + (player.at("positionFitness", pos).num()?.let { " ${plainNumber(it)}%" } ?: "")) }
        else -> emptyList()
    }
}

/** いまの打席（Web 版 shared.js の currentBats と同じ読み方） */
fun currentBats(player: JsonObject): String =
    player.at("batting", "bats").str() ?: player.at("physical", "bats").str() ?: "right"

/**
 * その選手にとっての対象の種類。Web 版 shared.js の campTargetKind と同じ決まり。
 * ⚠ フォーム改造だけ**投手と野手で別物**（投球フォーム / 打撃フォーム）。
 */
fun campTargetKind(subKey: String?, player: JsonObject): String? =
    if (subKey == "form_change" && player.at("position").str() != "pitcher") "stance"
    else CAMP_SUB_TARGETS[subKey]

/** 打撃フォームの名前（Web 版 batterZone.js の BATTING_STANCES と同じ） */
val BATTING_STANCE_NAMES: Map<String, String> =
    mapOf("open" to "オープン", "square" to "スクエア", "closed" to "クローズ")

/**
 * いまの打撃フォーム。持っていなければ**名前とIDから決める**
 * （Web 版 batterZone.js の battingStanceOf と同じ。スクエア50%/オープン25%/クローズ25%）。
 */
fun battingStanceOf(player: JsonObject): String {
    val own = player.at("battingStance").str()
    if (own != null && BATTING_STANCE_NAMES.containsKey(own)) return own
    val name = player.at("name").str().orEmpty()
    val id = player.at("id").num()?.toLong() ?: 0L
    val u = hash32("$name#$id", 0x5f356495u).toDouble() / 4294967296.0
    return if (u < 0.25) "open" else if (u < 0.75) "square" else "closed"
}

/** Web 版 batterZone.js の hash32（FNV-1a + avalanche）と同じ */
private fun hash32(text: String, seed: UInt): UInt {
    var h = seed
    for (ch in text) {
        h = h xor (ch.code.toUInt() and 0xffffu)
        h *= 16777619u
    }
    h = h xor (h shr 15); h *= 2246822507u
    h = h xor (h shr 13); h *= 3266489909u
    h = h xor (h shr 16)
    return h
}

/** 対象を選ばないと練習しない（基礎体力になる）サブ練習か。選ばないときの見出しを「未選択」にする */
fun campTargetRequired(subKey: String?, player: JsonObject): Boolean =
    campTargetKind(subKey, player) in CAMP_TARGET_REQUIRED

/** 整数なら小数点を付けずに出す（JS の `${n}` と同じ見え方） */
private fun plainNumber(value: Double): String = if (value % 1.0 == 0.0) value.toLong().toString() else value.toString()
