package expo.modules.siteblocker

import java.util.Calendar

/**
 * Website rules, evaluated for every DNS lookup.
 * Mirrors src/domain/blockRules.ts in the app; keep the two in sync.
 */
data class BlockRule(
  val domain: String,
  val mode: String, // "always" | "schedule" | "limit"
  val days: Int, // weekday bitmask, bit 0 = Sunday
  val start: Int, // minutes after midnight
  val end: Int,
  val allowUntil: Long // epoch ms; a "limit" site is open until then
)

data class BlockConfig(
  val focusUntil: Long = 0L,
  val rules: List<BlockRule> = emptyList()
)

object BlockRules {
  private fun hasDay(mask: Int, weekday: Int): Boolean = (mask and (1 shl weekday)) != 0

  fun hostMatches(host: String, domain: String): Boolean {
    val h = host.lowercase().trimEnd('.')
    return h == domain || h.endsWith(".$domain")
  }

  /** [weekday] 0 = Sunday ... 6 = Saturday, [minute] minutes after midnight. */
  fun inScheduleWindow(days: Int, start: Int, end: Int, weekday: Int, minute: Int): Boolean {
    val prev = (weekday + 6) % 7
    if (start == end) return hasDay(days, weekday)
    if (start < end) return hasDay(days, weekday) && minute >= start && minute < end
    return (hasDay(days, weekday) && minute >= start) || (hasDay(days, prev) && minute < end)
  }

  fun isRuleBlocking(rule: BlockRule, focusUntil: Long, nowMs: Long, weekday: Int, minute: Int): Boolean {
    if (focusUntil > nowMs) return true
    return when (rule.mode) {
      "always" -> true
      "schedule" -> inScheduleWindow(rule.days, rule.start, rule.end, weekday, minute)
      "limit" -> nowMs >= rule.allowUntil
      else -> false
    }
  }

  /** The blocked domain that covers [host] right now, or null if the lookup may go through. */
  fun blockingDomainFor(host: String, config: BlockConfig, nowMs: Long = System.currentTimeMillis()): String? {
    if (config.rules.isEmpty()) return null
    val cal = Calendar.getInstance()
    cal.timeInMillis = nowMs
    val weekday = cal.get(Calendar.DAY_OF_WEEK) - 1 // Calendar.SUNDAY == 1
    val minute = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE)
    for (rule in config.rules) {
      if (hostMatches(host, rule.domain) && isRuleBlocking(rule, config.focusUntil, nowMs, weekday, minute)) {
        return rule.domain
      }
    }
    return null
  }
}
