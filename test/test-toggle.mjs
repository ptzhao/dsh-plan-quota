// Reproduce the exact failure the desktop hit: enable -> disable -> enable.
//
// The bundle was installed, then toggled off and on again. Each activation
// ran apply() again on a context that still held the previous route
// registration, so the second registration collided.
import { pathToFileURL } from 'node:url'

const ROOT = 'D:/AI/dsh-plan-quota'
const { apply } = await import(pathToFileURL(`${ROOT}/index.js`).href)

const PROVIDER_ANSWER = {
  model_remains: [
    {
      model_name: 'general',
      end_time: 1795622400000,
      remains_time: 5_400_000,
      current_interval_remaining_percent: 55,
      weekly_end_time: 1795968000000,
      weekly_remains_time: 349_856_085,
      current_weekly_remaining_percent: 100,
    },
  ],
  base_resp: { status_code: 0, status_msg: 'success' },
}

globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => PROVIDER_ANSWER })

// One shared web server and connection, as the Host has: the plugin's rows
// come and go, but these services stay.
const registered = new Map()
const webServer = {
  register: (spec) => {
    if (registered.has(spec.path)) {
      throw new Error(`webserver: duplicate exact route "${spec.path}"`)
    }
    registered.set(spec.path, spec)
    return () => { registered.delete(spec.path) }
  },
}

// One shared context, like the Host root context the plugin row runs in.
// `effect` records its disposer so the test can tear the plugin down the way
// the Host does when a row is disabled.
const disposers = []
const ctx = {
  credentials: { resolve: async () => ({ value: 'sk-test' }) },
  connection: { requestRejection: () => undefined },
  webServer,
  effect: (fn) => {
    const dispose = fn()
    disposers.push(dispose)
    return dispose
  },
}

const steps = []
function attempt(label) {
  try {
    apply(ctx)
    steps.push(`OK    ${label}  (routes: ${registered.size})`)
    return true
  } catch (err) {
    steps.push(`FAIL  ${label}  ${err.message}`)
    return false
  }
}

/** Disable the plugin: the Host disposes every effect the row owned. */
function disable() {
  while (disposers.length > 0) {
    const dispose = disposers.pop()
    try { dispose() } catch {}
  }
}

attempt('first activation')

// The desktop's sequence: disable, then enable again.
disable()
steps.push(`--    disabled  (routes: ${registered.size})`)
attempt('re-activation after disable')

// And again, to be sure it is not a one-shot.
disable()
attempt('second re-activation')

console.log(steps.join('\n'))
const anyFailure = steps.some((s) => s.startsWith('FAIL'))
console.log('')
console.log(anyFailure ? 'FAIL  a repeated activation collided' : 'PASS  repeated activation never collides')
process.exitCode = anyFailure ? 1 : 0
