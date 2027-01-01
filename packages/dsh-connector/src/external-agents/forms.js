/**
 * What an outside agent asks the owner, as the connector's questions, and the answers back in the plugin's words. Three shapes: questions of
 * their own (CodeBuddy), a choice sent as a permission request (Antigravity), and ACP's form. Each gives
 * `{questions, reply(answers) → {method, payload} | undefined}`; undefined: the agent's form can't take this answer.
 */
import { defined } from '../domain/support.js'
import { PLUGIN, REQUESTS } from './constants.js'

const { question: WORDS } = REQUESTS
const { method: METHOD, form: FORM } = PLUGIN
const labelled = (options) => options.map(({ label, description }) => defined({ label, description }))

/** CodeBuddy's: answered by position, and a text of the user's own is marked as one. */
function structured({ requestId, questions }) {
  const key = (index) => WORDS.structured + index
  return {
    questions: questions.map(({ question, header, multiSelect, options }, index) => defined({ id: key(index), question, header, multiSelect, options: labelled(options) })),
    reply: (answers) => ({ method: METHOD.allow, payload: { requestId, answers: Object.fromEntries(answers.map(({ id, selected, custom }) => {
      const all = [...selected, ...(custom === undefined ? [] : [{ custom }])]
      return [id, all.length === 1 ? all[0] : all]
    })) } }),
  }
}

/** Antigravity's: its options are the answers, and there is no room for any other. */
function choice({ requestId, toolCall, toolName, reason, options }) {
  return {
    questions: [{ id: WORDS.id, question: toolCall?.title ?? reason ?? toolName, options: options.map(({ name }) => ({ label: name })) }],
    reply([{ selected: [label] }]) {
      const option = options.find(({ name }) => name === label)
      return option === undefined ? undefined : { method: METHOD.allow, payload: { requestId, optionId: option.optionId } }
    },
  }
}

const YES_NO = Object.freeze([Object.freeze({ label: WORDS.yes }), Object.freeze({ label: WORDS.no })])
/** One answer as its field's value, or undefined when it has none. */
function valueOf({ kind, options = [] }, { selected, custom }) {
  const values = selected.map((label) => options.find((option) => option.label === label)?.value)
  if (kind === FORM.kind.boolean) return selected.length === 0 ? undefined : selected[0] === WORDS.yes
  if (kind === FORM.kind.multiple) return values
  if (kind === FORM.kind.single) return values[0]
  if (custom === undefined) return undefined
  return kind === FORM.kind.number || kind === FORM.kind.integer ? Number(custom) : custom
}
/** ACP's form: a question for each field; one without fields asks for a plain yes. */
function form({ requestId, message, fields }) {
  const isPlain = fields.length === 0
  const answer = (fields_) => ({ method: METHOD.fill, payload: { requestId, ...fields_ } })
  return {
    questions: isPlain ? [{ id: WORDS.id, question: message, options: YES_NO }] : fields.map(({ name, title, description, kind, options }, index) => defined({
      id: name, question: description === undefined ? title : `${title}: ${description}`, detail: index === 0 ? message : undefined,
      options: kind === FORM.kind.boolean ? YES_NO : options === undefined ? undefined : labelled(options), multiSelect: kind === FORM.kind.multiple ? true : undefined,
    })),
    reply(answers) {
      if (isPlain) return answer(answers[0].selected[0] === WORDS.yes ? { action: FORM.accept, content: {} } : { action: FORM.decline })
      const taken = fields.map((field) => ({ field, given: answers.find(({ id }) => id === field.name) }))
      // A text beside or in place of a choice has no field to go into.
      if (taken.some(({ field, given }) => given.custom !== undefined && (field.options !== undefined || field.kind === FORM.kind.boolean))) return undefined
      return answer({ action: FORM.accept, content: defined(Object.fromEntries(taken.map(({ field, given }) => [field.name, valueOf(field, given)]))) })
    },
  }
}

/** The questions of one pending request, or undefined when it asks for permission instead. */
export function questionsOf(view) {
  if (view.fields !== undefined) return form(view)
  if (view.askKind !== PLUGIN.askKind.question) return undefined
  return view.questions === undefined ? choice(view) : structured(view)
}
/** What ends a question without an answer. */
export const declineOf = (view) => (view.fields === undefined ? { method: METHOD.allow, payload: { requestId: view.requestId } } : { method: METHOD.fill, payload: { requestId: view.requestId, action: FORM.decline } })
