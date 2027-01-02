/**
 * Outside agents (Codex, Claude Code and others) in this DSH, run by the third-party plugin dsh-ntr. Nothing of it is copied or
 * bundled: it is installed from npm on the owner's word and reached through what it offers in a running DSH. Every name of it that
 * this folder relies on stands here, and tests/external-agents runs them against the real package.
 */
export const PLUGIN = Object.freeze({
  package: 'dsh-ntr',
  /**
   * The exact version of the plugin that was tested with each DSH (the owner, 2027-01-02): only these are installed, and a DSH that
   * is not named here gets none. An entry is added only with the release test (docs/releasing.md "dsh-ntr").
   */
  tested: Object.freeze({ '0.4.0-rc.1': '0.9.2', '0.4.0-rc.2': '0.9.2' }),
  /** Its in-process service: `listAgents()`. */
  service: 'ntrLlm',
  /** The provider its agents have as models of DSH. */
  provider: 'acp',
  /** The DSH preset of a session that an outside agent runs. */
  preset: 'acp',
  /** What joins an agent and its model in one id. */
  modelSeparator: '@',
  channel: '/acp',
  method: Object.freeze({
    bind: 'session/chat-bind', model: 'session/chat-model-set', effort: 'session/chat-effort-set',
    pending: 'pending/list', allow: 'permission/respond', fill: 'elicitation/respond',
  }),
  /** An option's `kind` in a permission request. */
  option: Object.freeze({ allowOnce: 'allow_once', rejectOnce: 'reject_once' }),
  askKind: Object.freeze({ question: 'question' }),
  form: Object.freeze({
    accept: 'accept', decline: 'decline',
    kind: Object.freeze({ boolean: 'boolean', number: 'number', integer: 'integer', single: 'single-select', multiple: 'multi-select' }),
  }),
})

/** DSH's own parts that this folder reads with ctx.get. */
export const HOST = Object.freeze({
  manager: 'pluginManager', defaultModel: 'agentDefaultModel', presets: 'agentPresets', webServer: 'webServer', connection: 'connection', authentication: 'connection:authentication',
  projections: 'sessionProjections', presetProjection: 'agentPreset', sandbox: 'sandboxPolicy',
  application: Object.freeze({ applied: 'applied', restart: 'restart-required' }),
  failure: Object.freeze({ noPnpm: 'pnpm-missing', network: 'network' }),
  rpc: Object.freeze({ request: 'client-request', contentType: 'application/json' }),
  running: 'running',
})

/** How one request reaches the plugin over DSH's own listener (channel.js). */
export const CHANNEL = Object.freeze({
  header: 'x-dsh-connector-local', secretBytes: 32, timeoutMs: 30_000, method: 'POST', secure: 'https:', base: 'http://localhost',
  /** Listeners on every address are reached on this one. */
  everywhere: Object.freeze(['0.0.0.0', '::']), loopback: '127.0.0.1',
  label: 'dsh-connector: access to dsh-ntr',
  error: Object.freeze({ unreachable: 'plugin-unreachable', refused: 'plugin-refused' }),
})

/** The plugin's requests (requests.js). */
export const REQUESTS = Object.freeze({
  pollMs: 1000,
  tool: Object.freeze({ shell: 'bash', read: 'read' }), kind: Object.freeze({ execute: 'execute', read: 'read', edit: 'edit' }),
  /** What a command or a read may hold beside itself and still be the plain command or read. */
  commandKey: 'command', shellCall: /^(?:[\w/]*\/)?(?:ba|z)?sh -l?c$/, notes: Object.freeze(['description', 'timeout', 'parsed_cmd', 'call_id', 'turn_id', 'reason']), directory: Object.freeze(['cwd', 'workdir']),
  fileKeys: Object.freeze(['file_path', 'path', 'abs_path']), readNotes: Object.freeze(['offset', 'limit', 'line']),
  /** Arguments of an edit that are text for the file, and the kind of content that is a change to one. */
  editTexts: Object.freeze(['old_string', 'new_string', 'content']), change: 'diff',
  fallbackTool: 'tool',
  /** How much of a call its manager is shown: more than of a DSH's own, since here the writing of a whole file is asked for too. */
  argumentsBytes: 65_536,
  question: Object.freeze({ id: 'answer', structured: 'q_', yes: 'Yes', no: 'No' }),
  log: Object.freeze({
    notBound: 'external agents: session %s could not be given its agent (%s)',
    pollFailed: 'external agents: their open requests could not be read', answerFailed: 'external agents: an answer did not reach the agent; the request is offered again',
  }),
})

export const TEXT = Object.freeze({
  agent: (ids) => `one of ${JSON.stringify(ids)}, as agents_list names them`,
  model: (agent, ids) => `one of ${JSON.stringify(ids)}, the models of ${JSON.stringify(agent)}`,
  effort: (ids) => `one of ${JSON.stringify(ids)} for this agent and model`,
  noPreset: 'left out with agent: an outside agent takes no DSH preset',
  notBound: 'The outside agent could not be set for the new session, so it was given no work and was archived.',
  installFailed: 'external agents: installing dsh-ntr failed',
})
