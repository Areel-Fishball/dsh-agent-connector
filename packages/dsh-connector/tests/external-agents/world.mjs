/** One real DSH with the connector, the real dsh-ntr put in by agents_install from npm, and a fake agent set up in it. */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after } from 'node:test'
import { ENV, K1 } from 'dsh-connector-test-helpers/connector-world/constants'
import { eventually, fresh, okCall, paired } from 'dsh-connector-test-helpers/connector-world/steps'
import { scenario } from 'dsh-connector-test-helpers/connector-world/world'

const { TOOL } = K1
const AGENT = path.join(import.meta.dirname, 'fake-agent.mjs')
const EXTENSION = path.join(import.meta.dirname, 'own-session-extension.mjs')
/** What npm needs to reach its registry from here. */
const NETWORK = Object.fromEntries(Object.entries(process.env).filter(([name]) => /^(?:https?_proxy|no_proxy|node_extra_ca_certs|npm_config_.*)$/i.test(name)))
export const INSTALL_MS = 180_000
export const ID = 'fake'

/** The plugin's own RPC as its page in DSH's GUI calls it. */
export async function plugin(w, method, payload = {}) {
  const { json, text } = await w.owner('POST', '/acp/' + method, { type: 'client-request', rpcId: randomUUID(), method, payload })
  assert.equal(json?.result?.ok, true, `${method}: ${text}`)
  return json.result.value
}

/** A DSH of its own: what the plugin keeps (its agents) stays in a folder of the test. */
export function bare(sdk, label) {
  const state = fs.mkdtempSync(path.join(os.tmpdir(), 'fbtest-ntr-'))
  after(() => fs.rmSync(state, { recursive: true, force: true }))
  return scenario(sdk, label, { env: { ...NETWORK, [ENV.extension]: EXTENSION, DSH_NTR_STATE_DIR: state } })
}

const shared = new Map()
/** The one the rows share: the first installs the plugin and saves the agent. */
export function installed(sdk) {
  if (!shared.has(sdk)) shared.set(sdk, bare(sdk, 'external-agents'))
  return shared.get(sdk)
}
export const saveAgent = (w, more = {}) => plugin(w, 'agent/save', { id: ID, title: 'Fake', command: `${process.execPath} ${AGENT}`, ...more })

/** `selection` is this DSH's default model until the case ends. */
export async function defaultModel(t, w, selection) {
  const before = await w.call('defaultModel')
  t.after(() => w.call('defaultModel', { next: before }))
  assert.deepEqual(await w.call('defaultModel', { next: selection }), selection)
}

/** Installs by the tool and waits for its end: the list then. */
export async function install(client) {
  await okCall(client, TOOL.agentsInstall)
  let listed
  assert.ok(await eventually(async () => (listed = await okCall(client, TOOL.agentsList)).state !== K1.AGENTS_STATE.installing, INSTALL_MS), 'the installation never ended')
  return listed
}

/** One manager of its own, with the steps of a case. */
export async function manager(t, w) {
  const { client } = await paired(t, w)
  const events = []
  let cursor
  async function poll() {
    const page = await okCall(client, TOOL.inboxPoll, cursor === undefined ? {} : { cursor })
    events.push(...page.events)
    cursor = page.nextCursor
  }
  return {
    client, events,
    start: (message, more = {}) => okCall(client, TOOL.sessionStart, { title: 'Fixture work', message, attachments: [], agent: ID, ...more }),
    folder: async () => w.call('folder', { name: fresh('fbtest-external') }),
    /** The first event of that type of the session, once it is there. */
    async event(sessionId, type, nth = 0) {
      let found
      assert.ok(await eventually(async () => { await poll(); found = events.filter((event) => event.sourceSessionId === sessionId && event.type === type)[nth]; return found }), `no ${type} event: ${JSON.stringify(events.map((event) => event.type))}`)
      return found
    },
    async answer(event, decision, more = {}) {
      const { approvalId, offerId } = event.payload
      return okCall(client, TOOL.approvalAnswer, { sessionId: event.sourceSessionId, approvalId, offerId, answer: { decision, reason: 'fixture', ...(decision === 'reject' ? {} : { risk: 'high' }), ...more } })
    },
  }
}
