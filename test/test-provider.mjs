// Syntax-check the bundle's JS and exercise the provider adapter against the
// live endpoint. The key comes from the MINIMAX_API_KEY environment
// variable, so no credential is ever stored in this repository.
import { readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]$/, '')

// 1. Syntax check every JS file. ESM files are parsed as modules; the browser
//    half is a classic script and is parsed as one.
const files = [
  ['index.js', 'module'],
  ['client.js', 'script'],
  ['src/providers/minimax.js', 'module'],
]
for (const [file, kind] of files) {
  const source = readFileSync(`${ROOT}/${file}`, 'utf8')
  try {
    if (kind === 'module') {
      // A module body cannot be executed here, so it is validated by parsing
      // it as a data URL module.
      await import(`data:text/javascript;base64,${Buffer.from(source, 'utf8').toString('base64')}`)
        .catch((err) => {
          // Importing a module with side effects (the browser half registers a
          // loader) may throw for runtime reasons; only syntax errors matter.
          if (err instanceof SyntaxError) throw err
        })
    } else {
      new Function(source)
    }
    console.log(`syntax OK   ${file} (${kind})`)
  } catch (err) {
    console.log(`syntax FAIL ${file}: ${err.message}`)
    process.exitCode = 1
  }
}

// 2. JSON check.
for (const file of ['package.json', 'locale/en.json', 'locale/zh.json']) {
  try {
    JSON.parse(readFileSync(`${ROOT}/${file}`, 'utf8'))
    console.log(`json OK     ${file}`)
  } catch (err) {
    console.log(`json FAIL   ${file}: ${err.message}`)
    process.exitCode = 1
  }
}

// 3. YAML sanity: the patch is a single insert list.
const patch = readFileSync(`${ROOT}/cordis.patch.yml`, 'utf8')
console.log(`patch OK    ${/^- insert:/m.test(patch) && /id: dsh-plan-quota/.test(patch) ? 'yes' : 'UNEXPECTED SHAPE'}`)

const { MINIMAX_CN } = await import(pathToFileURL(`${ROOT}/src/providers/minimax.js`).href)

// 4. Exercise the adapter against the live endpoint.
//
//    The key is read from the environment so that no credential is ever
//    written into this repository:
//
//      MINIMAX_API_KEY=<key> node test/test-provider.mjs
//
//    Without it the live check is skipped and only the offline checks run.
const key = process.env.MINIMAX_API_KEY?.trim()
if (!key) {
  console.log('\n--- live endpoint check skipped (set MINIMAX_API_KEY to run it) ---')
  process.exit(0)
}

const res = await fetch(MINIMAX_CN.url, {
  headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
  signal: AbortSignal.timeout(15000),
})
const data = await res.json()
const parsed = MINIMAX_CN.parse(data)

console.log('\n--- adapter result ---')
console.log(JSON.stringify(parsed, null, 2))

if (!parsed.ok) {
  console.log('\nADAPTER FAILED')
  process.exitCode = 1
} else {
  const main = parsed.windows[0]
  console.log('\n--- what the pill would render ---')
  const hours = Math.floor(main.remainsMs / 3_600_000)
  const minutes = Math.floor((main.remainsMs % 3_600_000) / 60_000)
  console.log(`◔ ${Math.round(main.remainingPct)}%  ·  Quota · resets in ${hours}h ${minutes}m`)
  console.log(`   reset at: ${new Date(main.resetAt).toLocaleString()}`)
  console.log(`   weekly:   ${parsed.windows[1]?.remainingPct}%`)
}

// 5. A payload without a general entry must be reported, not silently read
//    as the video group's numbers.
const videoOnly = { model_remains: [{ model_name: 'video', current_interval_remaining_percent: 100 }] }
console.log('\n--- video-only payload ---')
console.log(JSON.stringify(MINIMAX_CN.parse(videoOnly)))
