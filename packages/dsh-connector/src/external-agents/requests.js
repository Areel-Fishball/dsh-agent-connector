/**
 * What outside agents ask while they work, for the sessions that an agent manages: their permission requests and questions go the way
 * of a DSH's own, to the session's manager (domain/permissions.js, questions.js), and the answers go back through the plugin.
 *
 * The plugin holds such a request until somebody answers it, and offers no event of it in the process, so its list is read once a second
 * while a managed session of an outside agent runs. A session that nobody manages is left to the plugin's own card. That card
 * shows for a managed one too, and the first answer wins: a request that is gone from the list was answered or ended there.
 * A reason given with a rejection has no way to the agent: it hears only that the call was refused.
 */
import { diagnosticOf } from '../errors.js'
import { rootSessionOf } from '../session-info.js'
import { APPROVAL, QUESTION } from '../domain/constants.js'
import { HOST, PLUGIN, REQUESTS, TEXT } from './constants.js'
import { describeCall } from './call.js'
import { declineOf, questionsOf } from './forms.js'
import { isExternal } from './plugin.js'

const { log: LOG } = REQUESTS
/** An abort that ends the request itself and not only its call (questions.js `isTurnCancel`). */
const GONE = Object.freeze({ [QUESTION.turnCauseKind]: 'external-request-gone' })

/**
 * @param ctx - the row's context
 * @param deps.channel - channel.js
 * @param deps.managedSessions - `() => iterable of session ids` somebody manages
 * @param deps.managerOf - `(sessionId) => principal | undefined`
 * @param deps.askPermission - permissions.js `ask`
 * @param deps.askQuestion - questions.js `ask`
 * @param deps.deliver - `(sessionId, text) => Promise`: a message into the session
 */
export function createRequests(ctx, { channel, managedSessions, managerOf, askPermission, askQuestion, deliver, logger }) {
  const warn = (line) => (error) => logger.warn('%s (%s)', line, diagnosticOf(error))
  /** The plugin's request id → `{manager, controller}`, from its offer until it is gone from the plugin's list. */
  const seen = new Map()
  const drop = (id) => {
    seen.get(id)?.controller.abort(GONE)
    seen.delete(id)
  }

  /** Where the session works now, by DSH's own policy: a managed session's worktree, once it entered it. */
  const folderOf = (session) => {
    try { return ctx.get(HOST.sandbox)?.resolve({ session }).workspaceRoot } catch { return undefined }
  }

  async function decide(view, sessionId, session, signal) {
    const external = view.program ?? PLUGIN.package
    const form = questionsOf(view)
    if (form !== undefined) {
      const { answers } = await askQuestion({ agent: { id: view.dshSessionId, session }, questions: form.questions, external, signal })
      const reply = form.reply(answers)
      if (reply !== undefined) return channel.call(reply.method, reply.payload)
      const { method, payload } = declineOf(view)
      await channel.call(method, payload)
      return deliver(sessionId, answers.flatMap(({ selected, custom }) => [...selected, ...(custom === undefined ? [] : [custom])]).join('\n'))
    }
    const optionOf = (kind) => view.options.find((option) => option.kind === kind)?.optionId
    const allow = optionOf(PLUGIN.option.allowOnce)
    const call = describeCall(view, folderOf(session))
    const outcome = await askPermission({
      sessionId, session, callId: view.toolCall?.toolCallId, ...call, assess: () => describeCall(view, folderOf(session)).assessment,
      reason: view.reason, external, canAllow: allow !== undefined, signal,
    })
    // Nobody manages it any more: the plugin's card is all there is.
    if (outcome === undefined) return undefined
    // Without a choice to refuse this one call the plugin is told none, which ends the request.
    return channel.call(PLUGIN.method.allow, { requestId: view.requestId, optionId: outcome === APPROVAL.outcome.allowedOnce ? allow : optionOf(PLUGIN.option.rejectOnce) })
  }

  function offer(view, sessionId, session, manager) {
    const controller = new AbortController()
    const { signal } = controller
    seen.set(view.requestId, { manager, controller })
    decide(view, sessionId, session, signal).catch((error) => {
      if (signal.aborted) return
      warn(LOG.answerFailed)(error)
      // Offered again with the next reading, if it is still there.
      seen.delete(view.requestId)
    })
  }

  async function read() {
    const { permissions, elicitations } = await channel.call(PLUGIN.method.pending)
    const views = new Map([...permissions, ...elicitations].filter(({ dshSessionId }) => dshSessionId !== undefined).map((view) => [view.requestId, view]))
    for (const [id, { manager }] of seen) {
      const view = views.get(id)
      if (view === undefined || managerOf(rootSessionOf(ctx, view.dshSessionId)) !== manager) drop(id)
    }
    for (const [id, view] of views) {
      const sessionId = rootSessionOf(ctx, view.dshSessionId)
      const session = ctx.sessions.get(view.dshSessionId)
      const manager = managerOf(sessionId)
      if (!seen.has(id) && manager !== undefined && session !== undefined) offer(view, sessionId, session, manager)
    }
  }

  /** Whether any managed session may be waiting: an outside agent runs it and its turn goes on. */
  const isWorking = () => [...managedSessions()].some((id) => {
    const agent = ctx.agents.get(id)
    return agent?.status === HOST.running && isExternal(ctx, agent.session)
  })
  let reading = false
  let failed = false
  async function tick() {
    if (reading || ctx.get(PLUGIN.service) === undefined || (seen.size === 0 && !isWorking())) return
    reading = true
    try {
      await read()
      failed = false
    } catch (error) {
      // Once for a plugin that stays away, not once a second.
      if (!failed) warn(LOG.pollFailed)(error)
      failed = true
    } finally { reading = false }
  }
  const timer = setInterval(() => { void tick() }, REQUESTS.pollMs)
  timer.unref?.()

  return Object.freeze({
    close() {
      clearInterval(timer)
      for (const id of [...seen.keys()]) drop(id)
    },
  })
}
