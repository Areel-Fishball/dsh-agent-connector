/**
 * scripts/publish.mjs: what is on npm, whether a tarball still is what npm has, and the publish itself.
 * npm is played by a server on this machine: a registry with at most this one package, and an `npm` on
 * PATH that hands its arguments to that server. Node's own modules only: the workflow runs this before any install.
 */
import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { basename, delimiter, dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { checkoutVersion, distTag } from './publish.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SCRIPT = join(ROOT, 'scripts', 'publish.mjs')
const NAME = 'dsh-agent-connector'
const { version: VERSION, repository: { url: REPOSITORY } } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
const [MAJOR, MINOR, PATCH] = VERSION.split(/[.-]/).map(Number)
const EXIT = Object.freeze({ ok: 0, failed: 1, usage: 64 })
/** Short, so that the tests are; `late` is well after the wait is over. */
const WAIT = Object.freeze({ env: { RELEASE_POLL_MS: '20', RELEASE_WAIT_MS: '500' }, soon: 150, late: 3_000, long: '60000' })
const TIMEOUT = 30_000
const VERSION_URL = '/' + NAME + '/' + VERSION
const TAGS_URL = '/-/package/' + NAME + '/dist-tags'

const json = (value) => JSON.stringify(value) + '\n'
const digest = (bytes) => 'sha512-' + createHash('sha512').update(bytes).digest('base64')

function scratch(t) {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'connector-publish-')))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  return folder
}

/** Writes files, given as { path: content }; an undefined content writes none. */
function put(root, files) {
  for (const [path, content] of Object.entries(files).filter(([, content]) => content !== undefined)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), content)
  }
}

const MANIFEST = Object.freeze({ name: NAME, version: VERSION, license: 'MIT', repository: { type: 'git', url: REPOSITORY } })
/** A tarball as `npm pack` makes it; `year` is in the time of its manifest, so another year gives other bytes. */
function tarball(t, { manifest = {}, files = {}, year = 2026 } = {}) {
  const folder = scratch(t)
  put(join(folder, 'package'), { 'package.json': json({ ...MANIFEST, ...manifest }), 'main.js': 'export default 1', ...files })
  const time = new Date(Date.UTC(year, 0, 2))
  utimesSync(join(folder, 'package', 'package.json'), time, time)
  const file = join(folder, NAME + '-' + VERSION + '.tgz')
  execFileSync('tar', ['-czf', file, '-C', folder, 'package'], { env: { ...process.env, COPYFILE_DISABLE: '1' } })
  return file
}

/**
 * npm, with `live` (a tarball) at this version and these dist-tags. `answers` gives an address another status.
 * `publish(args, show)` is what the command does: show(integrity) makes the version visible, false makes it fail.
 */
async function fakeNpm(t, { live, tags, answers = {}, publish = ([, file], show) => show(digest(readFileSync(file))) } = {}) {
  const calls = []
  let integrity = live && digest(readFileSync(live))
  const show = (value) => { integrity = value }
  const server = createServer(async (request, response) => {
    const answer = (status, body = '{}') => response.writeHead(status).end(body)
    if (request.method === 'POST') {
      const args = JSON.parse(Buffer.concat(await Array.fromAsync(request)).toString())
      calls.push(args)
      return answer(publish(args, show) === false ? 500 : 200)
    }
    if (answers[request.url]) return answer(answers[request.url])
    if (request.url === VERSION_URL && integrity) return answer(200, json({ ...MANIFEST, dist: { integrity, tarball: url + '/live.tgz' } }))
    if (request.url === TAGS_URL && tags) return answer(200, json(tags))
    if (request.url === '/live.tgz' && live) return answer(200, readFileSync(live))
    return answer(404)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const url = 'http://127.0.0.1:' + server.address().port
  const bin = scratch(t)
  writeFileSync(join(bin, 'npm'), '#!/usr/bin/env node\nfetch(' + JSON.stringify(url)
    + ", { method: 'POST', body: JSON.stringify(process.argv.slice(2)) }).then(({ ok }) => process.exit(ok ? 0 : 1))\n", { mode: 0o755 })
  const PATH = [bin, dirname(process.execPath), process.env.PATH].join(delimiter)
  const run = (args, { cwd = ROOT, env } = {}) => new Promise((resolve) => {
    execFile(process.execPath, [SCRIPT, ...args], {
      cwd, timeout: TIMEOUT, env: { ...process.env, GITHUB_OUTPUT: undefined, GITHUB_REPOSITORY: undefined, PATH, RELEASE_REGISTRY: url, ...WAIT.env, ...env },
    }, (error, stdout, stderr) => resolve({ code: error ? error.code : EXIT.ok, stdout, stderr }))
  })
  return { url, calls, run }
}

const assertExit = (result, code) => assert.equal(result.code, code, result.stderr + result.stdout)
/** Stopped, with all of `expected` on stderr. */
function assertStopped(result, expected = []) {
  assertExit(result, EXIT.failed)
  for (const text of ['STOP:', ...expected]) assert.ok(result.stderr.includes(text), text + ' is missing in: ' + result.stderr)
}
/** What state and publish say of a version that would move npm's `latest` back. */
const OLDER = ['is older than', 'raise the version']

// ------------------------------------------------------------------------------- versions

for (const [version, tag] of [
  ['1.2.0', 'latest'], ['1.2.0-alpha', 'alpha'], ['1.2.0-alpha.1', 'alpha'], ['1.2.0-rc.2', 'next'], ['1.2.0-beta', 'next'],
  ['1.2.0-alphabet.1', 'next'], ['1.2.0-pre.alpha', 'next'],
]) test('distTag: ' + version + ' is ' + tag, () => assert.equal(distTag(version), tag))

for (const version of ['v1.0.0', '1.0', '1.0.0-', '1.0.0+build']) {
  test('distTag: ' + version + ' throws', () => assert.throws(() => distTag(version)))
}

/** A checkout like this one, with installed packages; change(manifests, locked) edits its manifests and lock entries by folder. */
function checkout(t, version, change = () => {}) {
  const root = scratch(t)
  const manifests = {
    '': { name: 'whole', version, workspaces: ['packages/*', 'support'] },
    'packages/one': { name: 'one', version }, 'packages/two': { name: 'two', version }, support: { name: 'support', version },
  }
  const locked = {
    ...structuredClone(manifests),
    'node_modules/one': { resolved: 'packages/one', link: true }, 'packages/one/node_modules/hono': { version: '4.11.4' },
  }
  change(manifests, locked)
  put(root, Object.fromEntries(Object.entries(manifests).map(([folder, manifest]) => [join(folder, 'package.json'), json(manifest)])))
  put(root, { 'package-lock.json': json({ name: 'whole', version: locked[''].version, lockfileVersion: 3, packages: locked }) })
  return root
}

test('checkoutVersion: the one version of this repository, and of another; installed packages do not count', (t) => {
  assert.equal(checkoutVersion(ROOT), VERSION)
  assert.equal(checkoutVersion(checkout(t, '1.2.0-alpha.1')), '1.2.0-alpha.1')
})

for (const [name, change, expected] of [
  ['a manifest', (manifests) => { manifests['packages/two'].version = '1.2.1' }, ['two', '1.2.1']],
  ['a private 0.0.0', (manifests) => { Object.assign(manifests.support, { version: '0.0.0', private: true }) }, ['support', '0.0.0']],
  ['a manifest without a version', (manifests) => { delete manifests.support.version }, ['support']],
  ['a lock entry', (manifests, locked) => { locked['packages/one'].version = '1.1.9' }, ['one', '1.1.9']],
  ['the root\'s lock entry', (manifests, locked) => { locked[''].version = '1.1.9' }, ['1.1.9']],
  ['several', (manifests, locked) => { manifests['packages/one'].version = '1.1.7'; locked.support.version = '1.1.8' }, ['one', '1.1.7', 'support', '1.1.8']],
]) {
  test('checkoutVersion: throws and names what differs: ' + name, (t) => {
    assert.throws(() => checkoutVersion(checkout(t, '1.2.0', change)), (error) => expected.every((text) => error.message.includes(text)))
  })
}

for (const version of ['v1.2.0', '1.2', '1.2.0+build', undefined]) {
  test('checkoutVersion: ' + version + ' is not plain semver and throws', (t) => assert.throws(() => checkoutVersion(checkout(t, version))))
}

// ---------------------------------------------------------------------------------- state

/** Runs `state` with a GITHUB_OUTPUT that has a line already; `written` is what it adds. */
async function state(t, npm) {
  const file = join(scratch(t), 'output')
  writeFileSync(file, 'before=1\n')
  const result = await npm.run(['state'], { env: { GITHUB_OUTPUT: file } })
  const [first, ...written] = readFileSync(file, 'utf8').trimEnd().split('\n')
  assert.equal(first, 'before=1')
  return { ...result, written: written.sort() }
}

const NEWER = [MAJOR + 1, 0, 0].join('.')
const core = [MAJOR, MINOR, PATCH].join('.')
// Is it live × what `latest` is. 10 is more than any single digit, though not as text.
for (const [name, isLive, latest, says] of [
  ['not live, and npm does not know the package', false, undefined, 'not on npm yet'],
  ['not live, latest is older', false, '0.0.10', 'not on npm yet'],
  ['not live, latest has the same numbers', false, core, 'not on npm yet'],
  ['not live, latest is a patch ahead', false, [MAJOR, MINOR, PATCH + 1].join('.')],
  ['not live, latest is 10 minors ahead', false, [MAJOR, MINOR + 10 - (MINOR % 10), 0].join('.')],
  ['not live, latest is a prerelease of the next major', false, NEWER + '-alpha.1'],
  ['live', true, core, 'already on npm'],
  ['live, latest is newer', true, NEWER, 'already on npm'],
]) {
  test('state: ' + name + ' → ' + (says ?? 'stops'), async (t) => {
    const result = await state(t, await fakeNpm(t, { live: isLive ? tarball(t) : undefined, tags: latest && { latest } }))
    if (says) {
      assertExit(result, EXIT.ok)
      assert.match(result.stdout, new RegExp('^.*' + says + '.*\\n$'))
      assert.deepEqual(result.written, ['publish=' + !isLive, 'version=' + VERSION])
    } else {
      assertStopped(result, OLDER)
      assert.deepEqual(result.written, [])
    }
  })
}

test('state: needs no GITHUB_OUTPUT', async (t) => assertExit(await (await fakeNpm(t)).run(['state']), EXIT.ok))

for (const [address, status] of [[VERSION_URL, 500], [VERSION_URL, 403], [TAGS_URL, 500], [TAGS_URL, 403]]) {
  test('state: fails when npm answers ' + status + ' for ' + address, async (t) => {
    const result = await state(t, await fakeNpm(t, { answers: { [address]: status } }))
    assertStopped(result)
    assert.deepEqual(result.written, [])
  })
}

// -------------------------------------------------------------------------------- compare

const ONLY_TEXT = 'Only text differs'
/** Runs `compare` with a tarball of the files `before` on npm, and one of `after`. */
async function compareFiles(t, before, after) {
  const npm = await fakeNpm(t, { live: tarball(t, before) })
  const result = await npm.run(['compare', tarball(t, { ...after, year: 2025 })])
  assert.deepEqual(npm.calls, [])
  return result
}
/** `code`, and none of the text, is on stderr with a STOP, or else `text` is in the note on stdout; with neither there is no note. No name of `same` is given. */
function assertCompared(result, { code = [], text = [], same = [] }) {
  if (code.length) assertStopped(result, ['raise the version', ...code])
  else assertExit(result, EXIT.ok)
  assert.deepEqual(text.filter((file) => result.stderr.includes(file)), [], result.stderr)
  const note = !code.length && text.length > 0
  assert.equal(result.stdout.includes(ONLY_TEXT), note, result.stdout)
  if (note) assert.deepEqual(text.filter((file) => !result.stdout.includes(file)), [], result.stdout)
  assert.deepEqual(same.filter((file) => (result.stderr + result.stdout).includes(file)), [], result.stderr + result.stdout)
}

const FILES = Object.freeze({ 'src/a.js': '1', 'src/old.js': '', 'README.md': 'one', 'old/package.json': '{}', 'node_modules/dep/index.js': '1' })
for (const [name, changes, differ, manifest] of [
  ['the same files packed at another time', {}, {}],
  ['a changed file and one that is gone', { 'src/a.js': '2', 'src/old.js': undefined }, { code: ['src/a.js', 'src/old.js'] }],
  ['new files, though empty', { 'src/new.js': '', 'src/LICENSE': '' }, { code: ['src/new.js'], text: ['src/LICENSE'] }],
  ['changed files of a bundled package', { 'node_modules/dep/index.js': '2', 'node_modules/dep/README.md': 'new' },
    { code: ['node_modules/dep/index.js'], text: ['node_modules/dep/README.md'] }],
  ['only text', { 'README.md': 'two', 'node_modules/dep/README.md': 'new' }, { text: ['README.md', 'node_modules/dep/README.md'] }],
  ['only text in the manifest', {}, { text: ['package.json'] }, { description: 'new' }],
  ['a changed manifest', {}, { code: ['package.json'] }, { type: 'module' }],
  ['manifests that are new or gone', { 'new/package.json': '{}', 'old/package.json': undefined }, { code: ['new/package.json', 'old/package.json'] }],
]) {
  test('compare: ' + name + ' → ' + (differ.code ? 'fails and names the code' : differ.text ? 'a note' : 'fine'), async (t) => {
    const same = ['main.js', ...Object.keys(FILES)].filter((file) => !(file in changes) && !(differ.text ?? []).includes(file))
    assertCompared(await compareFiles(t, { files: FILES }, { files: { ...FILES, ...changes }, manifest }), { ...differ, same })
  })
}

const TEXT_FILES = ['README.md', 'README.zh-CN.md', 'README.a.b.txt', 'LICENSE', 'LICENCE', 'LICENSE.md', 'LICENCE.txt', 'LICENSE.MIT.txt', 'LICENSES.txt',
  'LICENSES.md', 'THIRD_PARTY_NOTICES.md', 'THIRD_PARTY_NOTICES.txt', 'docs/README.md', 'lib/deep/LICENSE']
const CODE_FILES = ['SKILL.md', 'docs.md', 'docs/guide.txt', 'README', 'LICENSES', 'THIRD_PARTY_NOTICES', 'LICENSE.js', 'LICENSE.md.js', 'README.mdx', 'READMES.md',
  'README-old.md', 'OLD_README.md', 'NOTICES.md', 'readme-loader.js', 'notices.js', 'folder/README.md/index.js', 'folder/LICENSE/index.js']
// Each in a folder of its own, so that no path is a part of another one.
const at = (file, index) => 'f' + index + '/' + file
const filled = (files, content) => ({ files: Object.fromEntries(files.map((file) => [file, content])) })
for (const [name, before, after] of [['changed', '1', '2'], ['new', undefined, '1'], ['gone', '1', undefined]]) {
  test('compare: files that are ' + name + ' are text or code by their names', async (t) => {
    for (const [kind, files] of Object.entries({ text: TEXT_FILES.map(at), code: CODE_FILES.map(at) })) {
      assertCompared(await compareFiles(t, filled(files, before), filled(files, after)), { [kind]: files })
    }
  })
}

// Manifests that are on both sides, as [what changes, [before, after]]. What is in one field only is changed, new and gone.
const inField = (field, one = { a: '1' }, two = { a: '2' }) => Object.entries({ changed: [one, two], new: [undefined, one], gone: [one, undefined] })
  .map(([how, sides]) => [field + ' ' + how, sides.map((value) => ({ [field]: value }))])
const MANIFESTS = Object.freeze({
  text: [
    ...['//', '//build', 'description', 'keywords', 'author', 'contributors', 'license', 'repository', 'homepage', 'bugs', 'funding',
      'devDependencies', 'workspaces', 'scripts'].flatMap((field) => inField(field)),
    ['a script beside install', [{ scripts: { install: '1', test: '1' } }, { scripts: { install: '1', test: '2' } }]],
    ['scripts like install', [{ scripts: { prepare: '1' } }, { scripts: { prepare: '2', 'postinstall:web': '1' } }]],
    ['the order', [{ main: '1', type: '1' }, { type: '1', main: '1' }]],
    ['the order and text', [{ main: '1', type: '1', license: '1' }, { license: '2', type: '1', main: '1' }]],
  ],
  code: [
    ...['name', 'version', 'private', 'type', 'main', 'exports', 'bin', 'files', 'engines', 'os', 'dependencies', 'peerDependencies', 'optionalDependencies',
      'bundleDependencies', 'unknown', '/', 'Description'].flatMap((field) => inField(field)),
    ...['preinstall', 'install', 'postinstall'].flatMap((script) => inField('scripts', { [script]: '1', test: '1' }, { [script]: '2', test: '1' })
      .map(([how, sides]) => [script + ' in ' + how, sides])),
    ['postinstall beside a script', [{ scripts: { test: '1' } }, { scripts: { test: '1', postinstall: '1' } }]],
    ['text and code', [{ description: '1', main: '1' }, { description: '2', main: '2' }]],
    // Node takes the first condition that fits.
    ['the order of conditions', [{ exports: { import: '1', default: '2' } }, { exports: { default: '2', import: '1' } }]],
  ],
})
for (const [kind, manifests] of Object.entries(MANIFESTS)) {
  test('compare: a manifest is ' + kind + ' by the fields that differ', async (t) => {
    const path = (name) => 'm/' + name.replaceAll('/', '~') + '/package.json'
    const side = (index) => ({ files: Object.fromEntries(manifests.map(([name, sides]) => [path(name), json({ kept: true, ...sides[index] })])) })
    assertCompared(await compareFiles(t, side(0), side(1)), { [kind]: manifests.map(([name]) => path(name)) })
  })
}

test('compare: fine when npm does not have the version, or has the same bytes', async (t) => {
  const file = tarball(t)
  for (const npm of [await fakeNpm(t), await fakeNpm(t, { live: file })]) assertCompared(await npm.run(['compare', file]), {})
})

// -------------------------------------------------------------------------------- publish

test('publish: one exact npm command, and the version is live at the end', async (t) => {
  const npm = await fakeNpm(t)
  const file = tarball(t)
  // From its own folder, by its name alone: npm still gets the absolute path.
  assertExit(await npm.run(['publish', basename(file)], { cwd: dirname(file) }), EXIT.ok)
  assert.deepEqual(npm.calls, [['publish', file, '--tag', distTag(VERSION), '--access', 'public', '--registry', npm.url, '--ignore-scripts']])
  assertExit(await npm.run(['publish', file]), EXIT.ok)
  assert.equal(npm.calls.length, 1, 'a second run has nothing to do')
})

for (const [name, manifest] of [
  ['name', { name: 'dsh-connector' }],
  ['version', { version: [MAJOR, MINOR, PATCH + 1].join('.') }],
  ['repository, by a letter\'s case', { repository: { type: 'git', url: REPOSITORY.toUpperCase() } }],
  ['repository, without git+', { repository: { type: 'git', url: REPOSITORY.replace('git+', '') } }],
  ['repository, as there is none', { repository: undefined }],
]) {
  test('publish: refuses a tarball with another ' + name, async (t) => {
    const npm = await fakeNpm(t)
    assertExit(await npm.run(['publish', tarball(t, { manifest })]), EXIT.failed)
    assert.deepEqual(npm.calls, [])
  })
}

test('publish: in GitHub Actions the tarball has to name the repository that runs', async (t) => {
  const npm = await fakeNpm(t)
  const moved = { env: { GITHUB_REPOSITORY: 'another-owner/dsh-agent-connector' } }
  assertExit(await npm.run(['publish', tarball(t)], moved), EXIT.failed)
  assert.deepEqual(npm.calls, [])
  const url = 'git+https://github.com/another-owner/dsh-agent-connector.git'
  assertExit(await npm.run(['publish', tarball(t, { manifest: { repository: { type: 'git', url } } })], moved), EXIT.ok)
  assert.equal(npm.calls.length, 1)
})

// An old run that is run again: is it live × what `latest` is.
for (const [name, isLive, latest, calls] of [
  ['not live, latest is older', false, '0.0.10', 1],
  ['not live, latest has the same numbers', false, core, 1],
  ['not live, latest is a patch ahead', false, [MAJOR, MINOR, PATCH + 1].join('.')],
  ['live with the same bytes, latest is newer', true, NEWER, 0],
]) {
  test('publish: ' + name + ' → ' + (calls === undefined ? 'stops before npm is called' : 'exit 0 and ' + calls + ' published'), async (t) => {
    const file = tarball(t)
    const npm = await fakeNpm(t, { live: isLive ? file : undefined, tags: { latest } })
    const result = await npm.run(['publish', file])
    if (calls === undefined) assertStopped(result, OLDER)
    else assertExit(result, EXIT.ok)
    assert.equal(npm.calls.length, calls ?? 0)
  })
}

test('publish: does not call npm when the version is live with other bytes, or the registry fails', async (t) => {
  for (const options of [{ live: tarball(t, { year: 2025 }) }, { answers: { [VERSION_URL]: 500 } }, { answers: { [TAGS_URL]: 500 } }]) {
    const npm = await fakeNpm(t, options)
    assertExit(await npm.run(['publish', tarball(t)]), EXIT.failed)
    assert.deepEqual(npm.calls, [])
  }
})

const later = (delay) => ([, file], show) => { setTimeout(() => show(digest(readFileSync(file))), delay).unref() }
for (const [name, publish, code, env] of [
  ['npm shows the version within the wait', later(WAIT.soon), EXIT.ok],
  ['npm does not show it within the wait', later(WAIT.late), EXIT.failed],
  // With a wait that is longer than this test may take.
  ['npm shows other bytes, without waiting on', (args, show) => show(digest('other')), EXIT.failed, { RELEASE_WAIT_MS: WAIT.long }],
  ['npm fails', () => false, EXIT.failed, { RELEASE_WAIT_MS: WAIT.long }],
]) {
  test('publish: exit ' + code + ' when ' + name, async (t) => {
    const npm = await fakeNpm(t, { publish })
    assertExit(await npm.run(['publish', tarball(t)], { env }), code)
    assert.equal(npm.calls.length, 1)
  })
}

// ---------------------------------------------------------------------------------- usage

test('any other command line prints the usage on stderr, exits 64 and does nothing', async (t) => {
  const npm = await fakeNpm(t)
  const file = tarball(t)
  for (const args of [
    [], ['deploy'], ['state', file], ['state', '--registry', npm.url], ['compare'], ['compare', file, file],
    ['publish'], ['publish', file, file], ['publish', file, '--dry-run'],
  ]) {
    const result = await npm.run(args)
    assert.equal(result.code, EXIT.usage, args.join(' '))
    assert.match(result.stderr, /usage/i)
  }
  assert.deepEqual(npm.calls, [])
})
