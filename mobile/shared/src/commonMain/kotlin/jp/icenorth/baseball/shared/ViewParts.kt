package jp.icenorth.baseball.shared

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

/**
 * ビューの「開いたときに取りに行く」部分（Web 版の `src/online/viewParts.js` の写し）。
 * アプリはビューを軽い形（`lite=1`）で受け取るので、外された部分の名前がビューの `lazyParts` に載ってくる。
 * その画面を開いたときに `?action=viewPart&part=<名前>` で取りに行く（答えは `{ part, revision, value }`）。
 * ⚠ 名前と場所は Web 版の `PARTS` と同じにする（どちらかを足したら両方）
 */
val VIEW_PART_PATHS: Map<String, List<String>> = mapOf(
    "careerLeaders" to listOf("careerLeaders"),
    "abilityLeaders" to listOf("abilityLeaders"),
    "packs" to listOf("phase", "packs"),
    "pendingPacks" to listOf("pendingPack", "packs"),
)

/**
 * 中身が手続きの間は変わらない部分（セットの選手。Web 版の `STABLE_VIEW_PARTS`）。版が上がっても読み直さず、
 * 並んでいるセット（`viewPartSignature`）が替わったときだけ読み直す。ランキングは試合が進むと変わるので入れない
 */
val STABLE_VIEW_PARTS: Set<String> = setOf("packs", "pendingPacks")

/** 並んでいるセットの見分け（id・名前・平均年齢・点。Web 版の `partSignature` と同じ材料） */
fun viewPartSignature(raw: JsonObject?, name: String): String =
    viewPartIn(raw, name).list()
        .joinToString("|") { p -> listOf("id", "name", "averageAge", "score").joinToString(":") { p.at(it).str().orEmpty() } }
        .hashCode().toUInt().toString(36)

/** その部分が軽いビューから外されているか（`lazyParts` に名前がある）。古いサーバーは載せないので false */
fun isLazyPart(raw: JsonObject?, name: String): Boolean = raw?.at("lazyParts").list().any { it.str() == name }

/** ビューの中のその部分（外されていなければこれを使う） */
fun viewPartIn(raw: JsonObject?, name: String): JsonElement? = VIEW_PART_PATHS[name]?.let { raw?.at(*it.toTypedArray()) }

/**
 * 初期メンバー選択のセットの要約に、取りに行った選手を重ねる（id で合わせる）。取り終わるまでは要約のまま
 * （`players` が無い）。要約（取った人など）はビューの方を正にする。Web 版 `PackSelect.jsx` の `withPlayers`
 */
fun withPackPlayers(packs: List<JsonObject>, full: List<JsonObject>?): List<JsonObject> {
    if (full == null) return packs
    val byId = full.associate { it.at("id").str() to it["players"] }
    return packs.map { pack ->
        val players = byId[pack.at("id").str()]
        if (pack["players"] != null || players !is JsonArray) pack else JsonObject(pack + ("players" to players))
    }
}

/**
 * 並んでいるセットの年齢（Web 版の `packAgeRange` と同じ材料）。選手が無ければ（軽いビューの要約）、
 * 要約に残した年齢の幅 `ages`（`[いちばん若い, いちばん上]`）
 */
fun packAges(packs: List<JsonObject>): List<Int> = packs.flatMap { pack ->
    if (pack["players"] != null) pack.at("players").list().mapNotNull { it.at("age").int() }
    else pack.at("ages").list().mapNotNull { it.int() }
}
