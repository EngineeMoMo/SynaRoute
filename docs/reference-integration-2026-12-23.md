# 开源参考项目更新整合（2026-12-23）

SynaRoute 的本地 `master` 和远端 `EngineeMoMo/SynaRoute:master` 核对时均为 `88e961a8`。公开 Fork 中没有待合入的业务代码：4 个 `master` 分支都是本地历史，另外 2 个 `main` 分支指向同一个仅含 `LICENSE` 的初始提交。本次没有合并该许可证，也没有在 GitHub 新建 Fork。

## 对照基线

仅在 `D:\ReferenceProject` 下更新 3 个已有参考仓库的远端跟踪引用，保留各自的工作区。下表是本次拉取的区间，不代表全量移植。实现使用 SynaRoute 自己的 Rust、React 和测试框架，不引入其他项目的构建依赖。

| 参考仓库 | 之前的远端引用 → 本次核对的提交 | 采用的行为 |
| --- | --- | --- |
| `farion1231/cc-switch` | `8cb37ad5` → `c8388dd25440bf7855adcb98ddf10f95fba2d446` | `1b6355fa` 模型分页、`c8388dd2` Windows OpenCode Desktop 随附 CLI |
| `router-for-me/CLIProxyAPI` | `dbe641f2` → `49290bdec9e0eb8fb5b0f7c37300e1de2c404daa` | `d65cad05` 提前结束的流式工具调用 |
| `caidaoli/ccLoad` | `4c6267d` → `11a316f8db02afa51792d211c3631c8d990be4d8` | `8a354a3` 内容拒绝不触发故障转移 |

## 适配和边界

- **模型拉取**：`data` 列表明确返回 `has_more: true` 时，按 `last_id` 请求下一页。保留原端点、认证和筛选参数，按首次出现顺序去重。请求 `limit=1000` 被 400/422 拒绝时降为 100，再尝试不带 `limit`。最多再取 20 页，总翻页时间限制 15 秒，所有成功页共用响应体大小上限。与参考实现不同，分页失败、游标重复或一直没有新增模型时报错，不用部分结果覆盖草稿或已保存的模型。
- **Windows 应用管理**：从常用目录、搜索路径和卸载注册表识别新旧两种 OpenCode Desktop 布局。仅将与桌面程序配对的 `opencode-cli.exe` 作为附带副本；独立 CLI 优先。可以切换和打开附带副本，不能单独检查更新、升级或卸载它。升级结果、按钮和批量清单均绑定所选路径；路径失效不会改用另一个副本执行检查。
- **跨协议流式工具调用**：Chat 转 Responses 或 Anthropic 时，提前出现的 `finish_reason` 不再把半段参数当成完整工具调用。只收取主候选中原有、未完成调用的匹配片段，保留尾帧用量。到 `[DONE]` 或 EOF 仍不完整则返回流式错误；`length` 截断不交付工具。没有改写同协议直通流。
- **代理拒答**：流式请求开流前和非流式请求收到明确的 HTTP 400 内容策略错误时，返回拒答原因，不重发、不换 Key、不设置配额冷却。仅按结构化策略码或严格限定的 `invalid_request_error` 文案识别。普通参数错误、鉴权错误、429、5xx 和已经开始的 SSE 不使用这条判断。

## 验证

在 Windows 上使用本地模拟 HTTP 上游、合成 SSE 帧、临时目录和前端静态渲染测试。未安装、升级或卸载真实客户端，未调用付费模型。未实测 macOS/Linux 桌面端。

- `cargo test --offline --locked --manifest-path src-tauri/Cargo.toml --lib`：连续两轮通过，每轮 1,928 通过、23 忽略。
- `cargo clippy --offline --locked --manifest-path src-tauri/Cargo.toml --lib --all-targets -- -D warnings`：通过。
- `npm test`：71 个测试文件、520 项通过；`npm run test:perf-report`：2 项通过。
- `npm run gates` 和 `npm run build`：通过；Vite 提示主包超过 500 kB。
