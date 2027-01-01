#!/usr/bin/env node
/**
 * An outside agent without a model: ACP over stdio (protocol version 1), with no package of its own. What it does is in the prompt:
 * - `RUN <json>`: asks to run that command (a shell call as Claude Code sends it) and ends with the option it was given;
 * - `CALL <json>`: asks for that ACP tool call; `ALWAYS`: offers no option to allow it once;
 * - `FORM`: an ACP form;
 * - `SHOW`: names the MCP servers it was given and the variable FBTEST_AGENT of its environment; `TOOL`: reports a tool call of its own before it answers;
 * - `WAIT`: works until it is cancelled; `FAIL`: the prompt fails; `DIE`: the process ends.
 * Every answer begins with where it works and on which model and effort, and ends with the prompt's first line.
 */
import readline from 'node:readline'

const MODELS = ['small', 'large']
const EFFORTS = ['low', 'high']
const sessions = new Map()
const waiting = new Map()
let ids = 0

const write = (message) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n')
const ask = (method, params) => new Promise((resolve) => { const id = `a${++ids}`; waiting.set(id, resolve); write({ id, method, params }) })
const select = (id, name, category, values, currentValue) => ({ id, configId: id, name, type: 'select', category, currentValue, options: values.map((value) => ({ value, name: value.toUpperCase() })) })
const config = ({ model, effort }) => [select('model', 'Model', 'model', MODELS, model), select('effort', 'Effort', 'thought_level', EFFORTS, effort)]

const ONCE = [{ optionId: 'yes-once', name: 'Allow', kind: 'allow_once' }, { optionId: 'no-once', name: 'Reject', kind: 'reject_once' }]
const ALWAYS = [{ optionId: 'yes-always', name: 'Always allow', kind: 'allow_always' }, { optionId: 'no-once', name: 'Reject', kind: 'reject_once' }]
const outcomeOf = ({ outcome } = {}) => (outcome?.outcome === 'selected' ? outcome.optionId : outcome?.outcome ?? 'none')

async function prompt({ sessionId, prompt: blocks }) {
  const session = sessions.get(sessionId)
  const text = blocks.map((block) => block.text ?? '').join('\n')
  const say = (words) => write({ method: 'session/update', params: { sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: words } } } })
  const permission = (toolCall, options = ONCE) => ask('session/request_permission', { sessionId, toolCall: { toolCallId: `call-${++ids}`, ...toolCall }, options }).then(outcomeOf)
  say(`[${process.cwd()}|${session.cwd}|${session.model}|${session.effort}] `)
  const run = /RUN (\{.*\})/.exec(text)
  const call = /CALL (\{.*\})/.exec(text)
  if (text.includes('DIE')) process.exit(3)
  if (text.includes('FAIL')) throw new Error('the fake agent failed')
  if (run) say(await permission({ title: 'run', kind: 'execute', rawInput: JSON.parse(run[1]) }, text.includes('ALWAYS') ? ALWAYS : ONCE) + ' ')
  if (call) say(await permission(JSON.parse(call[1])) + ' ')
  if (text.includes('FORM')) {
    const answer = await ask('elicitation/create', { sessionId, mode: 'form', message: 'Before I go on', requestedSchema: { type: 'object', required: ['name'], properties: {
      name: { type: 'string', title: 'Name' }, count: { type: 'integer', title: 'Count' }, really: { type: 'boolean', title: 'Really' },
    } } })
    say(JSON.stringify(answer) + ' ')
  }
  if (text.includes('SHOW')) say(JSON.stringify({ mcp: session.mcp, variable: process.env.FBTEST_AGENT }) + ' ')
  if (text.includes('TOOL')) {
    const report = (update) => write({ method: 'session/update', params: { sessionId, update: { toolCallId: 'own-1', ...update } } })
    report({ sessionUpdate: 'tool_call', title: 'Reads', kind: 'read', status: 'in_progress' })
    report({ sessionUpdate: 'tool_call_update', status: 'completed' })
  }
  if (text.includes('WAIT')) { await new Promise((resolve) => { session.cancel = resolve }); return { stopReason: 'cancelled' } }
  say(text.split('\n')[0])
  return { stopReason: 'end_turn' }
}

const handlers = {
  initialize: () => ({ protocolVersion: 1, agentCapabilities: { loadSession: true, promptCapabilities: {}, mcpCapabilities: { http: true } }, agentInfo: { name: 'fake-agent', title: 'Fake agent', version: '1.0.0' }, authMethods: [] }),
  'session/new': ({ cwd, mcpServers = [] }) => {
    const sessionId = `fake-${process.pid}-${++ids}`
    const session = { cwd, model: MODELS[0], effort: EFFORTS[0], mcp: mcpServers.map(({ name, url }) => `${name} ${url}`) }
    sessions.set(sessionId, session)
    return { sessionId, configOptions: config(session) }
  },
  'session/load': ({ sessionId, cwd }) => {
    const session = { cwd, model: MODELS[0], effort: EFFORTS[0] }
    sessions.set(sessionId, session)
    return { configOptions: config(session) }
  },
  'session/set_config_option': ({ sessionId, configId, value }) => {
    const session = sessions.get(sessionId)
    session[configId] = value
    return { configOptions: config(session) }
  },
  'session/prompt': prompt,
}

readline.createInterface({ input: process.stdin }).on('line', async (line) => {
  const { id, method, params, result } = JSON.parse(line)
  if (method === undefined) { waiting.get(id)?.(result); waiting.delete(id); return }
  if (method === 'session/cancel') sessions.get(params.sessionId)?.cancel?.()
  if (id === undefined) return
  const handler = handlers[method]
  if (handler === undefined) { write({ id, error: { code: -32601, message: `no ${method}` } }); return }
  try { write({ id, result: await handler(params) }) } catch (error) { write({ id, error: { code: -32000, message: error.message } }) }
}).on('close', () => process.exit(0))
