// WORKTREE-* (src/domain/worktree.js: one Git worktree per name and repository); see cases.mjs.
// Registered once per DSH version of the run, like every suite; the module itself uses Node and Git alone.
import { forEachVersion } from 'dsh-connector-test-helpers/cases'
import { registerWorktreeCases } from './cases.mjs'

forEachVersion((version) => registerWorktreeCases(version))
