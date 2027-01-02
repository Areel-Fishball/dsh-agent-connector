/**
 * The plugin dsh-ntr in this DSH: whether it is there and may be used, the agents the owner has set up in it, which of them a new
 * session gets, and its installation.
 *
 * - Only the version that was tested with this DSH is installed (PLUGIN.tested), only when asked (`install`), and nothing here ever
 *   removes it or touches its settings. Another version that the owner has installed is used when it offers what this folder needs.
 * - Nothing of an agent's sign-in is read: the plugin starts the agents' own programs, which sign in by themselves.
 */
import { AGENTS_PROBLEM, AGENTS_STATE, REFUSAL } from '../../mcp-schema/index.js'
import { ArgumentRefusal, diagnosticOf, RefusalError } from '../errors.js'
import { reasoningEffortsOf } from '../model-catalog.js'
import { argumentsMessage, expectedLine } from '../schema-value/arguments.js'
import { HOST, PLUGIN, TEXT } from './constants.js'

const STATE = AGENTS_STATE
const PROBLEM = AGENTS_PROBLEM
/** The states in which a session can be started with an agent. */
const USABLE = Object.freeze([STATE.ready, STATE.untested])
const refuseArgument = (field, expectation) => { throw new ArgumentRefusal(REFUSAL.invalidArguments, argumentsMessage([expectedLine(field, expectation)])) }

/** Whether the version `a` is older than `b`: both are plain releases, as every one of the plugin's is. */
function isOlder(a, b) {
  const [left, right] = [a, b].map((version) => version.split('.').map(Number))
  const at = left.findIndex((part, index) => part !== right[index])
  return at >= 0 && left[at] < right[at]
}

/**
 * @param ctx - the row's context
 * @param deps.channel - channel.js, or undefined
 * @param deps.dshVersion - the version of the running DSH
 */
export function createPlugin(ctx, { channel, dshVersion, logger }) {
  const wanted = PLUGIN.tested[dshVersion]
  /** The installation that runs, and why the last one did not work. */
  let installing
  let problem

  const installed = async () => (await ctx.get(HOST.manager)?.listBundles({ names: [PLUGIN.package] }))?.find(({ name }) => name === PLUGIN.package)
  /** Whether the running plugin offers all that this folder calls. */
  async function fits() {
    if (channel === undefined || typeof ctx.get(PLUGIN.service)?.listAgents !== 'function') return false
    const presets = await ctx.get(HOST.presets)?.list() ?? []
    if (!presets.some(({ id, broken }) => id === PLUGIN.preset && broken === undefined)) return false
    try {
      const { permissions, elicitations } = await channel.call(PLUGIN.method.pending)
      return Array.isArray(permissions) && Array.isArray(elicitations)
    } catch { return false }
  }
  async function stateOf(bundle) {
    if (installing !== undefined) return STATE.installing
    if (bundle?.installed !== true) return STATE.notInstalled
    if (!bundle.enabled || ctx.get(PLUGIN.service) === undefined) return STATE.off
    if (!await fits()) return STATE.unsupported
    return bundle.version === wanted ? STATE.ready : STATE.untested
  }
  /** The version `install` would put in, or undefined: one that is newer than the tested one is never replaced. */
  const offeredTo = (bundle) => (wanted !== undefined && installing === undefined && (bundle?.installed !== true || (bundle.version !== undefined && isOlder(bundle.version, wanted))) ? wanted : undefined)

  function agents() {
    return ctx.get(PLUGIN.service).listAgents().map(({ id, title, models, reasoning }) => ({
      agent: id, name: title, reasoningEfforts: reasoningEffortsOf({ reasoning }),
      models: models.map((model) => ({ model: model.id, name: model.name, reasoningEfforts: reasoningEffortsOf(model) })),
    }))
  }

  /** agents_list's answer. */
  async function list() {
    const bundle = await installed()
    const state = await stateOf(bundle)
    const offered = offeredTo(bundle)
    return {
      state, agents: USABLE.includes(state) ? agents() : [],
      ...(bundle?.installed === true && bundle.version !== undefined ? { version: bundle.version } : {}),
      ...(offered === undefined ? {} : { offered }), ...(problem === undefined || state === STATE.installing ? {} : { problem }),
    }
  }

  async function run(bundle) {
    const manager = ctx.get(HOST.manager)
    const options = { saveExact: true, expected: { name: PLUGIN.package, version: wanted } }
    const result = bundle?.installed === true
      ? (await manager.updateBundle(PLUGIN.package, wanted)).result
      : await manager.installBundle(`${PLUGIN.package}@${wanted}`, options)
    if (result?.application === HOST.application.applied) return undefined
    if (result?.application === HOST.application.restart) return PROBLEM.restart
    const kind = result?.packageResult?.kind
    logger.warn(TEXT.installFailed + ' (%s)', kind ?? result?.error?.code ?? result?.application)
    return { [HOST.failure.noPnpm]: PROBLEM.noPnpm, [HOST.failure.network]: PROBLEM.network }[kind] ?? PROBLEM.failed
  }

  return Object.freeze({
    list,
    /** agents_install: starts putting in the tested version where that changes something, and answers at once; `list` tells how it goes. */
    async install() {
      const bundle = await installed()
      if (installing === undefined && offeredTo(bundle) !== undefined) {
        problem = undefined
        installing = run(bundle).catch((error) => { logger.warn(TEXT.installFailed + ' (%s)', diagnosticOf(error)); return PROBLEM.failed })
          .then((found) => { problem = found; installing = undefined })
      }
      return list()
    },
    /** The agent, its model and effort that the owner chose as this DSH's default, or undefined; an effort of the caller's goes first. */
    defaultChoice({ reasoningEffort }) {
      const chosen = ctx.get(HOST.defaultModel)?.currentSelection()
      if (chosen?.provider !== PLUGIN.provider) return undefined
      const at = chosen.model.indexOf(PLUGIN.modelSeparator)
      const named = at < 0 ? { agent: chosen.model } : { agent: chosen.model.slice(0, at), model: chosen.model.slice(at + 1) }
      return { ...named, reasoningEffort: reasoningEffort ?? chosen.reasoningEffort }
    },
    /** session_start's agent, model and effort, checked before anything is created. */
    async checked({ agent, model, reasoningEffort, preset }) {
      if (preset !== undefined) refuseArgument('preset', TEXT.noPreset)
      const listed = await list()
      if (!USABLE.includes(listed.state)) throw new RefusalError(REFUSAL.featureOff)
      const chosen = listed.agents.find((entry) => entry.agent === agent)
      if (chosen === undefined) return refuseArgument('agent', TEXT.agent(listed.agents.map((entry) => entry.agent)))
      const route = model === undefined ? undefined : chosen.models.find((entry) => entry.model === model)
      if (model !== undefined && route === undefined) refuseArgument('model', TEXT.model(agent, chosen.models.map((entry) => entry.model)))
      const efforts = route === undefined || route.reasoningEfforts.length === 0 ? chosen.reasoningEfforts : route.reasoningEfforts
      if (reasoningEffort !== undefined && !efforts.includes(reasoningEffort)) refuseArgument('reasoningEffort', TEXT.effort(efforts))
      return Object.freeze({ agent, model, reasoningEffort })
    },
    /** Sets a new session's agent, before its first message: the plugin keeps an agent for good from then on. */
    async bind(sessionId, { agent, model, reasoningEffort }) {
      const { method, modelSeparator } = PLUGIN
      await channel.call(method.bind, { dshSessionId: sessionId, agentId: agent })
      if (model !== undefined) await channel.call(method.model, { dshSessionId: sessionId, modelId: agent + modelSeparator + model })
      if (reasoningEffort !== undefined) await channel.call(method.effort, { dshSessionId: sessionId, effort: reasoningEffort, agentId: agent })
    },
  })
}

/** Whether an outside agent runs this live session, now: a session can be switched to another preset before its first turn. */
export function isExternal(ctx, session) {
  const now = ctx.get(HOST.projections)?.stateOf?.(session, HOST.presetProjection)
  return (typeof now === 'string' ? now : now?.agentPreset ?? session.header?.agentPreset) === PLUGIN.preset
}
