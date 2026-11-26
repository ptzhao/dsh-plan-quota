// Reproduce the Harness locale lookup to confirm the Chinese dictionary is
// reachable under the active locale and that interpolation works.
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

// Pull the dictionary literal out of the client bundle.
const match = source.match(/ctx\.locale\.register\('plan-quota',\s*(\{[\s\S]*?\})\),\s*'plan-quota: dictionaries'/)
if (!match) {
  console.log('FAIL: could not find the dictionary literal')
  process.exit(1)
}
const dicts = eval(`(${match[1]})`)

console.log('registered locale ids:', Object.keys(dicts))

// The Harness's own rule: localeKey lowercases; the built-in ids are zh/en.
const BUILT_IN = { zh: { label: '中文', fallback: 'en' }, en: { label: 'English' } }

function fallbackChain(active) {
  const chain = []
  let id = active
  while (id !== undefined && !chain.includes(id)) {
    chain.push(id)
    id = BUILT_IN[id]?.fallback
  }
  return chain
}

function lookup(dicts, ns, key, chain) {
  for (const locale of chain) {
    const value = dicts[locale]?.[key]
    if (value !== undefined) return value
  }
  return undefined
}

function translate(dicts, ns, key, params, active) {
  const chain = fallbackChain(active)
  let template = lookup(dicts, ns, key, chain) ?? key
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match))
}

console.log('\n--- with active locale "zh" ---')
for (const key of ['quota.headline', 'quota.hoursMinutes', 'quota.minutes']) {
  console.log(' ', key, '=>', JSON.stringify(translate(dicts, 'plan-quota', key, { plan: 'TokenPlanMax', hours: 1, minutes: 16 }, 'zh')))
}

console.log('\n--- with active locale "en" ---')
for (const key of ['quota.headline', 'quota.hoursMinutes', 'quota.minutes']) {
  console.log(' ', key, '=>', JSON.stringify(translate(dicts, 'plan-quota', key, { plan: 'TokenPlanMax', hours: 1, minutes: 16 }, 'en')))
}

console.log('\n--- with the OLD key "zh-CN" (the bug) ---')
const buggy = { en: dicts.en, 'zh-CN': dicts.zh }
console.log('  quota.headline =>', JSON.stringify(translate(buggy, 'plan-quota', 'quota.headline', { plan: 'TokenPlanMax' }, 'zh')))

console.log('\n--- rendered label, active zh ---')
const pct = 63
const remZh = translate(dicts, 'plan-quota', 'quota.hoursMinutes', { hours: 1, minutes: 16 }, 'zh')
const headZh = translate(dicts, 'plan-quota', 'quota.headline', { plan: 'TokenPlanMax' }, 'zh')
console.log(`  inline : ◔ ${pct}%`)
console.log(`  hover  : ${headZh} · ${remZh}`)

console.log('\n--- rendered label, active en ---')
const remEn = translate(dicts, 'plan-quota', 'quota.hoursMinutes', { hours: 1, minutes: 16 }, 'en')
const headEn = translate(dicts, 'plan-quota', 'quota.headline', { plan: 'TokenPlanMax' }, 'en')
console.log(`  inline : ◔ ${pct}%`)
console.log(`  hover  : ${headEn} · ${remEn}`)
