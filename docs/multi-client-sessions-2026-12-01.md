# 多客户端会话管理对照与接入（2026-12-01）

参考仓库位于 `D:\ReferenceProject\CodexPlusPlus`。本轮已成功更新远端引用，
对照提交为 `b237064af872aaf4d96ede20d0f3680c4c97cac4`（`origin/main`）。
这份记录取代初版基于 `fb500509` 的对照结论。

核对范围：

- `apps/codex-plus-manager/src/SessionAgentTabs.tsx`
- `apps/codex-plus-manager/src/AgentSessions.tsx`、`ProjectSessionPage.tsx`
- `crates/codex-plus-core/src/gateway/sessions.rs`
- `apps/codex-plus-manager/src-tauri/src/gateway_commands.rs`、`commands.rs`
- `crates/codex-plus-data/src/storage.rs`、`provider_sync.rs`

参考项目采用 AGPL-3.0；本次按其数据格式和可观察行为，使用 SynaRoute 现有
React/Tauri/SQLite 接口实现适配，没有将参考项目作为构建依赖或复制其完整模块。
不将“逐项对照”描述为未经证明的全部版本、全部平台或像素级 100% 一致。

## 接入范围

按用户 2026-12-01 的要求，Grok 暂时隐藏。当前页签为 Codex、Claude Code / Desktop 和全部客户端；
全部视图的加载、刷新、搜索、计数及错误重试仅包含 Codex 与 Claude，旧的 Grok 页签选择会回到全部客户端。
Grok 适配器和数据格式支持保留，之后可通过统一的客户端启用列表恢复入口。

| 客户端 | 数据来源 | 行为 |
| --- | --- | --- |
| Codex | 当前 CODEX_HOME 会话文件、CODEX_SQLITE_HOME 会话库 | 列表、分页搜索、复制恢复命令、删除与撤销；另有原有同步、归档、导出、修复入口 |
| Claude Code | CLAUDE_CONFIG_DIR 或 ~/.claude/projects/*/*.jsonl | 标题、目录、时间、搜索、复制恢复命令、备份后删除 |
| Claude Desktop Code | claude-code-sessions/账号/组织/local_*.json 及关联 CLI 记录 | 以 Desktop 标题、归档为准，合并当前、旧版、取消归档前的 CLI 会话；删除墓碑与共享历史保护 |
| Grok（暂时隐藏） | GROK_HOME 或 ~/.grok/sessions/session_search.sqlite | 保留读取、恢复命令及备份删除适配；当前界面不加载、不展示 |

Claude Desktop 路径覆盖 Windows Local/Roaming/MSIX LocalCache、官方及第三方部署目录，
以及 macOS/Linux 的相应目录。这里只处理本地 Code 会话，不接入云端普通聊天。
其他模型提供商不等于会话适配器，未添加参考页中不存在的 Gemini/OpenCode 会话入口。

## 列表行为对照

| 参考行为 | 本次实现 |
| --- | --- |
| Codex / Claude / Grok / 全部页签 | 同一管理页，默认全部；标签显示已加载的匹配数量；按用户要求暂时隐藏 Grok |
| 按需读取，切回缓存，记住页签 | 模块级 store；按客户端缓存，记住页签与搜索；刷新主动重读 |
| Codex 后端搜索、每页100、最多300 | 接入现有分页后端；300ms 防抖；保留真实总量；旧请求不能覆盖新结果 |
| Claude/Grok 多词本地搜索 | 标题、目录、ID、客户端名全部词匹配，支持 Windows 路径分隔符 |
| 最近使用项目优先，每组预览5条 | 已实现；展开剩余记录；搜索时展开匹配结果；全部视图最多显示300条 |
| 部分失败保留成功结果 | 按客户端分别保存状态，重试失败或有警告的来源；保留成功缓存 |
| 加载、无历史、搜索无结果、全部失败 | 分别显示；无结果可清除搜索 |
| 恢复命令包含项目目录 | 已实现，逐行显示复制成功或失败；特殊字符按 shell 引用 |
| 行内删除及确认 | 所有客户端可用；确认中锁定页签，执行中禁用写操作 |
| Codex 删除后撤销 | 已实现，包括没有 rollout 的原生数据库会话 |
| 相对时间与完整时间提示 | 已实现；无效时间不会使页面崩溃 |

SynaRoute 保留原有主题、详情、归档/来源筛选和时间排序。Codex 高级同步与维护入口保留，
返回普通列表时强制刷新 Codex 缓存，防止高级维护后的旧数据继续显示。

## 删除、备份与撤销

真实客户端写操作要求退出相应客户端，并使用维护锁。
客户端+来源+真实路径+ID 构成操作键；后端重新扫描和定位，不接受任意路径作为删除目标。
不完整扫描、无法识别的索引、路径越界、链接/reparse point、备份失败均阻止删除。

### Claude / Desktop / Grok

删除前将原文件、附属目录、索引写入应用数据目录
`backups/client-sessions/<UUID>/`，包含可人工找回的 `manifest.json`。
Grok 额外先在线备份数据库；文件修改或数据库提交失败会尝试回滚。
Desktop 删除创建墓碑、更新归档索引；仍被其他 Desktop 会话引用的历史保留。
删除标记也会抑制关联旧 CLI 会话重新出现。

这里与参考行为的有意差异：Windows 下使用 SynaRoute 自己的可恢复备份目录；
macOS 也使用该目录，而不是系统废纸篓。界面显示实际备份位置，不伪称送入系统回收站。
这两类客户端与参考界面一样，没有一键撤销入口。

### Codex

普通客户端列表中的删除结果包含撤销 token，备份位于
`backups/codex-session-trash/<UUID>/`。清单记录原始 CODEX_HOME、会话身份、
rollout 校验值、该会话的索引行、侧栏项和逐库逐表的原始行（包括 BLOB）。

- 同时处理 threads、工具/目标/附件/已读记录、spawn edges、自动化运行/收件记录、
  stage1_outputs、任务关联；任务只解除 assigned_thread_id，不删除任务本身。
- catalog、timeline ledger、scan entries 按实际 local host 与 thread ID 双重限定。
- catalog 结构变化与 revision 更新在同一事务内。
- session_index、侧栏相关项和 provider-sync tombstone 一起更新，避免删除后重建复活。
- 原生 paginated 会话不伪造 rollout；以数据库记录和关联索引恢复。
- 先完成备份、验证文件未变，准备各库事务，再写文件并提交；失败回滚，错误带备份位置。
- 撤销只恢复该会话，合并当前索引和侧栏，保留期间新增的记录和设置。
- 同 ID 新内容、任务重新分配、数据库架构/路径变化、错误 HOME、篡改备份均拒绝覆盖。
- 不整库覆盖恢复；未知的原生历史存储文件保持原状。多文件多数据库无法获得统一的文件系统事务，
  突然断电仍需依据清单恢复；这里验证的是可捕获失败的回滚，未声称验证过断电恢复。

Codex 高级维护页原有批量删除接口继续采用其既有备份与逐条失败报告；
新的“撤销最近一次 Codex 删除”对应普通客户端列表中的删除。

## 与同步修复的关系

前序修复继续保留：内部 guardian/subagent/job 排除、超过500项的 SQL 排除集合、
跨库最新记录选择、归档与删除墓碑、原生历史列表、local host 隔离、共享生命周期锁。
详见 `codex-session-sync-comparison-2026-12-01.md`。

截图中的 `elastic section minimums ... 128000 ... got 126000` 在当前隔离环境下未复现，
没有证据证明该错误根因已消失；不能将本次会话管理改动作为这个配置问题的修复证明。
本轮公开资料检索未获得可用的错误解释，仍以既有隔离探针结论为限。

## 验证与交付

- 前端六个相关测试文件：45 项通过。覆盖缓存、部分失败、过期搜索竞态、后端分页上限、
  分组预览、命令引用、内部线程排除、中英文词典。
- Rust 的新增会话删除测试覆盖逐条撤销、保留新记录和远程 host、原生历史、关联数据、
  任务重新分配冲突、侧栏合并、第二数据库失败、revision 失败、损坏备份、错误路径与 HOME。
- Claude/Grok：14 项通过，1 项只读现场探针默认忽略；初版已显式运行该探针，读到2条 Desktop、0条 Grok、0条警告。
- 隐藏 Grok 前，浏览器使用演示数据检查了全部页签、Grok、计数、无结果与清搜索、复制反馈、删除确认/取消、
  Codex 高级维护与返回；控制台没有 error。未执行真实删除。
- 隐藏 Grok 后，三个相关前端测试文件再次通过，共18项；页签断言确认只显示三个按钮且不含 Grok。
- Codex 会话最终回归：202 项通过、3 项按原标记忽略；新增删除/撤销部分12项。
- `cargo check --lib`、TypeScript、Tailwind 产物检查、仓库禁止项、文件大小棘轮及 `git diff --check` 通过。
- 使用 `node scripts/build-release.mjs` 构建 Windows NSIS/MSI 与更新签名：40/40 前端资源已嵌入；两个更新签名均验证成功；包内数据审计通过。

当前交付目录：`D:\ccfile\SynaRoute\output\release-v0.1.116-session-management`。
旧目录 `output/session-management-2026-12-01` 的安装包仍含 Grok 入口，保留作为此前交付记录。
本次发布版本为 0.1.116。

- 推荐安装包：`SynaRoute_0.1.116_x64-setup.exe`（9,646,087 字节）。
- SHA256：`898c58efcb3ed794bb99e9a7d943ba21ca35008bb0f44f23f91ca83ba794cdd8`。
- 同目录有 MSI、两个 `.sig` 和 `build-info.json`（源码基线、参考提交、启用/隐藏客户端、验证结果及文件哈希）。
- 未执行安装冒烟测试；真实安装会影响当前用户的安装注册表与正在运行的实例。本轮验证范围为源码回归、浏览器界面、构建和静态产物检查。

本轮没有改写真实会话、没有覆盖用户当前运行的安装版本。
