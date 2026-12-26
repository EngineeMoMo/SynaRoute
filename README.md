<div align="center">

<img src="site/public/logo-256.png" width="96" height="96" alt="SynaRoute" />

# SynaRoute

**多个 Key 互为备份，多个模型协同思考**

本机运行的 API 路由代理，按客户端管理厂商 Key、模型和故障切换，支持 Claude CLI、Claude 桌面端、Codex 及八个独立 Agent 端。<br>
主 Key 报错自动换下一个；也能让多个模型并行回答同一个问题，再由决策者综合出结论。

[官网](https://synaroute.mofamilys.com) ·
[下载](https://github.com/EngineeMoMo/SynaRoute/releases/latest) ·
[路由策略使用手册](docs/37-路由策略使用手册.md) ·
[CLI 接入手册](docs/12-CLI用户手册.md) ·
[大脑聚合](docs/10-大脑聚合使用说明.md) ·
[MCP 接入](docs/06-MCP使用手册.md)

![Tauri 2](https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white)
![Rust](https://img.shields.io/badge/Rust-backend-CE422B?logo=rust&logoColor=white)
![React 18](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![Windows](https://img.shields.io/badge/Windows-10%2B-0078D6?logo=windows&logoColor=white)
![Release](https://img.shields.io/github/v/release/EngineeMoMo/SynaRoute?label=release)

</div>

---

## 这是什么

你有多个 AI 服务的 Key（不同厂商、不同中转站），希望：

- 一个 Key 限流或报错时**自动切到下一个**，不用手动改配置；
- 厂商的真实模型名和客户端期望的对不上时**自动映射**；
- 密钥**本机加密存放**，不散落在各处明文配置里。

SynaRoute 在 `127.0.0.1` 上起一个本地代理端口，客户端把请求发给它，它再按你的规则转发给真正的上游。**默认只有本机能连**；在设置里打开局域网共享后，其他设备要带访问令牌。

<div align="center">
<img src="site/public/screenshots/zh/client-light.webp" width="820" alt="SynaRoute 主界面：Key 列表、优先级排序、健康状态与代理端点" />
<br><sub>截图取自软件的浏览器预览模式，其中的地址与 Key 均为示例数据</sub>
</div>

## 功能

| | |
|---|---|
| **故障转移路由** | Key 按列表顺序构成优先级，从上往下找第一个可用的，一条报错就在同一次请求里接着试下一条。连续失败 3 次的 Key 停用 60 秒，到点自动重新参与；上游说了限流要等多久，就按它说的时间跳过。 |
| **大脑聚合** | 同一个问题交给多个模型并行回答，再由你指定的决策模型综合出结论。两种汇总策略（压缩汇总省额度 / 全量上下文保信息），成员可按需只读检索工作目录里的代码，也支持传图。另可作为 MCP 工具供 Codex CLI 与 Claude Code 调用。 |
| **跨协议转换** | Anthropic Messages、OpenAI Chat Completions、OpenAI Responses 三种协议两两互转，请求体、非流式响应体与流式 SSE（六个方向）全覆盖，含工具调用与多轮历史。**故障转移可以跨协议** —— 主 Key 和备用 Key 不必是同一家厂商。 |
| **模型映射** | 把厂商真实模型名映射成客户端认识的名字，客户端仍按熟悉的名字调用。可配兜底模型，用于候选 Key 不提供所请求模型时的降级。 |
| **加密密钥存储** | 默认用 Windows 数据保护接口（DPAPI）加密，密文与当前 Windows 账户绑定。可选开启主口令增强模式，改用 Argon2id 派生密钥配合 AES-GCM。 |
| **一键接入客户端** | Claude CLI、Claude 桌面端和 Codex 保留原有行为：启动时备份并写入各自的配置，停止时还原。 |
| **独立 Agent 端** | OpenCode、Grok Build、Hermes Agent、Pi、MiniMax Code、OpenClaw、Oh My Pi 和 Kimi Code 在侧栏各占一项。各自维护 Key 池、模型、端口和日志；原生配置可以预览、复制、确认写入和还原。OpenCode 1.x / 2.x 是同一端的两种格式。 |
| **运行日志** | 每次转发命中哪个 Key、模型被解析成什么、上游返回什么状态、是否发生转移，都可查、可搜索、可导出诊断报告。记录完整对话正文的开关默认关闭。 |
| **配置导入导出** | 整套配置可打包带走，支持合并或覆盖导入。含密钥的导出用你设定的口令重新加密（密钥密文绑本机账户，换机器解不出）。 |
| **托盘与自启动** | 常驻托盘，图标随代理运行状态变化。右键可按端启停代理、快速切换主 Key。可选开机自启并最小化到托盘。 |

## 安装

到 [Releases](https://github.com/EngineeMoMo/SynaRoute/releases/latest) 下载 `SynaRoute_<版本>_x64-setup.exe`，双击安装（当前用户安装，无需管理员）。

- **系统要求**：Windows 10 (1809) 或 Windows 11
- 首次运行若缺 WebView2，安装包会自动下载安装（Win11 一般自带）
- **macOS 提供 Apple Silicon 与 Intel 安装包**；当前仍未使用 Apple Developer ID 签名，也未完成公证，首次打开可能提示无法验证开发者
- **Linux 提供 AppImage、deb 和 rpm**，需要 Ubuntu 22.04、Debian 12 或更新的系统；先在设置里启用主口令，才能保存密钥
- 软件内置在线更新，也可以直接装新版覆盖

装好后照 [CLI 接入手册](docs/12-CLI用户手册.md) 走三步就能跑起来：加 Key → 点启动 → 客户端直接用。

**接入 Agent：** 例如选择侧栏 **Pi** → 在 Pi 页添加并启用带模型的 Key → 启动代理 → 核对原生文件和片段 → **写入客户端配置**。不需要先配置 Codex。各端差异及还原方式见 [Agent 接入说明](docs/agent-access.md)。

## Docker 路由服务（Linux）

只需要代理、不需要桌面窗口时，可使用[容器部署指南](deploy/container/README.md)。容器与桌面端共用 Rust 路由引擎和厂商预设；不运行托盘、MCP 或客户端配置接管，也不会读取桌面密钥库。

**OpenCode 2.x** 可通过容器鉴权后的 `GET /clients/opencode/config` 导出配置。这个接口与桌面端的 Agent 接入相互独立；容器不会写宿主机的客户端配置。模型选择与验证命令见[容器客户端接入说明](deploy/container/README.md#接入-opencode-2x)。

## 从源码构建

需要 [Node.js](https://nodejs.org/) 20 或 22+（建议使用 LTS）、[Rust](https://rustup.rs/) 稳定版，以及 Windows 上的 MSVC 工具链。

```bash
npm install
npm run tauri build
```

> [!IMPORTANT]
> **生产 exe 必须用 `tauri build`，不要用裸 `cargo build --release`。**
> 裸 cargo 构建不执行前端构建、不嵌入 `dist`，产出的 exe 运行时会去连 `localhost:1420`，
> 在没有 dev server 的机器上直接白屏。详见 [构建部署指南](docs/04-构建部署指南.md)。

只想快速验证、不要安装包时加 `-- --no-bundle`。跑测试：

```bash
cd src-tauri && cargo test --lib
```

## 数据与隐私

- **全部在本机。** 配置与加密后的密钥位于当前用户应用数据目录下的 `SynaRoute` 文件夹（`%APPDATA%\SynaRoute\{config.json, secrets.enc}`），没有服务器端存储。
- **程序开着就会发的只有三种请求**：发往你在 Key 里填的地址（转发、拉取模型列表、健康检查和查余额）；检查新版本（GitHub，每 30 分钟一次）；每天下载一次公开的模型价格文件（LiteLLM 维护，经 jsDelivr，用于估算花费，不携带任何本机数据）。
- **其余的要你先打开或点击才会发生**：大脑聚合和意图选模发给你选的 Key；「动态思考」把问题文本发给你选的判断服务（本机 Laya 不出本机）；安装 Laya 时从官方源下载 Python 与依赖、从 Hugging Face 下载模型（打开镜像开关后改从第三方镜像 hf-mirror.com 下载）；「应用」页检查更新和安装时访问 npm、PyPI、GitHub、Homebrew 和各厂商的下载站；「Skills」页访问 GitHub、你添加的 GitLab 仓库和 skills.sh。完整的清单在[隐私政策](https://synaroute.mofamilys.com/zh/privacy)里。
- **不收集使用数据**，没有账号体系，不做配置同步。
- **可选意图路由**：只有选择已启用的 Auto 入口时，才可能将最新用户文本和规则说明发给指定判断 Key／模型，并产生费用。敏感内容检测在本地先执行：提醒模式仍发送原文，拦截模式拒绝命中或检查失败；不覆盖图片／二进制／加密推理、独立大脑会诊及绕过代理的调用。自定义词加密保存，本地试扫不调用模型。
- **日志默认只记元信息**（时间、命中的 Key、模型、上游状态码）。「记录调用模型日志」开关默认关闭，开启后日志才会包含完整对话正文（含系统提示词），建议排障时临时开、查完关掉。
- **彻底清除**：先在每个客户端的页面点「停止」（或「撤回接入改动」）还原客户端配置，再退出并卸载，最后删掉那个 `SynaRoute` 文件夹和设置里显示的日志目录。

需要你知道的两点风险：本地代理监听在回环地址上，同一台机器上的其他程序理论上可以访问该端点，请不要把代理端口暴露到公网；DPAPI 加密防的是文件被复制走，不防已经登录了你账户的程序。

HTTP 接入限制：外部网页和 `Origin: null` 请求会被拒绝；原生客户端可不发送 Origin。代理请求体上限为 32 MiB，MCP 为 1 MiB，读取请求体最多等待 30 秒；每个监听服务最多接入 64 个连接，全局最多同时读取 4 个请求体。上游地址必须填写最终 API 地址，带密钥的请求不会自动跟随重定向。

## 文档

面向使用者：

- [CLI 用户手册](docs/12-CLI用户手册.md) —— Claude Code 命令行接入，从装到跑通
- [Skill 管理说明](docs/17-Skill管理说明.md) —— 本地 Claude CLI / Codex / Antigravity 同步，以及 Claude 桌面端 ZIP 导入边界
- [大脑聚合使用说明](docs/10-大脑聚合使用说明.md) —— 多模型并行 + 决策者汇总怎么配
- [MCP 使用手册](docs/06-MCP使用手册.md) —— 把大脑聚合作为 MCP 工具接入 Codex CLI / Claude Code

面向开发与维护：

- [需求规格说明书](docs/01-需求规格说明书.md) · [技术架构设计](docs/02-技术架构设计文档.md) · [UI/UX 设计](docs/03-UIUX设计文档.md)
- [构建部署指南](docs/04-构建部署指南.md) —— 构建流程与踩过的坑
- [交接与待办清单](docs/14-交接与待办清单.md) —— 接手必读
- [架构评审报告](docs/15-架构评审报告.md) —— 问题分级、优化方案与「不建议改动」清单
- [MSIX 虚拟化踩坑复盘](docs/11-MSIX虚拟化踩坑复盘.md)

官网源码在 [`site/`](site/) 目录，是独立的 npm 工程，见 [site/README.md](site/README.md)。

## 反馈

用着有问题欢迎提 [Issue](https://github.com/EngineeMoMo/SynaRoute/issues)。附上软件内「导出诊断报告」生成的文件会更容易定位问题 —— 该报告不含密钥明文。

**提 Issue 时请不要贴真实的 API Key。**

## 许可

源码公开在本仓库供查阅，但**目前尚未附带开源许可证**。在作者另行声明之前，未经许可请勿再分发、二次打包或商业分发。查阅、自行构建、自己使用都没有问题。

---

<div align="center">
<sub>作者 <a href="https://github.com/EngineeMoMo">@EngineeMoMo</a> · <a href="https://synaroute.mofamilys.com">synaroute.mofamilys.com</a></sub>
</div>
