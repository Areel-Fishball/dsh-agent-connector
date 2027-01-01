#!/usr/bin/env node
/** Runs the dsh-ntr rows on every DSH that the connector installs the plugin in (docs/releasing.md "dsh-ntr"). A DSH that is not in the versions folder is downloaded into a folder of this run. */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ENV } from '../packages/dsh-connector-test-helpers/src/constants.mjs'
import { versionsDir } from '../packages/dsh-connector-test-helpers/src/config.mjs'
import { PLUGIN } from '../packages/dsh-connector/src/external-agents/constants.js'

const DSH = '@deepseek-ai/dsh'
const AREA = 'tests/external-agents'
const windows = process.platform === 'win32'

function run(command, args, env = {}) {
  const { status, error } = spawnSync(command, args, { stdio: 'inherit', shell: windows, env: { ...process.env, ...env }, cwd: path.join(import.meta.dirname, '..') })
  if (error !== undefined) throw error
  if (status !== 0) process.exit(status ?? 1)
}

const wanted = Object.keys(PLUGIN.tested)
const has = (folder, version) => fs.existsSync(path.join(folder, version, 'node_modules', DSH))
const folder = wanted.every((version) => has(versionsDir, version)) ? versionsDir : fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-versions-'))
for (const version of wanted) if (!has(folder, version)) run('npm', ['install', '--no-audit', '--no-fund', '--prefix', path.join(folder, version), `${DSH}@${version}`])
run(process.execPath, ['scripts/test.mjs', 'dsh-agent-connector', AREA], { [ENV.versionsDir]: folder, [ENV.matrix]: wanted.join(','), [ENV.current]: wanted.at(-1) })
