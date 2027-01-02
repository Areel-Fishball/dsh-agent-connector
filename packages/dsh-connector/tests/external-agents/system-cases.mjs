/**
 * EXTERNAL-AGENTS system rows on a real DSH with the real dsh-ntr of the version table and a fake agent (mcp-schema README; the owner,
 * 2027-01-02): every release runs them for each DSH of the table. Oracles: the plugin's own RPC, the fake agent's words, the files and DSH's log.
 */
import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { caseName } from 'dsh-connector-test-helpers/cases'
import { BUDGET, K1 } from 'dsh-connector-test-helpers/connector-world/constants'
import { eventually, okCall, read, refusedCall } from 'dsh-connector-test-helpers/connector-world/steps'
import { PLUGIN } from '../../src/external-agents/constants.js'
import { repository } from '../support/git-repository.mjs'
import { ID, INSTALL_MS, defaultModel, install, installed, manager, plugin, saveAgent } from './world.mjs'

const { TOOL, REFUSAL, AGENTS_STATE } = K1

export function registerExternalAgentCases(sdk) {
  const wanted = PLUGIN.tested[sdk]
  const row = (part, title, fn) => test(caseName(sdk, 'EXT-AGENTS-SYS', part, title), { timeout: BUDGET.testMs + INSTALL_MS }, fn)

  if (wanted === undefined) {
    row('0 no tested version (EP)', 'a DSH that the table does not name is offered nothing, and a press changes nothing', async (t) => {
      const { client } = await manager(t, await installed(sdk))
      for (const tool of [TOOL.agentsList, TOOL.agentsInstall]) assert.deepEqual(await okCall(client, tool), { ok: true, state: AGENTS_STATE.notInstalled, agents: [] })
    })
    return
  }

  row('DEFAULT-0 not installed (EP)', 'the default model is an agent and the plugin is not there → a start that names nothing is refused as one that names the agent is', async (t) => {
    const w = await installed(sdk)
    const { client } = await manager(t, w)
    await defaultModel(t, w, { provider: 'acp', model: ID })
    await refusedCall(client, TOOL.sessionStart, { folder: await w.call('folder', {}), title: 'x', message: 'x', attachments: [] }, REFUSAL.featureOff)
  })

  row('1 install (ST)', 'not installed and offered → installed in the tested version and usable at once, with no restart; the agent the owner sets up is listed with its models and efforts', async (t) => {
    const w = await installed(sdk)
    const { client } = await manager(t, w)
    assert.deepEqual(await okCall(client, TOOL.agentsList), { ok: true, state: AGENTS_STATE.notInstalled, offered: wanted, agents: [] })
    await refusedCall(client, TOOL.sessionStart, { folder: await w.call('folder', {}), title: 'x', message: 'x', attachments: [], agent: ID }, REFUSAL.featureOff)
    const listed = await install(client)
    assert.deepEqual([listed.state, listed.version, listed.offered, listed.problem], [AGENTS_STATE.ready, wanted, undefined, undefined], JSON.stringify(listed))
    await saveAgent(w)
    const list = async () => (await okCall(client, TOOL.agentsList)).agents.find(({ agent }) => agent === ID)
    assert.ok(await eventually(async () => (await list())?.models.length > 0), JSON.stringify(await list()))
    assert.deepEqual(await list(), {
      agent: ID, name: 'Fake', reasoningEfforts: ['low', 'high'], models: ['small', 'large'].map((model) => ({ model, name: model.toUpperCase(), reasoningEfforts: ['low', 'high'] })),
    })
  })

  row('2 start, answer, end (UC)', 'the agent works in the folder on the model and effort named; the end wakes the manager with its words, and a later message reaches it too', async (t) => {
    const w = await installed(sdk)
    const m = await manager(t, w)
    const folder = await m.folder()
    const { sessionId } = await m.start('Hello there', { folder, model: 'large', reasoningEffort: 'high' })
    const finished = await m.event(sessionId, 'turn-finished')
    assert.match(finished.payload.finalMessage?.text ?? JSON.stringify(finished.payload), new RegExp(`\\[${folder}\\|${folder}\\|large\\|high\\] Hello there`))
    await okCall(m.client, TOOL.sessionMessage, { sessionId, message: 'And again', attachments: [] })
    const second = await m.event(sessionId, 'turn-finished', 1)
    assert.match(second.payload.finalMessage.text, /And again/)
    const { messages } = await read(m.client, sessionId)
    assert.deepEqual(messages.filter(({ text }) => ['Hello there', 'And again'].includes(text)).map(({ role }) => role), ['principal', 'principal'])
  })

  row('3 approvals (DT)', 'a command in the folder is low risk, any other high; allow and reject reach the agent; no grant; the request names the agent', async (t) => {
    const w = await installed(sdk)
    const m = await manager(t, w)
    const folder = await m.folder()
    const low = await m.start(`RUN ${JSON.stringify({ command: 'npm test', description: 'Runs the tests' })}`, { folder })
    const first = await m.event(low.sessionId, 'permission')
    const { toolName, agent, choices, assessment, arguments: shown } = first.payload
    assert.equal(toolName, 'bash')
    assert.ok(agent?.length > 0)
    assert.deepEqual(choices, ['allow', 'reject'])
    assert.equal(assessment.risk, 'low', JSON.stringify(assessment))
    assert.equal(JSON.parse(shown).command, 'npm test')
    await m.answer(first, 'allow', { risk: 'low' })
    assert.match((await m.event(low.sessionId, 'turn-finished')).payload.finalMessage.text, /yes-once/)
    const high = await m.start(`RUN ${JSON.stringify({ command: 'rm -rf /tmp/x' })}`, { folder })
    const second = await m.event(high.sessionId, 'permission')
    assert.equal(second.payload.assessment.risk, 'high')
    const { approvalId, offerId } = second.payload
    await refusedCall(m.client, TOOL.approvalAnswer, { sessionId: high.sessionId, approvalId, offerId, answer: { decision: 'grant', risk: 'low', reason: 'x', grant: { kind: 'exact', expiresAt: Date.now() + 60_000 } } }, REFUSAL.invalidDecision)
    await m.answer(second, 'reject')
    assert.match((await m.event(high.sessionId, 'turn-finished')).payload.finalMessage.text, /no-once/)
  })

  row('4 other calls (EP)', 'an edit keeps its name and arguments, is high when its file is told by half and low when it is in the folder; an agent that can only be allowed for good can only be refused', async (t) => {
    const w = await installed(sdk)
    const m = await manager(t, w)
    const folder = await m.folder()
    const edit = await m.start(`CALL ${JSON.stringify({ title: 'Edit a.txt', kind: 'edit', rawInput: { file_path: 'a.txt', old_string: 'a', new_string: 'b' } })}`, { folder })
    const asked = await m.event(edit.sessionId, 'permission')
    assert.deepEqual(JSON.parse(asked.payload.arguments), { file_path: 'a.txt', old_string: 'a', new_string: 'b' })
    assert.notEqual(asked.payload.assessment.risk, 'low')
    await m.answer(asked, 'allow')
    await m.event(edit.sessionId, 'turn-finished')
    const inside = path.join(folder, 'a.txt')
    const own = await m.start(`CALL ${JSON.stringify({ title: 'Edit a.txt', kind: 'edit', rawInput: { file_path: inside, old_string: 'a', new_string: 'b' }, locations: [{ path: inside }] })}`, { folder })
    const told = await m.event(own.sessionId, 'permission')
    assert.equal(told.payload.assessment.risk, 'low', JSON.stringify(told.payload.assessment))
    await m.answer(told, 'allow', { risk: 'low' })
    await m.event(own.sessionId, 'turn-finished')
    const always = await m.start(`ALWAYS RUN ${JSON.stringify({ command: 'npm test' })}`, { folder })
    const only = await m.event(always.sessionId, 'permission')
    assert.deepEqual(only.payload.choices, ['reject'])
    await m.answer(only, 'reject')
    assert.match((await m.event(always.sessionId, 'turn-finished')).payload.finalMessage.text, /no-once/)
  })

  row('5 questions (EP)', 'a form goes to the manager as questions, and its answers back in the agent\'s own words', async (t) => {
    const w = await installed(sdk)
    const m = await manager(t, w)
    const folder = await m.folder()
    const reply = (event, answers) => okCall(m.client, TOOL.questionAnswer, { sessionId: event.sourceSessionId, questionId: event.payload.approvalId, offerId: event.payload.offerId, answers })
    const form = await m.start('FORM', { folder })
    const asked = await m.event(form.sessionId, 'question')
    assert.deepEqual(asked.payload.questions.map(({ id, question }) => [id, question]), [['name', 'Name'], ['count', 'Count'], ['really', 'Really']])
    await reply(asked, [{ id: 'name', selected: [], custom: 'Ada' }, { id: 'count', selected: [], custom: '3' }, { id: 'really', selected: ['Yes'] }])
    assert.match((await m.event(form.sessionId, 'turn-finished')).payload.finalMessage.text, /"content":\{"name":"Ada","count":3,"really":true\}/)
  })

  row('6 stop, failure, end of the process (ST)', 'a stop ends the agent\'s turn and reports nothing; a failed prompt and a dead process are told as what they are', async (t) => {
    const w = await installed(sdk)
    const m = await manager(t, w)
    const folder = await m.folder()
    const waiting = await m.start('WAIT', { folder })
    assert.ok(await eventually(async () => (await okCall(m.client, TOOL.sessionsList, { limit: 50 })).sessions.find(({ sessionId }) => sessionId === waiting.sessionId)?.running))
    await okCall(m.client, TOOL.sessionStop, { sessionId: waiting.sessionId })
    assert.ok(await eventually(async () => !(await okCall(m.client, TOOL.sessionsList, { limit: 50 })).sessions.find(({ sessionId }) => sessionId === waiting.sessionId).running))
    for (const words of ['FAIL', 'DIE']) {
      const failed = await m.start(words, { folder })
      const { payload } = await m.event(failed.sessionId, 'turn-finished')
      t.diagnostic(`${words}: ${JSON.stringify(payload)}`)
    }
    assert.equal(m.events.some(({ sourceSessionId, type }) => sourceSessionId === waiting.sessionId && type === 'turn-finished'), false)
  })

  row('7 worktree (UC)', 'with worktree the agent works there, and a command in it is low risk', async (t) => {
    const w = await installed(sdk)
    const m = await manager(t, w)
    const r = repository(await m.folder(), { 'a.txt': 'base\n' })
    const started = await m.start(`RUN ${JSON.stringify({ command: 'npm test' })}`, { folder: r.dir, worktree: 'task-1' })
    const pool = path.join(r.dir, '.agents', 'worktrees', 'task-1')
    assert.equal(started.worktree.path, pool)
    const asked = await m.event(started.sessionId, 'permission')
    assert.equal(asked.payload.assessment.workdir, pool)
    assert.equal(asked.payload.assessment.risk, 'low')
    await m.answer(asked, 'allow', { risk: 'low' })
    assert.ok((await m.event(started.sessionId, 'turn-finished')).payload.finalMessage.text.includes(`|${pool}|`))
  })

  row('8 refused starts (EP)', 'an unknown agent, model or effort names what there is, a preset beside it is refused, and nothing is started', async (t) => {
    const w = await installed(sdk)
    const { client } = await manager(t, w)
    const folder = await w.call('folder', {})
    const before = await w.call('sessionIds')
    const refuse = async (more, words) => assert.match((await refusedCall(client, TOOL.sessionStart, { folder, title: 'x', message: 'x', attachments: [], ...more }, REFUSAL.invalidArguments)).message, words)
    await refuse({ agent: 'nobody' }, /\bagent: .*"fake"/)
    await refuse({ agent: ID, model: 'huge' }, /\bmodel: .*"small","large"/)
    await refuse({ agent: ID, reasoningEffort: 'max' }, /\breasoningEffort: .*"low","high"/)
    await refuse({ agent: ID, preset: 'acp' }, /\bpreset: /)
    assert.deepEqual(await w.call('sessionIds'), before)
  })

  const DEFAULT = Object.freeze({ provider: 'acp', model: ID + '@large', reasoningEffort: 'high' })
  for (const [part, selection, more, answers] of [
    ['agent, model and effort', DEFAULT, {}, 'large|high'],
    ['agent alone', { provider: 'acp', model: ID }, {}, 'small|low'],
    ['the caller\'s effort', DEFAULT, { reasoningEffort: 'low' }, 'large|low'],
    ['the caller\'s agent', DEFAULT, { agent: ID }, 'small|low'],
  ]) {
    row(`DEFAULT-1 ${part} (DT)`, `default ${JSON.stringify(selection)}, named ${JSON.stringify(more)} → the agent runs it on ${answers}`, async (t) => {
      const w = await installed(sdk)
      const m = await manager(t, w)
      const folder = await m.folder()
      // The plugin starts an agent on the model and effort it ran on last, unless told otherwise.
      const last = await m.start('Hello', { folder, model: 'small', reasoningEffort: 'low' })
      await m.event(last.sessionId, 'turn-finished')
      await defaultModel(t, w, selection)
      const { sessionId } = await m.start('Hello there', { folder, agent: undefined, ...more })
      const { payload } = await m.event(sessionId, 'turn-finished')
      assert.ok(payload.finalMessage?.text.includes(`|${folder}|${answers}] Hello there`), JSON.stringify(payload))
    })
  }
  row('DEFAULT-2 another model named (DT)', 'the default is an agent and the caller names one of DSH\'s own models, or the default is such a model → DSH runs the session itself', async (t) => {
    const w = await installed(sdk)
    const m = await manager(t, w)
    const folder = await m.folder()
    const own = await w.call('defaultModel')
    const ranByItself = async (more) => {
      const { sessionId } = await m.start('Hello there', { folder, agent: undefined, ...more })
      const { payload } = await m.event(sessionId, 'turn-finished')
      assert.ok(payload.finalMessage?.text.length > 0 && !payload.finalMessage.text.includes(`|${folder}|`), JSON.stringify(payload))
    }
    await ranByItself({})
    await defaultModel(t, w, DEFAULT)
    await ranByItself({ model: own.provider + '/' + own.model })
  })
  row('DEFAULT-3 refused (EP)', 'a preset beside an agent as default is refused in the words of a preset beside a named agent, a default agent that is not there as a named one, and nothing is started', async (t) => {
    const w = await installed(sdk)
    const { client } = await manager(t, w)
    const folder = await w.call('folder', {})
    const before = await w.call('sessionIds')
    const refusal = async (more) => (await refusedCall(client, TOOL.sessionStart, { folder, title: 'x', message: 'x', attachments: [], ...more }, REFUSAL.invalidArguments)).message
    const [preset, nobody] = [await refusal({ agent: ID, preset: 'acp' }), await refusal({ agent: 'nobody' })]
    await defaultModel(t, w, DEFAULT)
    assert.equal(await refusal({ preset: 'acp' }), preset)
    await defaultModel(t, w, { provider: 'acp', model: 'nobody' })
    assert.equal(await refusal({}), nobody)
    assert.deepEqual(await w.call('sessionIds'), before)
  })

  row('9 nobody manages it (ST)', 'released while it waits: the request stays with the plugin\'s own card, and answered there the agent goes on', async (t) => {
    const w = await installed(sdk)
    const m = await manager(t, w)
    const { sessionId } = await m.start(`RUN ${JSON.stringify({ command: 'npm test' })}`, { folder: await m.folder() })
    await m.event(sessionId, 'permission')
    await okCall(m.client, TOOL.sessionRelease, { sessionId, reason: 'fixture' })
    const pending = (await plugin(w, 'pending/list')).permissions.find((view) => view.dshSessionId === sessionId)
    assert.ok(pending)
    await plugin(w, 'permission/respond', { requestId: pending.requestId, optionId: 'yes-once' })
    assert.equal(await w.call('waitIdle', { sessionId }), 'idle')
    assert.match((await w.call('session', { sessionId })).events.filter(({ type }) => type === 'assistant/message').at(-1).text, /yes-once/)
  })

  // What Fishball's own sessions use of the plugin when an agent runs them (dsh-fishball DESIGN §50): none of it but `ntrLlm` is an interface the plugin promises.
  row('OWN-SESSIONS (UC)', 'an agent saved for one session with its folder, environment, MCP server and idle time is listed and answers through the model provider, goes on after a tool\'s result, shows its own tool call, answers once by ntrLlm, and is gone when deleted', async (t) => {
    const w = await installed(sdk)
    const folder = await w.call('folder', { name: 'fbtest-own-session' })
    const id = 'fbtest-own'
    const names = async () => (await plugin(w, 'agents/list')).agents.map((agent) => agent.id)
    await saveAgent(w, { id, cwd: folder, allowedCwdRoots: [folder], env: { FBTEST_AGENT: 'own' }, idleTimeoutMs: 600_000, mcpServers: [{ name: 'fishball', transport: 'http', url: 'http://127.0.0.1:9/mcp', headers: { Authorization: 'Bearer fbtest' } }] })
    assert.ok((await names()).includes(id))
    const textOf = (chunks) => chunks.filter(({ type }) => type === 'text-delta').map(({ text }) => text).join('')
    const ask = (text, model = id + '@large') => w.call('ownStream', { model, sessionId: id, text })
    assert.ok((await w.call('ownModel', { model: id + '@large' })).name.length > 0)
    const first = await ask('SHOW what you have')
    assert.match(textOf(first), new RegExp(`\\|${folder}\\|large\\|`))
    assert.ok(textOf(first).includes('{"mcp":["fishball http://127.0.0.1:9/mcp"],"variable":"own"}'), textOf(first))
    assert.deepEqual(first.at(-1).reason, { kind: 'stop' })
    assert.equal((await plugin(w, 'agents/list')).agents.find((agent) => agent.id === id).agentCapabilities.mcpCapabilities.http, true)
    // The plugin ends its answer at the agent's tool call and gives the rest to the request that brings a tool's result.
    const tool = await ask('TOOL please')
    assert.ok(tool.some(({ type, blockType }) => type === 'block-start' && blockType === 'tool-call'), JSON.stringify(tool))
    assert.match(textOf(await w.call('ownStream', { model: id + '@large', sessionId: id })), /TOOL please/)
    assert.match(textOf(await w.call('oneShot', { agentId: id, model: 'small', content: [{ type: 'text', text: 'Once' }] })), /small\|low\] Once/)
    await plugin(w, 'agent/delete', { agentId: id })
    assert.equal((await names()).includes(id), false)
  })

  row('10 what was installed stays (ST)', 'DSH restarted: the plugin and the owner\'s agent are as before, and a new session runs', async (t) => {
    const w = await installed(sdk)
    await w.restart()
    const m = await manager(t, w)
    let listed
    assert.ok(await eventually(async () => (listed = await okCall(m.client, TOOL.agentsList)).state === AGENTS_STATE.ready), JSON.stringify(listed))
    assert.deepEqual([listed.version, listed.agents.map(({ agent }) => agent).includes(ID)], [wanted, true])
    const { sessionId } = await m.start('Hello', { folder: await m.folder() })
    assert.match((await m.event(sessionId, 'turn-finished')).payload.finalMessage.text, /Hello/)
  })
}
