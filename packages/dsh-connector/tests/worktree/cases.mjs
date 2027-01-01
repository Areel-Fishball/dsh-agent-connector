/**
 * WORKTREE rows: `openWorktree(folder, name)` and `closeWorktree({repository, name, merge, message})`, written from the owner's
 * requirement of 2026-12-31 (one worktree per task, shared by its sessions; no work is ever lost; the owner's checkout is never
 * disturbed; nothing that the repository names is run), not from the module. WORKTREE-<n> is requirement n.
 *
 * Level: unit over real Git repositories in throwaway folders. Oracles: a plain Git and the files themselves.
 * Techniques: State Transition (none → open → closed, and again), Decision Table (branch checked out × moved on; merge × work),
 * Equivalence Partitioning (folders with nothing to branch from; kinds of open changes; programs of the settings), Boundary Value
 * Analysis (names of 1, 80 and 81), Error Guessing (links, ignored files, settings that hold only in the worktree).
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { caseName } from 'dsh-connector-test-helpers/cases'
import { TempDirsHelper } from 'dsh-test-support/temp-dirs'
import { closeWorktree, openWorktree, WorktreeError } from '../../src/domain/worktree.js'
import { checkout, repository } from '../support/git-repository.mjs'
import { ATTRIBUTES, LIVE, spring, traps } from './traps.mjs'

const MESSAGE = 'Add the left part: done\n\nIts second paragraph.'
const POOL = path.join('.agents', 'worktrees')
const WORK = 'the work\n'

/** A throwaway folder. */
function temp(t) {
  const dirs = new TempDirsHelper()
  t.after(() => dirs.removeAll())
  return dirs.make('fbtest-worktree-')
}
/** A repository of its own per case, in a folder whose name needs care. */
function repo(t, files) {
  const dir = path.join(temp(t), 'my répo')
  fs.mkdirSync(dir)
  return repository(dir, files)
}
/** Opens `name` and answers Git's handle on the worktree too. */
async function opened(r, name = 't1', folder = r.dir) {
  const open = await openWorktree(folder, name)
  return { open, w: checkout(open.path) }
}
const close = (r, more = {}) => closeWorktree({ repository: r.dir, name: 't1', merge: true, message: MESSAGE, ...more })
const isGone = (r, name = 't1') => {
  assert.equal(r.has(path.join(POOL, name)), false, 'the folder is still there')
  assert.equal(r.branches().includes('fishball/' + name), false, 'the branch is still there')
  assert.equal(r.git('worktree', 'list', '--porcelain').includes(path.join(POOL, name)), false, 'Git still lists the worktree')
}

export function registerWorktreeCases(version) {
  const row = (n, part, title, fn) => test(caseName(version, `WORKTREE-${String(n).padStart(2, '0')}`, part, title), fn)

  // ------------------------------------------------------------------ open
  row(1, 'first, again, another (ST)', 'the first open makes .agents/worktrees/<name> on fishball/<name> at HEAD; again gives the same one; another name another; the checkout stays clean', async (t) => {
    const r = repo(t)
    const head = r.git('rev-parse', 'HEAD')
    const { open, w } = await opened(r)
    const at = r.at(path.join(POOL, 't1'))
    assert.deepEqual(open, { repository: r.dir, path: at, folder: at, branch: 'fishball/t1', from: 'main', created: true, uncommitted: 0 })
    assert.equal(w.git('symbolic-ref', 'HEAD').trim(), 'refs/heads/fishball/t1')
    assert.equal(w.git('rev-parse', 'HEAD'), head)
    assert.equal(w.read('a.txt'), 'base\n')
    w.write('a.txt', WORK)
    assert.deepEqual(await openWorktree(r.dir, 't1'), { ...open, created: false })
    assert.deepEqual(await openWorktree(open.path, 't1'), { ...open, created: false, uncommitted: 1 }, 'from inside the worktree')
    assert.equal(w.read('a.txt'), WORK)
    const other = await openWorktree(r.dir, 't2')
    assert.deepEqual([other.path, other.branch, other.created], [r.at(path.join(POOL, 't2')), 'fishball/t2', true])
    assert.equal(r.status(), '')
  })
  row(1, 'at the same moment', 'six opens of a new name at once give one worktree, made once', async (t) => {
    const r = repo(t)
    const all = await Promise.all(Array.from({ length: 6 }, () => openWorktree(r.dir, 't1')))
    assert.deepEqual([...new Set(all.map((open) => open.path))], [r.at(path.join(POOL, 't1'))])
    assert.equal(all.filter((open) => open.created).length, 1)
  })
  row(1, 'at the same moment, two copies', 'two copies of the module (the connector\'s and fishball-core\'s, or two DSH processes) that open a new name at once give one worktree', async (t) => {
    const r = repo(t)
    const other = await import('../../src/domain/worktree.js?copy=2')
    const all = await Promise.allSettled([openWorktree, other.openWorktree].map((open) => open(r.dir, 't1')))
    assert.deepEqual(all.map(({ value, reason }) => value?.path ?? reason.message), Array(2).fill(r.at(path.join(POOL, 't1'))))
  })
  row(1, 'from a linked checkout', 'the owner\'s own linked checkout: the worktree is in the main checkout\'s pool, from the linked one\'s branch and commit', async (t) => {
    const r = repo(t)
    const linked = checkout(r.dir + '-linked')
    r.git('worktree', 'add', '--quiet', '-b', 'feature', linked.dir)
    linked.write('feature.txt', 'feature\n'); linked.commit()
    const { open, w } = await opened(r, 't1', linked.dir)
    assert.deepEqual([open.repository, open.path, open.from], [r.dir, r.at(path.join(POOL, 't1')), 'feature'])
    w.write('new.txt', WORK)
    assert.equal((await close(r)).into, 'feature')
    assert.equal(linked.read('new.txt'), WORK)
    assert.equal(r.on('main', 'new.txt'), undefined)
  })
  row(1, 'names (BVA)', 'a name of 1 or 80 characters opens; 81, none, a path, a dot or an option is refused, by open and close, and makes nothing', async (t) => {
    const r = repo(t)
    for (const name of ['x'.repeat(81), '', '..', 'a/b', '.git', '-b', 'a b', 'a\n', 'é']) {
      await assert.rejects(openWorktree(r.dir, name), WorktreeError, JSON.stringify(name))
      await assert.rejects(close(r, { name }), WorktreeError, JSON.stringify(name))
    }
    assert.equal(r.has('.agents'), false)
    for (const name of ['x', 'X'.repeat(80)]) assert.equal((await openWorktree(r.dir, name)).created, true)
  })
  row(2, 'subfolder', 'a start in a subfolder gives the same subfolder inside the worktree', async (t) => {
    const r = repo(t, { 'packages/one/b.txt': 'base\n' })
    const { open } = await opened(r, 't1', r.at('packages/one'))
    assert.equal(open.path, r.at(path.join(POOL, 't1')))
    assert.equal(open.folder, path.join(open.path, 'packages', 'one'))
    assert.equal(checkout(open.folder).read('b.txt'), 'base\n')
  })
  row(3, 'nothing to branch from (EP)', 'no repository, no commit, an ignored folder, an untracked folder → undefined, and nothing is made', async (t) => {
    const plain = temp(t)
    assert.equal(await openWorktree(plain, 't1'), undefined)
    assert.deepEqual(fs.readdirSync(plain), [])
    const empty = repo(t, {})
    assert.equal(await openWorktree(empty.dir, 't1'), undefined)
    const r = repo(t, { 'a.txt': 'base\n', '.gitignore': 'build/\n' })
    for (const folder of ['build', 'untracked']) { r.write(folder + '/f.txt', 'x'); assert.equal(await openWorktree(r.at(folder), 't1'), undefined, folder) }
    for (const x of [empty, r]) assert.equal(x.has('.agents'), false)
  })
  row(4, 'open changes', 'a staged, an unstaged and an untracked change of the checkout are counted, untouched, and not in the worktree', async (t) => {
    const r = repo(t, { 'a.txt': 'base\n', 'b.txt': 'base\n' })
    r.write('a.txt', 'staged\n'); r.git('add', 'a.txt')
    r.write('b.txt', 'unstaged\n'); r.write('c.txt', 'untracked\n')
    const before = r.owners()
    const { open, w } = await opened(r)
    assert.equal(open.uncommitted, 3)
    assert.deepEqual([w.read('a.txt'), w.read('b.txt'), w.has('c.txt'), w.status()], ['base\n', 'base\n', false, ''])
    assert.deepEqual(r.owners(), before)
  })

  // ------------------------------------------------------------------ close with merge
  for (const isOpen of [true, false]) for (const moved of [false, true]) {
    row(5, `merged, ${isOpen ? 'checked out' : 'not checked out'}, ${moved ? 'moved on' : 'as it was'} (DT)`, 'committed and uncommitted work (a change, a new file, a deletion) lands in the branch it came from; the leftover commit has the message; folder and branch are gone', async (t) => {
      const r = repo(t, { 'a.txt': 'base\n', 'gone.txt': 'base\n' })
      const { w } = await opened(r)
      w.write('a.txt', WORK); w.commit('a step')
      w.write('new/left.txt', WORK); w.remove('gone.txt')
      if (moved) { r.write('theirs.txt', 'theirs\n'); r.commit('theirs') }
      if (!isOpen) r.git('switch', '--quiet', '-c', 'elsewhere')
      const files = r.owners().files
      assert.deepEqual(await close(r), { state: 'merged', into: 'main' })
      assert.deepEqual(['a.txt', 'new/left.txt', 'gone.txt', 'theirs.txt'].map((file) => r.on('main', file)), [WORK, WORK, undefined, moved ? 'theirs\n' : undefined])
      assert.equal(r.git('log', '--no-merges', '--format=%B', 'main', '--', 'new/left.txt').trim(), MESSAGE)
      if (isOpen) assert.deepEqual([r.read('a.txt'), r.read('new/left.txt'), r.has('gone.txt'), r.has('theirs.txt')], [WORK, WORK, false, moved])
      else assert.deepEqual(r.owners().files, files)
      assert.equal(r.status(), '')
      isGone(r)
    })
  }
  for (const isOpen of [true, false]) {
    row(6, `conflict, ${isOpen ? 'checked out' : 'not checked out'}`, 'kept / conflict: branch, index and files of the owner are exactly as before; fishball/<name> has all the work, and opening the name again gives it back to be resolved and merged', async (t) => {
      const r = repo(t)
      const { w } = await opened(r)
      w.write('a.txt', WORK); w.commit('a step'); w.write('left.txt', WORK)
      r.write('a.txt', 'theirs\n'); r.commit('theirs')
      if (!isOpen) r.git('switch', '--quiet', '-c', 'elsewhere')
      const before = r.owners()
      const closed = await close(r)
      assert.deepEqual([closed.state, closed.reason, closed.branch, closed.into], ['kept', 'conflict', 'fishball/t1', 'main'])
      assert.deepEqual(r.owners(), before)
      assert.deepEqual([r.on('fishball/t1', 'a.txt'), r.on('fishball/t1', 'left.txt')], [WORK, WORK])
      const again = await opened(r)
      assert.deepEqual([again.open.from, again.w.read('a.txt'), again.w.read('left.txt')], ['main', WORK, WORK])
      again.w.git('merge', '--quiet', '--no-edit', '-X', 'ours', 'main')
      assert.deepEqual(await close(r), { state: 'merged', into: 'main' })
      assert.equal(r.on('main', 'a.txt'), WORK)
    })
  }
  for (const [kind, change] of [
    ['unstaged', (r) => r.write('a.txt', 'mine\n')],
    ['staged', (r) => { r.write('a.txt', 'mine\n'); r.git('add', 'a.txt') }],
    ['untracked', (r) => r.write('new.txt', 'mine\n')],
    // `merge --autostash` would take his change away and put it back with conflict marks in the file.
    ['unstaged, with branch.main.mergeOptions --autostash', (r) => { r.git('config', 'branch.main.mergeOptions', '--autostash'); r.write('a.txt', 'mine\n') }],
  ]) {
    row(7, `same file, ${kind}`, 'kept / checkout: the owner\'s open change is intact and the work is on the branch', async (t) => {
      const r = repo(t)
      const { w } = await opened(r)
      w.write('a.txt', WORK); w.write('new.txt', WORK)
      change(r)
      const before = r.owners()
      const closed = await close(r)
      assert.deepEqual(r.owners(), before)
      assert.deepEqual([closed.state, closed.reason, closed.branch], ['kept', 'checkout', 'fishball/t1'])
      assert.deepEqual([r.on('fishball/t1', 'a.txt'), r.on('fishball/t1', 'new.txt')], [WORK, WORK])
    })
  }
  row(7, 'same file, ignored', 'a file that the owner\'s checkout ignores and the work adds: his is not overwritten (it is in no commit, so it would be lost)', async (t) => {
    const r = repo(t, { 'a.txt': 'base\n', '.gitignore': 'local.cfg\n' })
    r.write('local.cfg', 'mine\n')
    const { w } = await opened(r)
    w.write('.gitignore', ''); w.write('local.cfg', WORK)
    await close(r)
    assert.equal(r.read('local.cfg'), 'mine\n')
  })
  row(7, 'other files', 'open changes in other files (staged, unstaged, untracked): merged, and they stay', async (t) => {
    const r = repo(t, { 'a.txt': 'base\n', 'b.txt': 'base\n', 'c.txt': 'base\n' })
    const { w } = await opened(r)
    w.write('a.txt', WORK)
    r.write('b.txt', 'staged\n'); r.git('add', 'b.txt'); r.write('c.txt', 'unstaged\n'); r.write('d.txt', 'untracked\n')
    const before = r.status()
    assert.deepEqual(await close(r), { state: 'merged', into: 'main' })
    assert.equal(r.status(), before)
    assert.deepEqual(['a.txt', 'b.txt', 'c.txt', 'd.txt'].map(r.read), [WORK, 'staged\n', 'unstaged\n', 'untracked\n'])
  })

  // ------------------------------------------------------------------ close without merge, without work, again
  row(8, 'merge false', 'the branch stays with all work committed and the folder goes; nothing is merged; closing again harms nothing', async (t) => {
    const r = repo(t)
    const { w } = await opened(r)
    w.write('a.txt', WORK); w.commit('a step'); w.write('left.txt', WORK)
    const before = r.owners()
    for (const time of ['first', 'second']) {
      const closed = await close(r, { merge: false })
      assert.deepEqual([closed.state, closed.reason, closed.branch], ['kept', undefined, 'fishball/t1'], time)
      assert.deepEqual([r.on('fishball/t1', 'a.txt'), r.on('fishball/t1', 'left.txt'), r.has(path.join(POOL, 't1'))], [WORK, WORK, false], time)
    }
    assert.equal(r.git('log', '-1', '--format=%B', 'fishball/t1').trim(), MESSAGE)
    assert.deepEqual(r.owners(), before)
  })
  for (const merge of [true, false]) {
    row(8, `no work, merge ${merge}`, 'nothing: folder and branch are gone, the owner\'s branch is where it was', async (t) => {
      const r = repo(t)
      await opened(r)
      r.write('b.txt', 'theirs\n'); r.commit('theirs')
      const before = r.owners()
      assert.equal((await close(r, { merge })).state, 'nothing')
      isGone(r)
      assert.deepEqual(r.owners(), before)
    })
  }
  row(8, 'unknown, twice, at once (ST)', 'an unknown name is gone; after a merge the second close is gone, also when both come at once; the merged work stays; the name can be opened anew', async (t) => {
    const r = repo(t)
    assert.deepEqual(await close(r), { state: 'gone' })
    const { w } = await opened(r)
    w.write('a.txt', WORK)
    assert.deepEqual((await Promise.all([close(r), close(r)])).map(({ state }) => state).toSorted(), ['gone', 'merged'])
    assert.deepEqual(await close(r), { state: 'gone' })
    assert.equal(r.read('a.txt'), WORK)
    assert.equal((await openWorktree(r.dir, 't1')).created, true)
  })

  // ------------------------------------------------------------------ the repository's own programs
  const TRAPPED = { 'a.txt': 'base\n', '.gitattributes': ATTRIBUTES, 'x.dat': 'base\n', 'm.mrg': '1\n2\n3\n' }
  row(9, 'harness', 'the traps are live: a plain Git runs them', (t) => {
    const r = repo(t, TRAPPED)
    const trap = traps(r.dir + '-traps')
    trap.set(r)
    spring(r)
    const sprung = trap.sprung()
    assert.deepEqual(LIVE.filter((name) => !sprung.includes(name)), [])
  })
  row(9, 'hooks, file monitor, signing, filters, merge drivers', 'none runs in open or in close (merged into a branch that moved on, one with a merge driver, one with a filter), and no work is lost', async (t) => {
    const r = repo(t, TRAPPED)
    const trap = traps(r.dir + '-traps')
    trap.set(r)
    const [plain, driver, filter] = [await opened(r, 'plain'), await opened(r, 'driver'), await opened(r, 'filter')]
    assert.deepEqual(trap.sprung(), [], 'open')
    plain.w.write('new.txt', WORK); driver.w.write('m.mrg', 'work\n2\n3\n'); filter.w.write('x.dat', WORK)
    r.write('m.mrg', '1\n2\ntheirs\n')
    r.git('-c', 'commit.gpgSign=false', 'commit', '--quiet', '--all', '-m', 'theirs')
    trap.sprung()
    const states = []
    for (const name of ['driver', 'filter', 'plain']) states.push((await close(r, { name })).state)
    assert.deepEqual(trap.sprung(), [], 'close')
    assert.equal(states[2], 'merged')
    assert.equal(r.read('new.txt'), WORK)
    const kept = (name, file) => [r.on('main', file), r.on('fishball/' + name, file), r.has(path.join(POOL, name, file)) ? r.read(path.join(POOL, name, file)) : undefined]
    assert.ok(kept('driver', 'm.mrg').some((text) => text?.startsWith('work\n')), 'the work on the file with a merge driver is lost')
    assert.ok(kept('filter', 'x.dat').includes(WORK), 'the work on the file with a filter is lost')
  })
  row(9, 'filter, committed work', 'work on a file with a filter that is committed already is not lost, and the filter does not run', async (t) => {
    const r = repo(t, TRAPPED)
    const trap = traps(r.dir + '-traps')
    fs.appendFileSync(r.at('.git/config'), trap.filter('evil'))
    const { w } = await opened(r)
    w.write('x.dat', WORK); w.commit('a step')
    trap.sprung()
    await close(r)
    assert.deepEqual(trap.sprung(), [])
    assert.ok([r.on('main', 'x.dat'), r.on('fishball/t1', 'x.dat')].includes(WORK))
  })
  // Filters that the named checkout's own settings do not show, or not under a usual name.
  for (const [kind, attributes, set, later = () => {}] of [
    ['included on branch fishball/**', '*.dat filter=evil\n', ({ r, trap }) => { r.write('.git/evil', trap.filter('evil')); fs.appendFileSync(r.at('.git/config'), '[includeIf "onbranch:fishball/**"]\n\tpath = evil\n') }],
    ['included in linked worktrees', '*.dat filter=evil\n', ({ r, trap }) => { r.write('.git/evil', trap.filter('evil')); fs.appendFileSync(r.at('.git/config'), '[includeIf "gitdir:**/.git/worktrees/**"]\n\tpath = evil\n') }],
    ['with an empty name', '*.dat filter=\n', ({ r, trap }) => fs.appendFileSync(r.at('.git/config'), trap.filter(''))],
    ['in the worktree\'s own settings', '*.dat filter=evil\n', ({ r }) => r.git('config', 'extensions.worktreeConfig', 'true'), ({ r, trap }) => r.write('.git/worktrees/t1/config.worktree', trap.filter('evil'))],
  ]) {
    row(9, `filter ${kind}`, 'it runs neither in open nor in close', async (t) => {
      const r = repo(t, { '.gitattributes': attributes, 'x.dat': 'base\n' })
      const trap = traps(r.dir + '-traps')
      set({ r, trap })
      const { w } = await opened(r)
      const ran = { open: trap.sprung() }
      later({ r, trap })
      w.remove('x.dat'); w.git('checkout', '--', 'x.dat')
      assert.ok(trap.sprung().includes('smudge'), 'harness: the filter is not live in the worktree')
      w.write('x.dat', 'base\n'); w.write('new.txt', WORK)
      // A time later than the index's: Git reads the file again, through the filter, whenever it compares it.
      fs.utimesSync(w.at('x.dat'), new Date(), new Date(Date.now() + 3_600_000))
      const { state } = await close(r)
      assert.deepEqual({ ...ran, close: trap.sprung(), state, work: r.on('main', 'new.txt') }, { open: [], close: [], state: 'merged', work: WORK })
    })
  }
  row(9, 'gc.recentObjectsHook', 'the clean-up that Git starts after a commit or merge does not run the repository\'s hook for it', async (t) => {
    const r = repo(t)
    const trap = traps(r.dir + '-traps')
    for (const step of ['1', '2', '3']) { r.write('b.txt', step); r.commit(step); r.git('repack', '--quiet') }
    // An old object in no commit, which that hook is asked about.
    r.write('junk', 'junk')
    const id = r.git('hash-object', '-w', 'junk').trim()
    r.remove('junk')
    fs.utimesSync(r.at(`.git/objects/${id.slice(0, 2)}/${id.slice(2)}`), 1, 1)
    fs.appendFileSync(r.at('.git/config'), `[gc]\n\tautoPackLimit = 1\n\tautoDetach = false\n\trecentObjectsHook = ${trap.touch('gc')}\n`)
    const { w } = await opened(r)
    w.write('new.txt', WORK)
    assert.equal((await close(r)).state, 'merged')
    assert.deepEqual(trap.sprung(), [])
  })

  // ------------------------------------------------------------------ work that cannot go back
  row(10, 'detached HEAD', 'the worktree is from no branch (from null): its work is kept on its branch, reason no-branch; without work it is nothing', async (t) => {
    const r = repo(t)
    r.git('checkout', '--quiet', '--detach')
    const { open, w } = await opened(r)
    assert.equal(open.from, null)
    w.write('a.txt', WORK)
    const before = r.owners()
    const closed = await close(r)
    assert.deepEqual([closed.state, closed.reason, closed.branch, closed.into], ['kept', 'no-branch', 'fishball/t1', undefined])
    assert.equal(r.on('fishball/t1', 'a.txt'), WORK)
    assert.deepEqual(r.owners(), before)
    await opened(r, 't2')
    assert.equal((await close(r, { name: 't2' })).state, 'nothing')
    isGone(r, 't2')
  })
  for (const [kind, place, prepare] of [
    ['with a commit', 'nested', (n) => n.commit('nested')],
    ['without a commit', 'packages/nested', () => {}],
    ['already added to the branch', 'nested', (n, w) => { n.commit('nested'); w.commit('with the link') }],
  ]) {
    row(11, `repository inside, ${kind}`, 'kept, and everything is still there', async (t) => {
      const r = repo(t, { 'packages/a.txt': 'base\n', '.gitignore': 'vendor/\n' })
      const { w } = await opened(r)
      fs.mkdirSync(w.at(place), { recursive: true })
      const nested = repository(w.at(place), {})
      nested.write('first.txt', WORK)
      prepare(nested, w)
      nested.write('second.txt', WORK); w.write('new.txt', WORK)
      const { state } = await close(r)
      assert.ok(nested.has('.git') && nested.has('first.txt') && nested.has('second.txt'), `the repository was deleted (state ${state})`)
      assert.equal(state, 'kept')
    })
  }
  for (const [kind, leave] of [
    ['another branch', (w) => w.git('switch', '--quiet', '-c', 'mine')],
    ['another branch, its own deleted', (w) => { w.git('switch', '--quiet', '-c', 'mine'); w.git('branch', '--quiet', '-D', 'fishball/t1') }],
    ['no branch', (w) => w.git('checkout', '--quiet', '--detach')],
  ]) {
    row(11, `switched to ${kind}`, 'kept / switched: the folder is still there with its commits and its open changes', async (t) => {
      const r = repo(t)
      const { w } = await opened(r)
      leave(w)
      w.write('a.txt', WORK)
      const head = w.commit('a step')
      w.write('left.txt', WORK)
      const closed = await close(r)
      assert.deepEqual([closed.state, closed.reason, closed.path], ['kept', 'switched', w.dir])
      assert.deepEqual([w.git('rev-parse', 'HEAD').trim(), w.read('a.txt'), w.read('left.txt')], [head, WORK, WORK])
    })
  }
  for (const [kind, merge, work, expected] of [
    ['accepted, with other work', true, true, 'merged'], ['accepted, nothing else', true, false, 'nothing'],
    ['dropped, with other work', false, true, 'kept'], ['dropped, nothing else', false, false, 'nothing'],
  ]) {
    row(11, `files that Git ignores, ${kind}`, `${expected}: the folder stays with them and the answer names them; what an install brings back is not named`, async (t) => {
      const r = repo(t, { 'a.txt': 'base\n', '.gitignore': 'dist/\n*.log\nnode_modules\nvendor/\n' })
      const { w } = await opened(r)
      for (const file of ['dist/app.dmg', 'deep/run.log', 'node_modules/x/index.js']) w.write(file, WORK)
      fs.mkdirSync(w.at('vendor/nested'), { recursive: true })
      const nested = repository(w.at('vendor/nested'), {}); nested.write('first.txt', WORK); nested.commit('nested')
      if (work) w.write('new.txt', WORK)
      const closed = await close(r, { merge })
      assert.deepEqual([closed.state, closed.path, closed.left], [expected, w.dir, { names: closed.left?.names, more: 0 }])
      assert.deepEqual([...closed.left.names].sort(), ['deep/run.log', 'dist/', 'vendor/'])
      assert.deepEqual([w.read('dist/app.dmg'), w.read('deep/run.log'), nested.read('first.txt')], [WORK, WORK, WORK])
      assert.equal(r.has('new.txt'), work && merge)
      assert.equal(w.status(), '')
    })
  }
  row(11, 'files that Git ignores, how many (BVA)', 'only what an install brings back: the folder goes; ten are named, an eleventh is counted', async (t) => {
    const r = repo(t, { 'a.txt': 'base\n', '.gitignore': '*.log\nnode_modules/\n.venv/\n' })
    for (const [name, count, expected] of [['t0', 0, undefined], ['t10', 10, [10, 0]], ['t11', 11, [10, 1]]]) {
      const { w } = await opened(r, name)
      w.write('packages/p/node_modules/x/index.js', WORK); w.write('.venv/bin/python', WORK)
      for (let index = 0; index < count; index += 1) w.write(`n${index}.log`, WORK)
      const { left } = await close(r, { name })
      assert.deepEqual(left && [left.names.length, left.more], expected, name)
      if (expected === undefined) isGone(r, name)
      else assert.equal(w.has('n0.log'), true, name)
    }
  })
  row(8, 'ended without a merge, merged later (DT)', 'the branch goes in as if it had been merged at once, also when the other branch moved on; a conflict leaves the branch and no folder; then it is gone', async (t) => {
    for (const [moved, expected] of [[undefined, 'merged'], ['b.txt', 'merged'], ['a.txt', 'kept']]) {
      const r = repo(t)
      const { w } = await opened(r)
      w.write('a.txt', WORK)
      assert.equal((await close(r, { merge: false })).state, 'kept')
      assert.equal(r.has(path.join(POOL, 't1')), false)
      if (moved !== undefined) { r.write(moved, 'theirs\n'); r.commit('theirs') }
      const before = r.owners()
      const closed = await close(r)
      assert.deepEqual([closed.state, closed.reason, closed.path], [expected, expected === 'kept' ? 'conflict' : undefined, undefined], moved)
      if (expected === 'merged') { assert.equal(r.read('a.txt'), WORK); isGone(r); assert.equal((await close(r)).state, 'gone') }
      else { assert.deepEqual(r.owners(), before); assert.equal(r.on('fishball/t1', 'a.txt'), WORK); assert.equal(r.has(path.join(POOL, 't1')), false) }
    }
  })
  row(11, 'a submodule (DT)', 'not filled: merged and the folder goes; filled: merged and the folder stays; moved to a commit of its own: kept / embedded', async (t) => {
    const source = repo(t)
    const r = repo(t)
    r.git('-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', source.dir, 'sub')
    r.commit('with a submodule')
    for (const [name, prepare, expected, folder] of [
      ['t1', () => {}, ['merged', undefined], false],
      ['t2', (w) => w.git('-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'update', '--init'), ['merged', undefined], true],
      ['t3', (w) => { w.git('-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'update', '--init'); const sub = checkout(w.at('sub')); sub.write('a.txt', WORK); sub.git('-c', 'user.name=x', '-c', 'user.email=x@example.invalid', 'commit', '--quiet', '--all', '-m', 'inside') }, ['kept', 'embedded'], true],
    ]) {
      const { w } = await opened(r, name)
      prepare(w)
      w.write(name + '.txt', WORK)
      const { state, reason } = await close(r, { name })
      assert.deepEqual([state, reason], expected, name)
      assert.equal(w.has('.git'), folder, name)
      assert.equal(r.has(name + '.txt'), state === 'merged', name)
    }
  })
  row(11, 'an open that was broken off', 'a worktree whose files were never written is filled, by the next open and by a close, and nothing is taken for deleted', async (t) => {
    const r = repo(t)
    for (const [name, next] of [['t1', () => openWorktree(r.dir, 't1')], ['t2', () => close(r, { name: 't2' })]]) {
      r.git('worktree', 'add', '--quiet', '--no-checkout', '-b', 'fishball/' + name, path.join(POOL, name))
      await next()
      assert.equal(r.on('fishball/' + name, 'a.txt') ?? r.on('main', 'a.txt'), 'base\n')
    }
    assert.equal(r.at(POOL) && checkout(r.at(path.join(POOL, 't1'))).read('a.txt'), 'base\n')
    assert.equal(r.has(path.join(POOL, 't2')), false)
  })
  row(12, 'core.worktree', 'a worktree whose own settings put its files elsewhere is not touched there: close throws WorktreeError', async (t) => {
    const r = repo(t)
    const { w } = await opened(r)
    const elsewhere = temp(t)
    w.write('a.txt', WORK); w.commit('work')
    r.write('b.txt', 'more\n'); r.commit('moved on')
    r.git('config', 'extensions.worktreeConfig', 'true')
    w.git('config', '--worktree', 'core.worktree', elsewhere)
    await assert.rejects(close(r), WorktreeError)
    assert.deepEqual(fs.readdirSync(elsewhere), [])
    assert.equal(r.on('fishball/t1', 'a.txt'), WORK)
  })
  row(11, 'unresolved merge, no name for commits', 'what cannot be committed stays in the folder (kept, unresolved / uncommitted)', async (t) => {
    const r = repo(t)
    const merging = await opened(r, 'merging')
    merging.w.write('a.txt', WORK); merging.w.commit('a step')
    const nameless = await opened(r, 'nameless')
    nameless.w.write('a.txt', WORK)
    r.write('a.txt', 'theirs\n'); r.commit('theirs')
    assert.throws(() => merging.w.git('merge', '--quiet', 'main'))
    r.git('config', '--unset', 'user.name'); r.git('config', '--unset', 'user.email'); r.git('config', 'user.useConfigOnly', 'true')
    for (const [name, reason, { w }] of [['merging', 'unresolved', merging], ['nameless', 'uncommitted', nameless]]) {
      const text = w.read('a.txt')
      const closed = await close(r, { name })
      assert.deepEqual([closed.state, closed.reason, closed.path], ['kept', reason, w.dir])
      assert.equal(w.read('a.txt'), text)
    }
  })

  // ------------------------------------------------------------------ links
  for (const link of ['.agents', POOL, path.join(POOL, 't1')]) {
    row(12, `${link} is a link`, 'open throws WorktreeError and writes nothing where it points', async (t) => {
      const r = repo(t)
      const elsewhere = temp(t)
      fs.mkdirSync(path.dirname(r.at(link)), { recursive: true })
      fs.symlinkSync(elsewhere, r.at(link))
      const outcome = await openWorktree(r.dir, 't1').then(() => 'opened', (error) => error)
      assert.deepEqual(fs.readdirSync(elsewhere), [])
      assert.ok(outcome instanceof WorktreeError, String(outcome))
    })
  }
}
