// Verify that the render test catches the hook-order bug.
//
// The bug was a useMemo placed after an early return, so the first render
// (no payload yet) ran fewer hooks than the second. This script rebuilds
// client.js with that order restored and checks that the render test then
// reports a changed hook order.
//
// The original file is always restored.
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const CLIENT = 'D:/AI/dsh-plan-quota/client.js'
const TEST = 'D:/AI/dsh-plan-quota/test/test-render.mjs'
const NODE = 'D:/Program Files/DeepSeekHarness/resources/runtime/primary-runtime/dependencies/node/bin/node.exe'

const original = readFileSync(CLIENT, 'utf8')

const MEMO = `      const bubbleText = useMemo(() => {
        if (planLabel === null) return null
        return t('quota.headline', { plan: planLabel })
      }, [planLabel, t])
`
const GUARD = '      if (!usable || percent === null) return null\n'

const memoAt = original.indexOf(MEMO)
if (memoAt < 0) { console.log('could not find the useMemo block'); process.exit(2) }
const guardAt = original.indexOf(GUARD)
if (guardAt < 0) { console.log('could not find the early return'); process.exit(2) }

// Cut both out, then put them back with the useMemo AFTER the guard.
const cut = original.slice(0, memoAt) + original.slice(memoAt + MEMO.length)
const cutGuardAt = cut.indexOf(GUARD)
if (cutGuardAt < 0) { console.log('could not re-find the early return'); process.exit(2) }
const withoutGuard = cut.slice(0, cutGuardAt) + cut.slice(cutGuardAt + GUARD.length)

// The guard goes right before the component's return statement.
const returnAt = withoutGuard.indexOf("      return h(\n        'span',")
if (returnAt < 0) { console.log('could not find the return statement'); process.exit(2) }

const buggy = withoutGuard.slice(0, returnAt) + GUARD + '\n' + MEMO + withoutGuard.slice(returnAt)

function runTest() {
  try {
    const out = execFileSync(NODE, [TEST], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000 })
    return { code: 0, out }
  } catch (err) {
    return { code: err.status ?? 1, out: (err.stdout ?? '') + (err.stderr ?? '') }
  }
}

try {
  writeFileSync(CLIENT, buggy)
  const result = runTest()
  const caught = result.code !== 0 && result.out.includes('FAIL')
  console.log('--- with the buggy (unfixed) client.js ---')
  console.log(result.out.trim())
  console.log('')
  console.log(caught ? 'PASS  the test catches the hook-order bug' : 'FAIL  the test did NOT catch the bug')
  process.exitCode = caught ? 0 : 1
} finally {
  writeFileSync(CLIENT, original)
  console.log('\n(client.js restored)')
}
