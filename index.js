/**
 * dsh-plan-quota — Host half.
 *
 * Resolves the configured provider's subscription-plan quota and exposes it on
 * a read-only route the browser half polls. Credentials are read through the
 * Host credential service and never touch the disk.
 */
import { MINIMAX_CN } from './src/providers/minimax.js'

/** Route the browser half fetches. */
export const ROUTE_PATH = '/dsh-plan-quota/quota.json'

/** How long a successful answer is reused before the provider is asked again. */
const TTL_MS = 60_000

/** How long a provider request may take before it is abandoned. */
const REQUEST_TIMEOUT_MS = 10_000

/** Required services. `connection` provides the Host trust fence. */
export const inject = ['webServer', 'credentials', 'connection']

/**
 * Plugin body: register the read-only quota route.
 *
 * The route answers from a short-lived cache so that several open tabs cost
 * one provider request per TTL, and concurrent callers share one in-flight
 * request instead of stampeding the provider.
 * @param ctx - Host root context.
 */
export function apply(ctx) {
  let cached = null
  let inflight = null

  /**
   * Read one provider's current quota.
   *
   * A provider that has no plan for this account answers with a business
   * error rather than an HTTP failure; that is reported as `NO_PLAN` so the
   * browser half can hide the entry instead of showing an empty quota.
   * @returns {Promise<object>} the quota payload handed to the browser.
   */
  async function readQuota() {
    const now = Date.now()
    if (cached !== null && now - cached.at < TTL_MS) return cached.payload
    if (inflight !== null) return inflight

    inflight = (async () => {
      let key = null
      try {
        key = (await ctx.credentials.resolve(MINIMAX_CN.credentialRef))?.value
      } catch {
        // The credential service may not be ready yet on a cold start.
      }
      if (typeof key !== 'string' || key.length === 0) {
        return { ok: false, code: 'NO_KEY', error: `No credential for ${MINIMAX_CN.credentialRef}` }
      }

      let response
      try {
        response = await fetch(MINIMAX_CN.url, {
          headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        })
      } catch (err) {
        return {
          ok: false,
          code: 'HTTP',
          error: `Quota request failed: ${String((err && err.message) || err).slice(0, 160)}`,
        }
      }

      let data
      try {
        data = await response.json()
      } catch {
        return { ok: false, code: 'PARSE', error: 'Quota endpoint did not answer with JSON' }
      }

      // The provider reports business failures inside a 200 response, so the
      // envelope is checked before any field is read.
      const envelope = data && data.base_resp
      if (envelope && Number(envelope.status_code) !== 0) {
        const message = String(envelope.status_msg || '').slice(0, 200)
        return { ok: false, code: 'BIZ', error: message || `Provider error ${envelope.status_code}` }
      }

      const parsed = MINIMAX_CN.parse(data)
      if (!parsed.ok) return parsed

      return {
        ok: true,
        provider: MINIMAX_CN.id,
        planName: parsed.planName,
        planLabel: parsed.planLabel,
        windows: parsed.windows,
        updatedAt: Date.now(),
      }
    })().finally(() => {
      inflight = null
    })

    const payload = await inflight
    if (payload.ok) cached = { at: Date.now(), payload }
    return payload
  }

  // The route lives in an effect so that unloading the plugin — or the Host
  // re-evaluating this module during a hot reload — removes the registration
  // before the next one claims the path. Registering it directly would leave
  // the route behind and the second registration would fail as a duplicate.
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: ROUTE_PATH,
    handler: async (req, res) => {
      // The Host owns the trust decision for every route it serves; defer to
      // it before any provider request is made on the caller's behalf.
      const fence = ctx.connection
      if (fence && typeof fence.requestRejection === 'function') {
        let verdict
        try {
          verdict = fence.requestRejection(req)
        } catch {
          verdict = 403
        }
        if (verdict !== undefined && verdict !== null && verdict !== false) {
          res.statusCode = typeof verdict === 'number' ? verdict : 403
          res.end()
          return
        }
      }

      let payload
      try {
        payload = await readQuota()
      } catch (err) {
        payload = { ok: false, code: 'ERROR', error: String((err && err.message) || err).slice(0, 200) }
      }

      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      })
      res.end(JSON.stringify(payload))
    },
  }), 'plan-quota: quota route')
}
