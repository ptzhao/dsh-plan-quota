// Exercise the Host half against a mocked Cordis context.
//
// This runs the real `index.js` with fake services, so the route handler,
// the credential lookup, the cache and the `planLabel` propagation are all
// the production code paths. The provider request is the only thing stubbed.
import { pathToFileURL } from 'node:url'

const ROOT = 'D:/AI/dsh-plan-quota'
const { apply } = await import(pathToFileURL(`${ROOT}/index.js`).href)

// The canned provider answer, shaped like the live one.
const PROVIDER_ANSWER = {
  model_remains: [
    {
      model_name: 'general',
      start_time: 1795608000000,
      end_time: 1795622400000,
      remains_time: 5_400_000,
      current_interval_remaining_percent: 55,
      current_interval_status: 1,
      weekly_start_time: 1795363200000,
      weekly_end_time: 1795968000000,
      weekly_remains_time: 349_856_085,
      current_weekly_remaining_percent: 100,
      current_weekly_status: 3,
    },
    { model_name: 'video', current_interval_remaining_percent: 100 },
  ],
  base_resp: { status_code: 0, status_msg: 'success' },
}

let providerCalls = 0
globalThis.fetch = async (url, init) => {
  providerCalls++
  console.log('  provider request ->', String(url))
  console.log('  auth header      ->', init.headers.Authorization.slice(0, 12) + '…')
  return { ok: true, status: 200, json: async () => PROVIDER_ANSWER }
}

// --- Fake Cordis context -------------------------------------------------
const registered = []
const effects = []
const ctx = {
  credentials: {
    resolve: async (ref) => {
      console.log('  credential resolve ->', ref)
      return { value: 'sk-test-key' }
    },
  },
  connection: {
    requestRejection: () => undefined,
  },
  webServer: {
    register: (spec) => {
      if (registered.some((r) => r.path === spec.path)) {
        throw new Error(`webserver: duplicate exact route "${spec.path}"`)
      }
      registered.push(spec)
      console.log('  route registered   ->', spec.path)
      return () => {
        const index = registered.findIndex((r) => r.path === spec.path)
        if (index >= 0) registered.splice(index, 1)
        console.log('  route disposed     ->', spec.path)
      }
    },
  },
  effect: (fn) => {
    const dispose = fn()
    effects.push(dispose)
    return dispose
  },
}

apply(ctx)

// --- Drive the route -----------------------------------------------------
const route = registered[0]
console.log('\n--- calling the route ---')
let statusCode = 200
let body = ''
const res = {
  writeHead: (code) => { statusCode = code },
  end: (text) => { body = text },
}
await route.handler({ url: '/dsh-plan-quota/quota.json', headers: {} }, res)

const payload = JSON.parse(body)
console.log('\nstatus:', statusCode)
console.log('payload:', JSON.stringify(payload, null, 2))

console.log('\n--- checks ---')
const checks = [
  ['route path is /dsh-plan-quota/quota.json', route.path === '/dsh-plan-quota/quota.json'],
  ['ok is true', payload.ok === true],
  ['planLabel is TokenPlanMax', payload.planLabel === 'TokenPlanMax'],
  ['planName is MiniMax M Plan', payload.planName === 'MiniMax M Plan'],
  ['two windows (interval + weekly)', Array.isArray(payload.windows) && payload.windows.length === 2],
  ['interval window is first', payload.windows?.[0]?.key === 'interval'],
  ['interval remaining is 55', payload.windows?.[0]?.remainingPct === 55],
  ['weekly remaining is 100', payload.windows?.[1]?.remainingPct === 100],
  ['uses the general model group', payload.windows?.[0]?.remainingPct === 55],
]

// A second call must be served from the cache.
const before = providerCalls
await route.handler({ url: '/dsh-plan-quota/quota.json', headers: {} }, res)
checks.push(['second call hits the cache', providerCalls === before])

// --- Reload scenario -----------------------------------------------------
// The Host re-evaluates the plugin's module during a hot reload: the old
// instance is disposed and a new one starts. Without an effect owning the
// route registration, the second activation would collide with the first.
console.log('\n--- simulating a hot reload ---')
for (const dispose of effects.splice(0)) dispose()
checks.push(['disposing removes the route', registered.length === 0])

let reloadFailed = undefined
try {
  apply(ctx)
} catch (err) {
  reloadFailed = err
}
checks.push(['re-activation does not collide', reloadFailed === undefined])
if (reloadFailed !== undefined) console.log('  reload error:', reloadFailed.message)

let failed = 0
for (const [label, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`)
  if (!ok) failed++
}
console.log(`\n${checks.length - failed}/${checks.length} checks passed`)
process.exitCode = failed === 0 ? 0 : 1
