# Claude CLI 接入手册

适用于命令行里的 Claude Code（`claude`）。装好 SynaRoute、填一条 Key、点「启动」，`claude` 的请求就会经过你配置的 Key。一条断了，同一次请求自动换下一条。

> **前置要求**：Claude Code 要 2.1.129 或更新，旧版本的 `/model` 里看不到你配的模型。用 `claude --version` 查看版本，用 `npm install -g @anthropic-ai/claude-code@latest` 更新。

## 第一次接入

### 1. 安装

从[下载页](/zh/download)下载安装包。Windows 不需要管理员权限，缺少 WebView2 时会自动装上。macOS 和 Linux 在第一次使用前各多一步，下载页里写了。

### 2. 添加 Key

打开 SynaRoute，在左侧选「Claude CLI」，点「新增厂商 Key」：

| 字段 | 怎么填 |
| --- | --- |
| 厂商 | 选列表里的厂商，地址和协议会自动填上；不在列表里就自己填 |
| Base URL | 厂商或中转站给你的接口地址 |
| 密钥 | 加密后存在本机，不会写进客户端配置 |
| 模型 | 点「拉取」取回厂商的模型列表，也可以手填 |

一条就能用。想在它断掉时有备用，再加几条。从上到下就是尝试的顺序，拖动可以改。

### 3. 点「启动」

SynaRoute 开始在 `127.0.0.1:47100` 上监听，并把 `~/.claude/settings.json` 指向这个地址。原文件会先备份。

### 4. 新开一个终端，运行 `claude`

已经开着的终端读不到新配置，要重新开一个。随便发一句话，再回到 SynaRoute 的「运行日志」，能看到这次请求走了哪条 Key。

## 平时怎么开关

- **关掉窗口**：SynaRoute 留在系统托盘，`claude` 照常能用。
- **从托盘退出**：`claude` 会报连接被拒。下次打开 SynaRoute，退出时在运行的转发会自动恢复。想开机就能用，在设置里打开「开机自启动并最小化到托盘」。
- **不想用了**：点「停止」，`~/.claude/settings.json` 会还原成接入前的内容。
- **端口**：默认 47100。被别的程序占用时会自动往后找一个，并把新地址写进配置，这时要新开终端。

## 写入了什么

「启动」只改 `~/.claude/settings.json` 里的这几项，其他内容不动：

| 字段 | 值 | 用途 |
| --- | --- | --- |
| `env.ANTHROPIC_BASE_URL` | `http://127.0.0.1:47100` | 把 `claude` 指向本机 |
| `env.ANTHROPIC_AUTH_TOKEN` | 一段占位文字，原来有值就保留 | CLI 要求这一项存在，SynaRoute 不检查它 |
| `env.CLAUDE_CODE_ENABLE_GATEWAY_MODEL_DISCOVERY` | `1` | 让 `/model` 列出你配的模型 |
| `env.ANTHROPIC_MODEL` 和 `model` | 主 Key 的默认模型 | `/model` 的默认项 |

`env` 里的 `ANTHROPIC_DEFAULT_HAIKU_MODEL`、`ANTHROPIC_DEFAULT_SONNET_MODEL`、`ANTHROPIC_DEFAULT_OPUS_MODEL` 和 `ANTHROPIC_DEFAULT_FABLE_MODEL` 会被删掉。它们多半是以前留下的，会让 `/model` 多出几条指向旧模型的选项。

想先看会写什么，点「配置预览」。预览里不显示密钥。

## 实际用的是哪个模型

`claude` 发来一个模型名，SynaRoute 从上往下找，第一条符合的就用：

1. **映射**：这条 Key 上配了同名的映射，用映射指定的模型。
2. **档位**：名字里带 `haiku`、`sonnet`、`opus` 或 `fable`，而你给这一档指定了模型。
3. **同名**：这条 Key 的模型列表里正好有这个名字。
4. **兜底模型**：这条 Key 设了「默认兜底模型」。
5. **第一个模型**：用这条 Key 模型列表里的第一个。
6. **原样发送**：这条 Key 什么模型都没填，就把名字原样发给上游。

> **注意**：档位排在「同名」前面。给一条 Key 的 Opus 档指定了模型，所有带 `opus` 的请求都会改用它，就算这条 Key 本来就有客户端要的那个模型。不想改写，就把这一档留空。

`claude` 只列出名字里带 `claude` 或 `anthropic` 的模型。其他模型（例如 `glm-5`），SynaRoute 会先加上 `claude-synaroute-` 前缀再给它，转发时去掉。所以偶尔看到带这个前缀的名字是正常的。

## 换 Key 和健康状态

一条 Key 被拒、限流、连不上或余额用完时会怎样，见[换 Key 规则与路由策略](/zh/docs/routing)。

Key 旁边的健康状态来自后台探测，默认每 60 秒一次。它只是提示：探测失败的 Key，真正的请求照样会试；连续几次真实请求都失败，这条 Key 才会暂停。

## 常见问题

### `/model` 里没有我的模型

依次看：Claude Code 是不是 2.1.129 或更新；SynaRoute 里的 Claude CLI 是不是已经启动；这条 Key 有没有填模型；终端是不是启动之后新开的。

### 报连接被拒（connection refused）

SynaRoute 没在运行，或者 Claude CLI 这一项没有启动。打开 SynaRoute 点「启动」，再新开终端。

### 总是 429、502 或 503

这是上游返回的。在「运行日志」里看是哪条 Key、上游说了什么。多加一条别家的 Key，通常就能避开。

### 用的模型和我选的不一样

在「运行日志」里展开这次请求，能看到模型是怎么换的。多半是这条 Key 的某一档指定了模型。

### 密钥会写进配置文件吗

不会。`settings.json` 里只有一段占位文字，真正的密钥加密存在 SynaRoute 的密钥库里。

### 日志里有我的对话吗

默认没有。在设置里打开「记录调用模型日志」才会记，排查完记得关掉。

## 反馈问题

在 [GitHub](https://github.com/EngineeMoMo/SynaRoute/issues) 提交问题时，写上报错原文，并附上设置页「导出诊断报告」生成的文件。报告里没有密钥。自己复制日志时，请先检查有没有敏感内容。
