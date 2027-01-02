/**
 * EXTERNAL-AGENTS without a DSH: what an agent's call is told as (call.js), its questions and the answers back (forms.js), the version table and the
 * states of the plugin (plugin.js), and what an agent as DSH's default model makes of a start (index.js). Requirements: mcp-schema README, EXTERNAL-AGENTS amendment. Techniques: Equivalence Partitioning, Decision Table.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { RELEASE_MATRIX } from 'dsh-connector-test-helpers/constants'
import { importBound, versions } from 'dsh-connector-test-helpers/sdk'
import { AGENTS_PROBLEM, AGENTS_STATE } from '../../mcp-schema/index.js'
import { PLUGIN, REQUESTS } from '../../src/external-agents/constants.js'

const SOURCE = path.join(import.meta.dirname, '..', '..', 'src', 'external-agents')
/** The modules load parts of DSH, none of which differs here by its version. */
const [sdk] = versions()
const [{ describeCall }, { declineOf, questionsOf }, { createPlugin }, { openExternalAgents }] = await Promise.all(['call.js', 'forms.js', 'plugin.js', 'index.js'].map((file) => importBound(sdk, path.join(SOURCE, file))))

const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fbtest-ext-')))
const outside = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fbtest-ext-out-')))
fs.symlinkSync(outside, path.join(folder, 'link'))
fs.symlinkSync(path.join(folder, '.git', 'hooks'), path.join(folder, 'hooks'))
fs.mkdirSync(path.join(folder, '.git', 'hooks'), { recursive: true })
test.after(() => { for (const dir of [folder, outside]) fs.rmSync(dir, { recursive: true, force: true }) })

const run = (rawInput) => ({ toolName: 'Bash', toolCall: { kind: 'execute', rawInput } })
const readOf = (rawInput) => ({ toolName: 'Read', toolCall: { kind: 'read', rawInput } })
const within = (name) => path.join(folder, name)
/** An edit as Claude Code's adapter asks for it: the arguments, the file as a location, the change. */
const editOf = (file, more = {}) => ({ toolName: 'Edit', toolCall: {
  kind: 'edit', status: 'pending', title: 'Edit', rawInput: { file_path: file, old_string: '/etc/a', new_string: '../b', replace_all: false, ...more },
  locations: [{ path: file }], content: [{ type: 'diff', path: file, oldText: '/etc/a', newText: '../b' }],
} })
/** As Codex's adapter does: a title and the files, no arguments. */
const filesOf = (...files) => ({ toolName: 'tool', toolCall: { kind: 'edit', status: 'pending', title: 'Edit files', ...(files.length === 0 ? {} : { locations: files.map((file) => ({ path: file })) }) } })
const CALLS = [
  ['tests, told as Claude Code does', run({ command: 'npm test', description: 'Runs the tests' }), 'bash', true],
  ['tests, told as Codex does', run({ command: ['bash', '-lc', 'npm test'], cwd: folder, call_id: 'c', parsed_cmd: [] }), 'bash', true],
  ['tests in another folder', run({ command: 'npm test', cwd: outside }), 'bash', false],
  ['tests with an argument nobody knows', run({ command: 'npm test', env: { A: 'b' } }), 'bash', false],
  ['a delete', run({ command: 'rm -rf build' }), 'bash', false],
  ['a file read through a link out of the folder', run({ command: 'cat link/secret' }), 'bash', false],
  ['the network', run({ command: 'curl https://example.com' }), 'bash', false],
  ['a command as plain words', run({ command: ['npm', 'test'] }), 'Bash', false],
  ['reading a file of the folder', readOf({ file_path: path.join(folder, 'a.txt') }), 'read', true],
  ['reading a file outside', readOf({ file_path: '/etc/passwd' }), 'read', false],
  ['reading a credential of the folder', readOf({ file_path: path.join(folder, '.env') }), 'read', false],
  ['an edit, told as Claude Code does', editOf(within('a.txt')), 'Edit', true],
  ['a new file, told as Claude Code does', { toolName: 'Write', toolCall: { kind: 'edit', rawInput: { file_path: within('new/b.txt'), content: '/etc/x' }, locations: [{ path: within('new/b.txt') }], content: [] } }, 'Write', true],
  ['edits, told as Codex does', filesOf(within('a.txt'), within('src/b.txt')), 'tool', true],
  ['an edit told by its change alone', { toolName: 'tool', toolCall: { kind: 'edit', content: [{ type: 'diff', path: within('a.txt'), newText: 'x' }] } }, 'tool', true],
  ['an edit outside', editOf(path.join(outside, 'a.txt')), 'Edit', false],
  ['an edit through a link out of the folder', editOf(within('link/a.txt')), 'Edit', false],
  ['one file of several outside', filesOf(within('a.txt'), path.join(outside, 'b.txt')), 'tool', false],
  ['a location outside beside a file of the folder', { ...editOf(within('a.txt')), toolCall: { ...editOf(within('a.txt')).toolCall, locations: [{ path: '/etc/hosts' }] } }, 'Edit', false],
  ['a path under a name nobody knows', editOf(within('a.txt'), { destination: '/etc/hosts' }), 'Edit', false],
  ['an edit of a credential of the folder', editOf(within('.env')), 'Edit', false],
  ['an edit of git\'s configuration', editOf(within('.git/config')), 'Edit', false],
  ['an edit of a git hook through a link', editOf(within('hooks/pre-commit')), 'Edit', false],
  ['an edit of .gitignore', editOf(within('.gitignore')), 'Edit', true],
  ['an edit that names no file', filesOf(), 'tool', false],
  ['an edit that names its file by half', filesOf('a.txt'), 'tool', false],
  ['another tool', { toolName: 'Delete', toolCall: { kind: 'delete', rawInput: { file_path: within('a.txt') } } }, 'Delete', false],
]
for (const [name, view, toolName, isLow] of CALLS) {
  test(`EXT-CALL-DT ${name}: ${toolName}, ${isLow ? 'low' : 'not low'}`, () => {
    const told = describeCall(view, folder)
    assert.equal(told.toolName, toolName)
    assert.equal(told.assessment.risk === 'low', isLow, JSON.stringify(told.assessment))
    assert.equal(told.args.status, 'complete')
    assert.equal(told.assessment.mode, 'danger-full-access')
  })
}
test('EXT-CALL-EP no arguments at all: what it touches and the change are told', () => {
  const change = [{ type: 'diff', path: 'a.txt', oldText: 'a', newText: 'b' }]
  const { toolName, args, assessment } = describeCall({ toolName: '', toolCall: { title: 'Edit a.txt', locations: [{ path: 'a.txt' }], content: change } }, folder)
  assert.equal(toolName, REQUESTS.fallbackTool)
  assert.deepEqual(args.value, { title: 'Edit a.txt', files: ['a.txt'], change })
  assert.notEqual(assessment.risk, 'low')
  assert.notEqual(describeCall({ toolName: 'Edit', toolCall: { kind: 'edit', rawInput: { file_path: within('a.txt') } } }, undefined).assessment.risk, 'low', 'no folder known')
})
test('EXT-CALL-BVA a call one byte too long is told as cut', () => {
  const long = (size) => describeCall({ toolName: 'Write', toolCall: { rawInput: { content: 'x'.repeat(size) } } }, folder).args
  const rest = JSON.stringify({ content: '' }).length
  assert.equal(long(REQUESTS.argumentsBytes - rest).status, 'complete')
  assert.equal(long(REQUESTS.argumentsBytes - rest + 1).status, 'truncated')
})

test('EXT-FORM-EP a permission is no question', () => assert.equal(questionsOf({ requestId: 'r', options: [] }), undefined))
test('EXT-FORM-EP a choice: the option with that name; a text of one\'s own has no place, so the request is declined', () => {
  const view = { requestId: 'r', askKind: 'question', toolCall: { title: 'Which?' }, options: [{ optionId: '1', name: 'A' }, { optionId: '2', name: 'B' }] }
  const { questions, reply } = questionsOf(view)
  assert.deepEqual(questions, [{ id: 'answer', question: 'Which?', options: [{ label: 'A' }, { label: 'B' }] }])
  assert.deepEqual(reply([{ id: 'answer', selected: ['B'] }]), { method: 'permission/respond', payload: { requestId: 'r', optionId: '2' } })
  assert.equal(reply([{ id: 'answer', selected: [], custom: 'C' }]), undefined)
  assert.deepEqual(declineOf(view), { method: 'permission/respond', payload: { requestId: 'r' } })
})
test('EXT-FORM-EP several questions: labels by position, several labels as a list, an own text marked', () => {
  const view = { requestId: 'r', askKind: 'question', options: [], questions: [
    { question: 'One?', header: 'H', options: [{ label: 'A', description: 'a' }] }, { question: 'Many?', multiSelect: true, options: [{ label: 'B' }, { label: 'C' }] }, { question: 'Else?', options: [{ label: 'D' }] },
  ] }
  const { questions, reply } = questionsOf(view)
  assert.deepEqual(questions[0], { id: 'q_0', question: 'One?', header: 'H', options: [{ label: 'A', description: 'a' }] })
  assert.deepEqual(reply([{ id: 'q_0', selected: ['A'] }, { id: 'q_1', selected: ['B', 'C'] }, { id: 'q_2', selected: [], custom: 'mine' }]).payload, {
    requestId: 'r', answers: { q_0: 'A', q_1: ['B', 'C'], q_2: { custom: 'mine' } },
  })
})
test('EXT-FORM-DT a form: each kind of field as its own value, one left empty is left out, a text in place of a choice is refused', () => {
  const field = (name, kind, more = {}) => ({ name, kind, title: name, required: false, ...more })
  const options = [{ value: 'x', label: 'X' }, { value: 'y', label: 'Y' }]
  const view = { requestId: 'r', message: 'Why', fields: [field('s', 'string'), field('n', 'number'), field('b', 'boolean'), field('one', 'single-select', { options }), field('all', 'multi-select', { options }), field('empty', 'string')] }
  const { questions, reply } = questionsOf(view)
  assert.equal(questions[0].detail, 'Why')
  const answers = [{ id: 's', selected: [], custom: 'text' }, { id: 'n', selected: [], custom: '1.5' }, { id: 'b', selected: ['No'] }, { id: 'one', selected: ['Y'] }, { id: 'all', selected: ['X', 'Y'] }, { id: 'empty', selected: [] }]
  assert.deepEqual(reply(answers), { method: 'elicitation/respond', payload: { requestId: 'r', action: 'accept', content: { s: 'text', n: 1.5, b: false, one: 'y', all: ['x', 'y'] } } })
  assert.equal(reply(answers.map((answer) => (answer.id === 'one' ? { id: 'one', selected: [], custom: 'z' } : answer))), undefined)
  assert.equal(declineOf(view).payload.action, 'decline')
})
test('EXT-FORM-EP a form without fields: a yes accepts, a no declines', () => {
  const { reply } = questionsOf({ requestId: 'r', message: 'Go on?', fields: [] })
  assert.deepEqual(['Yes', 'No'].map((label) => reply([{ id: 'answer', selected: [label] }]).payload.action), ['accept', 'decline'])
})

/** A DSH whose plugin manager holds `bundle`; `loaded`: what the plugin offers in it. */
function dsh({ bundle, loaded, dshVersion = Object.keys(PLUGIN.tested)[0], outcome = { application: 'applied' } }) {
  const asked = []
  const services = {
    pluginManager: {
      listBundles: async () => (bundle === undefined ? [] : [{ name: PLUGIN.package, installed: true, enabled: true, ...bundle }]),
      async installBundle(...args) { asked.push(['install', ...args]); return outcome },
      async updateBundle(...args) { asked.push(['update', ...args]); return { result: outcome } },
    },
    ...(loaded === undefined ? {} : { [PLUGIN.service]: { listAgents: () => [] }, agentPresets: { list: async () => [{ id: PLUGIN.preset }] } }),
  }
  const channel = { call: async () => loaded }
  return { asked, plugin: createPlugin({ get: (name) => services[name] }, { channel, dshVersion, logger: { warn() {} } }) }
}
const fits = { permissions: [], elicitations: [] }
const wanted = Object.values(PLUGIN.tested)[0]
const STATES = [
  ['not there', {}, { state: AGENTS_STATE.notInstalled, offered: wanted }],
  ['not there, a DSH nobody tested it with', { dshVersion: '0.3.0-rc.2' }, { state: AGENTS_STATE.notInstalled }],
  ['switched off', { bundle: { version: wanted, enabled: false } }, { state: AGENTS_STATE.off, version: wanted }],
  ['not loaded yet', { bundle: { version: wanted } }, { state: AGENTS_STATE.off, version: wanted }],
  ['the tested one', { bundle: { version: wanted }, loaded: fits }, { state: AGENTS_STATE.ready, version: wanted }],
  ['a newer one', { bundle: { version: '99.0.0' }, loaded: fits }, { state: AGENTS_STATE.untested, version: '99.0.0' }],
  ['an older one', { bundle: { version: '0.1.0' }, loaded: fits }, { state: AGENTS_STATE.untested, version: '0.1.0', offered: wanted }],
  ['one that offers something else', { bundle: { version: '99.0.0' }, loaded: {} }, { state: AGENTS_STATE.unsupported, version: '99.0.0' }],
]
for (const [name, given, expected] of STATES) {
  test(`EXT-PLUGIN-DT ${name}: ${expected.state}${expected.offered === undefined ? '' : ', offered'}`, async () => {
    assert.deepEqual(await dsh(given).plugin.list(), { agents: [], ...expected })
  })
}
const INSTALLS = [
  ['not there: the exact tested version', {}, [['install', `${PLUGIN.package}@${wanted}`, { saveExact: true, expected: { name: PLUGIN.package, version: wanted } }]]],
  ['older: brought to the tested version', { bundle: { version: '0.1.0' }, loaded: fits }, [['update', PLUGIN.package, wanted]]],
  ['newer: left alone', { bundle: { version: '99.0.0' }, loaded: fits }, []],
  ['a DSH nobody tested it with: nothing', { dshVersion: '9.9.9' }, []],
]
for (const [name, given, asked] of INSTALLS) {
  test(`EXT-INSTALL-DT ${name}`, async () => {
    const world = dsh(given)
    // Two presses are one installation.
    const [first] = await Promise.all([world.plugin.install(), world.plugin.install()])
    assert.equal(first.state === AGENTS_STATE.installing, asked.length > 0)
    await new Promise(setImmediate)
    assert.deepEqual(world.asked, asked)
  })
}
for (const [outcome, problem] of [
  [{ application: 'applied' }, undefined], [{ application: 'restart-required' }, AGENTS_PROBLEM.restart], [{ application: 'failed', error: { code: 'operation-error' } }, AGENTS_PROBLEM.failed],
  [{ application: 'failed', packageResult: { kind: 'pnpm-missing' } }, AGENTS_PROBLEM.noPnpm], [{ application: 'failed', packageResult: { kind: 'network' } }, AGENTS_PROBLEM.network],
]) {
  test(`EXT-INSTALL-EP ${JSON.stringify(outcome)} → ${problem}`, async () => {
    const { plugin } = dsh({ outcome })
    await plugin.install()
    await new Promise(setImmediate)
    assert.equal((await plugin.list()).problem, problem)
  })
}

/** `services.agentDefaultModel` as DSH has it (dsh-agent-default-model): `currentSelection()`. */
const DEFAULTS = Object.freeze({
  none: {}, 'no selection': { agentDefaultModel: { currentSelection: () => undefined } },
  ...Object.fromEntries(Object.entries({
    agent: { provider: 'acp', model: 'codex' },
    'agent@model': { provider: 'acp', model: 'codex@gpt' },
    'agent@model with two @': { provider: 'acp', model: 'codex@gpt@high' },
    'agent@model and effort': { provider: 'acp', model: 'codex@gpt', reasoningEffort: 'high' },
    'another provider': { provider: 'deepseek', model: 'codex@gpt', reasoningEffort: 'high' },
  }).map(([name, selection]) => [name, { agentDefaultModel: { currentSelection: () => ({ ...selection }) } }])),
})
const ASKED = Object.freeze({ folder: '/fbtest', title: 'x', message: 'x', attachments: [] })
/** The default, what the caller adds to ASKED, and what the start then has beside ASKED. */
const STARTS = [
  ['agent', {}, { agent: 'codex' }],
  ['agent@model', {}, { agent: 'codex', model: 'gpt' }],
  ['agent@model with two @', {}, { agent: 'codex', model: 'gpt@high' }],
  ['agent@model and effort', {}, { agent: 'codex', model: 'gpt', reasoningEffort: 'high' }],
  ['agent@model and effort', { reasoningEffort: 'low' }, { agent: 'codex', model: 'gpt', reasoningEffort: 'low' }],
  ['agent@model', { reasoningEffort: 'low' }, { agent: 'codex', model: 'gpt', reasoningEffort: 'low' }],
  ['agent@model and effort', { preset: 'p' }, { agent: 'codex', model: 'gpt', reasoningEffort: 'high', preset: 'p' }],
  ...[{ agent: 'other' }, { model: 'deepseek/chat' }, { agent: 'other', model: 'm', reasoningEffort: 'low' }].map((named) => ['agent@model and effort', named, named]),
  ...['another provider', 'none', 'no selection'].flatMap((name) => [{}, { reasoningEffort: 'low', preset: 'p' }].map((more) => [name, more, more])),
]
/** As the tool's arguments go on: a field without a value is none. */
const sent = (args) => JSON.parse(JSON.stringify(args))
for (const [name, more, expected] of STARTS) {
  test(`EXT-DEFAULT-DT default: ${name}; named: ${JSON.stringify(more)} → ${JSON.stringify(expected)}`, async () => {
    const agents = await openExternalAgents({ get: (service) => DEFAULTS[name][service] }, { logger: { warn() {} } })
    assert.deepEqual(sent(agents.withDefault({ ...ASKED, ...more })), { ...ASKED, ...expected })
  })
}

test('EXT-TABLE every DSH of the table is one the release matrix tests', () => {
  const missing = Object.keys(PLUGIN.tested).filter((version) => !RELEASE_MATRIX.includes(version))
  assert.deepEqual(missing, [], 'add it to RELEASE_MATRIX, or take it out of the table')
})
