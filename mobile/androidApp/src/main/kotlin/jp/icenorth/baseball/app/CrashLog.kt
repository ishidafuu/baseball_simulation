package jp.icenorth.baseball.app

import android.content.Context
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import jp.icenorth.baseball.shared.OnlineJson
import kotlinx.serialization.json.jsonObject

/**
 * アプリが落ちたときの記録（リーグ管理の「画面のエラー」。サーバーは server/clientErrors.mjs）。
 *
 * ⚠ 監査 2026-12-04 B5: 参加者の画面でエラーが出ても、こちらには何も届かなかった。
 *    落ちた瞬間は通信できないので、**端末に1件だけ書いて（commit で書き終わるまで待つ）**、
 *    次に開いてログインしているときに送る（[AppViewModel.resumed]）。送ったら消す。
 * ⚠ 前の受け手（Android の「アプリが停止しました」）にはそのまま渡す。落ち方は変えない。
 * ⚠ 入れるのは画面（MainActivity）と、画面を開かずに起きる裏の仕事（ResultWorker）・ウィジェット（SummaryWidget）。
 *    どこから呼んでも1回だけ（`installed`）。裏の仕事の doWork の中で投げた例外は WorkManager が受けるので
 *    ここには来ない（拾えるのは、そのプロセスのほかのスレッドの落ち）。
 * ⚠ 何度も落ちても残すのは最後の1件だけ（送りすぎない。サーバー側でも同じエラーはまとめる）。
 */
object CrashLog {
    private const val PREFS = "crash"
    private const val KEY = "pending"

    // 画面と裏の仕事が同時に呼んでも1回だけ入れる
    private val installed = java.util.concurrent.atomic.AtomicBoolean(false)

    fun install(context: Context) {
        if (!installed.compareAndSet(false, true)) return
        val app = context.applicationContext
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, error ->
            runCatching { save(app, describe(error, thread.name)) }
            previous?.uncaughtException(thread, error)
        }
    }

    /** 送る形（文・場所・呼び出し履歴は長さを切る。サーバーでも切る） */
    internal fun describe(error: Throwable, threadName: String = ""): JsonObject {
        val root = generateSequence(error) { it.cause }.take(8).last()
        val top = root.stackTrace.firstOrNull { it.className.startsWith("jp.icenorth") } ?: root.stackTrace.firstOrNull()
        return buildJsonObject {
            put("kind", "crash")
            put("message", "${root.javaClass.name}: ${root.message ?: ""}".take(300))
            put("source", top?.let { "${it.className}.${it.methodName}(${it.fileName}:${it.lineNumber})" }.orEmpty().take(200))
            put("stack", error.stackTraceToString().take(1500))
            put("page", threadName.take(120))
            put("agent", "Android ${android.os.Build.VERSION.RELEASE} / ${android.os.Build.MODEL}".take(160))
            put("version", "${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})")
        }
    }

    internal fun save(context: Context, report: JsonObject) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, report.toString()).commit()
    }

    fun pending(context: Context): JsonObject? =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null)?.let {
            runCatching { OnlineJson.parseToJsonElement(it).jsonObject }.getOrNull()
        }

    fun clear(context: Context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(KEY).apply()
    }
}
