# Releasing

One package is published: `dsh-agent-connector`. **A push to `main` publishes it** when its version is not on npm yet, by
`.github/workflows/publish.yml`, and sets the tag `v<version>`. Nobody is asked in between: merging to `main` is the decision to publish.

When npm has the version, nothing is published, and the run compares this commit with what npm has. If only text differs (READMEs, licences,
notices, what the `package.json` says about the package), it is green with a note, and the text goes out with the next version. If code differs,
it is red and says "raise the version", because the change would reach nobody.

## Each release

1. Work on a branch, and merge what is ready into `staging`. Every push there runs the same checks and the same pack as `main` and
   publishes nothing.
2. On `staging`, set the same version in `package.json`, `packages/dsh-connector/package.json` (there also the two `devDependencies` of
   this repository), `packages/dsh-connector-test-helpers/package.json` and `test-support/package.json`, then run
   `npm install --package-lock-only --ignore-scripts --legacy-peer-deps`.
3. `npm run test:all`, with `DSH_TEST_MATRIX` naming the supported DSH versions, and try the tarball of the run on `staging`.
4. `npm run test:external-agents` (below). The run on `staging` does the same.
5. Merge `staging` into `main` once and push.

`x.y.z` goes out under the dist-tag `latest`, `x.y.z-alpha.n` under `alpha` and any other prerelease under `next`. The run stops before
anything is out when the manifests or `package-lock.json` name different versions, when the version is older than npm's `latest`,
or when the tarball does not name this repository. On `staging`, "raise the version" is only a note.

`dsh-fishball-bundle` depends on this package with a caret range, so its users get a new minor or patch version by themselves,
and a change it needs is published here first.

## The test release

Every push to `staging` also starts `.github/workflows/staging.yml`. It packs the connector under a version such as `1.6.0-staging.<time>.<commit>`
and replaces the files of the prerelease `staging-build`, and nothing goes to npm. Every Fishball repository has one, made by the same
`scripts/staging-release.mjs`. Fishball's own takes the connector from this branch when it is packed, so push here first.

## dsh-ntr

`agents_install` puts the third-party plugin dsh-ntr into a DSH, and only in the version that was tested with that DSH: the table `PLUGIN.tested`
in `packages/dsh-connector/src/external-agents/constants.js`. `npm run test:external-agents` takes each pair of it through the real packages with a
stand-in agent: install, choose the agent, first message, approval, question, stop, the end that wakes the manager, a restart that keeps it all, and what Fishball's own
sessions use of the plugin when an agent runs them. Nothing is published while a pair fails.

- **A new DSH version** has no entry, so its users are offered no install until one is added: add the DSH to `RELEASE_MATRIX`
  (`packages/dsh-connector-test-helpers/src/constants.mjs`) and to the table, and run the command.
- **A new dsh-ntr version** is taken by changing the entry and running the command. Users who have the old one are then offered the update.
- A plugin that is installed already is never removed, lowered or changed by a release. A pair that fails is mended or taken out of the table.

## When a run stops

Open it and choose "Re-run failed jobs": it goes on with the tarball of that run, does not publish twice, and sets the tag. If a newer version
is out by now, leave the old run alone: it publishes nothing more, because that would make the older version `latest`. A version that is out cannot be replaced: raise it and release again.

## Setup, once

1. On GitHub, Settings → Environments: make `npm-publish`. Under "Deployment branches and tags" choose "Selected branches and tags" and
   add the branch `main`, and no other rule: npm does not look at the branch, so this keeps a changed `publish.yml` elsewhere from publishing. Leave
   required reviewers off, or every release waits for a click.
2. On npmjs.com, `dsh-agent-connector` → Settings → Trusted publishing: add GitHub Actions with the owner of this repository as
   organisation or user, repository `dsh-agent-connector`, workflow `publish.yml` and environment `npm-publish`, and allow
   `npm publish`. npm checks nothing when you save, lets no saved entry be changed, and drops a new one that has not
   published within 2 days: add it just before a release.

Who can push to `main` can publish to everyone who uses this package. Keep that list short.
