/**
 * The one rule by which an outside agent's request is low risk (the owner, 2026-12-27: the managing agent decides these, although no
 * sandbox holds an allowed call and a test may do anything): reading and editing files of the session's folder, and the tests, builds and
 * local commits that the rules for a DSH's own request (domain/assess.js) let pass in its folder. Those rules are asked in the call's
 * true mode, so what they find besides that mode is all there is to find: anything leaves the call high. Then every path is
 * followed: a link that leads out of the folder is outside.
 */
import fs from 'node:fs'
import path from 'node:path'
import { ARGUMENTS_STATUS, ASSESSMENT } from '../../mcp-schema/index.js'
import { ASSESS, assessCall, splitCommand } from '../domain/assess.js'
import { REQUESTS } from './constants.js'

const NO_PATH = 'ENAMETOOLONG'
/** Git's own files hold what git runs (its hooks, its configuration): editing them is no plain edit. */
const GIT = '.git'

/** Where `name` leads, all links followed as the system does it (realpathSync alone folds `link/..` as text); what is not there yet counts by the folder it would be in. A link that leads nowhere throws. */
function realOf(name) {
  try { return fs.realpathSync.native(name) } catch (error) {
    if (path.dirname(name) === name || fs.lstatSync(name, { throwIfNoEntry: false }) !== undefined) throw error
    return path.join(realOf(path.dirname(name)), path.basename(name))
  }
}

/** Whether `name` leads into the folder `root` (itself followed already), and not to a credential there; `edits`: nor to a file of git's. */
function leadsInto(root, name, edits = false) {
  try {
    const relative = path.relative(root, realOf(name))
    const steps = relative.split(path.sep)
    return !path.isAbsolute(relative) && steps[0] !== '..' && !ASSESS.sensitivePath.test(relative) && !(edits && steps.includes(GIT))
  } catch (error) { return error.code === NO_PATH }
}

/**
 * @param {{toolName: string, args: object, folder: string, workdir?: string, mode: string}} call the request as DSH's own tool of that kind
 *   (bash, read) would take it; `folder`: the session's; `workdir`: where it runs, when not there
 */
export function staysInFolder({ toolName, args, folder, workdir = folder, mode }) {
  const isShell = toolName === REQUESTS.tool.shell
  const { labels, blocked } = assessCall({ toolName, args: { status: ARGUMENTS_STATUS.complete, value: isShell ? { ...args, workdir, description: '' } : args }, mode, root: folder })
  if (blocked !== undefined || labels.some((label) => label !== ASSESSMENT.label.fullAccess)) return false
  // Every word is followed, whatever it is to its program: one that is no path leads into the folder too.
  const named = isShell ? splitCommand(args.command).programs.flatMap(({ words }) => words.map(({ text }) => text)).filter((word) => !word.startsWith('-')) : [args.file_path]
  if (!isShell && !path.isAbsolute(args.file_path)) return false
  try {
    const root = realOf(folder)
    return [workdir, ...named.map((name) => path.resolve(workdir, name))].every((name) => leadsInto(root, name))
  } catch { return false }
}

/** Whether an edit stays in the session's `folder`: `files`, the ones it names, each as a whole path; `words`, its other arguments, followed like a shell's. */
export function editsInFolder({ files, words, folder }) {
  try {
    const root = realOf(folder)
    return files.length > 0 && files.every(path.isAbsolute) && [...files, ...words.map((word) => path.resolve(folder, word))].every((name) => leadsInto(root, name, true))
  } catch { return false }
}
