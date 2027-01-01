#!/usr/bin/env node
/**
 * Pack this repository's test release: the connector of this checkout, under a version that names its commit.
 *
 *   node scripts/pack-staging.mjs <out folder>
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { commitOf, repack, stagingVersion, writeRelease } from './staging-release.mjs'

const NAME = 'dsh-agent-connector'
const FILE = `${NAME}-staging.tgz`
const REPO = fileURLToPath(new URL('..', import.meta.url))

const out = process.argv[2] && path.resolve(process.argv[2])
if (!out) {
  process.stderr.write('usage: node scripts/pack-staging.mjs <out folder>\n')
  process.exit(64)
}
const scratch = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'connector-staging-'))
try {
  const release = path.join(scratch, 'release')
  execFileSync(process.execPath, [path.join(REPO, 'scripts/pack.mjs'), '--out', release], { stdio: ['ignore', 'ignore', 'inherit'] })
  const packed = fs.readdirSync(release).find((file) => file.startsWith(`${NAME}-`) && file.endsWith('.tgz'))
  const commit = commitOf(REPO)
  let version
  fs.mkdirSync(out, { recursive: true })
  repack(path.join(release, packed), path.join(out, FILE), scratch, (manifest) => {
    version = stagingVersion(manifest.version, [commit])
    return { ...manifest, version }
  })
  writeRelease(out, { version, commits: { [NAME]: commit }, files: { [NAME]: FILE } })
  process.stdout.write(`${version}\n${path.join(out, FILE)}\n`)
} finally {
  fs.rmSync(scratch, { recursive: true, force: true })
}
