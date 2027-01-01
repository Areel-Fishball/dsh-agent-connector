# DSH agent connector

[English](README.md) · 中文

DeepSeek Harness (DSH) 的一个插件。它通过 [MCP](https://modelcontextprotocol.io) 把 DSH 开放出来，自带 OAuth 登录，每个
agent 用自己的 token，这样别的 agent 和你的手机就能管理 DSH 里的会话。

```bash
dsh plugin --profile web add dsh-agent-connector
```

**[使用说明（英文）](<packages/dsh-connector/README.md>)**：连接 agent、配对手机、设置、安全和排查问题。

任何标准的 MCP 客户端都能用它，[Fishball](https://github.com/Areel-Fishball/dsh-fishball) 只是其中一个。Fishball 的整合包
`dsh-fishball-bundle` 已经带了这个连接器，不用再装一遍。

### 测试版

`staging` 分支上还没发布的最新代码。**未经测试，可能出错。** 它来自 GitHub，不经过 npm。如果你用 Fishball，请装 [Fishball 的测试版](https://github.com/Areel-Fishball/dsh-fishball/blob/staging/README.zh-CN.md#开发者渠道)，里面已经包含它。

```bash
# 先退出 DSH。安装、更新、换回都要先移除。地址末尾的时间会让 pnpm 重新下载
dsh plugin --profile web remove dsh-agent-connector
dsh plugin --profile web add "https://github.com/Areel-Fishball/dsh-agent-connector/releases/download/staging-build/dsh-agent-connector-staging.tgz?$(date +%s)"

# 换回正式版
dsh plugin --profile web remove dsh-agent-connector
dsh plugin --profile web add dsh-agent-connector
```

## 仓库里有什么

| 文件夹 | npm 包名 | 内容 |
| --- | --- | --- |
| [`packages/dsh-connector`](<packages/dsh-connector/README.md>) | `dsh-agent-connector` | 插件本身，只有它会发布到 npm。 |
| [`packages/dsh-connector-test-helpers`](<packages/dsh-connector-test-helpers/README.md>) | `dsh-connector-test-helpers` | 共用的测试工具，不发布。 |
| [`test-support`](<test-support/README.md>) | `dsh-test-support` | 通用的测试工具，不发布。 |

接口约定在 [`mcp-schema`](<packages/dsh-connector/mcp-schema/README.md>)（MCP 部分）和
[`host-services`](<packages/dsh-connector/host-services/README.md>)（给同一个 DSH 里其他插件用的服务）。

## 开发

```bash
npm ci --ignore-scripts --legacy-peer-deps
npm test
npm run pack
```

[测试说明](<docs/testing/README.md>)讲怎样给测试准备 DSH，[发布说明](<docs/releasing.md>)讲怎样发布新版本，都是英文。
`npm run pack` 把安装包、校验值和安装说明写到 `.runtime/release/<version>/`，`npm run pack:check` 不联网再核对一遍。

## 鱼丸全家

全部仓库都在 [github.com/Areel-Fishball](https://github.com/Areel-Fishball)。

| 仓库 | 是什么 | 适合谁 |
| --- | --- | --- |
| [fishball-desktop](https://github.com/Areel-Fishball/fishball-desktop) | 鱼丸（Fishball）的桌面应用，支持 Windows、Linux 和 Mac | 想用鱼丸，还没有装 DSH |
| [dsh-fishball](https://github.com/Areel-Fishball/dsh-fishball) | 鱼丸的 DeepSeek Harness (DSH) 插件 | 已经在用 DSH |
| [dsh-agent-connector](https://github.com/Areel-Fishball/dsh-agent-connector) | DSH 插件，让别的 agent 和你的手机通过 MCP 管理 DSH 的会话 | 想从外面操控一台 DSH，用不用鱼丸都行 |

## 许可证

[MIT](LICENSE)
