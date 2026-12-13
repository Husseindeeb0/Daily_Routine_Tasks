package expo.modules.siteblocker

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap

/**
 * Keeps the blocker's rules and its blocked-lookup counts on the phone, so the VPN service
 * works even when the app's JavaScript isn't running (for example after a reboot).
 */
object BlockerStore {
  private const val PREFS = "site_blocker"
  private const val KEY_CONFIG = "config"
  private const val KEY_STATS = "stats"
  private const val KEY_WANTED = "wanted"

  /** The same lookup is retried several times by browsers; count it once per this window. */
  private const val DEDUPE_MS = 10_000L

  @Volatile
  var config: BlockConfig = BlockConfig()
    private set

  private var loaded = false
  private val lastCounted = ConcurrentHashMap<String, Long>()
  private val statsLock = Any()

  private fun prefs(context: Context): SharedPreferences =
    context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  @Synchronized
  fun load(context: Context) {
    if (loaded) return
    config = parseConfig(prefs(context).getString(KEY_CONFIG, null))
    loaded = true
  }

  @Synchronized
  fun saveConfig(context: Context, json: String) {
    config = parseConfig(json)
    loaded = true
    prefs(context).edit().putString(KEY_CONFIG, json).apply()
  }

  fun parseConfig(json: String?): BlockConfig {
    if (json.isNullOrBlank()) return BlockConfig()
    return try {
      val o = JSONObject(json)
      val arr = o.optJSONArray("rules")
      val rules = ArrayList<BlockRule>()
      if (arr != null) {
        for (i in 0 until arr.length()) {
          val r = arr.optJSONObject(i) ?: continue
          val domain = r.optString("domain", "").lowercase().trim()
          if (domain.isEmpty()) continue
          rules.add(
            BlockRule(
              domain = domain,
              mode = r.optString("mode", "always"),
              days = r.optInt("days", 127),
              start = r.optInt("start", 0),
              end = r.optInt("end", 0),
              allowUntil = r.optLong("allowUntil", 0L)
            )
          )
        }
      }
      BlockConfig(focusUntil = o.optLong("focusUntil", 0L), rules = rules)
    } catch (e: Exception) {
      BlockConfig()
    }
  }

  /** Whether the user turned blocking on (used when Android starts the VPN by itself). */
  fun setWanted(context: Context, wanted: Boolean) {
    prefs(context).edit().putBoolean(KEY_WANTED, wanted).apply()
  }

  fun isWanted(context: Context): Boolean = prefs(context).getBoolean(KEY_WANTED, false)

  fun recordBlocked(context: Context, domain: String, nowMs: Long = System.currentTimeMillis()) {
    val last = lastCounted[domain]
    if (last != null && nowMs - last < DEDUPE_MS) return
    lastCounted[domain] = nowMs
    val day = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(nowMs))
    val key = "$day|$domain"
    synchronized(statsLock) {
      val p = prefs(context)
      val stats = try {
        JSONObject(p.getString(KEY_STATS, "{}") ?: "{}")
      } catch (e: Exception) {
        JSONObject()
      }
      stats.put(key, stats.optInt(key, 0) + 1)
      p.edit().putString(KEY_STATS, stats.toString()).apply()
    }
  }

  /** Returns the counts gathered since the last call, and clears them. */
  fun takeStats(context: Context): String {
    synchronized(statsLock) {
      val p = prefs(context)
      val json = p.getString(KEY_STATS, "{}") ?: "{}"
      p.edit().putString(KEY_STATS, "{}").apply()
      return json
    }
  }
}
