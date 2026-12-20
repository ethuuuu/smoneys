package expo.modules.smsintake

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject
import java.io.File

/**
 * The receiver only appends to a plain queue file; the app moves it into SQLite when it runs.
 * So the receiver never touches the database (no lock fights, and it keeps working if the DB is encrypted later).
 */
object SmsQueue {
  // Same idea as hasMoney() in src/parser/parse.ts: keep only messages that mention an amount.
  private const val CUR = """(?:rs\.?|inr|₹|ksh\.?|kes|ngn|₦|aed|usd|\$|eur|€|gbp|£|zar|kwd|bhd|omr|sar|qar)"""
  private val MONEY = Regex("""(?i)(?<![a-z])$CUR\s*\d|\d\s*$CUR(?![a-z])""")

  fun hasMoney(body: String) = MONEY.containsMatchIn(body)

  private fun file(context: Context) = File(context.filesDir, "sms_queue.jsonl")

  @Synchronized
  fun append(context: Context, sender: String, body: String, receivedAt: Long) {
    val line = JSONObject().put("sender", sender).put("body", body).put("receivedAt", receivedAt)
    file(context).appendText(line.toString() + "\n")
  }

  /** Returns everything queued and empties the queue. */
  @Synchronized
  fun drain(context: Context): List<Map<String, Any>> {
    val f = file(context)
    if (!f.exists()) return emptyList()
    val out = f.readLines().filter { it.isNotBlank() }.mapNotNull { line ->
      runCatching {
        val o = JSONObject(line)
        mapOf("sender" to o.getString("sender"), "body" to o.getString("body"), "receivedAt" to o.getLong("receivedAt").toDouble())
      }.getOrNull()
    }
    f.delete()
    return out
  }
}

class SmsReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
    val parts = Telephony.Sms.Intents.getMessagesFromIntent(intent) ?: return
    // Long SMS arrive as several parts in one broadcast: join them per sender.
    parts.groupBy { it.displayOriginatingAddress ?: "" }.forEach { (sender, msgs) ->
      val body = msgs.joinToString("") { it.displayMessageBody ?: "" }
      if (SmsQueue.hasMoney(body)) SmsQueue.append(context, sender, body, System.currentTimeMillis())
    }
    listener?.invoke()
  }

  companion object {
    @Volatile var listener: (() -> Unit)? = null
  }
}

class SmsIntakeModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw IllegalStateException("React context is not available")

  override fun definition() = ModuleDefinition {
    Name("SmsIntake")
    Events("onSms")

    OnCreate { SmsReceiver.listener = { sendEvent("onSms", emptyMap<String, Any>()) } }
    OnDestroy { SmsReceiver.listener = null }

    Function("drainQueue") { SmsQueue.drain(context) }

    // Inbox messages newer than `since` (unix ms) that mention money, oldest first.
    AsyncFunction("readInbox") { since: Double ->
      val out = mutableListOf<Map<String, Any>>()
      context.contentResolver.query(
        Telephony.Sms.Inbox.CONTENT_URI,
        arrayOf(Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE),
        "${Telephony.Sms.DATE} > ?",
        arrayOf(since.toLong().toString()),
        "${Telephony.Sms.DATE} ASC",
      )?.use { c ->
        while (c.moveToNext()) {
          val body = c.getString(1) ?: continue
          if (!SmsQueue.hasMoney(body)) continue
          out.add(mapOf("sender" to (c.getString(0) ?: ""), "body" to body, "receivedAt" to c.getLong(2).toDouble()))
        }
      }
      out
    }
  }
}
