package jp.icenorth.baseball.app.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import jp.icenorth.baseball.app.AppViewModel
import jp.icenorth.baseball.shared.at
import jp.icenorth.baseball.shared.int
import jp.icenorth.baseball.shared.STABLE_VIEW_PARTS
import jp.icenorth.baseball.shared.isLazyPart
import jp.icenorth.baseball.shared.list
import jp.icenorth.baseball.shared.obj
import jp.icenorth.baseball.shared.viewPartIn
import jp.icenorth.baseball.shared.viewPartSignature
import kotlinx.serialization.json.JsonObject

/**
 * ビューの「開いたときに取りに行く」部分の読み込み（名前と場所は shared の `ViewParts.kt`。サーバーは Web 版の
 * `src/online/viewParts.js`）。`items` は取り終えるまで null（外されていなければ、すぐビューの中を返す）。
 */
internal class ViewPart(val items: List<JsonObject>?, val failure: String?, val retry: () -> Unit)

/**
 * ⚠ ランキングは版（ビューの `revision`）が上がるたびに読み直す。読み直す間・失敗したときは前の答えを出したままにする
 *    （失敗は `failure` に入る。画面は前の答えの上に「読み込めませんでした」とやり直しを出す）。
 * ⚠ セットの選手（`STABLE_VIEW_PARTS`）は手続きの間は変わらないので、版では読み直さない。並んでいるセットが
 *    替わったら（`viewPartSignature`）読み直し、前のセットの選手は使わない。
 * 答えは `model.read` が版ごとに覚えている（同じ版の間は開き直しても取りに行かない）
 */
@Composable
internal fun rememberViewPart(model: AppViewModel, raw: JsonObject?, name: String): ViewPart {
    val lazy = isLazyPart(raw, name)
    val key: Any? = if (name in STABLE_VIEW_PARTS) viewPartSignature(raw, name) else raw?.at("revision").int()
    var loaded by remember { mutableStateOf<Pair<Any?, List<JsonObject>>?>(null) }
    var failure by remember { mutableStateOf<String?>(null) }
    var attempt by remember { mutableStateOf(0) }
    LaunchedEffect(lazy, name, key, attempt) {
        if (!lazy) return@LaunchedEffect
        // 前の問い合わせ（別のセット・前の版）の失敗は持ち越さない
        failure = null
        try {
            // セットは見分け（`sig`）を付ける。`model.read` は付いていれば版に関係なく覚えを使う（並んでいるセットが同じ間）
            val reply = model.read("viewPart", buildMap<String, String?> { put("part", name); if (name in STABLE_VIEW_PARTS) put("sig", key?.toString()) })
            loaded = key to reply.at("value").list().mapNotNull { it.obj() }
            failure = null
        } catch (e: Exception) {
            if (e is kotlinx.coroutines.CancellationException) throw e
            failure = model.describe(e)
        }
    }
    val items = when {
        !lazy -> viewPartIn(raw, name).list().mapNotNull { it.obj() }
        name in STABLE_VIEW_PARTS -> loaded?.takeIf { it.first == key }?.second
        else -> loaded?.second
    }
    return ViewPart(items, failure) { failure = null; attempt += 1 }
}
