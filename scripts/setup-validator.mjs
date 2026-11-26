// Vendor the Harness's own plugin-market index validator into
// `.market-validator/`, so `scripts/make-market-index.mjs` can validate the
// index this repository publishes.
//
// The validator ships inside the DSH installation rather than as its own npm
// package, so it is copied out of there. A packaged Desktop install keeps the
// packages inside an `.asar` archive, which only the ASAR-aware Electron
// runtime can read; this script uses that runtime when it has to.
//
// Usage:
//   node scripts/setup-validator.mjs
//
// Set DSH_INSTALL_DIR to point at a different installation when needed.
import { mkdirSync, copyFileSync, readdirSync, existsSync, statSync, writeFileSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
const TARGET = path.join(ROOT, '.market-validator')

/** The package that carries the validator. */
const PACKAGE = 'dsh-plugin-market-index'

/**
 * Copy a directory tree.
 * @param {string} src - the source directory.
 * @param {string} dst - the destination directory.
 */
function copyTree(src, dst) {
  mkdirSync(dst, { recursive: true })
  for (const name of readdirSync(src)) {
    const from = path.join(src, name)
    const to = path.join(dst, name)
    if (statSync(from).isDirectory()) copyTree(from, to)
    else copyFileSync(from, to)
  }
}

/**
 * Write a minimal package.json declaring an ES module.
 * @param {string} dir - the directory to write into.
 */
function writePackageType(dir) {
  const file = path.join(dir, 'package.json')
  let existing = {}
  if (existsSync(file)) {
    try {
      existing = JSON.parse(readFileSync(file, 'utf8'))
    } catch {
      existing = {}
    }
  }
  existing.type = 'module'
  writeFileSync(file, `${JSON.stringify(existing, null, 2)}\n`)
}

/**
 * Locate the directory holding the @deepseek-ai packages.
 * @returns {string|undefined} the scope directory, when it is on disk.
 */
function findScopeDir() {
  const candidates = [
    process.env.DSH_INSTALL_DIR,
    'D:\\Program Files\\DeepSeekHarness\\resources\\app.asar\\dsh\\node_modules\\@deepseek-ai',
    '/usr/local/lib/node_modules/@deepseek-ai',
    path.join(process.env.HOME ?? '', '.local', 'share', 'dsh', 'node_modules', '@deepseek-ai'),
  ].filter((value) => typeof value === 'string' && value.length > 0)

  for (const candidate of candidates) {
    if (existsSync(path.join(candidate, PACKAGE, 'package.json'))) return candidate
    // DSH_INSTALL_DIR may name the `dsh` package; its siblings hold the
    // scoped packages.
    const scoped = path.join(path.dirname(candidate), '@deepseek-ai')
    if (existsSync(path.join(scoped, PACKAGE, 'package.json'))) return scoped
  }
  return undefined
}

/**
 * Copy files out of an `.asar` archive using the ASAR-aware Electron runtime.
 * @param {string} asarPath - the archive path.
 * @param {string} inside - the path inside the archive.
 * @param {string} to - the destination directory.
 */
function copyFromAsar(asarPath, inside, to) {
  const electron = process.env.DSH_NODE_EXECUTABLE
  if (typeof electron !== 'string' || electron.length === 0) {
    console.error('The installation is inside an .asar archive and DSH_NODE_EXECUTABLE is not set.')
    console.error('Run this script with the Harness runtime instead:')
    console.error('  set ELECTRON_RUN_AS_NODE=1 && "%DSH_NODE_EXECUTABLE%" scripts/setup-validator.mjs')
    process.exit(2)
  }
  const script = `
    const fs = require('node:fs');
    const path = require('node:path');
    const [asar, inside, to] = process.argv.slice(1);
    const root = path.join(asar, inside);
    const copy = (from, dest) => {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      if (fs.statSync(from).isDirectory()) {
        for (const name of fs.readdirSync(from)) copy(path.join(from, name), path.join(dest, name));
      } else {
        fs.copyFileSync(from, dest);
      }
    };
    copy(root, to);
  `
  execFileSync(electron, ['-e', script, asarPath, inside, to], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    stdio: 'inherit',
  })
}

const scopeDir = findScopeDir()
if (scopeDir === undefined) {
  console.error(`Could not find ${PACKAGE} in a DSH installation.`)
  console.error('Set DSH_INSTALL_DIR to the directory holding @deepseek-ai packages.')
  process.exit(2)
}

console.log('found the validator at', path.join(scopeDir, PACKAGE))

const packageDir = path.join(scopeDir, PACKAGE)
if (packageDir.includes('.asar')) {
  // A packaged Desktop install: the scope directory sits inside the archive.
  const asarPath = packageDir.slice(0, packageDir.indexOf('.asar') + '.asar'.length)
  const inside = packageDir.slice(asarPath.length).replace(/^[\\/]/, '').split(path.sep).join('/')
  console.log('reading inside the archive', asarPath)
  copyFromAsar(asarPath, inside, TARGET)
} else {
  copyTree(path.join(packageDir, 'lib'), path.join(TARGET, 'lib'))
  copyFileSync(path.join(packageDir, 'package.json'), path.join(TARGET, 'package.json'))
}
writePackageType(TARGET)

// The validator imports `semver`; vendor that too.
const semverSource = path.join(scopeDir, '..', 'semver')
const semverTarget = path.join(TARGET, 'node_modules', 'semver')
if (semverSource.includes('.asar')) {
  const asarPath = semverSource.slice(0, semverSource.indexOf('.asar') + '.asar'.length)
  const inside = semverSource.slice(asarPath.length).replace(/^[\\/]/, '').split(path.sep).join('/')
  copyFromAsar(asarPath, inside, semverTarget)
} else if (existsSync(semverSource)) {
  copyTree(semverSource, semverTarget)
  console.log('vendored semver')
} else {
  console.warn('semver was not found next to the validator;')
  console.warn('install it there yourself: npm install semver --prefix .market-validator')
}

console.log('')
console.log('The validator is ready. Now run:')
console.log('  node scripts/make-market-index.mjs <repo-url>')
