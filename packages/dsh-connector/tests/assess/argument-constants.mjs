/** Rows of argument-cases.mjs: approval cards, third round (SPEC-3 A6…A9). Every expectation is the contract's. */
import { bash, DECLARED, DESCRIPTION, DIR, HOST, patch, tool } from './constants.mjs'

// ------------------------------------------------------------------------------------------------ A6, A7: what the tool declares

const SCRATCH = '/tmp/scratch'
const FILE_CALLS = Object.freeze({
  read: { file_path: 'a.txt' }, read_image: { file_path: 'a.png' }, glob: { pattern: '*.js' }, write: { file_path: 'a.txt', content: 'x' }, edit: { file_path: 'a.txt', old_string: 'x', new_string: 'y' },
  apply_patch: patch('*** Delete File: a.txt').value, run_code: { code: 'return 1' },
})
/** [part, call, takes (undefined: not given), where the call runs, more input]. The undeclared arguments follow from the oracle. */
export const PLACES = Object.freeze([
  ...Object.entries(FILE_CALLS).flatMap(([name, value]) => [undefined, DECLARED[name]].map((takes) => [`${name}, a workdir added${takes ? ', takes given' : ''}`, tool(name, { ...value, workdir: SCRATCH }), takes, DIR.root])),
  ['write on another machine, a workdir added', tool('write', { ...FILE_CALLS.write, workdir: SCRATCH }), undefined, `${HOST.id}:${HOST.cwd}`, { host: HOST, root: undefined }],
  ...[{}, { workdir: 'src' }].map((more) => [`bash with a host it declares${more.workdir ? ', a workdir' : ''}`, bash('ls', { host: 'buildbox', ...more }), [...DECLARED.bash, 'host'], undefined]),
  ['bash with a host it does not declare', bash('ls', { host: 'buildbox' }), DECLARED.bash, DIR.root],
  ['the one-shot bash', bash('ls', { workdir: 'src' }), DECLARED.bash, DIR.root + '/src'], ['the one-shot pwsh', tool('pwsh', { command: 'ls', description: DESCRIPTION, workdir: 'src' }), undefined, DIR.root + '/src'],
  ['a bash that keeps its state', tool('bash', { command: 'ls' }), ['command'], undefined], ['a bash that keeps its state, everything added', bash('ls', { workdir: 'src' }), ['command'], undefined],
  ['a bash that declares a workdir, no description', bash('ls', { workdir: 'src' }), ['command', 'workdir'], undefined], ['a bash that declares a description, no workdir', bash('ls', { workdir: 'src' }), ['command', 'description'], undefined],
  ['terminal_send', tool('terminal_send', { sessionId: 't', text: 'ls', workdir: SCRATCH }), undefined, undefined], ['another tool', tool('mcp__board__run', { workdir: SCRATCH }), undefined, undefined], ['another tool that declares it', tool('mcp__board__run', { workdir: SCRATCH }), ['workdir'], undefined],
])
/** An added argument that poses as the card's own words, or as an argument of the tool. */
export const ADDED = Object.freeze(['note', '系统核实', 'System check', 'Directory', 'command', 'path', 'workdir', 'constructor', ' file_path'])
/** Calls that are low until an argument is added. */
export const LOW_CALLS = Object.freeze([bash('ls'), tool('read', { file_path: 'notes.txt' }), tool('read_image', { file_path: 'shot.png' }), tool('glob', { pattern: '*.js' })])
/** Not a list of names: judged as if it was not given, or as never low; it never throws. */
export const BAD_TAKES = Object.freeze([null, 5, 'command', {}, [null, 5], []])

// ------------------------------------------------------------------------------------------------ A8: time

export const TIME = Object.freeze({ budgetMs: 1000, bytes: 128 * 1024 })
export const HEAVY = Object.freeze([
  'a ', 'ab cd ', 'token ', 'password=', 'token=x ', '--token ', '--token x ', '"', '\'', '"a" ', '\\"', 'https://', 'https://u:p@h ', 'https://u:p@', '@', ':', 'Cookie: ', '"token": ', '{"token":[', 'curl -u u:p h; ', 'login -p x ', 'set token x ', 'pass:x ',
  'TOKEN=x; echo $TOKEN; ', '$', '${', 'eyJ', 'sk-', 'A1b2', '&token=x', 'a.', '-', '\n', 'x\ntoken: y\n',
])
