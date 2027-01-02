/**
 * What an outside agent asks to do, in the words the connector judges and shows a call in (domain/assess.js). An agent tells its call as
 * ACP does: a kind, and the arguments as its own tool takes them, which differ by agent. A shell command and the reading of a file are
 * told as DSH's own `bash` and `read` would take them; every other call keeps its own name and arguments. An edit says which files it
 * touches where ACP has it: in its arguments, its locations and its changes.
 *
 * No sandbox of DSH's holds such a call, so each is high risk, but for the plain work in the session's own folder (own-folder.js).
 */
import { ASSESSMENT } from '../../mcp-schema/index.js'
import { assessCall } from '../domain/assess.js'
import { argumentsText } from '../domain/call-log.js'
import { GRANT } from '../domain/constants.js'
import { defined } from '../domain/support.js'
import { REQUESTS } from './constants.js'
import { editsInFolder, staysInFolder } from './own-folder.js'

const { tool: TOOL, kind: KIND } = REQUESTS
const mode = GRANT.fullAccess.mode
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
/** What the rules say of a call only because of its mode, or because of how its agent words it. */
const NO_DANGER = Object.freeze([ASSESSMENT.label.fullAccess, ASSESSMENT.label.unknown])

/** A command as the shell reads it: a text, or the words of `bash -lc <text>`. */
function commandOf(command) {
  if (typeof command === 'string') return command
  return Array.isArray(command) && command.length === 3 && REQUESTS.shellCall.test(command.slice(0, 2).join(' ')) && typeof command[2] === 'string' ? command[2] : undefined
}
const firstText = (input, names) => names.map((name) => input[name]).find((value) => typeof value === 'string')

/** What an edit names: its files, and its other one-line arguments, each of which may be one more. */
const editOf = ({ locations, content }, input) => ({
  files: [...REQUESTS.fileKeys.map((name) => input[name]), ...(locations ?? []).map(({ path }) => path), ...(content ?? []).filter(({ type }) => type === REQUESTS.change).map(({ path }) => path)].filter((file) => file !== undefined),
  words: Object.entries(input).filter(([name, value]) => !REQUESTS.editTexts.includes(name) && typeof value === 'string' && !value.includes('\n')).map(([, value]) => value),
})

/** `{toolName, value, workdir?, plain, edit?}`; `plain`: the call holds nothing that is not told here. */
function readCall({ toolName, toolCall = {} }) {
  const input = isObject(toolCall.rawInput) ? toolCall.rawInput : {}
  const only = (...known) => Object.keys(input).every((key) => known.flat().includes(key))
  const command = toolCall.kind === KIND.execute ? commandOf(input[REQUESTS.commandKey]) : undefined
  if (command !== undefined) {
    const workdir = firstText(input, REQUESTS.directory)
    return {
      toolName: TOOL.shell, workdir, plain: only(REQUESTS.commandKey, REQUESTS.directory, REQUESTS.notes),
      // DSH's shell call always has a description; without one the rules take it for a shell that keeps its state.
      value: defined({ description: typeof input.description === 'string' ? input.description : '', command, workdir }),
    }
  }
  const file = toolCall.kind === KIND.read ? firstText(input, REQUESTS.fileKeys) : undefined
  if (file !== undefined) return { toolName: TOOL.read, plain: only(REQUESTS.fileKeys, REQUESTS.readNotes), value: { file_path: file } }
  // An agent that gives no arguments still says what it touches: its files and the change itself.
  const value = Object.keys(input).length > 0 ? input : defined({ title: toolCall.title, files: toolCall.locations?.map(({ path }) => path), change: toolCall.content })
  const edit = toolCall.kind === KIND.edit ? editOf(toolCall, input) : undefined
  return { toolName: typeof toolName === 'string' && toolName !== '' ? toolName : REQUESTS.fallbackTool, plain: edit !== undefined, value, edit }
}

/**
 * @param view - the plugin's pending permission request: `{toolName, toolCall}`
 * @param {string} [folder] - where the session works
 * @returns `{toolName, args: {text, status, value}, assessment}`
 */
export function describeCall(view, folder) {
  const { toolName, value, workdir, plain, edit } = readCall(view)
  const args = { ...argumentsText(JSON.stringify(value), REQUESTS.argumentsBytes), value }
  const judged = assessCall({ toolName, args, mode, root: workdir ?? folder })
  const isLow = plain && folder !== undefined && judged.blocked === undefined && judged.labels.every((label) => NO_DANGER.includes(label))
    && (edit === undefined ? staysInFolder({ toolName, args: value, folder, workdir, mode }) : editsInFolder({ ...edit, folder }))
  const assessment = isLow ? Object.freeze({ ...judged, risk: ASSESSMENT.risk.low, labels: judged.labels.filter((label) => label !== ASSESSMENT.label.unknown) }) : judged
  return { toolName, args, assessment }
}
