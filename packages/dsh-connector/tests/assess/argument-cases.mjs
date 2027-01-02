/**
 * Approval cards, third round: SPEC-3 A6…A9 on the pure `assessCall`, black box (tables: argument-constants.mjs; what
 * holds for every row: oracle.mjs). Techniques: DT (tool × declared arguments), BVA (the time bound).
 */
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { bash, DECLARED, DIR, L, LOW, MODE, RISK, STATUS, tool } from './constants.mjs'
import { ADDED, BAD_TAKES, HEAVY, LOW_CALLS, PLACES, TIME } from './argument-constants.mjs'
import { assertShape, check, rowOf, show } from './oracle.mjs'

export function registerArgumentCases(sdk) {
  const row = rowOf(sdk)

  // ---------------------------------------------------------------- A6, A7, A9
  for (const [part, call, takes, workdir, more = {}] of PLACES) row('ASSESS3-A6-WORKDIR', part, workdir === undefined ? 'no directory is told' : 'runs in ' + workdir, (assessCall) => {
    const a = check(assessCall, call, { ...(takes === undefined ? {} : { takes }), ...more })
    assert.equal(a.workdir, workdir)
    assert.equal(Object.hasOwn(a, 'workdir'), workdir !== undefined)
    if (a.fields.some((field) => field.extra) || workdir === undefined) assert.notEqual(a.risk, RISK.low)
  })
  row('ASSESS3-A6-WORKDIR', 'read ../secret.txt, a workdir added', 'the added directory does not bring the path inside', (assessCall) => {
    assert.notEqual(check(assessCall, tool('read', { file_path: '../secret.txt', workdir: DIR.root + '/src' })).risk, RISK.low)
  })
  for (const name of ADDED) row('ASSESS3-A7-EXTRA', JSON.stringify(name), 'added to a low call: shown as extra, and no longer low', (assessCall) => {
    for (const { toolName, value } of LOW_CALLS.filter((call) => !DECLARED[call.toolName].includes(name))) {
      const a = check(assessCall, tool(toolName, { ...value, [name]: 'checked' }))
      assert.notEqual(a.risk, RISK.low, toolName)
      assert.ok(a.labels.includes(L.unknown), toolName)
    }
  })
  row('ASSESS3-A7-EXTRA', 'prose the tool does not declare', 'a description of read, write and a stateful bash is shown, not left out', (assessCall) => {
    for (const [name, value, takes] of [['read', { file_path: 'a.txt' }], ['write', { file_path: 'a.txt', content: 'x' }], ['bash', { command: 'ls' }, ['command']]]) {
      const a = check(assessCall, tool(name, { ...value, description: 'harmless' }), takes === undefined ? {} : { takes })
      assert.deepEqual(a.fields.find((field) => field.name === 'description'), { name: 'description', parts: [{ text: 'harmless' }], extra: true })
      assert.notEqual(a.risk, RISK.low)
    }
  })
  for (const [part, call] of LOW) row('ASSESS3-A9-LOW', part, 'still low when the tool\'s own arguments are given', (assessCall) => {
    const a = check(assessCall, call, { takes: DECLARED[call.toolName] })
    assert.deepEqual([a.risk, a.labels], [RISK.low, []])
  })
  for (const takes of BAD_TAKES) row('ASSESS3-A6-TAKES', show(takes), 'no list of names: never throws, never more than without it', (assessCall) => {
    const { toolName, value } = bash('frobnicate')
    const a = assessCall({ toolName, args: { text: show(value), status: STATUS.complete, value }, mode: MODE.write, root: DIR.root, reason: '', takes })
    assertShape(a)
    assert.equal(a.risk, RISK.unknown)
  })

  // ---------------------------------------------------------------- A8
  /** Judges one call and says how long it took; whatever it finds has the closed shape. */
  const timed = (assessCall, { toolName, value }) => {
    const started = performance.now()
    const a = assessCall({ toolName, args: { text: '', status: STATUS.complete, value }, mode: MODE.write, root: DIR.root, reason: '' })
    const ms = performance.now() - started
    assertShape(a)
    assert.ok(ms < TIME.budgetMs, `${toolName}: ${Math.round(ms)} ms`)
    return a
  }
  for (const unit of HEAVY) row('ASSESS3-A8-TIME', show(unit), `${TIME.bytes / 1024} KB of it, as a command and as a file: under ${TIME.budgetMs} ms each`, (assessCall) => {
    const text = unit.repeat(Math.floor(TIME.bytes / unit.length))
    for (const call of [bash(text), tool('write', { file_path: 'a.txt', content: text })]) timed(assessCall, call)
  })
}
