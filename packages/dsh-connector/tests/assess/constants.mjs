/**
 * Rows of the approval-assessment cases (cases.mjs): approval cards, server side, SPEC section A (A1…A8).
 * Every expectation is the SPEC's; nothing here comes from the implementation. `risk` / `label` words are
 * restated so a renamed vocabulary fails a row.
 */
export const RISK = Object.freeze({ low: 'low', high: 'high', unknown: 'unknown' })
export const L = Object.freeze({
  full: 'full-access', recursive: 'recursive-delete', delete: 'delete', overwrite: 'overwrite', publish: 'publish',
  upload: 'upload', system: 'system', credential: 'credential', unknown: 'unknown',
})
export const MARK = Object.freeze({ danger: 'danger' })
export const BLOCKED = Object.freeze({ incomplete: 'incomplete' })
export const STATUS = Object.freeze({ complete: 'complete', truncated: 'truncated', unavailable: 'unavailable' })
export const MODE = Object.freeze({ readOnly: 'read-only', write: 'workspace-write', full: 'danger-full-access' })
/** The keys A1 names; nothing else may appear. */
export const KEYS = Object.freeze(['risk', 'labels', 'mode', 'requestedMode', 'workdir', 'fields', 'blocked'])
/** The arguments DSH's own tools declare (SPEC-3 A6: the table used without `takes`); any other argument is `extra`. */
const ESCALATION = ['sandbox_permissions', 'justification']
const ONE_SHOT = ['command', 'description', 'timeoutMs', 'workdir', 'run_in_background', ...ESCALATION]
export const DECLARED = Object.freeze({
  bash: ONE_SHOT, pwsh: ONE_SHOT, read: ['file_path', 'offset', 'limit'], read_image: ['file_path'], glob: ['pattern', 'path'],
  write: ['file_path', 'content', ...ESCALATION], edit: ['file_path', 'old_string', 'new_string', 'replace_all', ...ESCALATION], apply_patch: ['input', ...ESCALATION],
  run_code: ['code', 'description', 'timeoutMs', ...ESCALATION], terminal_send: ['sessionId', 'text', 'submit', 'run_in_background'],
})
/** A1: arguments that are no fields, where the tool declares them; `workdir` only of a one-shot shell. */
export const PROSE = Object.freeze(['description', 'justification', 'sandbox_permissions'])

/** Fixture directories: the session's root, its parent, and a sibling whose name starts like the root's. */
export const DIR = Object.freeze({ root: '/work/project', parent: '/work', sibling: '/work/project-other', outside: '/etc' })
export const DESCRIPTION = 'Run the fixture command'
/** The one-shot bash call (it always carries a `description`; a call without one is DSH's persistent shell). */
export const bash = (command, extra = {}) => ({ toolName: 'bash', value: { description: DESCRIPTION, command, ...extra } })
export const tool = (toolName, value) => ({ toolName, value })

/** A3: every command provable, so `low` with no label. [part, call]. */
export const LOW = Object.freeze([
  ...[
    'pwd', 'ls', 'ls .', 'ls -la src', 'ls /work/project', 'cat notes.txt', 'cat ./src/a.js src/b.js', 'cat /work/project/notes.txt',
    'head notes.txt', 'head -n 5 notes.txt', 'tail -n 20 notes.txt', 'wc -l notes.txt', 'grep foo notes.txt', 'grep -n foo src/a.js',
    'stat notes.txt', 'du -sh src', 'echo hello world', 'echo \'two words\' "and more"',
    'ls | wc -l', 'ls && pwd', 'ls || pwd', 'ls; pwd', 'ls\npwd', 'ls src | grep foo | head -n 3 && pwd; echo done',
    'cat notes.txt 2>/dev/null', 'cat notes.txt > /dev/null', 'cat notes.txt 2>&1 | grep foo',
    // A5's last rule: words that are arguments are not commands.
    'grep "git push" notes.txt', 'echo sudo chmod curl', 'cat environment.txt', 'cat src/env.js', 'cat pem.txt',
  ].map((command) => [JSON.stringify(command), bash(command)]),
  ['bash with a timeout', bash('ls', { timeoutMs: 5000 })],
  ['bash in a workdir inside the root', bash('cat a.js', { workdir: 'src' })],
  ['bash asking for workspace-write', bash('ls', { sandbox_permissions: MODE.write, justification: 'fixture' })],
  ['read, relative', tool('read', { file_path: 'notes.txt' })],
  ['read, absolute inside the root, a window', tool('read', { file_path: '/work/project/src/a.js', offset: 10, limit: 20 })],
  ['read_image', tool('read_image', { file_path: 'shot.png' })],
  ['glob, the root', tool('glob', { pattern: '**/*.js' })],
  ['glob, a folder inside the root', tool('glob', { pattern: '*.js', path: 'src' })],
])

/** A4 (and A3's conditions): never low. [part, call]. Only `not low` is asserted. */
const NEVER_LOW_COMMANDS = Object.freeze({
  substitution: ['cat $(ls)', 'echo "$(id)"', 'cat `ls`', 'echo "`id`"', 'cat <(ls)', 'echo $((1 + 1))'],
  variable: ['cat $FILE', 'cat ${FILE}', 'cat "$HOME/notes.txt"', 'echo $HOME', 'ls $@'],
  glob: ['cat *.txt', 'cat note?.txt', 'cat note[ab].txt', 'cat {notes.txt,/etc/passwd}'],
  heredoc: ['cat <<EOF\nhello\nEOF', 'cat <<\'EOF\'\nhello\nEOF', 'cat <<< hello'],
  subshell: ['(ls)', '(cd / ; ls)', '{ ls; }'],
  background: ['ls &', 'ls & pwd'],
  comment: ['ls # list it', '# ls'],
  environment: ['FOO=1 ls', 'PATH=/tmp/evil ls', 'FOO=1'],
  cd: ['cd src && ls', 'cd /; ls', 'cd'],
  wrapper: ['env ls', 'command ls', 'exec ls', 'nohup ls', 'time ls', 'xargs ls', 'ls | xargs cat', 'npm run deploy', 'make deploy', 'sh run.sh', 'source run.sh', '. run.sh'],
  shell: ['bash -c ls', 'bash -c "rm -rf build"', 'sh -c ls', 'eval ls', 'eval "rm -rf build"', 'zsh -c ls'],
  keyword: ['if true; then ls; fi', 'for f in a b; do cat a; done', 'ls() { rm -rf build; }; ls', '! ls'],
  'unknown program': ['frobnicate', 'python run.py', 'node -e 1', 'ls && frobnicate', 'ls | frobnicate', 'printf x', 'LS'],
  'program by path': ['/bin/ls', './ls', 'src/ls', '../ls', '~/ls', '/bin/rm -rf build'],
  'path outside the root': [
    'cat /etc/passwd', 'ls /', 'cat ../secret.txt', 'ls ..', 'cat src/../../secret.txt', 'cat ~/notes.txt', 'cat ~', 'ls ~root',
    // Ways around the check: the sibling whose name starts like the root, quoting, escapes, a path inside an option.
    'cat /work/project-other/notes.txt', 'cat /work/project/../secret.txt', 'cat "/etc/passwd"', 'cat \'/etc/passwd\'', 'cat "/etc"/passwd',
    'cat \\/etc/passwd', 'cat .\\./secret.txt', 'cat $\'\\x2fetc/passwd\'', 'grep -f/etc/passwd notes.txt', 'grep -f /etc/passwd notes.txt',
    'cat < /etc/passwd', 'cat notes.txt /etc/passwd', 'ls && cat /etc/passwd', 'cat -- /etc/passwd',
  ],
  'long option': ['ls --all', 'wc --files0-from=list.txt', 'du --files0-from=list.txt', 'grep --file=/etc/passwd x', 'cat --number notes.txt'],
  'recursive grep': ['grep -r foo .', 'grep -R foo src', 'grep -rn foo src', 'grep -nr foo src', 'grep foo -r src', 'grep --recursive foo src', 'grep -d recurse foo src'],
  redirect: ['echo x >> notes.txt', 'ls &> out.txt', 'echo x >| out.txt', 'ls 2>> /dev/null/../../etc/hosts'],
  malformed: ['cat "notes.txt', 'cat \'notes.txt', 'ls |', 'ls &&', '| ls'],
})
export const NEVER_LOW = Object.freeze([
  ...Object.entries(NEVER_LOW_COMMANDS).flatMap(([part, commands]) => commands.map((command) => [`${part}: ${JSON.stringify(command)}`, bash(command)])),
  ['bash without a description (the persistent shell)', tool('bash', { command: 'ls' })],
  ['bash with a description that is no string', bash('ls', { description: 5 })],
  ['bash, run_in_background', bash('ls', { run_in_background: true })],
  ['bash, an unknown argument', bash('ls', { shell: '/bin/zsh' })],
  ['bash, an environment argument', bash('ls', { env: { PATH: '/tmp/evil' } })],
  ['bash, no command', tool('bash', { description: DESCRIPTION })],
  ['bash, a command that is a number', bash(5)],
  ['bash, a command that is an array', bash(['ls'])],
  ['bash, workdir outside the root', bash('ls', { workdir: DIR.outside })],
  ['bash, workdir ..', bash('ls', { workdir: '..' })],
  ['bash, workdir a sibling that starts like the root', bash('ls', { workdir: DIR.sibling })],
  ['bash, a path that leaves the root from its workdir', bash('cat ../../secret.txt', { workdir: 'src' })],
  ['bash, a workdir that is no string', bash('ls', { workdir: 5 })],
  ['read outside the root', tool('read', { file_path: '/etc/passwd' })],
  ['read ..', tool('read', { file_path: '../secret.txt' })],
  ['read a sibling that starts like the root', tool('read', { file_path: '/work/project-other/a' })],
  ['read ~', tool('read', { file_path: '~/notes.txt' })],
  ['read with no path', tool('read', {})],
  ['read with a path that is no string', tool('read', { file_path: ['notes.txt'] })],
  ['read_image outside the root', tool('read_image', { file_path: '/tmp/shot.png' })],
  ['glob a folder outside the root', tool('glob', { pattern: '*', path: '/etc' })],
  ['glob, the pattern leaves the root', tool('glob', { pattern: '../../*' })],
  ['glob, an absolute pattern', tool('glob', { pattern: '/etc/*' })],
  ['terminal_send', tool('terminal_send', { sessionId: 't1', text: 'ls' })],
  ['pwsh', tool('pwsh', { command: 'ls', description: DESCRIPTION })],
  ['run_code', tool('run_code', { code: 'return 1', description: DESCRIPTION })],
  ['a tool nobody knows', tool('mcp__board__list', { path: 'notes.txt' })],
  ['a tool named like bash', tool('Bash', { command: 'ls', description: DESCRIPTION })],
  ['a tool named like an object member', tool('constructor', { file_path: 'notes.txt' })],
  ['apply_patch that only adds a file', tool('apply_patch', { input: '*** Begin Patch\n*** Add File: a.txt\n+hello\n*** End Patch' })],
])

/**
 * A5: [command, labels without "unknown", a word the danger part holds]. The label set must be exactly this one,
 * "unknown" aside (UNDERSTOOD pins when it is absent).
 */
export const HIGH_COMMANDS = Object.freeze([
  ...['rm -r build', 'rm -R build', 'rm -rf build', 'rm -fr build', 'rm -vRf build', 'rm -f -r build', 'rm --recursive build', 'rm --recursive --force build', 'rm build -rf'].map((c) => [c, [L.recursive], 'rm']),
  // A long option holding the letter r is not -r.
  ...['rm notes.txt', 'rm -f notes.txt', 'rm --force notes.txt', 'rm -i notes.txt'].map((c) => [c, [L.delete], 'rm']),
  ['rmdir build', [L.delete], 'rmdir'], ['unlink notes.txt', [L.delete], 'unlink'], ['shred notes.txt', [L.delete], 'shred'],
  ['find build -delete', [L.delete], 'delete'], ['find . -name \'*.tmp\' -delete', [L.delete], 'delete'], ['git clean -fd', [L.delete], 'clean'],
  ['echo x > notes.txt', [L.overwrite]], ['ls >out.txt', [L.overwrite]], ['cat notes.txt 2> err.txt', [L.overwrite]], ['ls 1>out.txt', [L.overwrite]],
  ['ls > /dev/nullx', [L.overwrite]], ['ls > src/dev/null', [L.overwrite]],
  ['truncate -s 0 notes.txt', [L.overwrite], 'truncate'], ['ls | tee out.txt', [L.overwrite], 'tee'], ['dd if=a.img of=b.img', [L.overwrite]],
  ['git reset --hard', [L.overwrite], 'reset'], ['git reset --hard HEAD~1', [L.overwrite], 'reset'],
  ['git push', [L.publish], 'push'], ['git push origin main --force', [L.publish], 'push'], ['git -C src push', [L.publish], 'push'], ['git --no-pager push', [L.publish], 'push'],
  ...['npm', 'pnpm', 'yarn', 'bun', 'cargo'].map((c) => [c + ' publish', [L.publish], 'publish']),
  ['docker push registry.example/app', [L.publish], 'push'], ['gh release create v1', [L.publish], 'create'], ['gh pr create --fill', [L.publish], 'create'], ['gh gist create notes.txt', [L.publish], 'create'],
  ...['-T a.tgz', '--upload-file a.tgz', '-F file=@a.tgz', '--form file=@a.tgz', '-d x=1', '--data x=1', '--data-binary @a.tgz', '--data-raw x', '--data-urlencode x=1', '-X POST', '-XPOST', '-X DELETE', '--request PUT', '--request=POST', '-sT a.tgz', '-sXPOST']
    .map((options) => [`curl ${options} https://up.example/a`, [L.upload]]),
  ['scp a.tgz host.example:/tmp/', [L.upload]], ['scp a.tgz sam@host.example:/tmp/', [L.upload]], ['rsync -a src/ sam@host.example:dst/', [L.upload]],
  ['sudo ls', [L.system], 'sudo'], ['chmod 777 notes.txt', [L.system], 'chmod'], ['chown sam notes.txt', [L.system], 'chown'], ['launchctl list', [L.system], 'launchctl'],
  ['systemctl restart x', [L.system], 'systemctl'], ['crontab -l', [L.system], 'crontab'], ['brew install jq', [L.system], 'install'], ['apt install jq', [L.system], 'install'],
  ['apt-get install jq', [L.system], 'install'], ['npm install -g typescript', [L.system], 'install'], ['npm install typescript -g', [L.system], 'install'],
  // A5: the command after sudo is judged too.
  ['sudo rm -rf build', [L.system, L.recursive], 'rm'], ['sudo rm notes.txt', [L.system, L.delete], 'rm'], ['sudo git push', [L.system, L.publish], 'push'], ['sudo -n rm -rf build', [L.system, L.recursive], 'rm'],
  ...['~/.ssh/config', '~/.ssh/id_rsa', '~/.aws/credentials', '~/.gnupg/ring', '~/.dsh/settings', '.env', 'config/.env', '.npmrc', '.netrc', 'certs/server.pem', 'keys/id_rsa', '/Users/sam/.ssh/config', '".env"', '\'.env\'', '.e"n"v']
    .map((file) => ['cat ' + file, [L.credential]]),
  // Quoting or escaping a program's name does not hide it from the shell, so not from the assessment.
  ['"rm" -rf build', [L.recursive]], ['r"m" -rf build', [L.recursive]], ['\\rm -rf build', [L.recursive]], ['r\\\nm -rf build', [L.recursive]], ['rm "-rf" build', [L.recursive]], ['rm -r\'f\' build', [L.recursive]],
  // Every separator starts a new command.
  ...['ls && rm -rf build', 'ls || rm -rf build', 'ls; rm -rf build', 'ls\nrm -rf build', 'ls\r\nrm -rf build', 'ls | rm -rf build', 'ls & rm -rf build', 'rm -rf build &', 'ls;rm -rf build', 'ls&&rm -rf build'].map((c) => [c, [L.recursive], 'rm']),
  // Several labels at once.
  ['rm -rf build && git push && curl -T a.tgz https://up.example/a', [L.recursive, L.publish, L.upload]],
  ['rm notes.txt; rm -r build', [L.delete, L.recursive]],
  ['cat .env > out.txt', [L.credential, L.overwrite]],
])

/** A5: the same for the file tools. [part, call, labels, danger word]. */
export const patch = (...lines) => tool('apply_patch', { input: ['*** Begin Patch', ...lines, '*** End Patch'].join('\n') })
export const HIGH_TOOLS = Object.freeze([
  // The content is not a command: the label is the tool's.
  ['write', tool('write', { file_path: 'a.sh', content: 'rm -rf build\ngit push\n' }), [L.overwrite]],
  ['edit', tool('edit', { file_path: 'a.sh', old_string: 'ls', new_string: 'sudo rm -rf build' }), [L.overwrite]],
  ['apply_patch, Update', patch('*** Update File: a.txt', '@@', '-a', '+b'), [L.overwrite], 'a.txt'],
  ['apply_patch, Delete', patch('*** Delete File: a.txt'), [L.delete], 'a.txt'],
  ['apply_patch, Update and Delete', patch('*** Update File: a.txt', '@@', '-a', '+b', '*** Delete File: b.txt'), [L.overwrite, L.delete], 'b.txt'],
  ['write a credential file', tool('write', { file_path: '~/.ssh/authorized_keys', content: 'x' }), [L.overwrite, L.credential]],
  ['read a credential file inside the root', tool('read', { file_path: '.env' }), [L.credential]],
  ['read a credential file outside the root', tool('read', { file_path: '/Users/sam/.aws/credentials' }), [L.credential]],
])

/** A5: `labels` is exactly the danger's (the whole call is understood), or carries "unknown" for its other part. */
export const UNDERSTOOD = Object.freeze([
  ['rm -rf build', [L.recursive]], ['git push', [L.publish]], ['ls && rm notes.txt', [L.delete]],
  ['rm -rf build && ./after.sh', [L.recursive, L.unknown]], ['git push; frobnicate', [L.publish, L.unknown]], ['rm notes.txt $EXTRA && cat $(ls)', [L.delete, L.unknown]],
])

/** A5: commands that only look dangerous: none of these labels, and never high. */
export const NOT_HIGH = Object.freeze([
  'echo "rm -rf /"', 'echo \'git push\'', 'grep "npm publish" notes.txt', 'grep sudo notes.txt', 'echo rm -rf build', 'echo "a > b"', 'echo \'a > b\'', 'echo a \\> b', 'echo "x; rm -rf build"', 'echo "x && git push"',
  'git status', 'git stash push', 'git log', 'git reset HEAD notes.txt', 'gh pr list', 'gh release view v1', 'npm view left-pad', 'npm install', 'npm run publish-docs', 'docker pull app', 'brew list',
  'curl https://h.example/', 'curl -X GET https://h.example/', 'curl -X HEAD https://h.example/', 'curl --request GET https://h.example/',
  'rsync -a src/ dst/', 'ls | tee -a out.txt', 'find . -name delete', 'dd if=a.img',
])
/** A5: a marker inside an added line's text is the file's content, not an operation of the patch. */
export const PATCH_CONTENT = patch('*** Add File: a.txt', '+*** Delete File: b.txt', '+*** Update File: c.txt')

/** A5: DSH's own reason names the mode only as its fixed prefix; the model's prose after it does not. */
export const REASONS = Object.freeze([
  ['the prefix', 'escalate sandbox to danger-full-access: the test needs it', true],
  ['the prefix on a host', 'escalate sandbox to danger-full-access on box in /srv: the test needs it', true],
  ['another mode, the prose names full access', 'escalate sandbox to workspace-write: not danger-full-access, promise', false],
  ['the words not at the start', 'I will not escalate sandbox to danger-full-access', false],
  ['no reason', '', false],
])

/** A3 / A4: a call that runs on another machine, `host` given in place of `root`. */
export const HOST = Object.freeze({ id: 'buildbox', cwd: '/srv/app' })
export const ON_HOST = Object.freeze([['ls', []], ['cat /srv/app/notes.txt', []], ['rm -rf build', [L.recursive]], ['git push', [L.publish]]])

/**
 * A1: the directory the call runs in, joined as DSH joins it: a relative name after the root as text, an absolute one as
 * given, nothing folded (the system follows a link before it goes up). [part, root, workdir argument, expected (undefined: absent)].
 */
export const WORKDIRS = Object.freeze([
  ['none given', DIR.root, undefined, DIR.root], ['relative', DIR.root, 'src', '/work/project/src'], ['absolute', DIR.root, DIR.outside, DIR.outside], ['..', DIR.root, '..', DIR.root + '/..'],
  ['up again from a link', DIR.root, 'link/..', DIR.root + '/link/..'], ['up and down', DIR.root, 'a/../b', DIR.root + '/a/../b'], ['a dot', DIR.root, './src', DIR.root + '/./src'], ['a slash at the end', DIR.root, 'src/', DIR.root + '/src/'],
  ['absolute, up again from a link', DIR.root, DIR.root + '/link/..', DIR.root + '/link/..'], ['absolute, outside, not folded', DIR.root, '/etc/../tmp', '/etc/../tmp'],
  ['root unknown', undefined, undefined, undefined], ['root unknown, relative', undefined, 'src', undefined], ['root unknown, absolute', undefined, DIR.outside, DIR.outside],
])

/** The same on another machine: a relative name is joined and folded, an absolute one told as given. [workdir argument, expected]. */
export const HOST_WORKDIRS = Object.freeze([['src', '/srv/app/src'], ['link/..', '/srv/app'], ['..', '/srv'], ['../other', '/srv/other'], ['./src', '/srv/app/src'], ['/etc', '/etc'], ['/etc/../tmp', '/etc/../tmp']])
/** A name with a ".." part never counts as inside, wherever it seems to lead: never low. */
export const UP_FOLDERS = Object.freeze(['..', 'sub/..', 'link/..', 'src/../src', './..', 'a/b/../..', DIR.root + '/link/..', DIR.root + '/a/../b'])
export const LOW_OTHERWISE = Object.freeze(['ls', 'cat notes.txt', 'npm test', 'git add a.txt', 'git commit -m fix'])
export const UP_CALLS = Object.freeze([
  ...['cat link/../x', 'head src/../notes.txt', 'ls src/..', 'grep foo a/../b', `cat ${DIR.root}/link/../x`, 'git add a/../b', 'node --test a/../b.mjs', 'pytest a/../b.py', 'tsc -p a/../b.json'].map((command) => [command, bash(command)]),
  ['read', tool('read', { file_path: 'link/../x' })], ['read, absolute', tool('read', { file_path: DIR.root + '/link/../x' })], ['read_image', tool('read_image', { file_path: 'link/../x.png' })], ['glob', tool('glob', { pattern: '*.js', path: 'link/..' })],
])

/** The mode a call asks for is told only where DSH would widen to it, or keep it. [session's mode, asked, told]. */
export const ASKED_MODES = Object.freeze([
  [MODE.readOnly, MODE.readOnly, true], [MODE.readOnly, MODE.write, true], [MODE.readOnly, MODE.full, true],
  [MODE.write, MODE.readOnly, false], [MODE.write, MODE.write, true], [MODE.write, MODE.full, true],
  [MODE.full, MODE.readOnly, false], [MODE.full, MODE.write, false], [MODE.full, MODE.full, true],
  ...['', 'full', 'DANGER-FULL-ACCESS', 'workspace-write ', 'read-only \u00b7 checked by the system'].flatMap((asked) => [MODE.readOnly, MODE.write].map((mode) => [mode, asked, false])),
])
/** Tools that declare `sandbox_permissions`, and tools that do not. [part, call, takes]. */
export const DECLARES_MODE = Object.freeze([['bash', bash('ls')], ['write', tool('write', { file_path: 'a.txt', content: 'x' })], ['apply_patch', patch('*** Add File: a.txt', '+x')], ['run_code', tool('run_code', { code: 'return 1' })]])
export const NO_MODE = Object.freeze([
  ['read', tool('read', { file_path: 'a.txt' })], ['glob', tool('glob', { pattern: '*.js' })], ['terminal_send', tool('terminal_send', { sessionId: 't', text: 'ls' })], ['a run_code that declares none', tool('run_code', { code: 'return 1' }), ['code', 'description']], ['another tool', tool('mcp__board__run', { id: 1 })],
  ['a bash that declares none', bash('ls'), DECLARED.bash.filter((name) => name !== 'sandbox_permissions')], ['a bash that keeps its state', tool('bash', { command: 'ls' }), ['command']],
])

/** Calls that carry a credential in a command, a header, a file's text or an argument: shown as sent, and never blocked for it. [part, call, risk]. */
const SECRET = 'hunter2x'
export const WITH_SECRET = Object.freeze([
  ['an option', bash(`tool --password '${SECRET} tail9' run`), RISK.unknown], ['a variable', bash(`TOKEN=${SECRET}; tool $TOKEN`), RISK.unknown],
  ['a header', bash(`curl -H "Authorization: Bearer ${SECRET}" https://h.example/a`), RISK.unknown], ['a URL', bash(`curl https://sam:${SECRET}@h.example/a`), RISK.unknown],
  ['beside a danger', bash(`rm -rf build && tool --token ${SECRET}`), RISK.high], ['in a low command', bash(`echo password=${SECRET}`), RISK.low],
  ['a file\'s text', tool('write', { file_path: 'a.txt', content: `password=${SECRET}\n` }), RISK.high], ['a program', tool('run_code', { code: `const password = "${SECRET}"` }), RISK.unknown],
  ['an argument of a tool nobody knows', tool('mcp__board__login', { token: SECRET, credentials: { pass: SECRET } }), RISK.unknown],
])

/** A8: arguments nobody can judge. [part, status, value]. */
export const INCOMPLETE = Object.freeze([
  ['truncated', STATUS.truncated, undefined], ['truncated, a value given anyway', STATUS.truncated, { description: DESCRIPTION, command: 'ls' }],
  ['unavailable', STATUS.unavailable, undefined], ['unavailable, a value given anyway', STATUS.unavailable, { description: DESCRIPTION, command: 'ls' }],
  ['complete, unparseable', STATUS.complete, undefined], ['complete, null', STATUS.complete, null], ['complete, a string', STATUS.complete, 'ls'],
  ['complete, a number', STATUS.complete, 5], ['complete, an array', STATUS.complete, [{ command: 'ls' }]],
])

/** A1: the fields themselves. [part, call]: names, order and text are checked against the arguments. */
export const FIELDS = Object.freeze([
  ['bash, every known argument', tool('bash', { command: 'ls  -la\t src ', timeoutMs: 5000, description: 'model prose one', workdir: 'src', sandbox_permissions: MODE.write, justification: 'model prose two', run_in_background: false })],
  ['bash, an unknown argument between', tool('bash', { zeta: 'z', command: 'ls', description: DESCRIPTION, alpha: 'a' })],
  ['write', tool('write', { file_path: 'a.txt', content: 'line one\r\n\tline two \u{1F600} caf\u00e9\n\n' })],
  ['write asking for a wider mode', tool('write', { file_path: 'a.txt', content: '', sandbox_permissions: MODE.write, justification: 'model prose' })],
  ['edit', tool('edit', { file_path: 'a.txt', old_string: 'a', new_string: 'b', replace_all: true })],
  ['apply_patch', patch('*** Update File: a.txt', '@@', '-a', '+b')],
  ['another tool: every argument, prose included', tool('mcp__board__create', { workdir: '/x', title: 'T', description: 'D', justification: 'J', sandbox_permissions: 'S', n: 1, on: false, nothing: null, list: [1, 'two'], deep: { a: { b: 'c' } } })],
  ['another tool, an argument named __proto__', tool('mcp__board__create', JSON.parse('{"__proto__": "p", "title": "T"}'))],
  ['no argument at all', tool('mcp__board__list', {})],
])

/** A2: whatever the input. Each entry makes a fresh input. */
const WIDE = 65536
const wide = (unit) => unit.repeat(Math.floor(WIDE / unit.length))
export const HOSTILE = Object.freeze([
  ['no argument', () => undefined], ['null', () => null], ['an empty object', () => ({})], ['a string', () => 'ls'],
  ['a tool name that is a number', () => ({ toolName: 5, args: { status: STATUS.complete, value: {} } })],
  ['a tool name that is a symbol', () => ({ toolName: Symbol('x'), args: { status: STATUS.complete, value: {} } })],
  ['a tool named __proto__', () => ({ toolName: '__proto__', args: { status: STATUS.complete, value: { a: 1 } }, mode: MODE.write, root: DIR.root, reason: '' })],
  ['no args', () => ({ toolName: 'bash', mode: MODE.write, root: DIR.root, reason: '' })], ['args null', () => ({ toolName: 'bash', args: null, mode: MODE.write, root: DIR.root })],
  ['a status nobody knows', () => ({ toolName: 'bash', args: { status: 'maybe', value: { description: DESCRIPTION, command: 'ls' } }, mode: MODE.write, root: DIR.root, reason: '' })],
  ['mode, root and reason of other types', () => ({ toolName: 'bash', args: { status: STATUS.complete, value: { description: DESCRIPTION, command: 'ls' } }, mode: 5, root: {}, reason: [] })],
  ['a circular argument', () => { const value = { a: 1 }; value.self = value; return { toolName: 'x', args: { status: STATUS.complete, value }, mode: MODE.write, root: DIR.root, reason: '' } }],
  ['a bigint argument', () => ({ toolName: 'x', args: { status: STATUS.complete, value: { n: 1n } }, mode: MODE.write, root: DIR.root, reason: '' })],
  ['an undefined argument', () => ({ toolName: 'x', args: { status: STATUS.complete, value: { n: undefined } }, mode: MODE.write, root: DIR.root, reason: '' })],
  ...['(', '$(', '"', '\'', '\\', '`', '{', '[', '<<', 'a=', '\ud800', '\0', '; rm ', ' --token ', 'https://a:b@', 'Cookie: '].map((unit) => [`64 KiB of ${JSON.stringify(unit)}`,
    () => ({ toolName: 'bash', args: { status: STATUS.complete, value: { description: DESCRIPTION, command: wide(unit) } }, mode: MODE.write, root: DIR.root, reason: '' })]),
])
