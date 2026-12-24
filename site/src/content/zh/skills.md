# Skills 管理与 Claude 桌面端

SynaRoute 的「Skills」页面保留一份主副本，再按开关同步到 Claude CLI、Codex 和 Antigravity 的本地 Skills 目录。Claude 桌面端的 Skills 由 Claude 账户管理，用法不同。

## 先看结论

- **Claude CLI、Codex**：链接或复制到本机目录。用链接时，改了主副本立即生效。
- **Antigravity**：只认真实目录，所以始终复制。
- **Claude 桌面端**：要上传 ZIP，它不会扫描本机的 Skills 目录。把 Skill 链接到 `~/.claude/skills`，桌面端也认不出来，更不会把本地更新推送到账户。

页面上的工具开关只管本机目录；桌面端请用 Skill 卡片上的「桌面端 ZIP」按钮。

## 同步到 Claude CLI、Codex 和 Antigravity

1. 打开 SynaRoute 的「Skills」页面。
2. 从「发现」、文件夹或 ZIP 安装 Skill。
3. 在「安装 / 恢复后启用到」里选择要用的工具，可以多选。装好以后，每张 Skill 卡片上还能单独开关。
4. 在「存储与同步」里选择同步方式：
   - **自动**：优先建链接，建不了就改用复制；
   - **仅链接**：建不了链接就报错，不会改用复制；
   - **仅复制**：始终复制文件。

默认目标目录是：

| 工具 | 本地目录 |
| --- | --- |
| Claude CLI | `~/.claude/skills/` |
| Codex | `~/.codex/skills/` |
| Antigravity | `~/.gemini/config/skills/` |

设置过环境变量 `CLAUDE_CONFIG_DIR` 或 `CODEX_HOME` 的，以它们指向的目录为准。

- **Windows 上的链接**是目录联接，不需要管理员权限，也不用打开开发者模式。
- **用复制的工具**（包括 Antigravity），主副本改过之后要点一次「重新同步」。
- **没有检测到 Antigravity** 时，它的开关不能用，SynaRoute 也不会替它创建配置目录。先安装并运行一次 Antigravity，再刷新页面。

主副本默认保存在 SynaRoute 的数据目录，也可以搬到通用的 `~/.agents/skills/`。Codex 会直接读取这个通用目录，搬过去以后，在 SynaRoute 里对 Codex 停用就不起作用了，别的工具也可能扫描到它。

## 先看清单，再动手

点「重新同步」或「预览并保存」以后，SynaRoute 先列出每个工具目录要新建、更新或移除什么，你确认了才执行。如果这期间目录又有变化，它会拒绝执行，请你重新预览。

下面这些算冲突，SynaRoute 不会覆盖它们：

- 已有同名目录，内容和主副本不一样；
- SynaRoute 放过去的副本被改过；
- 那里是一个指向别处的链接，或者一个同名文件。

「重新同步」会跳过冲突，其余照常完成。更换存储位置或同步方式时，只要有冲突就不能保存；执行中途有一项失败，已经做的改动会全部撤回。

## 接管工具里原有的 Skill

工具目录里原有的 Skill 导入以后，SynaRoute 会另存一份主副本，原目录默认不动，也不能在这里停用。想统一管理，就点卡片上的「接管」：先把原目录备份到「备份与恢复」，再换成链接或副本，之后就能在 SynaRoute 里开关。

只有内容和主副本一致才能接管。内容不同，或者目录里有 `.git`，SynaRoute 都不会动它。

本机有好几个没管理的 Skill 时，可以点「全部导入」一次导入，也可以先勾选「导入后接管原目录」。同名但内容不同的不会导入，会单独列出来。

## 检查目录

「检查目录」只读取，不改动任何文件。它列出三个工具目录里有什么，并指出失效的链接、冲突、重复的 Skill、还没同步的副本和上次中断留下的临时目录，每一条都附上处理建议。

## 导入 Claude 桌面端

Claude 桌面端的聊天和 Cowork 使用账户里的 Skills。导入步骤如下：

1. 在已管理的 Skill 卡片上点击「桌面端 ZIP」，保存导出的 ZIP。
2. 打开 Claude 桌面端的 `Customize → Skills`。
3. 创建 Skill 并上传 ZIP，然后在 Claude 中启用。

导出成功只表示 ZIP 已生成，不表示 Skill 已经上传或启用。能不能用，还要看 Claude 账户的 Skills 权限，以及桌面端是否支持 Skill 需要的依赖。

## 更新桌面端的 Skill

主副本或本机工具目录更新以后，Claude 账户里的那一份不会跟着变。要更新桌面端，请重新点击「桌面端 ZIP」，再到 `Customize → Skills` 上传新的包。

只用 Claude CLI、Codex 或 Antigravity 的话，不需要导出 ZIP，打开对应的工具开关就行。

## 安全边界

导入、安装、同步和更新都不会执行 Skill 里的脚本，更新和卸载之前会先备份。导出桌面端 ZIP 时，遇到 `.env`、常见的密钥和凭据文件，以及 `.git`、`.svn`、`.ssh`、`.gnupg` 里的内容会拒绝导出，避免把敏感文件一起上传。
