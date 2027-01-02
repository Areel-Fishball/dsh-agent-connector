/**
 * The connector's own judgement of a permission request and its safe description (APPROVAL-CARD; mcp-schema ASSESSMENT):
 * what the call does, how risky it is, and its arguments. Made from the call DSH holds, never from
 * what a session says about it, and the one place risk is told: grants, the settlement's record and the managing agent's
 * card all read this. Pure; it never throws.
 *
 * It is no shell interpreter. It recognises what it can split with certainty, and only a call understood in full, or one of
 * the owner's everyday commands (ASSESS.everyday), is low: anything else is unknown, which counts as high. A missed danger therefore costs a highlight, never an approval. A known
 * limit: a name is judged as written, so a symlink, or a program an earlier command replaced, is not seen through.
 */
import path from 'node:path'
import { ARGUMENTS_STATUS, ASSESSMENT } from '../../mcp-schema/index.js'
import { GRANT } from './constants.js'

const { risk: RISK, label: LABEL, mark: MARK, blocked: BLOCKED } = ASSESSMENT

const ESCALATION_TAKES = Object.freeze(['sandbox_permissions', 'justification'])
const SHELL_TAKES = Object.freeze(['command', 'description', 'timeoutMs', 'workdir', 'run_in_background', ...ESCALATION_TAKES])
export const ASSESS = Object.freeze({
  /** The reason DSH itself gives an escalation to full access (dsh-sandbox approveEscalation); the session's words follow it. */
  fullAccessReason: 'escalate sandbox to danger-full-access',
  argument: Object.freeze({ mode: 'sandbox_permissions', workdir: 'workdir', description: 'description', host: 'host' }),
  /** Declared arguments that are not shown as facts: the model's prose, and what the mode already says. */
  notShown: Object.freeze(['description', 'justification', 'sandbox_permissions']),
  /**
   * What DSH's own tools declare, for a call whose registry entry cannot be read (a tool called from a program). Known limit:
   * there, a persistent shell that replaces DSH's own `bash` reads as the one-shot one.
   */
  takes: Object.freeze({
    bash: Object.freeze([...SHELL_TAKES]), pwsh: Object.freeze([...SHELL_TAKES]), terminal_send: Object.freeze(['sessionId', 'text', 'submit', 'run_in_background']),
    read: Object.freeze(['file_path', 'offset', 'limit']), read_image: Object.freeze(['file_path']), glob: Object.freeze(['pattern', 'path']),
    write: Object.freeze(['file_path', 'content', ...ESCALATION_TAKES]), edit: Object.freeze(['file_path', 'old_string', 'new_string', 'replace_all', ...ESCALATION_TAKES]),
    apply_patch: Object.freeze(['input', ...ESCALATION_TAKES]), run_code: Object.freeze(['code', 'description', 'timeoutMs', ...ESCALATION_TAKES]),
  }),
  /** The modes a call can be told to be low in. */
  modes: Object.freeze(['read-only', 'workspace-write', 'danger-full-access']),
  /** The shell tool that can be told to be low, and the arguments it can be told to be low with. */
  oneShot: Object.freeze({ name: 'bash', arguments: Object.freeze(['command', 'timeoutMs', 'workdir']) }),
  /** The tool that runs a program of the session's own in its directory. */
  program: 'run_code',
  /** DSH's file tools: the path argument, and either the arguments of one that only reads or what one that writes does. */
  fileTool: Object.freeze({
    read: Object.freeze({ path: 'file_path', reads: Object.freeze(['file_path', 'offset', 'limit']) }),
    read_image: Object.freeze({ path: 'file_path', reads: Object.freeze(['file_path']) }),
    glob: Object.freeze({ path: 'path', optional: true, reads: Object.freeze(['path', 'pattern']) }),
    write: Object.freeze({ path: 'file_path', label: LABEL.overwrite }),
    edit: Object.freeze({ path: 'file_path', label: LABEL.overwrite }),
  }),
  patch: Object.freeze({ tool: 'apply_patch', argument: 'input', header: /^\*\*\* (?:(Add|Delete|Update) File|Move to): (.*)$/gm, label: Object.freeze({ Delete: LABEL.delete, Update: LABEL.overwrite }) }),
  /** Programs that only print, and the short options that make one of them read more than its words name. */
  readOnly: Object.freeze({ cat: '', ls: '', head: '', tail: '', wc: '', stat: '', du: '', pwd: '', echo: '', grep: 'rRfd' }),
  /**
   * Tests, builds and local commits: low risk by the owner's choice (2026-12-24, question-32569257), although a script or a git
   * hook may do more. The whole command, alone, exactly so: another option, variable, program or redirect makes it unknown.
   * `paths` must lie in the session's directory, as written: git and node expand a pattern themselves. White space inside a word is ~ here.
   * No `git add -A`, `--all` or `-u` and no `git commit -a`: from a subfolder they reach the whole repository.
   */
  everyday: Object.freeze([
    /^(?:npm|pnpm|yarn|bun)(?: run)? (?:test|build|lint|check|typecheck)$/, /^node --test(?<paths>(?: [^ @[-][^ []*)*)$/, /^tsc(?: --noEmit)?(?: -p(?<paths> [^ @-][^ ]*))?$/,
    /^(?:python3? -m )?pytest(?: -[qvx]+)*(?<paths>(?: [^ @-][^ ]*)*)$/, /^make(?: (?:all|build|test|check|lint))?$/, /^cargo (?:build|test|check|clippy)(?: --release)?$/, /^go (?:build|test|vet)(?: \.\/\.\.\.)?$/,
    /^git add (?<paths>[^ :*?[\\-][^ *?[\\]*(?: [^ :*?[\\-][^ *?[\\]*)*)$/, /^git commit(?: -[qs]+)*(?: (?:-m|--message) [^ ]+)+$/,
  ]),
  /** Its words are printed, not opened. */
  prints: 'echo',
  /** Words before the program that matters; the first group changes who runs it. */
  elevates: Object.freeze(['sudo', 'doas', 'su']),
  wrappers: Object.freeze(['env', 'nohup', 'time', 'nice', 'command', 'exec', 'xargs', 'then', 'do', 'else', '{', '!']),
  assignment: /^[A-Za-z_]\w*\+?=/,
  nullDevice: '/dev/null',
  descriptor: /^(?:\d+|-)$/,
  /** Credential stores and files by name, wherever they are. */
  sensitivePath: /(?:^|[\\/=@:])(?:\.(?:ssh|aws|gnupg|kube|docker|dsh|netrc|npmrc|pypirc|git-credentials|env(?:rc|\.[\w.-]+)?)|id_(?:rsa|dsa|ecdsa|ed25519)|credentials(?:\.\w+)?|Keychains|[\w.-]+\.(?:pem|key|p12|pfx|keychain(?:-db)?))(?=$|[\\/])/i,
})

const isJson = (value) => { try { return JSON.stringify(value) !== undefined } catch { return false } }
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

// ---------------------------------------------------------------- what a program does

/** Whether args hold one of the long options or short letters. */
const has = (args, letters, long) => args.some((arg) => (arg.startsWith('--') ? long.some((name) => arg === name || arg.startsWith(name + '=')) : arg.startsWith('-') && [...arg].some((letter) => letters.includes(letter))))
const operands = (args) => args.filter((arg) => !arg.startsWith('-'))
const oneOf = (...names) => (value) => names.includes(value)
/** git's arguments without its global options, so the first one left is the subcommand. */
const gitArgs = (args) => (args[0]?.startsWith('-') ? gitArgs(args.slice(['-C', '-c'].includes(args[0]) ? 2 : 1)) : args)
const gitDoes = (name, args, ...subcommands) => name === 'git' && subcommands.includes(gitArgs(args)[0])
/** A label only adds a highlight, so curl's options are read by their look: sending data, or a method that is not a read. */
const SENDS = /(?:^| )(?:-[a-zA-Z]*[TFd]|--(?:upload-file|form|data|json)|(?:-[a-zA-Z]*X|--request)(?![ =]?(?:GET|HEAD|get|head)\b))/
const isPackager = oneOf('npm', 'pnpm', 'yarn', 'bun')

/** What a program and its arguments are known to do; every rule that fits applies. */
const RULES = Object.freeze([
  [LABEL.recursiveDelete, (name, args) => name === 'rm' && has(args, 'rR', ['--recursive'])],
  [LABEL.delete, (name, args) => (name === 'rm' && !has(args, 'rR', ['--recursive'])) || oneOf('rmdir', 'unlink', 'shred')(name)
    || (name === 'find' && args.includes('-delete')) || gitDoes(name, args, 'clean')],
  [LABEL.overwrite, (name, args) => name === 'truncate' || (name === 'tee' && !has(args, 'a', ['--append']))
    || (name === 'dd' && args.some((arg) => arg.startsWith('of='))) || (gitDoes(name, args, 'reset') && args.includes('--hard'))],
  [LABEL.publish, (name, args) => gitDoes(name, args, 'push') || ((isPackager(name) || name === 'cargo') && operands(args)[0] === 'publish')
    || (name === 'docker' && operands(args)[0] === 'push') || (name === 'gh' && oneOf('release', 'pr', 'gist')(operands(args)[0]) && operands(args)[1] === 'create')],
  [LABEL.upload, (name, args) => (name === 'curl' && SENDS.test(args.join(' ')))
    || (oneOf('scp', 'rsync')(name) && /^[^/\s]+:/.test(operands(args).at(-1) ?? ''))],
  [LABEL.system, (name, args) => oneOf('chmod', 'chown', 'launchctl', 'systemctl', 'crontab')(name) || (oneOf('brew', 'apt', 'apt-get')(name) && operands(args)[0] === 'install')
    || (isPackager(name) && oneOf('install', 'i', 'add')(operands(args)[0]) && has(args, 'g', ['--global']))],
])

// ---------------------------------------------------------------- splitting a command

const OPERATOR = /&>>?|<<-?(?!<)|<<<|>>|>\||>&|<&|<>|&&|\|\||\|&|[;&|<>()\n]/y
const REDIRECT = Object.freeze({ overwrites: Object.freeze(['>', '>|', '&>', '>&']), all: /^(?:&>|[<>])/ })
/** Separators whose sides are simply run one after another; any other makes the command more than a list of programs. */
const JOINS = Object.freeze(['|', '&&', '||', ';', '\n'])
/** Joins that need a program on both sides. */
const PAIRS = Object.freeze(['|', '&&', '||'])
const HEREDOC = /^<<-?$/
// Bash splits words at these alone; any other white space is part of a word.
const BLANK = /[ \t]/
const WORD_END = /[ \t\n;&|<>()]/
/** What a backslash escapes inside double quotes (a newline: both vanish); before anything else it stays. */
const ESCAPED_IN_QUOTES = /[$`"\\\n]/
/** Unquoted characters the shell expands. */
const EXPANDS = /[$`*?[\]{}]/

/** The word at start: its text unquoted, its end, and whether it is plain, i.e. the shell runs exactly that text. */
function wordAt(command, start) {
  let text = ''
  let plain = command[start] !== '~' && command[start] !== '#'
  let at = start
  while (at < command.length && !WORD_END.test(command[at])) {
    const char = command[at]
    if (char === '\\') {
      if (command[at + 1] !== '\n') text += command[at + 1] ?? ''
      at += 2
    } else if (char === "'" || char === '"') {
      let end = at + 1
      while (end < command.length && command[end] !== char) {
        if (char === '"' && command[end] === '\\' && ESCAPED_IN_QUOTES.test(command[end + 1] ?? '')) {
          end++
          if (command[end] === '\n') { end++; continue }
        } else if (char === '"' && /[$`]/.test(command[end])) plain = false
        text += command[end++] ?? ''
      }
      if (end >= command.length) plain = false
      at = end + 1
    } else {
      if (EXPANDS.test(char)) plain = false
      text += char
      at++
    }
  }
  return { text, plain, start, end: Math.min(at, command.length) }
}

/** The programs of a shell command, each with its words and redirects, and whether anything beyond such a list was found. */
export function splitCommand(command) {
  const programs = [{ words: [], redirects: [] }]
  let simple = true
  let heredoc
  let pending = false
  const isEmpty = ({ words, redirects }) => words.length + redirects.length === 0
  let at = 0
  while (at < command.length) {
    const program = programs.at(-1)
    if (BLANK.test(command[at])) { at++; continue }
    // A comment: what bash skips is still read here, so nothing after it is certain.
    if (command[at] === '#') simple = false
    if (command.startsWith('\\\n', at)) { at += 2; continue }
    OPERATOR.lastIndex = at
    const operator = OPERATOR.exec(command)?.[0]
    if (operator === undefined) {
      const word = wordAt(command, at)
      program.words.push(word)
      at = word.end
      continue
    }
    const start = at
    at += operator.length
    if (REDIRECT.all.test(operator)) {
      // A number right before it is the descriptor it redirects, not an argument.
      const last = program.words.at(-1)
      if (last?.end === start && ASSESS.descriptor.test(last.text)) program.words.pop()
      while (BLANK.test(command[at] ?? '')) at++
      const target = wordAt(command, at)
      at = target.end
      program.redirects.push({ operator, target, start })
      if (HEREDOC.test(operator)) heredoc = target.text
    } else {
      if (!JOINS.includes(operator) || (isEmpty(program) && (pending || PAIRS.includes(operator)))) simple = false
      pending = PAIRS.includes(operator)
      programs.push({ words: [], redirects: [] })
      if (operator === '\n' && heredoc !== undefined) {
        // The body is data here: skipped, never read as commands.
        const lines = command.slice(at).split('\n')
        const body = lines.findIndex((line) => line.trim() === heredoc)
        at = body < 0 ? command.length : at + lines.slice(0, body + 1).join('\n').length
        heredoc = undefined
      }
    }
  }
  return { programs: programs.filter((program) => !isEmpty(program)), simple: simple && !(pending && isEmpty(programs.at(-1))) }
}

// ---------------------------------------------------------------- judging

/** The directory a call names, joined as DSH's bash does: here as text, since the system follows a symlink before its `..`; on another machine DSH folds a relative name itself. */
const hereIn = (root, name) => (name === undefined ? root : path.isAbsolute(name) ? name : root + path.sep + name)
const thereIn = (cwd, name = '') => (path.posix.isAbsolute(name) ? name : path.posix.join(cwd, name))
/** Whether name, read in directory, is a path inside root as written; one with `..` is not, for the same reason. */
function isInside({ root, workdir }, name) {
  if (typeof name !== 'string' || name.startsWith('~') || name.split(/[\\/]/).includes('..')) return false
  const relative = path.relative(root, path.resolve(workdir, name))
  return !path.isAbsolute(relative) && relative.split(path.sep)[0] !== '..'
}

/** Whether a program only prints what its literal words name inside the session's directory. */
function onlyReads(place, [program, ...args]) {
  if (!Object.hasOwn(ASSESS.readOnly, program.text) || ![program, ...args].every(({ plain }) => plain)) return false
  if (program.text === ASSESS.prints) return true
  return args.every(({ text }) => (text.startsWith('-')
    ? !text.startsWith('--') && !text.includes('/') && !has([text], ASSESS.readOnly[program.text]) : isInside(place, text)))
}

/** Whether a command is exactly one of the everyday ones (ASSESS.everyday), on paths inside the session's directory. */
function isEveryday(place, words) {
  if (!words.every(({ plain }) => plain)) return false
  const written = words.map(({ text }) => text.replace(/\s/g, '~') || '~').join(' ')
  return ASSESS.everyday.some((pattern) => {
    const match = pattern.exec(written)
    return match !== null && (match.groups?.paths ?? '').split(' ').filter(Boolean).every((name) => isInside(place, name) && !/\.\.|[\\{(*?]/.test(name))
  })
}

/** One program's findings: [label, span] each, and whether it was understood in full. */
function judgeProgram({ words, redirects }, place, alone) {
  const found = []
  const span = (from, to) => ({ start: from.start, end: to.end })
  let own = words
  let understood = true
  while (own.length > 0) {
    const [first] = own
    const elevates = ASSESS.elevates.includes(first.text)
    if (!elevates && !ASSESS.wrappers.includes(first.text) && !ASSESS.assignment.test(first.text)) break
    if (elevates) found.push([LABEL.system, first])
    else understood = false
    own = own.slice(1)
    while (own[0]?.text.startsWith('-')) own = own.slice(1)
  }
  for (const word of words) if (ASSESS.sensitivePath.test(word.text)) found.push([LABEL.credential, word])
  for (const { operator, target, start } of redirects) {
    const duplicates = operator === '>&' && ASSESS.descriptor.test(target.text)
    if (duplicates || (target.text === ASSESS.nullDevice && !HEREDOC.test(operator))) continue
    if (REDIRECT.overwrites.includes(operator)) found.push([LABEL.overwrite, { start, end: target.end }])
    if (!REDIRECT.overwrites.includes(operator) || !target.plain) understood = false
  }
  if (own.length > 0) {
    const name = path.basename(own[0].text)
    const args = own.slice(1).map(({ text }) => text)
    const labels = RULES.filter(([, applies]) => applies(name, args)).map(([label]) => label)
    for (const label of labels) found.push([label, span(own[0], own.at(-1))])
    // A known danger whose words the shell still expands is known by kind, not by what it touches.
    understood &&= labels.length > 0 ? own.every(({ plain }) => plain) : place !== undefined && own === words && (onlyReads(place, own) || (alone && redirects.length === 0 && isEveryday(place, own)))
  }
  return { found, understood }
}

/** The findings of a command (splitCommand's): judgeProgram's, over all of its programs. */
function judgeCommand({ programs, simple }, place) {
  const judged = programs.map((program) => judgeProgram(program, place, programs.length === 1))
  return { found: judged.flatMap(({ found }) => found), understood: simple && programs.length > 0 && judged.every(({ understood }) => understood) }
}

function judgePatch(patch) {
  const headers = [...patch.matchAll(ASSESS.patch.header)].map((match) => ({ kind: match[1], file: match[2], start: match.index, end: match.index + match[0].length }))
  const labelled = headers.filter(({ kind }) => Object.hasOwn(ASSESS.patch.label, kind))
  return { found: labelled.map(({ kind, start, end }) => [ASSESS.patch.label[kind], { start, end }]), understood: labelled.length > 0 && labelled.length === headers.length }
}

/** What the call does, by argument name: {field, found, understood}, or undefined for a tool this module does not know. */
function judgeCall(toolName, args, { takes, place, command }) {
  const own = (name) => (typeof args[name] === 'string' ? args[name] : '')
  // An argument the tool does not take, or one not known to be harmless, leaves a call not understood.
  const only = (known) => Object.keys(args).every((key) => known.includes(key) || (ASSESS.notShown.includes(key) && takes.includes(key)))
  if (command !== undefined) {
    const { name, arguments: known } = ASSESS.oneShot
    return { field: GRANT.commandArgument[toolName], ...judgeCommand(command, command.oneShot && toolName === name && only(known) ? place : undefined) }
  }
  if (toolName === ASSESS.patch.tool) return { field: ASSESS.patch.argument, ...judgePatch(own(ASSESS.patch.argument)) }
  if (toolName === ASSESS.program) return { field: 'code', found: [], understood: false }
  const file = Object.hasOwn(ASSESS.fileTool, toolName) ? ASSESS.fileTool[toolName] : undefined
  if (file === undefined) return undefined
  const all = { start: 0, end: own(file.path).length }
  const found = [...(file.label === undefined ? [] : [[file.label, all]]), ...(ASSESS.sensitivePath.test(own(file.path)) ? [[LABEL.credential, all]] : [])]
  const reads = file.reads !== undefined && place !== undefined && (file.optional === true || own(file.path) !== '') && only(file.reads)
    && file.reads.every((key) => ['undefined', 'number'].includes(typeof args[key]) || isInside(place, args[key]))
  return { field: file.path, found, understood: file.label !== undefined || reads }
}

// ---------------------------------------------------------------- showing

/** `spans` in order, overlapping or touching ones as one. */
function merged(spans) {
  const out = []
  for (const { start, end } of [...spans].sort((a, b) => a.start - b.start)) {
    if (out.length > 0 && start <= out.at(-1).end) out.at(-1).end = Math.max(out.at(-1).end, end)
    else out.push({ start, end })
  }
  return out
}

/** `text` cut into parts: what a risk was found in is marked. */
function partsOf(text, dangers) {
  const parts = []
  let at = 0
  const show = (to, mark) => {
    if (to > at) parts.push({ text: text.slice(at, to), ...mark })
    at = Math.max(at, to)
  }
  for (const { start, end } of merged(dangers)) {
    show(start)
    show(end, { mark: MARK.danger })
  }
  show(text.length)
  return parts
}

/** The arguments as shown, each as text. */
const shownFields = (args, { takes, judged, omit }) => Object.entries(args).filter(([name]) => !(omit.includes(name) && takes.includes(name))).map(([name, value]) => ({
  name, parts: partsOf(typeof value === 'string' ? value : JSON.stringify(value) ?? '', name === judged?.field ? judged.found.map(([, at]) => at) : []),
  ...(takes.includes(name) ? {} : { extra: true }),
}))

/**
 * @param {object} call
 * @param {string} call.toolName
 * @param {{status: string, value: unknown}} call.args call-log.js argumentsOf
 * @param {string} [call.mode] the sandbox mode the asking session runs in
 * @param {string} [call.root] the asking session's directory, when its calls run on this machine
 * @param {{id: string, cwd: string}} [call.host] the other machine they run on, and the directory there; nothing on it can be told to be low
 * @param {readonly string[]} [call.takes] the argument names the called tool declares; ASSESS.takes when not given
 * @param {string} [call.reason] the reason DSH states for the request
 * @returns the ASSESSMENT object of the request (mcp-schema shapes.js assessment)
 */
export function assessCall(call) {
  const { toolName, args, mode, root, host, reason } = call ?? {}
  const takes = Array.isArray(call?.takes) ? call.takes : (Object.hasOwn(ASSESS.takes, toolName) ? ASSESS.takes[toolName] : [])
  const complete = args?.status === ARGUMENTS_STATUS.complete && isObject(args.value) && isJson(args.value)
  const value = complete ? args.value : {}
  const given = (name) => (typeof value[name] === 'string' ? value[name] : undefined)
  const { mode: modeArgument, workdir: workdirArgument, description } = ASSESS.argument
  const requestedMode = given(modeArgument)
  // Told only where DSH acts on it: a mode the tool takes, and never a narrower one, since DSH only widens.
  const widens = takes.includes(modeArgument) && ASSESS.modes.indexOf(requestedMode) >= Math.max(0, ASSESS.modes.indexOf(mode))
  // Only a one-shot shell runs in the directory it names. DSH's other tools ignore one, so it is shown as what it is: an argument.
  const isShell = Object.hasOwn(GRANT.commandArgument, toolName)
  const oneShot = isShell && takes.includes(workdirArgument) && takes.includes(description) && given(description) !== undefined
  const isKnown = isShell ? oneShot : Object.hasOwn(ASSESS.fileTool, toolName) || [ASSESS.patch.tool, ASSESS.program].includes(toolName)
  const asked = oneShot ? given(workdirArgument) : undefined
  const hasRoot = typeof root === 'string' && path.isAbsolute(root)
  // A shell that keeps its state, and a tool this module does not know, run where nobody here can tell.
  // The same when the call itself names another machine.
  const workdir = !isKnown || (takes.includes(ASSESS.argument.host) && given(ASSESS.argument.host) !== undefined) ? undefined : host !== undefined ? `${host.id}:${thereIn(host.cwd, asked)}` : hasRoot ? hereIn(root, asked) : asked !== undefined && path.isAbsolute(asked) ? asked : undefined
  const fullAccess = [mode, requestedMode].includes(GRANT.fullAccess.mode) || (typeof reason === 'string' && reason.startsWith(ASSESS.fullAccessReason))
  // Without a known mode and place nothing can be called harmless.
  const place = ASSESS.modes.includes(mode) && (requestedMode === undefined || ASSESS.modes.includes(requestedMode)) && hasRoot && host === undefined && workdir !== undefined
    && (value[workdirArgument] === undefined || asked !== undefined) && isInside({ root, workdir }, workdir) ? { root, workdir } : undefined
  const command = isShell ? { ...splitCommand(given(GRANT.commandArgument[toolName]) ?? ''), oneShot: oneShot && toolName === ASSESS.oneShot.name } : undefined
  const judged = complete ? judgeCall(toolName, value, { takes, place, command }) : undefined
  const fields = shownFields(value, { takes, judged, omit: oneShot ? [...ASSESS.notShown, workdirArgument] : ASSESS.notShown })

  const found = new Set((judged?.found ?? []).map(([label]) => label))
  if (fullAccess) found.add(LABEL.fullAccess)
  const certain = found.size > 0
  if (judged?.understood !== true) found.add(LABEL.unknown)
  return Object.freeze({
    risk: certain ? RISK.high : found.size > 0 ? RISK.unknown : RISK.low,
    labels: Object.values(LABEL).filter((label) => found.has(label)),
    ...(typeof mode === 'string' ? { mode } : {}), ...(widens ? { requestedMode } : {}),
    ...(workdir === undefined ? {} : { workdir }),
    fields, ...(complete ? {} : { blocked: BLOCKED.incomplete }),
  })
}
