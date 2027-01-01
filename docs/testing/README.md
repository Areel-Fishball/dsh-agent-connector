# Testing connector packages

## Rules

1. **Each package tests its own behaviour.** A package's suites live in its own `tests/` folder and
   exercise only that package's code, through its public entry points (its exports, the services and
   routes it registers in DSH, the pages it draws). Day to day you run only the package you changed.
2. **Suites are independent across packages.** A package's tests never import another package's tests
   or source files by path. Shared test tooling lives in one place:
   [`packages/dsh-connector-test-helpers`](../../packages/dsh-connector-test-helpers/README.md).
   A package may load another package only when the product itself does at run time.
3. **One DSH version by default.** Every suite registers its cases with
   `forEachVersion(register)` from `dsh-connector-test-helpers/cases`: the current DSH, or each version in
   `DSH_TEST_MATRIX`.
4. **How cases are written.**
   - Cases are behaviour-focused: one test per use-case flow, equivalence partition, boundary value,
     decision-table rule or state transition, named `<case id> <row> [SDK <version>] <title>`.
   - Every bug fix gets a regression case. The case must fail on the old code and pass on the fixed
     code; say so in a comment next to it.
   - Oracles are the requirement's values, restated in the suite's `constants.mjs`, never read back
     from the implementation.
5. **No per-package time limits.** The only limits are the per-case timeouts inside the suites, which
   are harness waits.

## Setup

```bash
npm ci --ignore-scripts --legacy-peer-deps
```

The suites load an installed DSH: `<versions folder>/<version>/node_modules/@deepseek-ai/dsh`. For a folder of your own:

```bash
npm install --prefix ~/dsh-versions/0.3.0-rc.2 @deepseek-ai/dsh@0.3.0-rc.2
export DSH_TEST_VERSIONS_DIR=~/dsh-versions DSH_TEST_CURRENT=0.3.0-rc.2
```

## Commands

Run these from the repository root.

| What | Command |
| --- | --- |
| The plugin | `npm test`, or `node scripts/test.mjs dsh-agent-connector` |
| Some files or folders | `node scripts/test.mjs dsh-agent-connector tests/oauth --file=wire` |
| Some cases | `node scripts/test.mjs dsh-agent-connector -- --test-name-pattern="MAILBOX"` |
| Which files | add `--list` |
| Every package | `npm run test:all` |
| The dsh-ntr versions we install | `npm run test:external-agents`: every DSH of `PLUGIN.tested`, downloaded when it is not in the versions folder |
| Before a release | `npm run test:all` with `DSH_TEST_MATRIX=0.3.0-rc.2,0.4.0-rc.1,0.4.0-rc.2` (every supported version, comma-separated) |

After editing a `client.*.js` file, run `node scripts/client-stamps.mjs`; the test runner refuses a stale stamp.

## Environment

| Variable | Effect |
| --- | --- |
| `DSH_TEST_CURRENT` | The DSH version day-to-day runs use. By default it is the version the DSH shell's default launch preset runs. |
| `DSH_TEST_MATRIX` | A comma-separated list of DSH versions. Every suite then runs once per version. |
| `DSH_TEST_VERSIONS_DIR` | Where installed DSH versions are read from. The default is `~/Library/Application Support/DSH/data/versions`. |
| `DSH_TEST_NAMES` | A file path. The runner also writes one JSON line per finished case there. |
| `DSH_TEST_CHROME` | The Chromium binary for the layout cases. By default the newest Playwright headless shell is used. |

The runner gives every run a throwaway HOME, TMPDIR and XDG tree and removes it afterwards, so no
case reads or writes your real DSH or npm state.

Workspace links in `node_modules` are made once per run by the runner. No test or helper links into the checkout itself, so
run tests through the runner, not with a bare `node --test`.

## Ids and names in the comments

Comments and case names cite requirement ids (`R-…`, `K1`, `AUTH-UC-01`, `F07`), task names and design files such as
`docs/planning/…`, `docs/design/…` and `docs/test-design/…`. Those records are not in this repository. The contracts that
hold today are [`mcp-schema`](<../../packages/dsh-connector/mcp-schema/README.md>) and
[`host-services`](<../../packages/dsh-connector/host-services/README.md>).
