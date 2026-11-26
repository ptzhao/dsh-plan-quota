// Verify that the regression tests actually catch the duplicate-route bug.
//
// It rewrites index.js into the old form (the route registered outside
// ctx.effect, so nothing disposes it) and checks that the toggle test then
// fails with the duplicate-route error. The original file is always restored.
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const INDEX = 'D:/AI/dsh-plan-quota/index.js'
const TEST = 'D:/AI/dsh-plan-quota/test/test-toggle.mjs'
const NODE = 'D:/Program Files/DeepSeekHarness/resources/runtime/primary-runtime/dependencies/node/bin/node.exe'

const original = readFileSync(INDEX, 'utf8')
const buggy = original
  .replace('  ctx.effect(() => ctx.webServer.register({', '  ctx.webServer.register({')
  .replace("}), 'plan-quota: quota route')\n}", '})\n}')

if (buggy === original) {
  console.log('could not build the buggy variant (pattern did not match)')
  process.exit(2)
}

function runTest() {
  try {
    const out = execFileSync(NODE, [TEST], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    return { code: 0, out }
  } catch (err) {
    return { code: err.status ?? 1, out: (err.stdout ?? '') + (err.stderr ?? '') }
  }
}

try {
  writeFileSync(INDEX, buggy)
  const result = runTest()
  const caught = result.code !== 0 && result.out.includes('duplicate exact route')
  console.log('--- with the buggy (unfixed) index.js ---')
  console.log(result.out.trim())
  console.log('')
  console.log(caught ? 'PASS  the test catches the duplicate-route bug' : 'FAIL  the test did NOT catch the bug')
  process.exitCode = caught ? 0 : 1
} finally {
  writeFileSync(INDEX, original)
  console.log('\n(index.js restored)')
}
