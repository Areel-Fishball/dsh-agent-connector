/**
 * WORKTREE system rows on a real DSH (worker.mjs). Requirements (K1 WORKTREES amendment, the owner 2026-12-31; not src/domain):
 * session_start's optional `worktree` names the Git worktree of the folder's repository that the session works in. It stays in the
 * folder's workspace, the answer says where it works, and every start with the name shares the one worktree. A start without it is
 * unchanged, a folder without a repository is worked in itself, and where Git cannot make one nothing is started. worktree_close
 * ends one by name (what becomes of the work is ../worktree's subject).
 *
 * Oracles: DSH's working-directory service, workspace groups and stored sessions, a plain Git, and the files. Techniques: Use Case
 * (start, share, close), Equivalence Partitioning (repository / none / refused; argument kinds), State Transition (open → gone).
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { caseName } from 'dsh-connector-test-helpers/cases'
import { BUDGET, ENV, K1 } from 'dsh-connector-test-helpers/connector-world/constants'
import { call, fresh, listedIds, okCall, paired, refusedCall } from 'dsh-connector-test-helpers/connector-world/steps'
import { scenario } from 'dsh-connector-test-helpers/connector-world/world'
import { checkout, exists, repository } from '../support/git-repository.mjs'

const { TOOL, REFUSAL } = K1
const ID = 'WORKTREE-SYS'
const FOLDER = 'fbtest-worktree'
const EXTENSION = path.join(import.meta.dirname, 'worktree-extension.mjs')
const LIST_LIMIT = 100
const WORK = 'the work\n'
const FILES = Object.freeze({ 'a.txt': 'base\n', 'sub/b.txt': 'base\n' })
const poolOf = (r, name) => path.join(r.dir, '.agents', 'worktrees', name)

async function setup(t, sdk) {
  const w = await scenario(sdk, 'worktree', { env: { [ENV.extension]: EXTENSION } })
  const { client } = await paired(t, w)
  return {
    w, client,
    start: (folder, more = {}) => okCall(client, TOOL.sessionStart, { folder, title: 'Fixture work', message: 'Begin.', attachments: [], ...more }),
    /** Where DSH says that the session works, and the workspaces that hold it. */
    async placed(sessionId) {
      await w.call('waitIdle', { sessionId })
      const { groups } = await w.call('placementState')
      return { directory: await w.call('worktreeDirectory', { sessionId }), groups: groups.filter(({ members }) => members.includes(sessionId)).map(({ id }) => id) }
    },
    /** A registered workspace that is a repository of its own. */
    async workspace(files = FILES) {
      const { id, path: dir } = await w.call('registerWorkspace', { name: fresh(FOLDER), title: fresh(FOLDER) })
      return { id, r: repository(dir, files) }
    },
    close: (r, name, more = {}) => okCall(client, TOOL.worktreeClose, { repository: r.dir, worktree: name, merge: true, message: 'Work of the session', ...more }),
  }
}

export function registerWorktreeWireCases(sdk) {
  const row = (part, title, fn) => test(caseName(sdk, ID, part, title), { timeout: BUDGET.testMs }, fn)

  row('start, share, start without (UC)', 'the session works in the worktree and stays in the folder\'s workspace; the answer says where; a later start of the name shares it, by path and in a subfolder; a start without worktree is unchanged', async (t) => {
    const x = await setup(t, sdk)
    const { id, r } = await x.workspace()
    const first = await x.start(id, { worktree: 'task-1' })
    const place = { repository: r.dir, path: poolOf(r, 'task-1'), folder: poolOf(r, 'task-1'), branch: 'fishball/task-1', from: 'main', created: true, uncommitted: 0 }
    assert.deepEqual(first, { ok: true, sessionId: first.sessionId, managed: true, running: first.running, worktree: place })
    assert.deepEqual(await x.placed(first.sessionId), { directory: place.folder, groups: [id] })
    const listed = (await okCall(x.client, TOOL.sessionsList, { limit: LIST_LIMIT })).sessions.find(({ sessionId }) => sessionId === first.sessionId)
    assert.equal(listed?.workspaceId, id)
    const second = await x.start(r.dir, { worktree: 'task-1' })
    assert.notEqual(second.sessionId, first.sessionId)
    assert.deepEqual(second.worktree, { ...place, created: false })
    assert.deepEqual(await x.placed(second.sessionId), { directory: place.folder, groups: [id] })
    const sub = await x.start(r.at('sub'), { worktree: 'task-1' })
    assert.deepEqual(sub.worktree, { ...place, folder: path.join(place.path, 'sub'), created: false })
    assert.equal((await x.placed(sub.sessionId)).directory, path.join(place.path, 'sub'))
    const plain = await x.start(id)
    assert.deepEqual(plain, { ok: true, sessionId: plain.sessionId, managed: true, running: plain.running })
    assert.deepEqual(await x.placed(plain.sessionId), { directory: r.dir, groups: [id] })
    assert.equal(r.status(), '')
  })
  row('two starts at once', 'two starts of a new name at the same moment share one worktree, made once', async (t) => {
    const x = await setup(t, sdk)
    const { id, r } = await x.workspace()
    const both = await Promise.all([x.start(id, { worktree: 'both' }), x.start(id, { worktree: 'both' })])
    assert.deepEqual(both.map(({ worktree }) => worktree.path), Array(2).fill(poolOf(r, 'both')))
    assert.deepEqual(both.map(({ worktree }) => worktree.created).sort(), [false, true])
    for (const { sessionId } of both) assert.equal((await x.placed(sessionId)).directory, poolOf(r, 'both'))
  })
  row('no repository (EP)', 'a folder without a repository: the session works in the folder, and the answer has no worktree', async (t) => {
    const x = await setup(t, sdk)
    const folder = await x.w.call('folder', { name: fresh(FOLDER) })
    const started = await x.start(folder, { worktree: 'task-1' })
    assert.equal(Object.hasOwn(started, 'worktree'), false)
    assert.equal((await x.placed(started.sessionId)).directory, folder)
    assert.deepEqual(fs.readdirSync(folder), [])
  })
  row('refused starts (EP/BVA)', 'a bad name is invalid-arguments; a repository where Git cannot make the worktree is conflict with a message; no session, turn or worktree exists afterwards', async (t) => {
    const x = await setup(t, sdk)
    const { id, r } = await x.workspace()
    const refuse = (worktree, code) => refusedCall(x.client, TOOL.sessionStart, { folder: id, title: 'Fixture work', message: 'Begin.', attachments: [], worktree }, code)
    const before = [await x.w.call('placementState'), await listedIds(x.client)]
    for (const name of ['', '../up', 'a b', '-b', 'x'.repeat(81), 5, null]) await refuse(name, REFUSAL.invalidArguments)
    assert.equal(r.has('.agents'), false)
    const elsewhere = await x.w.call('folder', { name: fresh(FOLDER) })
    fs.symlinkSync(elsewhere, r.at('.agents'))
    const linked = await refuse('task-1', REFUSAL.conflict)
    assert.ok(linked.message?.length > 0, 'no message')
    fs.unlinkSync(r.at('.agents'))
    // Git's own refusal: a branch `fishball` leaves no room for `fishball/<name>`.
    r.git('branch', 'fishball')
    assert.match((await refuse('task-1', REFUSAL.conflict)).message, /fishball/)
    assert.deepEqual(fs.readdirSync(elsewhere), [])
    assert.deepEqual([await x.w.call('placementState'), await listedIds(x.client)], before)
  })
  row('worktree_close (ST)', 'listed; merged work is in the folder and the worktree gone, then gone; a conflict and merge false are kept, with the branch', async (t) => {
    const x = await setup(t, sdk)
    const tools = (await x.client.listTools()).tools.map(({ name }) => name)
    assert.ok(tools.includes('worktree_close'), tools.join(', '))
    const { id, r } = await x.workspace()
    for (const name of ['merge', 'conflict', 'keep']) {
      const { sessionId, worktree } = await x.start(id, { worktree: name })
      await x.w.call('waitIdle', { sessionId })
      checkout(worktree.path).write(name === 'conflict' ? 'a.txt' : name + '.txt', WORK)
    }
    assert.deepEqual(await x.close(r, 'merge'), { ok: true, state: 'merged', into: 'main' })
    assert.equal(r.read('merge.txt'), WORK)
    assert.equal(r.git('log', '-1', '--format=%B', 'main').trim(), 'Work of the session')
    assert.equal(exists(poolOf(r, 'merge')), false)
    assert.deepEqual(await x.close(r, 'merge'), { ok: true, state: 'gone' })
    r.write('a.txt', 'theirs\n'); r.commit('theirs')
    const before = r.owners()
    assert.deepEqual(await x.close(r, 'conflict'), { ok: true, state: 'kept', reason: 'conflict', branch: 'fishball/conflict', into: 'main' })
    assert.deepEqual(await x.close(r, 'keep', { merge: false }), { ok: true, state: 'kept', branch: 'fishball/keep', into: 'main' })
    assert.deepEqual([r.on('fishball/conflict', 'a.txt'), r.on('fishball/keep', 'keep.txt')], [WORK, WORK])
    assert.deepEqual(r.owners(), before)
  })
  row('worktree_close with ignored files (EP)', 'the answer names them and where they stay, merged or not; a worktree ended without a merge is merged later', async (t) => {
    const x = await setup(t, sdk)
    const { id, r } = await x.workspace()
    r.write('.gitignore', 'dist/\n'); r.commit('ignore')
    const paths = {}
    for (const name of ['in', 'later']) {
      const { sessionId, worktree } = await x.start(id, { worktree: name })
      await x.w.call('waitIdle', { sessionId })
      const w = checkout(worktree.path)
      w.write(name + '.txt', WORK); w.write('dist/app', WORK)
      paths[name] = worktree.path
    }
    const left = { names: ['dist/'], more: 0 }
    assert.deepEqual(await x.close(r, 'in'), { ok: true, state: 'merged', branch: 'fishball/in', into: 'main', path: paths.in, left })
    assert.deepEqual(await x.close(r, 'later', { merge: false }), { ok: true, state: 'kept', branch: 'fishball/later', into: 'main', path: paths.later, left })
    assert.deepEqual(await x.close(r, 'later'), { ok: true, state: 'merged', branch: 'fishball/later', into: 'main', path: paths.later, left })
    assert.deepEqual([r.read('in.txt'), r.read('later.txt')], [WORK, WORK])
  })
  row('a worktree that is gone (ST)', 'its session does not go on in the folder it was started for: the next turn does no work there and DSH keeps its directory; after a release, and for a session without a worktree, DSH\'s own rule holds', async (t) => {
    const x = await setup(t, sdk)
    const { id, r } = await x.workspace()
    const { sessionId } = await x.start(id, { worktree: 'task-1' })
    await x.placed(sessionId)
    assert.equal((await x.close(r, 'task-1')).state, 'nothing')
    await call(x.client, TOOL.sessionMessage, { sessionId, message: 'Go on.', attachments: [] })
    assert.deepEqual(await x.placed(sessionId), { directory: poolOf(r, 'task-1'), groups: [id] })
    await assert.rejects(x.w.call('worktreeEnsure', { sessionId }), /is gone/)
    await okCall(x.client, TOOL.sessionRelease, { sessionId, reason: 'fixture' })
    assert.equal(await x.w.call('worktreeEnsure', { sessionId }), r.dir)
  })
  row('worktree_close refusals (EP)', 'a missing, undeclared, wrong-typed or empty argument and a bad name are invalid-arguments and end nothing; a folder that is no repository is conflict', async (t) => {
    const x = await setup(t, sdk)
    const { id, r } = await x.workspace()
    const { worktree } = await x.start(id, { worktree: 'task-1' })
    const good = { repository: r.dir, worktree: 'task-1', merge: true, message: 'Work' }
    const without = Object.keys(good).map((name) => Object.fromEntries(Object.entries(good).filter(([key]) => key !== name)))
    const wrong = [{ repository: 5 }, { worktree: null }, { merge: 'true' }, { message: ['Work'] }, { repository: '' }, { message: '' }, { worktree: '' }, { worktree: '../up' }, { sessionId: 's' }]
    for (const args of [...without, ...wrong.map((more) => ({ ...good, ...more }))]) await refusedCall(x.client, TOOL.worktreeClose, args, REFUSAL.invalidArguments)
    assert.ok(exists(worktree.path), 'a refused close ended the worktree')
    const plain = await x.w.call('folder', { name: fresh(FOLDER) })
    for (const folder of [plain, path.join(plain, 'missing')]) {
      const refused = await call(x.client, TOOL.worktreeClose, { ...good, repository: folder })
      assert.deepEqual([refused.ok, refused.code], [false, REFUSAL.conflict], folder)
      assert.ok(refused.message?.length > 0, 'no message')
    }
  })
}
