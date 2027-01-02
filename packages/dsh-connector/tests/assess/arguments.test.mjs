// Approval cards SPEC-3 A6…A9 (what a tool declares, the time it takes); see argument-cases.mjs.
// Registered once per DSH version of the run: the current DSH day to day, the release matrix at release.
import { forEachVersion } from 'dsh-connector-test-helpers/cases'
import { registerArgumentCases } from './argument-cases.mjs'

forEachVersion((version) => {
  registerArgumentCases(version)
})
