#!/usr/bin/env node
/**
 * Runs the tests of one package, or of all of them.
 *
 *   node scripts/test.mjs <package>|--all [--file=<name>]... [--list] [<folder>...] [-- <node --test flags>]
 *
 * `--file` names one test file (without .test.mjs), a folder is relative to the package, `--list` lists the files.
 * `DSH_TEST_MATRIX` (docs/testing/README.md) runs every case once per listed DSH version.
 */
import path from 'node:path'
import { parseArgs } from 'node:util'
import { ENV } from '../packages/dsh-connector-test-helpers/src/constants.mjs'
import { runVersions, versionsDir } from '../packages/dsh-connector-test-helpers/src/config.mjs'
import { staleMessage, staleStamps } from './client-stamps.mjs'
import { runFiles } from './test-execution.mjs'
import { checkPackage, formatProblems } from './test-independence.mjs'
import { ROOT, SUITE, linkWorkspaces, suites, within, workspaces } from './test-workspaces.mjs'

const USAGE = 'Usage: node scripts/test.mjs <package>|--all [--file=<name>]... [--list] [<folder>...] [-- <node --test flags>]'
const CANCELLED = 130
const CONCURRENCY = 3
/** The package that needs no installed DSH: its tests bring their own stand-ins. */
const PLAIN = 'dsh-test-support'

function pick(pkg, names, folders) {
  let files = suites(pkg)
  if (folders.length) files = files.filter((file) => folders.some((folder) => within(path.resolve(pkg.abs, folder), file)))
  if (names.length) files = files.filter((file) => names.some((name) => path.basename(file) === (name.endsWith(SUITE) ? name : name + SUITE)))
  return files
}

async function runPackage(pkg, catalog, { file = [], list, folders, args }) {
  const problems = checkPackage(pkg, catalog)
  if (problems.length) throw new Error(formatProblems(problems))
  const stale = staleStamps(pkg.abs, pkg.excludes)
  if (stale.length) throw new Error(staleMessage(pkg.root, stale))
  const files = pick(pkg, file, folders)
  if (list) {
    console.log(pkg.name + ': ' + files.length + ' test file(s)')
    for (const found of files) console.log('  ' + path.relative(ROOT, found))
    return 0
  }
  if (!files.length) throw new Error('no test files selected')
  linkWorkspaces(catalog)
  const versions = pkg.name === PLAIN ? undefined : runVersions()
  console.log(pkg.name + ': ' + files.length + ' test file(s)' + (versions ? ' on DSH ' + versions.join(', ') : ''))
  const env = versions && { [ENV.versionsDir]: versionsDir, [ENV.matrix]: process.env[ENV.matrix] ? versions.join(',') : '', [ENV.current]: versions[0] }
  const names = process.env.DSH_TEST_NAMES && versions ? path.resolve(process.env.DSH_TEST_NAMES) : undefined
  return runFiles(files, env, { cwd: pkg.abs, args, names, concurrency: CONCURRENCY })
}

async function main(argv) {
  const end = argv.indexOf('--')
  const { values, positionals } = parseArgs({
    args: end < 0 ? argv : argv.slice(0, end), allowPositionals: true,
    options: { all: { type: 'boolean' }, list: { type: 'boolean' }, file: { type: 'string', multiple: true } },
  })
  const catalog = workspaces(ROOT).filter((pkg) => pkg.dir !== '.')
  const [target, ...folders] = values.all ? [undefined, ...positionals] : positionals
  // `npm test` in a package folder names it by `.`.
  const at = target !== undefined && path.resolve(target)
  const selected = values.all ? catalog.filter((pkg) => suites(pkg).length) : catalog.filter((pkg) => pkg.name === target || pkg.abs === at)
  if (!selected.length) throw new Error(USAGE)
  let status = 0
  for (const pkg of selected) {
    const result = await runPackage(pkg, catalog, { ...values, folders, args: end < 0 ? [] : argv.slice(end + 1) })
    if (result === CANCELLED) return result
    status ||= result
  }
  return status
}

process.exitCode = await main(process.argv.slice(2)).catch((error) => { console.error(error.message); return 1 })
