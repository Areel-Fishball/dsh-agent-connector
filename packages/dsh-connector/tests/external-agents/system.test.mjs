// EXTERNAL-AGENTS on a real DSH with the real dsh-ntr (from npm) and a fake agent; see system-cases.mjs. A DSH without a tested version has its own row.
import { forEachVersion } from 'dsh-connector-test-helpers/cases'
import { registerExternalAgentCases } from './system-cases.mjs'

forEachVersion(registerExternalAgentCases)
