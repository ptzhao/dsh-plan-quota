/**
 * Provider adapters.
 *
 * Each adapter knows one vendor's subscription-plan quota endpoint and maps
 * its answer onto the common shape the browser half renders:
 *
 *   { ok, provider, planName, windows: [{ key, label, remainingPct, remainsMs, resetAt }] }
 *
 * `remainingPct` is always the *remaining* share (0-100), `remainsMs` the
 * milliseconds left in the window, and `resetAt` the window's absolute end.
 * Adapters normalise vendor differences so the UI never has to know them.
 */

/**
 * MiniMax (M Plan / TokenPlanMax), China region.
 *
 * The provider answers with a `model_remains` array holding one entry per
 * model group. The text/chat models live under `general`; picking the first
 * array element instead would read the `video` group, whose window is
 * independent of the one the chat models consume.
 */
export const MINIMAX_CN = {
  id: 'minimax-cn',
  /** The credential reference this provider's key is stored under. */
  credentialRef: 'MINIMAX_CN_API_KEY',
  /** Plan name shown in the detail popover. */
  planName: 'MiniMax M Plan',
  /** The plan product label, as the provider's console calls it. */
  planLabel: 'TokenPlanMax',
  url: 'https://api.minimaxi.com/v1/token_plan/remains',
  /** The `model_remains` entry that covers the chat models. */
  modelName: 'general',

  /**
   * Map a provider answer onto the common window shape.
   * @param {object} data - the parsed provider response.
   * @returns {object} the common payload, or a failure with `ok: false`.
   */
  parse(data) {
    const entries = Array.isArray(data && data.model_remains) ? data.model_remains : []
    const entry = entries.find((item) => item && item.model_name === this.modelName)
    if (entry === undefined) {
      return { ok: false, code: 'NO_PLAN', error: 'No plan window for this account' }
    }

    const windows = []
    const intervalPct = Number(entry.current_interval_remaining_percent)
    if (Number.isFinite(intervalPct)) {
      windows.push({
        key: 'interval',
        label: '5h',
        remainingPct: intervalPct,
        remainsMs: toMilliseconds(entry.remains_time),
        resetAt: toMilliseconds(entry.end_time),
      })
    }

    const weeklyPct = Number(entry.current_weekly_remaining_percent)
    if (Number.isFinite(weeklyPct)) {
      windows.push({
        key: 'weekly',
        label: 'weekly',
        remainingPct: weeklyPct,
        remainsMs: toMilliseconds(entry.weekly_remains_time),
        resetAt: toMilliseconds(entry.weekly_end_time),
      })
    }

    if (windows.length === 0) {
      return { ok: false, code: 'PARSE', error: 'Quota answer carried no usable window' }
    }

    return { ok: true, planName: this.planName, planLabel: this.planLabel, windows }
  },
}

/**
 * Read a provider timestamp as epoch milliseconds.
 *
 * The MiniMax endpoint answers with epoch milliseconds already; other
 * vendors use ISO strings, which `Date.parse` reads directly.
 * @param {unknown} value - the raw timestamp.
 * @returns {number|null} epoch milliseconds, or null when unreadable.
 */
function toMilliseconds(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.length > 0) {
    const parsed = Date.parse(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return null
}
