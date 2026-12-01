# Codex 会话同步对照与修复（2026-12-01）

业务基线：SynaRoute `8bd0225`，版本 `0.1.115`。参考代码位于
`D:\ReferenceProject\CodexPlusPlus`，以已获取的 `origin/main` 提交 `fb500509`
核对；该目录工作分支仍在 `7abbcf27`，比较时使用 `git show origin/main:...`，未切换或修改参考仓库。

## 本机证据

- 本机 `state_5.sqlite` 本次只读检查有 626 条线程，其中 497 条 Guardian、21 条 subagent、108 条 user。
- 518 条内部线程超过原实现的 `SQL_CHUNK = 500`。原代码对每批分别执行 `NOT IN`，
  第一批会更新第二批的排除项，第二批又会更新第一批。SQLite 回滚清单则按完整排除集合记录，导致实际写入范围与清单不一致。
- Desktop 索引中本地主机 86 条、ChatGPT 远端 24 条。检查时本地索引中没有发现 canonical 标记为归档、非 user 或空 preview 的记录。
  这个快照不能证明历史上从未发生污染，也不能把所有多余条目直接归因于远端同步。
- 用户提到的 GitHub URL 在本地线程标题、首条用户消息和 `session_index.jsonl` 名称中原本就存在；标题显示 URL 本身不能证明它来自另一台电脑。

## 逐项对照

| 行为 | CodexPlusPlus 参考实现 | 修复后的 SynaRoute |
| --- | --- | --- |
| 跨库同一线程 | 最新更新时间优先；时间相同优先保留排除状态 | 共用 `codex_session_records.rs`，展示、同步排除和目录修复采用同一副本 |
| 侧栏补行 | 排除归档、空用户内容、内部线程、exec、agent_role | 完整同步和 rollout 成功分支均检查资格，旧副本不能绕过 |
| 原生分页历史 | `history_mode = paginated` 时允许缺少 JSONL | 参与 provider 同步、目录修复和列表展示；没有实际文件时禁用文件操作，可在 Codex 中续聊和管理 |
| spawn/job 子线程 | 列表查询使用 edge/job 过滤 | edge/job 在列表与同步中均生效；明确的派生关系优先于普通 user 标签 |
| 批量 provider 更新 | 子线程排除与本地主机范围约束 | 先形成允许更新的 ID 集合，再分批执行 `IN`，不会分批取排除集合的补集 |
| 远端主机目录 | 按 local host 更新与修复 | 远端 host 的 provider、目录行均保留；本地孤儿检查也按已知 local host 取证 |
| 已删除会话 | 读取 `tmp/provider-sync-tombstones.json` | 尊重同一删除标记，不重新补行；不因标记删除历史数据 |
| 显示标题 | 优先 `session_index.jsonl` 最后一条有效名称 | 同样优先侧栏名称，坏行或空名称不会覆盖有效名称 |
| 并发维护 | `provider-sync.lifecycle.lock` | 与 Codex++ 共用生命周期锁，同时保留 SynaRoute 自身锁；已有目录锁时停止维护 |
| 多项目及归档 | 默认可展示全部，筛选控制列表 | 保留这些有效会话；同步确认明确说明实际范围不受列表筛选限制 |

参考文件：`crates/codex-plus-data/src/provider_sync.rs`、`storage.rs`、
`storage/session_paging.rs`。这次对齐的是上述数据和同步规则，没有宣称 UI 与参考项目逐像素一致。

保留的边界：SynaRoute 不写 `.codex-global-state.json` 或推进 Codex 全量扫描水位；
没有 JSONL 的会话暂由 Codex 自身执行归档、导出和删除。缺历史文件本身不会被用作自动删除本地目录行的理由。

## Guardian 截图

原错误是 `elastic section minimums must sum to DEFAULT_MAX_INPUT_TOKENS (128000), got 126000`。
当前运行的 CLI 为 `0.171.0-alpha.13.2`。当前配置已无 `[guardian_v2]`；旧备份中有
`sync_elastic_budgeting = false` 和 `async_elastic_budgeting = false`，当前 app-server 会将该节报告为未识别配置。

隔离临时 `CODEX_HOME`、使用模型目录副本、无账号凭据、本机无服务端口的检查中：

- `gpt-6.2-astra` 与 `codex-auto-review` 的 `thread/start` 均成功。
- 设置 `approvals_reviewer = auto_review` 后，`thread/start` 与 `turn/start` 均成功。
- 没有执行真实模型请求，也没有重写当前配置、登录状态或用户会话。

因此该报错在当前环境下未复现，尚不能认定根因已修复；没有添加无法验证的配置开关。
测试期间真实模型目录和当前模型发生了外部变化，所以当前成功结果也不能追溯证明截图发生时的配置有效。

## 验证范围

回归覆盖多于 500 条排除项、provider 清单与还原、远端主机保持不变、跨库新旧副本、
已归档记录不复活、内部线程和 job、原生分页历史、真实绝对路径、删除标记、侧栏改名、
数据库不可读、并发维护锁及数据库历史的界面操作边界。

验证结果：

- `cargo test --lib codex_session --no-default-features -- --test-threads=4 --quiet`：190 项通过、0 失败、3 项按原标记忽略。
  忽略项分别需要真实 Codex 二进制、真实 `CODEX_HOME`，或用于生成分页性能对比证据；没有将它们计作通过。
- `npm test -- tests/codexSessionPage.test.ts tests/codexSessionBrowser.test.tsx tests/sessionMaintenance.test.tsx`：3 个文件、27 项全部通过。
- `cargo check --lib`：通过，无警告。
- `node node_modules/typescript/bin/tsc --noEmit` 与 `npm run build`：通过，生产前端构建及 Tailwind 产物检查完成。
- `node scripts/check-ratchet.mjs` 与 `git diff --check`：通过。

真实 `.codex` 数据库只读取证；改写和还原均在临时测试夹具内验证。
初版完成源码修复与前端生产构建。后续多客户端接入已将这些修复一起构建到签名安装包，
交付与最终验证结果见 `multi-client-sessions-2026-12-01.md`；未替换用户当前运行的安装版本。
