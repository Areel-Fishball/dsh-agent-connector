/**
 * Outside agents in this DSH, through the third-party plugin dsh-ntr (constants.js says how the two are tied): `agents_list`,
 * `agents_install`, `session_start`'s `agent`, and the way of their requests to the session's manager. It knows nothing of routing or MCP, so
 * whoever holds a DSH's context can open it (`openExternalAgents`).
 */
import { REFUSAL } from '../../mcp-schema/index.js'
import { ArgumentRefusal, diagnosticOf } from '../errors.js'
import { openChannel } from './channel.js'
import { REQUESTS, TEXT } from './constants.js'
import { createPlugin } from './plugin.js'
import { createRequests } from './requests.js'

/** The version of the running DSH, as DSH itself tells plugins; undefined for one that cannot say. */
async function runningDsh() {
  try { return (await import('@deepseek-ai/dsh-app-boot')).getDshRuntimeVersion() } catch { return undefined }
}

/** @param ctx - the row's context @param deps - `{logger}` */
export async function openExternalAgents(ctx, { logger }) {
  const channel = openChannel(ctx)
  const plugin = createPlugin(ctx, { channel, dshVersion: await runningDsh(), logger })
  return Object.freeze({
    list: plugin.list,
    install: plugin.install,
    /**
     * What session_start's arguments come to where the owner has chosen an agent as this DSH's default model (the DSH setting
     * `agent-default-model`, with the plugin's own provider): a start that names neither an agent nor a model runs on that agent.
     */
    withDefault: (args) => (args.agent === undefined && args.model === undefined ? { ...args, ...plugin.defaultChoice(args) } : args),
    /** session_start with an `agent`, for session-port.js: what it checks before anything is made, and what it does to the new session. */
    forStart(choice) {
      let checked
      return Object.freeze({
        async check() { checked = await plugin.checked(choice) },
        async bind(sessionId) {
          try { await plugin.bind(sessionId, checked) } catch (error) {
            logger.warn(REQUESTS.log.notBound, sessionId, diagnosticOf(error))
            await ctx.workspaceRegistry.archiveSession(sessionId).catch(() => {})
            throw new ArgumentRefusal(REFUSAL.conflict, TEXT.notBound)
          }
        },
      })
    },
    /** Starts passing on what the agents of managed sessions ask (requests.js); @returns `{close}` */
    follow: (deps) => (channel === undefined ? { close() {} } : createRequests(ctx, { ...deps, channel, logger })),
  })
}
