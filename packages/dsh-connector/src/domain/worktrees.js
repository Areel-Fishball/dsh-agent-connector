/**
 * Worktrees for sessions (mcp-schema README, WORKTREES): `session_start`'s `worktree` and `worktree_close`. worktree.js does the
 * Git work on this DSH's own computer; DSH's working-directory service moves the new session there, so it stays in its
 * workspace, its sandbox follows, and it is there again after a restart.
 */
import { stat } from 'node:fs/promises'
import { sep } from 'node:path'
import { REFUSAL } from '../../mcp-schema/index.js'
import { OPTIONAL_SERVICE } from '../constants.js'
import { ArgumentRefusal, RefusalError, diagnosticOf } from '../errors.js'
import { WORKTREES } from './constants.js'
import { closeWorktree, openWorktree, WORKTREE, WorktreeError } from './worktree.js'

/** Git's own reason goes to the caller, who named the folder; any other failure is `operation-failed`. */
const refusing = (run, text) => run.catch((error) => { throw error instanceof WorktreeError ? new ArgumentRefusal(REFUSAL.conflict, text(error.message)) : error })

/** DSH's own rule that lets a session in a linked worktree commit: the repository's Git directory lies outside the worktree. Without it a commit asks for approval. */
export async function grantGitDirectory(ctx, logger) {
  // Without it no session is ever moved into one.
  if (ctx.get(OPTIONAL_SERVICE.workingDirectory) === undefined) return
  try { await ctx.plugin(await import('@deepseek-ai/dsh-sandbox-policy-git')) } catch (error) { logger.warn(WORKTREES.log.noGrant, diagnosticOf(error)) }
}

const isInPool = (path) => path.includes(sep + WORKTREE.pool.join(sep) + sep)
/**
 * A managed session whose worktree is gone stops: DSH would let it go on in the folder it was started for, which is the owner's own
 * checkout (the owner, 2027-01-01). A move to a named folder is the caller's choice and passes. @returns the listener's disposer
 */
export const keepOutOfCheckout = (ctx, isManaged) => ctx.on('working-directory/access', async ({ agent, path }, next) => {
  if (path === null && isManaged(agent.session.id)) {
    const directory = ctx.get(OPTIONAL_SERVICE.workingDirectory).get(agent.session)
    if (isInPool(directory) && !(await stat(directory).catch(() => undefined))?.isDirectory()) throw new Error(WORKTREES.text.gone(directory))
  }
  return next()
})

/** @param ctx - the row's context (`workingDirectory`, `sessionController`, `workspaceRegistry`) */
export function createWorktrees(ctx, logger) {
  return Object.freeze({
    /**
     * The worktree `name` for a session in `folder`, as session_start answers it, or undefined when there is no repository to make one of.
     * @throws RefusalError `feature-off` on a DSH that cannot move a session; ArgumentRefusal `conflict` when Git refuses
     */
    async open(folder, name) {
      if (ctx.get(OPTIONAL_SERVICE.workingDirectory) === undefined) throw new RefusalError(REFUSAL.featureOff)
      const opened = await refusing(openWorktree(folder, name), WORKTREES.text.notOpened)
      if (opened === undefined) return undefined
      const { from, ...rest } = opened
      return Object.freeze({ ...rest, ...(from === null ? {} : { from }) })
    },
    /** Moves a session that has done nothing yet; one that cannot be moved is put away, since it would work in the checkout itself. */
    async enter(sessionId, { folder }) {
      try {
        const { agent } = await ctx.sessionController.resolveAgent(sessionId)
        await ctx.get(OPTIONAL_SERVICE.workingDirectory).set(agent, folder)
      } catch (error) {
        logger.warn(WORKTREES.log.notEntered, sessionId, diagnosticOf(error))
        await ctx.workspaceRegistry.archiveSession(sessionId).catch(() => {})
        throw new ArgumentRefusal(REFUSAL.conflict, WORKTREES.text.notEntered)
      }
    },
    close: ({ repository, worktree: name, merge, message }) => refusing(closeWorktree({ repository, name, merge, message }), WORKTREES.text.notClosed),
  })
}
