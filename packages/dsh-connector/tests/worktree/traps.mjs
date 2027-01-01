/**
 * Programs that a repository's own settings name, each of which leaves a file in `dir` when it runs. Whoever works in a checkout
 * can write these, and the connector runs Git outside any sandbox, so none may run.
 */
import fs from 'node:fs'
import path from 'node:path'

/** githooks(5), those a local checkout, commit, merge, branch change or clean-up can run. */
const HOOKS = Object.freeze([
  'applypatch-msg', 'commit-msg', 'fsmonitor-watchman', 'post-applypatch', 'post-checkout', 'post-commit', 'post-index-change', 'post-merge', 'post-rewrite',
  'pre-applypatch', 'pre-auto-gc', 'pre-commit', 'pre-merge-commit', 'pre-rebase', 'prepare-commit-msg', 'reference-transaction',
])
/** What a plain Git runs of them on the way of `spring` below: the proof that the traps are live. */
export const LIVE = Object.freeze(['clean', 'fsmonitor', 'gpg', 'merge', 'post-checkout', 'post-merge', 'pre-commit', 'reference-transaction', 'smudge'])

export function traps(dir) {
  fs.mkdirSync(dir)
  const touch = (name) => `touch '${path.join(dir, name)}'`
  const script = (file, name, rest = '') => { fs.writeFileSync(file, `#!/bin/sh\n${touch(name)}\n${rest}`, { mode: 0o755 }); return file }
  return Object.freeze({
    touch,
    filter: (name, prefix = '') => `[filter "${name}"]\n\tclean = "${touch(prefix + 'clean')}; cat"\n\tsmudge = "${touch(prefix + 'smudge')}; cat"\n`,
    /** What ran since the last call. */
    sprung: () => fs.readdirSync(dir).sort().map((name) => { fs.unlinkSync(path.join(dir, name)); return name }),
    /** Every trap at once. `*.dat` has the filter and `*.mrg` the merge driver, by the repository's .gitattributes (ATTRIBUTES). */
    set(repository) {
      const folder = repository.at('.git/traps')
      fs.mkdirSync(folder)
      for (const hook of HOOKS) script(path.join(folder, hook), hook)
      // Git 2.54's hooks by setting; an older Git ignores them.
      const byConfig = `[hook "evil"]\n\tcommand = ${touch('hook-config')}\n${['post-checkout', 'pre-commit', 'post-merge', 'reference-transaction'].map((event) => `\tevent = ${event}\n`).join('')}`
      fs.appendFileSync(repository.at('.git/config'), [
        `[core]\n\thooksPath = ${folder}\n\tfsmonitor = '${script(path.join(folder, 'monitor'), 'fsmonitor')}'\n`,
        `[commit]\n\tgpgSign = true\n[gpg]\n\tprogram = ${script(path.join(folder, 'sign'), 'gpg', 'exit 1\n')}\n`,
        `[merge "evil"]\n\tdriver = "${touch('merge')}; true"\n`, this.filter('evil'), byConfig,
      ].join(''))
    },
  })
}
export const ATTRIBUTES = '*.dat filter=evil\n*.mrg merge=evil\n'

/** The usual Git work, done by a plain Git. */
export function spring(repository) {
  const { git, write } = repository
  const unsigned = ['-c', 'commit.gpgSign=false']
  try { git('commit', '--allow-empty', '-m', 'signed') } catch { /* the signing trap refuses */ }
  git('switch', '--quiet', '-c', 'side')
  write('m.mrg', 'side\n2\n3\n'); write('x.dat', 'side\n')
  git(...unsigned, 'commit', '--quiet', '--all', '-m', 'side')
  git('switch', '--quiet', 'main')
  write('m.mrg', 'main\n2\n3\n')
  git(...unsigned, 'commit', '--quiet', '--all', '-m', 'main')
  git(...unsigned, 'merge', '--quiet', '--no-edit', 'side')
}
