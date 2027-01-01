/** Test-only worker extension for the WORKTREE-SYS rows: where DSH itself says that a session works (its working-directory service). Nothing is changed. */
export function ops({ ctx, agentOf }) {
  return {
    async worktreeDirectory({ sessionId }) { return ctx.get('workingDirectory').get((await agentOf(sessionId)).session) },
    /** What DSH does before every turn: the directory, or the original one when that is gone. */
    async worktreeEnsure({ sessionId }) { return ctx.get('workingDirectory').ensure(await agentOf(sessionId)) },
  }
}
