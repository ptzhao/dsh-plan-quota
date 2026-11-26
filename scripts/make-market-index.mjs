// Generate and validate the plugin-market index for this repository.
//
// The validator is the Harness's own `@deepseek-ai/dsh-plugin-market-index`
// package, so an index this script accepts is one the Plugin Manager accepts.
//
// Usage:
//   node scripts/make-market-index.mjs <repo-url> <commit-sha>
//
// The commit SHA is the exact commit the index pins. Re-run the script after
// every release and publish the result as `market-index.json`.
import { writeFileSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
const VALIDATOR = path.resolve(HERE, '../.market-validator/lib/index.js')

const repoUrl = process.argv[2] ?? 'https://github.com/ptzhao/dsh-plan-quota'

// The index pins a commit. It must pin a commit that already contains every
// plugin file, so the default is the commit BEFORE the index file itself:
// pinning HEAD would mean the index names a commit that does not yet contain
// the index. `--head` pins HEAD instead, for the rare case where the caller
// has already committed everything and accepts that the pinned commit
// predates the index file.
const pinHead = process.argv.includes('--head')
let commit
if (process.argv[3] !== undefined && !process.argv[3].startsWith('--')) {
  commit = process.argv[3]
} else if (pinHead) {
  commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim()
} else {
  // The last commit that is not the index file itself.
  const log = execFileSync('git', ['log', '--format=%H %s', '-20'], { cwd: ROOT, encoding: 'utf8' })
  const line = log.split('\n').find((entry) => !/market index|market-index/i.test(entry))
  if (line === undefined) {
    console.error('could not find a commit to pin; pass one explicitly')
    process.exit(2)
  }
  commit = line.slice(0, 40)
}

if (!/^[0-9a-f]{40}$/.test(commit)) {
  console.error('the commit must be a full 40-character lowercase SHA')
  process.exit(2)
}

const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'))

// The index lives in the repository, so a relative icon reference resolves
// against the index URL on GitHub.
const index = {
  format: 1,
  title: {
    en: 'dsh-plan-quota',
    'zh-cn': 'dsh-plan-quota 套餐额度',
  },
  description: {
    en: 'Community plugin index for dsh-plan-quota, a DSH plugin that shows AI subscription plan quota in the composer dock.',
    'zh-cn': 'dsh-plan-quota 的社区插件索引 —— 在对话框底部显示大模型订阅套餐额度的 DSH 插件。',
  },
  metadata: {
    categories: {
      utility: { title: { en: 'Utility', 'zh-cn': '实用工具' } },
    },
    labels: {
      quota: { title: { en: 'Quota', 'zh-cn': '额度' } },
      minimax: { title: { en: 'MiniMax', 'zh-cn': 'MiniMax' } },
    },
    sortKeys: {},
  },
  plugins: [
    {
      name: pkg.name,
      title: {
        en: 'Plan quota',
        'zh-cn': '套餐额度',
      },
      description: {
        en: 'Shows the remaining quota of your AI subscription plan in the composer dock, next to the session statistics.',
        'zh-cn': '在对话框底部的统计栏里显示大模型订阅套餐的剩余额度。',
      },
      icon: 'icon.svg',
      author: 'dsh-plan-quota contributors',
      homepage: repoUrl,
      repository: { url: repoUrl },
      metadata: {
        category: 'utility',
        keywords: ['dsh', 'quota', 'plan', 'minimax', 'usage'],
        labels: ['quota', 'minimax'],
      },
      versions: [
        {
          version: pkg.version,
          publishTimestamp: Math.floor(Date.parse('2026-11-26T00:00:00Z') / 1000),
          source: {
            type: 'git',
            url: repoUrl,
            commit,
            // The package sits at the repository root, so `path` is omitted:
            // an empty path is not a valid relative directory.
          },
          engines: { dsh: pkg.engines.dsh },
        },
      ],
    },
  ],
}

// --- Validate with the Harness's own validator --------------------------
const { pathToFileURL } = await import('node:url')
const { parseMarketIndex, marketInstallTarget } = await import(pathToFileURL(VALIDATOR).href)
const indexUrl = `${repoUrl.replace(/\.git$/, '')}/raw/main/market-index.json`

try {
  const parsed = parseMarketIndex(index, indexUrl)
  console.log('index is valid ✓')
  console.log('  plugins:', parsed.plugins.map((p) => `${p.name}@${p.versions[0].version}`).join(', '))
  const target = marketInstallTarget(parsed.plugins[0].name, parsed.plugins[0].versions[0])
  console.log('  install spec:', target.spec)
} catch (err) {
  console.error('index is INVALID ✗')
  console.error(' ', err.path ?? '', err.reason ?? err.message)
  process.exit(1)
}

const out = path.join(ROOT, 'market-index.json')
writeFileSync(out, `${JSON.stringify(index, null, 2)}\n`)
console.log('')
console.log('wrote', out)
console.log('')
console.log('Next steps:')
console.log('  1. commit this file')
console.log('  2. push, then point the index URL at the raw file:')
console.log('       ' + indexUrl)
console.log('  3. in DSH: Plugins → Discover → Add index source → paste that URL')
