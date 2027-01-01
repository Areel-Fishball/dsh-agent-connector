/**
 * Real Git repositories for the worktree cases (../worktree, ../wire/worktree-cases.mjs): `checkout(dir)` is a handle on any
 * checkout, `repository(dir, files)` makes a repository with one commit there and answers its handle. The runner's HOME is
 * isolated, so the name and address for commits are the repository's own settings.
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const OWN = Object.freeze(['.git', '.agents'])
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')))
export const exists = (file) => fs.lstatSync(file, { throwIfNoEntry: false }) !== undefined

export function checkout(dir) {
  const at = (file) => path.join(dir, file)
  const git = (...args) => execFileSync('git', args, { cwd: dir, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  const files = (folder = '') => fs.readdirSync(at(folder), { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(folder, entry.name)
    if (folder === '' && OWN.includes(entry.name)) return []
    return entry.isDirectory() ? files(file) : [file]
  })
  const handle = {
    dir, at, git,
    read: (file) => fs.readFileSync(at(file), 'utf8'),
    has: (file) => exists(at(file)),
    write(file, text) { fs.mkdirSync(path.dirname(at(file)), { recursive: true }); fs.writeFileSync(at(file), text) },
    remove: (file) => fs.unlinkSync(at(file)),
    commit(message = 'fixture') { git('add', '--all'); git('commit', '--quiet', '--allow-empty', '-m', message); return git('rev-parse', 'HEAD').trim() },
    /** The text of `file` on `ref`, undefined when it is not there. */
    on(ref, file) { try { return git('show', `${ref}:${file}`) } catch { return undefined } },
    branches: () => git('for-each-ref', '--format=%(refname:short)', 'refs/heads').split('\n').filter(Boolean),
    status: () => git('--no-optional-locks', 'status', '--porcelain'),
    /** All that is the owner's here: what is checked out, every branch of his, the index, what is not committed, stashes and the files' own text. */
    owners: () => ({
      head: fs.readFileSync(at('.git/HEAD'), 'utf8'), refs: git('for-each-ref', '--format=%(refname) %(objectname)').split('\n').filter((line) => !line.startsWith('refs/heads/fishball/')),
      index: git('ls-files', '--stage'), status: handle.status(), merging: exists(at('.git/MERGE_HEAD')), files: Object.fromEntries(files().map((file) => [file, handle.read(file)])),
    }),
  }
  return Object.freeze(handle)
}

/** A repository in `dir` on the branch `main`, with `files` in its first commit (none: no commit). */
export function repository(dir, files = { 'a.txt': 'base\n' }) {
  const made = checkout(dir)
  made.git('init', '--quiet', '--initial-branch=main')
  made.git('config', 'user.name', 'Fixture')
  made.git('config', 'user.email', 'fixture@example.invalid')
  for (const [file, text] of Object.entries(files)) made.write(file, text)
  if (Object.keys(files).length > 0) made.commit('base')
  return made
}
