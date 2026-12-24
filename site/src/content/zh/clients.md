# 11 个客户端怎么接

每个客户端都有自己的 Key、模型、日志和本机端口，互不影响。给 Codex 换 Key 不会动到 Claude CLI，停掉 Pi 也不影响 Grok。

接入分两种：

- **Claude CLI、Codex 和 Claude 桌面端**：点「启动」，SynaRoute 会自动写好客户端配置；点「停止」就还原。
- **其余八个**：点「启动」只开本机端口。你在页面上看过要写什么，点「写入客户端配置」之后才会改文件。

| 客户端 | 默认端口 | 接入方式 |
| --- | --- | --- |
| Claude CLI | 47100 | 启动即写入 |
| Codex | 47101 | 启动即写入 |
| Claude 桌面端 | 47102 | 启动即写入 |
| OpenCode | 47103 | 确认后写入 |
| Grok Build | 47104 | 确认后写入 |
| Hermes Agent | 47105 | 确认后写入 |
| Pi | 47106 | 确认后写入 |
| MiniMax Code | 47107 | 确认后写入 |
| OpenClaw | 47108 | 确认后写入 |
| Oh My Pi | 47109 | 确认后写入 |
| Kimi Code | 47110 | 确认后写入 |

端口被占用时会自动往后找一个，以页面上显示的为准。

## Claude CLI

见 [Claude CLI 接入手册](/zh/docs/cli)。

## Codex

1. 在左侧选「Codex」，添加 Key，填好模型。
2. 点「启动」。
3. 完全退出 Codex 再打开，模型菜单里就是你配的模型。

「启动」会改这些文件，改之前先备份：

| 文件 | 改什么 |
| --- | --- |
| `~/.codex/config.toml` | 增加一个指向本机的 `synaroute` 供应商，并选中它 |
| `~/.codex/synaroute-model-catalog.json` | 模型菜单的内容。这个文件由 SynaRoute 新建，还原时删除 |
| `~/.codex/auth.json` | 里面已经有能用的 API Key 就不动；否则换成一段占位文字，原文件留备份 |
| 旧对话的供应商标记 | 让旧对话也走 SynaRoute。只改标记，不改对话内容 |

> **用 ChatGPT 账号登录过 Codex 的，请留意**：接入期间 `auth.json` 里是占位文字，点「停止」会换回你原来的登录信息。不要手动删除旁边的 `.synaroute.bak` 文件。

不想动旧对话，可以在「会话管理」的 Codex 标签里关掉「接入时自动同步历史会话」。关掉以后，旧对话会继续连原来的上游。

模型菜单只在 Codex 启动时读一次，所以加了 Key 或改了模型之后要重开 Codex。

## Claude 桌面端

1. 在左侧选「Claude 桌面端」，添加 Key，填好模型。
2. 点「启动」。
3. 从托盘完全退出 Claude，再打开。

桌面端只认得一部分模型名。名字不合要求时，编辑 Key 的页面会提示，点「一键加映射」就能配好它认得的名字，菜单里显示的仍是真实模型名。

「启动」会改 `Claude` 和 `Claude-3p` 两个目录里的 `claude_desktop_config.json`，并在 `Claude-3p/configLibrary/` 里写一份网关配置。Windows 上它们在 `%LOCALAPPDATA%`，macOS 上在 `~/Library/Application Support`。点「停止」会还原。

## 其余八个客户端

步骤都一样：

1. 在左侧选客户端，添加并启用一条带模型的 Key。
2. 点「启动」。
3. 往下看「客户端配置」：目标文件、将变更的字段、要写入的片段都在这里。
4. 点「写入客户端配置」。想自己合并，就点「复制片段」，只把片段里的条目加进你的文件，不要整份替换。
5. 重开客户端，选模型，发一句话，再到「运行日志」里确认请求经过了 SynaRoute。

改了端口或模型之后，回到这里看一眼预览，再写入一次。

各客户端的差别：

| 客户端 | 配置文件 | 接入后怎么选模型 |
| --- | --- | --- |
| OpenCode | `~/.config/opencode/opencode.json` 或 `.jsonc` | `/models`。第一次给 1.x 配置时，先把「配置格式」改成「指定 1.x」 |
| Grok Build | `~/.grok/config.toml` | 写入时就会切成默认模型，重启 Grok 生效 |
| Hermes Agent | `~/.hermes/config.yaml`，Windows 是 `%LOCALAPPDATA%\hermes\config.yaml` | `/model` |
| Pi | `~/.pi/agent/models.json` | `/model` |
| MiniMax Code | `~/.minimax/config.yaml` | 模型选择器里选 synaroute |
| OpenClaw | `~/.openclaw/openclaw.json` | 选 `synaroute/模型名`。设过模型白名单的话，自己把它加进去 |
| Oh My Pi | `~/.omp/agent/models.yml`，已有 `models.yaml` 就用它 | 重开后在模型列表里选 |
| Kimi Code | `~/.kimi-code/config.toml` | `/model`。之前没设默认模型时，会先替你选一个 |

用环境变量改过配置目录的（`HERMES_HOME`、`PI_CODING_AGENT_DIR`、`MINIMAX_DATA_DIR`、`MAVIS_DATA_DIR`、`KIMI_CODE_HOME`），SynaRoute 会跟着走。实际路径以页面显示的为准。

Grok Build 和 Kimi Code 需要知道模型的上下文长度。Key 上没填时按 8192 tokens 写入，偏小，建议在 Key 里补上真实数字。

### 停止和撤回是两件事

- **停止**：只断开这个端口，客户端配置还指着它，这时用客户端会报连接被拒。
- **撤回接入改动**：把 SynaRoute 写进去的内容拿掉，你后来自己加的、改的都保留。端口没开也能撤回。

第一次写入前，会在配置文件旁边留一份 `<文件名>.synaroute-agent-backup.json`。它是原文件的完整内容，**可能含有别家的密钥，不要发给别人，也不要提交到 Git**。撤回成功后会自动删除。

遇到同名但内容不一样的供应商、没法安全合并的结构，或者预览之后文件又被别的程序改过，SynaRoute 会停下来告诉你，不会强行覆盖。

## 几个客户端共用一条 Key

编辑 Key 时，把「密钥来源」改成引用另一条 Key。密钥只存一份，模型、顺序和日志仍然各管各的。以后换密钥只要改来源那一条，引用它的地方立刻生效。还有引用时，来源那条不能删除。

## 局域网共享

设置里的局域网共享只对 Claude CLI、Codex 和 Claude 桌面端的端口有效，其他设备连进来要带访问令牌。其余八个客户端的端口始终只允许本机访问。

## 退出 SynaRoute 之后

- 关掉窗口，SynaRoute 留在托盘，客户端照常能用。
- 从托盘退出，客户端会报连接被拒，因为配置还指着本机端口。下次打开 SynaRoute，退出时在运行的会自动恢复。
- 要卸载，先把前三个客户端逐个点「停止」，其余的点「撤回接入改动」，再卸载。
