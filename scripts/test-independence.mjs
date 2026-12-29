import fs from 'node:fs'
import { isBuiltin } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { bareName, specifiers, stripComments } from './module-specifiers.mjs'
import { owner, testTree } from './test-workspaces.mjs'

const SOURCE = /\.[cm]?[jt]sx?$/
const FILE_URL = /\bnew\s+URL\(\s*(['"])([^'"\n]+)\1\s*,\s*import\.meta\.url\s*\)/g
const LITERAL = /(['"`])((?:(?!\1)[^\\\n]|\\.)*)\1/g
const REPO_PATH = /(?:^|[\/\s])packages\/[\w./-]+/

function checkSource(pkg, catalog, file) {
  const code = stripComments(fs.readFileSync(file, 'utf8'))
  const problems = []
  const report = (index, text, why) => problems.push({ file: path.relative(pkg.root, file), line: code.slice(0, index).split('\n').length, text, why })
  const ownPath = (index, spec) => {
    const filePath = spec.startsWith('file:') ? fileURLToPath(spec) : path.resolve(path.dirname(file), spec)
    const resolved = fs.existsSync(filePath) ? fs.realpathSync(filePath) : filePath
    if (owner(catalog, filePath) !== pkg || owner(catalog, resolved) !== pkg) report(index, spec, 'leaves ' + pkg.name + "'s folder; use a declared package name")
  }
  for (const match of specifiers(code, { commonJS: true })) {
    const spec = match[2]
    if (spec.startsWith('.') || path.isAbsolute(spec) || spec.startsWith('file:')) ownPath(match.index, spec)
    else if (!isBuiltin(spec) && bareName(spec) !== pkg.name && !pkg.uses.has(bareName(spec))) report(match.index, spec, 'not declared by ' + pkg.name)
  }
  for (const match of code.matchAll(FILE_URL)) ownPath(match.index, match[2])
  // Shared fixtures and runner self-tests describe checkout layouts, but their imports are checked above.
  if (pkg.helper || pkg.dir === '.') return problems
  for (const match of code.matchAll(LITERAL)) {
    const text = match[2]
    if (!REPO_PATH.test(text)) continue
    const target = owner(catalog, path.resolve(pkg.root, text.replace(/^\.\//, '')))
    if (target && target.dir !== '.' && target !== pkg) report(match.index, text, 'names ' + target.name + "'s folder; use a declared package name")
  }
  return problems
}

export function checkPackage(pkg, catalog) {
  return testTree(pkg, pkg.helper).filter((file) => SOURCE.test(file)).flatMap((file) => checkSource(pkg, catalog, file))
}

export const formatProblems = (problems) => problems.map(({ file, line, text, why }) => file + ':' + line + ': ' + JSON.stringify(text) + ' (' + why + ')').join('\n')
