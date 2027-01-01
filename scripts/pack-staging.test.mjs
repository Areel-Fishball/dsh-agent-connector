/**
 * scripts/pack-staging.mjs, .github/workflows/staging.yml and the READMEs: the test release of the connector.
 * The pack is a real one. scripts/staging-release.mjs is the same file as in dsh-fishball, which has its tests.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { commitOf, RELEASE, stagingVersion } from './staging-release.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const NAME = 'dsh-agent-connector'
const FILE = 'dsh-agent-connector-staging.tgz'
const read = (file) => readFileSync(join(ROOT, file), 'utf8')

test('a real pack gives the connector under a version that names its commit, and the list', (t) => {
  const out = mkdtempSync(join(tmpdir(), 'connector-staging-test-'))
  t.after(() => rmSync(out, { recursive: true, force: true }))
  execFileSync(process.execPath, [join(ROOT, 'scripts', 'pack-staging.mjs'), out], { stdio: ['ignore', 'ignore', 'inherit'] })
  const commit = commitOf(ROOT)
  const version = stagingVersion(JSON.parse(read('package.json')).version, [commit])
  const manifest = JSON.parse(execFileSync('tar', ['-xzOf', join(out, FILE), 'package/package.json'], { encoding: 'utf8' }))
  assert.deepEqual([manifest.name, manifest.version], [NAME, version])
  const list = JSON.parse(readFileSync(join(out, RELEASE.list), 'utf8'))
  assert.deepEqual([list.version, list.commits], [version, { [NAME]: commit.hash }])
  assert.deepEqual(Object.entries(list.files).map(([name, entry]) => [name, entry.file, entry.version]), [[NAME, FILE, version]])
})

test('the workflow runs for staging only, and only the job that installs nothing can write', () => {
  const workflow = read('.github/workflows/staging.yml').replace(/(^| )#.*$/gm, '')
  const [head, jobs] = workflow.split(/^jobs:\n/m)
  // A run by hand may name any branch, so the first job itself has to refuse the others.
  assert.match(head, /^on:\n {2}push:\n {4}branches: \[staging\]\n {2}workflow_dispatch: *\n(?! )/m)
  assert.match(head, /^permissions: \{\}$/m)
  const [, pack, release, ...more] = jobs.split(/^ {2}\w+:\n/m)
  assert.equal(more.length, 0)
  assert.match(pack, /^ {4}if: github\.ref == 'refs\/heads\/staging'$/m)
  assert.match(release, /^ {4}needs: pack$/m)
  const permissions = (job) => [...job.matchAll(/^ *permissions:(.*\n(?: {6}\S.*\n)*)/gm)].map((match) => match[1].trim())
  assert.deepEqual([pack, release].map(permissions), [['contents: read'], ['contents: write']])
  assert.match(release, /actions\/download-artifact@/)
  assert.doesNotMatch(release, /npm|npx|yarn|setup-node/)
  assert.doesNotMatch(workflow, /npm publish|id-token|secrets/)
})

test('both READMEs install the address of the test release, downloaded anew, and remove the old one before an update', () => {
  const { repository } = JSON.parse(read('package.json'))
  const address = `${repository.url.replace(/^git\+|\.git$/g, '')}/releases/download/${RELEASE.tag}/${FILE}`
  for (const readme of ['README.md', 'README.zh-CN.md']) {
    const lines = read(readme).split('\n')
    const adds = lines.flatMap((line, at) => (line.includes('/releases/download/') ? [at] : []))
    assert.ok(adds.length, readme)
    // pnpm keeps what it has for an address, so the time is in it. Without the quotes zsh takes the ? for a pattern.
    for (const at of adds) assert.ok(lines[at].endsWith(` add "${address}?$(date +%s)"`), `${readme}: ${lines[at]}`)
    assert.ok(lines[adds.at(-1) - 1].endsWith(` remove ${NAME}`), readme)
  }
})
