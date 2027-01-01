# DSH agent connector

English · [中文](README.zh-CN.md)

A plugin for DeepSeek Harness (DSH) that exposes it over [MCP](https://modelcontextprotocol.io), with OAuth and one token
per agent, so that other agents and your phone can manage its sessions.

```bash
dsh plugin --profile web add dsh-agent-connector
```

**[Read the guide](<packages/dsh-connector/README.md>)**: connect an agent, pair a phone, settings, security and
troubleshooting.

Any standard MCP client can use the connector. [Fishball](https://github.com/Areel-Fishball/dsh-fishball) is one of them; its
bundle `dsh-fishball-bundle` already installs the connector, so do not add it twice.

### Test build

The newest code from the branch `staging`, before it is released. **Untested: it may break.** It comes from GitHub, not npm. If you use Fishball, take [its test build](https://github.com/Areel-Fishball/dsh-fishball/blob/staging/README.md#developer-channel) instead, which has this one inside.

```bash
# With DSH quit. To install, update or go back, remove first. The time at the end makes pnpm download it again
dsh plugin --profile web remove dsh-agent-connector
dsh plugin --profile web add "https://github.com/Areel-Fishball/dsh-agent-connector/releases/download/staging-build/dsh-agent-connector-staging.tgz?$(date +%s)"

# Back to the release
dsh plugin --profile web remove dsh-agent-connector
dsh plugin --profile web add dsh-agent-connector
```

## In this repository

| Folder | npm name | What it is |
| --- | --- | --- |
| [`packages/dsh-connector`](<packages/dsh-connector/README.md>) | `dsh-agent-connector` | The plugin. The only package that is published. |
| [`packages/dsh-connector-test-helpers`](<packages/dsh-connector-test-helpers/README.md>) | `dsh-connector-test-helpers` | Shared test tools. Private. |
| [`test-support`](<test-support/README.md>) | `dsh-test-support` | Neutral test tools. Private. |

The contracts are in [`mcp-schema`](<packages/dsh-connector/mcp-schema/README.md>) (the MCP surface) and
[`host-services`](<packages/dsh-connector/host-services/README.md>) (services for other plugins of the same DSH).

## Developing

```bash
npm ci --ignore-scripts --legacy-peer-deps
npm test
npm run pack
```

[Testing](<docs/testing/README.md>) says how to give the tests a DSH; [Releasing](<docs/releasing.md>) covers a release.
`npm run pack` writes the tarball, its checksum and the install documents to `.runtime/release/<version>/`;
`npm run pack:check` checks them again, offline.

## The Fishball family

Everything is at [github.com/Areel-Fishball](https://github.com/Areel-Fishball).

| Repository | What it is | Who needs it |
| --- | --- | --- |
| [fishball-desktop](https://github.com/Areel-Fishball/fishball-desktop) | Fishball as an app for Windows, Linux and Mac | You want Fishball and have no DSH |
| [dsh-fishball](https://github.com/Areel-Fishball/dsh-fishball) | Fishball as a plugin for DeepSeek Harness (DSH) | You already work in DSH |
| [dsh-agent-connector](https://github.com/Areel-Fishball/dsh-agent-connector) | A DSH plugin that lets other agents and your phone manage its sessions over MCP | You want to drive a DSH from outside, with or without Fishball |

## Licence

[MIT](LICENSE)
