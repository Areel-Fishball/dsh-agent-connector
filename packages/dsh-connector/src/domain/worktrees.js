/**
 * Worktrees for sessions (mcp-schema README, WORKTREES): `session_start`'s `worktree` and `worktree_close`. worktree.js does the
 * Git work on this DSH's own computer; DSH's working-directory service moves the new session there, so it stays in its
 * workspace, its sandbox follows, and it is there again after a restart.
 */
import { REFUSAL } from '../../mcp-schema/index.js'
import { OPTIONAL_SERVICE } from '../constants.js'
import { ArgumentRefusal, RefusalError, diagnosticOf } from '../errors.js'
import { WORKTREES } from './constants.js'
import { closeWorktree, openWorktree, WorktreeError } from './worktree.js'

/** Git's own reason goes to the caller, who named the folder; any other failure is `operation-failed`. */
const refusing = (run, text) => run.catch((error) => { throw error instanceof WorktreeError ? new ArgumentRefusal(REFUSAL.conflict, text(error.message)) : error })

/** DSH's own rule that lets a session in a linked worktree commit: the repository's Git directory lies outside the worktree. Without it a commit asks for approval. */
export async function grantGitDirectory(ctx, logger) {
  // Without it no session is ever moved into one.
  if (ctx.get(OPTIONAL_SERVICE.workingDirectory) === undefined) return
  try { await ctx.plugin(await import('@deepseek-ai/dsh-sandbox-policy-git')) } catch (error) { logger.warn(WORKTREES.log.noGrant, diagnosticOf(error)) }
}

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
