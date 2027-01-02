/**
 * Test-only worker extension for the row about Fishball's own sessions (`OWN-SESSIONS`): a request to DSH's model service that the plugin answers, as a
 * plugin beside it makes one, and the plugin's own one-shot answer; and DSH's default model. The worktree extension's op comes along, since a world takes one extension.
 */
import { randomUUID } from 'node:crypto'
import { ops as worktreeOps } from '../wire/worktree-extension.mjs'

async function collect(stream) {
  const chunks = []
  for await (const chunk of stream) chunks.push(chunk)
  return chunks
}
export function ops(deps) {
  const { ctx } = deps
  const provider = 'acp'
  return {
    ...worktreeOps(deps),
    /** `text`: a new prompt; without it the conversation goes on after a tool's result. */
    async ownStream({ model, sessionId, text }) {
      const user = { id: randomUUID(), role: 'user', content: [{ type: 'text', text: text ?? '' }], source: { kind: 'user' } }
      const messages = text !== undefined ? [user] : [user, { id: randomUUID(), role: 'assistant', content: [], source: { kind: 'model', provider, model } },
        { id: randomUUID(), role: 'tool', toolCallId: 'own', content: [], source: { kind: 'tool', callId: 'own' } }]
      return collect(ctx.get('llm').stream({ provider, model, sessionId, messages, signal: AbortSignal.timeout(30_000) }))
    },
    async ownModel({ model }) { return ctx.get('llm').resolveModelInfo(provider, model) },
    /** Answers DSH's default model; `next` is what its service says from then on. The world's home patch holds that setting, and DSH saves none that a patch holds. */
    async defaultModel({ next }) {
      const service = ctx.get('agentDefaultModel')
      if (next !== undefined) service.currentSelection = () => ({ ...next })
      return service.currentSelection()
    },
    async oneShot(request) { return collect(ctx.get('ntrLlm').stream(request)) },
  }
}
