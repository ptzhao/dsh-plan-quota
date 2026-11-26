// Render the client half's component twice — once before the provider answer
// arrives and once after — and check that the render output is a valid React
// tree both times.
//
// The dock entry crashed in the real app with React error #310, caused by a
// hook that ran after an early return, so the hook order changed between
// renders. This test renders both states and reports the difference.
import { readFileSync } from 'node:fs'

const REACT_ELEMENT = Symbol.for('react.element')

function createElement(type, config, ...children) {
  const props = {}
  if (config != null) {
    for (const k of Object.keys(config)) {
      if (k === 'key') continue
      props[k] = config[k]
    }
  }
  if (children.length === 1) props.children = children[0]
  else if (children.length > 1) props.children = children
  return { $$typeof: REACT_ELEMENT, type, key: null, props }
}

// Hook bookkeeping, strict enough to catch a hook count change.
let hookLog = []
let hookIndex = 0
const hookStates = []

const React = {
  createElement,
  Fragment: Symbol.for('react.fragment'),
  useState: (initial) => {
    hookLog.push('useState')
    const i = hookIndex++
    if (hookStates.length <= i) hookStates[i] = { value: typeof initial === 'function' ? initial() : initial }
    const slot = hookStates[i]
    const set = (v) => { slot.value = typeof v === 'function' ? v(slot.value) : v }
    slot.set = set
    return [slot.value, set]
  },
  useEffect: (fn) => { hookLog.push('useEffect'); /* effects are not run here */ },
  useMemo: (fn) => { hookLog.push('useMemo'); return fn() },
  useRef: (v) => { hookLog.push('useRef'); return { current: v } },
  useCallback: (fn) => { hookLog.push('useCallback'); return fn },
  useId: () => 'id',
}

const clientSource = readFileSync('D:/AI/dsh-plan-quota/client.js', 'utf8')

let fetchResolve
globalThis.window = { __ModuleLoader__: { load: (spec) => { globalThis.__spec = spec } } }
globalThis.document = { addEventListener: () => {}, removeEventListener: () => {}, visibilityState: 'visible' }

const PAYLOAD = {
  ok: true,
  planLabel: 'TokenPlanMax',
  windows: [{ key: 'interval', remainingPct: 63, remainsMs: 5_400_000, resetAt: 1795622400000 }],
}

let pending = null
globalThis.fetch = async () => {
  if (pending === null) pending = PAYLOAD
  return { json: async () => pending }
}

new Function('require', 'window', 'document', 'fetch', clientSource)(
  (id) => (id === 'react' ? React : (id === 'react/jsx-runtime' ? { jsx: createElement } : {})),
  globalThis.window,
  globalThis.document,
  globalThis.fetch,
)

// --- Capture the component ----------------------------------------------
let component = null
const dicts = {}
const ctx = {
  effect: (fn) => fn(),
  locale: {
    register: (ns, d) => { dicts[ns] = d; return () => {} },
    bind: (ns) => (key, params) => {
      let tpl
      for (const l of ['zh', 'en']) { const v = dicts[ns]?.[l]?.[key]; if (v !== undefined) { tpl = v; break } }
      tpl = tpl ?? key
      return params ? tpl.replace(/\{(\w+)\}/g, (m, n) => (n in params ? String(params[n]) : m)) : tpl
    },
  },
  slots: {
    inject: (key, g) => { const it = g(); let s = it.next(); while (!s.done) { s = it.next() } },
    register: (opts, comp) => { component = comp },
  },
}
globalThis.__spec.factory(() => React).apply(ctx)
console.log('component captured:', typeof component)

const t = ctx.locale.bind('plan-quota')

// --- Render 1: before the answer arrives --------------------------------
hookIndex = 0
hookLog = []
const first = component({ t })
const firstHooks = hookLog.slice()

// --- Render 2: after the answer arrives ----------------------------------
// The component keeps the payload in its own useState, filled by the fetch
// its effect started. Drive that the way the browser would: resolve the
// pending fetch, let the component's state update land, then render again.
pending = PAYLOAD
await globalThis.fetch('/dsh-plan-quota/quota.json')
// The component's setter is the first useState slot's setter; call it with
// the payload the route answered.
const setPayload = hookStates[0]?.set
if (typeof setPayload === 'function') setPayload(PAYLOAD)

hookIndex = 0
hookLog = []
const second = component({ t })
const secondHooks = hookLog.slice()

console.log('')
console.log('render 1 hooks:', firstHooks.join(' '))
console.log('render 2 hooks:', secondHooks.join(' '))

const sameHooks = firstHooks.join(' ') === secondHooks.join(' ')
console.log('')
console.log(sameHooks ? 'PASS  hook order is identical across renders' : 'FAIL  hook order changed between renders')

// --- Both trees must be valid React children ----------------------------
let problems = 0
function walk(node, path) {
  if (node === null || node === undefined || node === false || node === true) return
  if (typeof node === 'string' || typeof node === 'number') return
  if (Array.isArray(node)) { node.forEach((n, i) => walk(n, `${path}[${i}]`)); return }
  if (typeof node === 'object' && node.$$typeof === REACT_ELEMENT) {
    const type = typeof node.type === 'symbol' ? String(node.type) : node.type
    walk(node.props.children, `${path}>${type}`)
    return
  }
  problems++
  console.log('INVALID CHILD at', path, ':', Object.prototype.toString.call(node),
    typeof node === 'object' && node !== null ? 'keys=' + Object.keys(node).join(',') : 'value=' + String(node))
}

walk(first, 'render1')
walk(second, 'render2')

console.log('')
console.log('--- render 1 (no data yet) ---')
console.log('  root type:', first === null ? 'null (nothing rendered)' : String(first.type))
console.log('--- render 2 (with data) ---')
console.log('  root type:', second === null ? 'null' : String(second.type))
if (second !== null) {
  const kids = second.props.children
  const list = Array.isArray(kids) ? kids : [kids]
  for (const k of list) {
    if (k && k.$$typeof === REACT_ELEMENT) {
      console.log('  child:', String(k.type), k.props.className ?? '')
    }
  }
}

console.log('')
console.log(problems === 0 ? 'PASS  no invalid children' : `FAIL  ${problems} invalid child(ren)`)
process.exitCode = sameHooks && problems === 0 ? 0 : 1
