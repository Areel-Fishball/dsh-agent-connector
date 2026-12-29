# Releasing

One package is published: `dsh-agent-connector`, from a version tag, by `.github/workflows/publish.yml`.

## Setup, once

1. On GitHub, Settings → Environments: make `npm-publish` and add yourself as a required reviewer. Each release then
   waits for your approval.
2. On npmjs.com, `dsh-agent-connector` → Settings → Trusted publishing: add GitHub Actions with organisation or user
   `Arrosam`, repository `dsh-agent-connector`, workflow `publish.yml` and environment `npm-publish`, and allow
   `npm publish`. npm checks nothing when you save, lets no saved entry be changed, and drops a new one that has not
   published within 2 days: add it just before a release.

## Each release

1. Set the same version in `package.json`, `packages/dsh-connector/package.json`,
   `packages/dsh-connector-test-helpers/package.json` and `test-support/package.json`, then run
   `npm install --package-lock-only --ignore-scripts --legacy-peer-deps`.
2. `npm run test:all`, with `DSH_TEST_MATRIX` naming the supported DSH versions.
3. `npm run pack`, then `npm run pack:check`.
4. Commit, tag `v<version>`, push the branch and the tag, and approve the `npm-publish` job.

`dsh-fishball-bundle` depends on this package with a caret range, so its users get a new minor or patch version by themselves,
and a change it needs is published here first.
