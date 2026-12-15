# Agent 接入（桌面端）

Grok Build、Hermes Agent、Pi、MiniMax Code 等客户端都和 Codex、Claude CLI、Claude 桌面端并列。每个端独立管理 Key、模型清单、路由策略、运行日志和回环监听；新增端默认没有 Key，不会自动复制 Codex 凭据。这里只接入模型 API，不安装 Agent、不迁移会话，也不改工具权限。

1. 直接在侧栏选择客户端，例如 **Grok Build**。在这个端添加并启用至少一个带有对外模型名的 Key。
2. 点击 **启动**。以本页显示的实际端口为准；即使已开启局域网共享，这八个端仍只监听本机。启动监听（包括托盘启动和应用恢复）不会改原生文件。
3. 在同页的客户端配置区核对文件、模型和地址，点击 **写入客户端配置** 并确认。也可以只复制片段，手动合并到项目配置或其他 profile。不要用片段覆盖整份配置。
4. 重开该客户端，选择模型并发送一条消息，在运行日志中按该端核对请求。端口或模型清单变化后，核对更新后的预览并重新确认写入。若在外部修改了客户端文件，请手动刷新预览。**停止**只断开这个端，仍可点 **撤回接入改动** 来还原原生文件。

### 真实客户端验收

配置写入器的原生格式和合并逻辑可以离线验收。真实客户端验收需要本机已安装对应 CLI，并且准备一个可用的 SynaRoute Key。可先运行：

```text
node scripts/agent-client-acceptance.mjs
```

它只读检查 Grok、Hermes、Pi、MiniMax Code、OpenCode、OpenClaw、Oh My Pi 和 Kimi Code 的可执行文件，不会启动客户端、修改配置或读取密钥。选择某一个端后，可以把客户端命令放在 `--` 后面执行版本或帮助检查：

```text
node scripts/agent-client-acceptance.mjs --client grok -- grok --version
```

完成 UI 写入后，按同一端执行一次“读配置、选择 `synaroute/模型名`、发送短消息”的流程，再在 SynaRoute 日志中确认分类、Key、模型和端口。客户端没有安装时，离线测试仍然有效，真实验收应保留为待执行项。

升级前若曾通过 Codex 池导出配置，请先在对应端准备所需的 Key，再刷新并核对新端口。原 Codex、Claude CLI 和 Claude 桌面端的 Key、端口及配置不会迁移或被覆盖。只复制过旧配置、没有托管备份时，如遇同名 provider 冲突，请对照片段手动更新。

## 各客户端的差异

下表是默认路径，已有文件和目录覆盖设置以接入页展示为准。配置结构对照 CC Switch 源码版本 `ed6d51e` 的原生写入器，而非其内部的供应商预设格式。

| 客户端 | 原生文件 | 接入后如何使用 |
| --- | --- | --- |
| Grok Build | `~/.grok/config.toml` | 增加 `[model."synaroute/模型名"]`，使用 Responses 协议。**确认写入时会切换 `[models].default`**；重启 Grok 后生效。还原会恢复原来的选择。 |
| Hermes Agent | `~/.hermes/config.yaml`；Windows 为 `%LOCALAPPDATA%\hermes\config.yaml`，支持 `HERMES_HOME` | 在 `custom_providers` 添加 `synaroute`，同时提供 `model` 和 `models`。不覆盖顶层默认模型；重开后用 `/model` 选择。 |
| Pi | `~/.pi/agent/models.json`，支持 `PI_CODING_AGENT_DIR` | 在 `providers.synaroute` 登记模型，重开后用 `/model` 选择。不修改 `auth.json`、`settings.json`。 |
| MiniMax Code | `~/.minimax/config.yaml`，支持 `MINIMAX_DATA_DIR` / `MAVIS_DATA_DIR` | 在单数的 `custom_provider.synaroute` 添加 provider，TUI 或桌面端重开后用模型选择器选用。不改 `defaultModel`。 |
| OpenCode 2.x / 1.x | `~/.config/opencode/opencode.json(c)` | 「自动识别」按已有文件选择格式，仅有 `provider` 对象时使用 1.x，其余情况默认 2.x。首次配置 1.x 时选「指定 1.x」。2.x 使用 `providers`、`package`、`settings`，1.x 使用 `provider`、`npm`、`options`。重开后用 `/models`。 |
| OpenClaw | `~/.openclaw/openclaw.json` | 增加 `models.providers.synaroute`，选择 `synaroute/模型名`。如设置了模型白名单，自行加入需要的条目；不自动放宽权限。 |
| Oh My Pi | `~/.omp/agent/models.yml` 或已有的 `models.yaml` | 在 `providers` 中添加模型，不动登录、默认模型和旧版迁移文件。自定义 profile 以客户端实际路径为准。 |
| Kimi Code | `~/.kimi-code/config.toml`，支持 `KIMI_CODE_HOME` | 增加 `[providers.synaroute]` 和关联模型，只在未设置 `default_model` 时给出初始选择，之后可用 `/model` 切换。不是旧 Python Kimi CLI 的 `~/.kimi`。 |

Grok Build 和 Kimi Code 的原生模型条目需要上下文长度。优先取池中配置的窗口；没有可用值时使用 **8192 tokens**，不是对上游能力的断言。Gemini CLI 的原生 Gemini 协议不在此监听器的支持范围内，不会生成一个看似可用的配置。

这些端的配置和密钥仍然彼此独立。若多个端需要同一厂商凭据，在 Key 编辑器的 **密钥来源** 中选择 **引用已有 Key**。引用只保存来源 Key 的 ID，明文仍留在加密密钥库里。被引用的端仍保留自己的模型清单、优先级、日志、启停和分类。删除来源 Key 前必须先解除引用；轮换来源 Key 的密钥后，所有引用端会立即使用新密钥。

## 备份、冲突与还原

- **预览不写盘。** 客户端片段只包含回环地址、对外模型名和本机占位符 `synaroute-local`。原有文件中的其他 provider、凭据与配置正文不会送到界面或剪贴板。
- 首次确认写入前会在目标文件旁生成 `<文件名>.synaroute-agent-backup.json`。其中的 `original` 是接入前的原文（`null` 表示文件原本不存在），**可能含其他供应商的凭据，不要分享或提交到 Git**。后续更新保留首次快照。
- 遇到同名但内容不同的 provider、无法无损合并的结构或预览后的外部编辑，拒绝自动覆盖。可刷新重试或手动合并片段。如果其他程序已编辑托管文件，请保留现场，参照备份只撤回 SynaRoute 自己仍未被用户改动的字段。
- 点击 **撤回接入改动** 会选择性撤回 SynaRoute 写入且仍保持原值的字段，保留后来新增或修改的用户配置。若文件内容没有后续变化，会恢复原始字节，包括注释、BOM 和换行风格。原文件不存在时，只移除仍未被用户改动的 SynaRoute 内容。还原不要求代理仍在运行；成功后清理备份。若同时使用 CC Switch，不要让两个应用同时托管同一文件。
