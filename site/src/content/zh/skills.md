# Skills 管理与 Claude 桌面端

SynaRoute 的 Skills 页面保留一份主副本，再按开关同步到 Claude CLI 和 Codex 的本地 Skills 目录。Claude 桌面端的 Skills 由 Claude 账户管理，使用方式不同。

## 先看结论

- **Claude CLI / Codex**：可以直接同步到本机目录，也可以使用软链接。
- **Claude Desktop**：当前公开流程是上传 ZIP，不是监听本机 Skills 目录。
- 把 Skill 软链接到 `~/.claude/skills` 不会让 Claude Desktop 自动识别，也不会把本地更新推送到账户。

因此，页面上的 Claude CLI / Codex 开关只控制本地目录；桌面端请使用 Skill 卡片上的「桌面端 ZIP」按钮。

## 同步到 CLI 或 Codex

1. 打开 SynaRoute 的「Skills」页面。
2. 从「发现」、文件夹或 ZIP 安装 Skill。
3. 在「安装 / 恢复后启用到」中选择 Claude CLI、Codex，或两者都选。
4. 在 Skills 设置中选择同步方式：
   - **自动**：优先创建软链接，失败时回退为复制；
   - **仅复制**：始终复制文件；
   - **仅软链接**：无法创建软链接时直接报告错误。

默认目标目录是：

| 客户端 | 本地目录 |
| --- | --- |
| Claude CLI | `~/.claude/skills/` |
| Codex | `~/.codex/skills/` |

主副本默认保存在 SynaRoute 的应用数据目录。也可以在设置中迁移到通用的 `~/.agents/skills/`，但这个目录可能被其他工具直接扫描，关闭开关后仍可能被发现。

## 导入 Claude Desktop

Claude Desktop 的桌面聊天和 Cowork 通过账户中的 Skills 工作。导入步骤如下：

1. 在已管理的 Skill 卡片上点击「桌面端 ZIP」，保存导出的 ZIP。
2. 打开 Claude Desktop 的 `Customize → Skills`。
3. 创建 Skill 并上传 ZIP，然后在 Claude 中启用。

导出成功只表示 ZIP 已生成，不表示 Skill 已经上传或启用。是否可用还取决于 Claude 账户的 Skills 权限，以及 Skill 所需的依赖是否被桌面端支持。

## 更新桌面端 Skill

SynaRoute 的主副本或 CLI / Codex 目标目录发生更新后，Claude Desktop 中的账户副本不会跟随软链接自动变化。更新桌面端 Skill 时，需要重新点击「桌面端 ZIP」，再回到 `Customize → Skills` 上传更新后的包。

如果只使用 Claude CLI 或 Codex，不需要导出 ZIP；直接使用对应的本地目标开关即可。若同时使用桌面端，则需要额外完成一次上传流程。

## 安全边界

导入、安装、同步和更新不会执行 Skill 内的脚本。桌面端 ZIP 导出会拒绝 `.env`、常见密钥 / 凭据文件，以及 `.git`、`.svn`、`.ssh`、`.gnupg` 内容，避免把敏感文件一起上传。
