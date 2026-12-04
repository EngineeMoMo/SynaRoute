# Skill 管理说明

SynaRoute 的「Skills」页面使用独立主副本保存技能，再按 Claude CLI / Codex 的开关同步到工具目录。Claude 桌面端不作为本地同步目标，而是通过 ZIP 导出后上传到 Claude 账户。设计参考 CC Switch 的 SSOT、来源发现、内容哈希和备份机制。导入、安装、同步及更新都不执行 Skill 内的脚本。

## 已实现能力

- 本地扫描、启停和卸载使用客户端配置目录下的 `skills` 子目录。Claude CLI 读取 `CLAUDE_CONFIG_DIR`，Codex 读取 `CODEX_HOME`，默认分别为 `~/.claude` 和 `~/.codex`。切换配置目录后，旧位置的副本保留，可在 Skills 设置中重新同步到新位置。
- 文件夹导入：选择包含根目录 `SKILL.md` 的普通目录。
- ZIP 安装：识别根目录和多层目录中的 `SKILL.md`，一个 ZIP 可安装多个技能；同名项跳过，逐项报告成功、跳过和失败。
- Claude 桌面端导出：卡片上的「桌面端 ZIP」将主副本打包为 `<目录名>/SKILL.md` 及附属文件，通过原生保存框导出。随后在 Claude 桌面端的 `Customize → Skills` 创建并上传 Skill，再启用。当前公开流程没有提供可供桌面端自动扫描的本地 Skills 目录，因此把主副本软链接到 `~/.claude/skills` 也不会让桌面端自动识别；这里的 CLI / Codex 开关只控制本地目录。桌面端账户中的 Skills 更新后需要重新导出并上传，账户权限及技能依赖仍以 Claude 的实际支持为准。
- 操作状态：安装、导入、更新、检查更新、同步、恢复、导出和搜索有对应加载提示；当前按钮显示转圈，页面或弹窗的状态条在滚动时保持可见。操作期间阻止重复提交，成功、失败或取消文件选择后恢复交互，批量结果通过提示显示。
- 仓库发现：支持公开 GitHub 和公开 GitLab（包括自定义域名与多层组织）；预置 `anthropics/skills`、`vercel-labs/skills`。仓库可以新增、编辑、停用和移除。空分支从服务器解析默认分支。
- 发现缓存：每个仓库缓存 5 分钟；进入发现页可读取缓存，手动「搜索 / 刷新」强制重新下载。一个仓库失败不会隐藏其他仓库的成功结果。
- `skills.sh` 搜索：至少 2 个字符、分页、安装次数与仓库来源。安装时重新读取真实仓库并解析唯一目录，避免把 `skillId` 当成精确目录；匹配歧义会报错。
- 单项与批量管理：按工具启停、更新、卸载；可按文本、来源、可更新状态筛选。批量结果逐项返回，失败项保留选择以便重试。
- 更新检测：按仓库下载并比较内容哈希；更新前备份，更新后重新同步已启用的目标。主副本和工具副本的外部修改受到保护。
- 备份恢复：列出、校验、恢复和删除备份。恢复可选择目标工具；同名已安装目录不覆盖。兼容第一阶段的卸载备份。
- 同步设置：自动（优先软链接，失败回退复制）、仅复制、仅软链接；可立即重新同步全部目标。
- 存储迁移：支持 SynaRoute 数据目录和 `~/.agents/skills` 之间双向迁移，只迁移清单中记录的主副本。
- 中英文界面、浏览器 mock 预览、IPC 契约与文件操作回归测试。

## 操作流程

1. 在「安装 / 恢复后启用到」选择 Claude CLI 和 / 或 Codex；均关闭时，新的目标副本不会被创建。Claude 桌面端不在此开关中，使用每个 Skill 卡片上的「桌面端 ZIP」单独导出。
2. 通过「发现」、导入文件夹或安装 ZIP 添加技能。发现行可打开仓库中的说明文档。
3. 在「已安装」列表中控制工具开关、检查更新，或选择多个条目后批量操作。
4. 卸载会先备份；在「备份与恢复」选择目标后恢复。恢复更新前的旧版本时，需要先卸载当前版本，卸载也会生成备份。
5. 更改存储位置或同步方式后点击「保存并同步」。冲突时报告失败并回滚本次变更。

## 数据与启停语义

| 内容 | 位置 |
| --- | --- |
| 主副本（默认） | SynaRoute 应用数据目录下 `skills/` |
| 主副本（通用位置） | `~/.agents/skills/` |
| 清单、来源、同步所有权和设置 | SynaRoute 数据目录下 `skills.json` |
| 备份 | SynaRoute 数据目录下 `skill-backups/<备份 ID>/` |
| Claude CLI 目标副本 | `~/.claude/skills/` |
| Codex 目标副本 | `~/.codex/skills/` |
| Claude 桌面端 | Claude 账户中的 Skills；无本地同步目录 |

导入已有工具目录时，原目录继续保留，并标记为「保留原目录」。SynaRoute 不获得删除它的权限；关闭已启用的外部原目录会要求先手动移走原目录。卸载只移除 SynaRoute 创建且未被外部修改的目标副本，原目录可继续被对应工具读取。

`~/.agents/skills` 是可被工具直接扫描的通用位置。因此选择此位置时，工具可能不依赖 SynaRoute 的目标开关就发现其中的技能。需要严格控制启停时使用默认的 SynaRoute 数据目录。界面会显示此差异。

自动同步在 Windows 无法创建软链接时回退为复制；仅软链接模式会显示权限错误，并保留原状态。清单记录每个目标实际采用的方式。

### Claude 桌面端的边界

截至 2026 年 12 月 4 日，Claude 桌面端的公开流程是上传 Skill ZIP，而不是监听本机目录。正确流程是：

1. 在已管理的 Skill 卡片上点击「桌面端 ZIP」，保存导出的 ZIP。
2. 打开 Claude 桌面端的 `Customize → Skills`，创建并上传该 ZIP。
3. 在 Claude 中启用 Skill；本地内容更新后重新导出并上传。

软链接只改变本机文件系统路径，不会把本地变化推送到 Claude 账户，也不会触发桌面端重新扫描。若只使用 Claude CLI 或 Codex，才使用本页的同步方式设置；若同时使用桌面端，需要额外完成上传步骤。

## 一致性与路径保护

- 主副本、工具副本分别保存基准哈希。读取列表只标记本地修改，不把修改后的哈希当成远程基准。恢复被修改过的远程备份后，仍保留本地修改保护。
- 新内容先进入临时目录；目录替换通过同父目录重命名完成。全部目标同步和清单原子写入成功后才清理旧目录。遇到普通错误，按相反顺序恢复源目录及目标目录。
- 如果回滚过程中发现新的外部修改，不覆盖这些内容，保留恢复副本并在错误中返回其路径。进程崩溃 / 断电不是自动事务恢复承诺；不要手动清理尚需恢复的 `.synaroute-skill-*` 目录。
- 存储目录与目标目录不得重叠；目录路径中的符号链接 / Windows 重解析点被拒绝。只有 SynaRoute 自己部署且记录了目标地址的软链接可以被移除。
- ZIP 拒绝绝对路径、`..`、反斜杠歧义、Windows 设备名 / ADS、大小写重复路径、符号链接和特殊文件。解压在临时目录中完成，全部路径预检后才写入。
- 单次下载 / ZIP 输入最多 64 MiB；单文件最多 64 MiB；解压总量最多 256 MiB；最多 10,000 项，目录层数最多 32。`SKILL.md` 最大 1 MiB。
- 下载只用 HTTPS，连接超时 10 秒、请求超时 60 秒，限制重定向数量并拒绝跨主机重定向；同时拒绝解析到本机、私有或特殊用途 IP 的仓库域名，并固定直连请求的解析结果以降低 DNS 重绑定风险。系统代理仍按系统设置工作；使用代理时，目标地址由代理侧解析，应用无法验证代理侧的 DNS 结果。仓库发现最多并发处理 4 个不同仓库。默认支持公开仓库，不提供私有仓库令牌配置。
- 备份最多保留 100 份、总容量上限 2 GiB；达到任一上限时会拒绝创建新备份，用户可在备份管理中删除旧备份后继续。
- 桌面端 ZIP 导出遇到 `.env`、常见密钥/凭据文件，以及 `.git`、`.svn`、`.ssh`、`.gnupg` 内容时会拒绝导出，避免意外携带敏感信息。
- 备份 ID、元数据中的目录名和来源相对路径重新校验；不信任备份中保存的绝对 `managedPath`。

## 实现位置

- `src-tauri/src/skills/model.rs`：数据模型与旧清单兼容。
- `src-tauri/src/skills/files.rs`：路径检查、内容哈希、ZIP、复制 / 软链接与事务回滚。
- `src-tauri/src/skills/manager.rs`：主副本、工具同步、更新、迁移和备份。
- `src-tauri/src/skills/remote.rs`：仓库下载、发现缓存和 skills.sh 搜索。
- `src-tauri/src/skills/commands.rs`：异步 IPC；本地文件操作在后台线程执行，网络等待不持有 Skills 状态锁。
- `src-tauri/src/skills/export.rs`：按清单 ID 导出 ZIP；复用文件检查和大小限制，拒绝保存到应用数据及同步目录，保存框取消不产生文件。
- `src/pages/SkillsPage.tsx`、`src/components/SkillControls.tsx`：管理界面。
- `src/lib/skillsTypes.ts`、`src/lib/bridge.skills.ts`：前后端契约。

## 验证

```powershell
npm run build
npm test
cargo test --manifest-path src-tauri/Cargo.toml --lib --offline
cargo test --manifest-path src-tauri/Cargo.toml skills::tests::live_ --lib --offline -- --ignored --nocapture
node scripts/check-forbidden.mjs
node scripts/check-ratchet.mjs
git diff --check
```

`live_` 测试需要真实网络，覆盖 GitHub 默认分支解析、ZIP 下载、临时目录安装 / 卸载 / 恢复，以及 skills.sh 搜索响应；常规测试默认跳过它们。测试使用注入的临时 `Manager { data, home }`，不写入用户的真实工具目录。

手动启动隔离验收实例时同时设置 `SYNAROUTE_DATA_DIR` 和 `SYNAROUTE_SKILLS_HOME` 为绝对临时路径。仅覆盖应用数据目录不会改变 Claude / Codex 的默认用户目录。浏览器预览使用 mock；真实文件行为由 Rust 临时目录测试覆盖。
