# cc-switch 参考提交整合（2026-12-30）

SynaRoute 基线为 `223f7f0`（`master`）。本次从 `D:\ReferenceProject\cc-switch` 的 `ed6d51e5` 中选取三份代理层提交，按 SynaRoute 自己的 `upstream/` 模块结构、协议中枢与测试框架重写，不引入参考项目的依赖，也不改变同协议透传行为。

## 采用的提交

| 参考提交 | 标题 | 采用的行为 |
| --- | --- | --- |
| `335270b1561a996a56e4f5b28251e107baec1bcb` | `fix(proxy): keep plaintext reasoning content when encrypted_content is present (#10933)` | 同时带 `encrypted_content` 与非空 `content` 的 reasoning item 重放时保留明文；Responses/Anthropic 历史重放推理被 400 拒绝时摘除推理并同 Key 重试一次。 |
| `a2ab4f4318b249cc7d41b15788485d23b41cd8c0` | `fix(proxy): keep Codex custom tools declared inside a namespace` | 识别并转发 `functions` 等 namespace 内的 `custom` 工具（`exec` / `apply_patch`）；历史与 `tool_choice` 统一身份；回程还原 `custom_tool_call` 与 namespace；裸名有歧义时拒绝猜测。 |
| `4a56cace007859598da10af06f666d86c3821a34` | `fix(proxy): make Responses priming timeout absolute (#10670)` | Responses 首个有效输出前使用绝对 deadline，持续 lifecycle 事件不再无限续命；超时值 `0` 仍表示禁用。 |

## 适配与边界

- **reasoning 明文与重放整流**：`reasoning_bridge.rs` 的 `sanitize_reasoning_item` 仅在 `content` 非空时随 `encrypted_content` 一起保留，`status` 等仅输出字段继续剥离；`reasoning_replay.rs` 识别 Responses 的 `input[].type == "reasoning"` 与 Anthropic 的 thinking signature 两种载体上的推理重放 400，摘除后交给转发层同 Key 重试一次。`proxy.rs` 的流式/非流式整流链都接入了该整流，且仍位于候选循环之后、`if wants_stream && can_stream(key)` 之前，不影响首字节与预算判据。
- **工具元数据统一为 `ToolMeta`**：`tools_meta.rs` 展开顶层 `tools`、`input[].additional_tools` 与 `tool_search_output` 三种承载，索引 namespace 内的 function / custom / tool_search 子项。请求侧（`convert.rs` / `convert_anthropic.rs`）用它展开声明并把历史与 `tool_choice` 的 `{name, namespace}` 解析为同一全名；响应侧（`sse_lifecycle.rs` / `sse_reasoning.rs`）用它把上游回程名还原为 `function_call`、`custom_tool_call`（裸字符串 `input`）或 `tool_search_call` 及 namespace 字段。
- **裸名歧义**：上游回程的裸名只在没有其他声明名以 `__<name>` 结尾时才按 `functions` 默认命名空间解析；`functions__exec` 与 `mcp__server__exec` 并存时裸 `exec` 返回无匹配，避免把 MCP 调用误判成 Code Mode 的 `exec`。顶层声明 `exec` 时回程 `functions__exec` 仍可回退匹配。
- **流式工具名分片**：Chat 上游把工具名拆成多片到达时按增量拼接（`append_tool_name_fragment`），同时保留 `id` / `arguments` 校验与 `tool_slot` 上限判据。
- **SSE 六方向 reasoning**：`sse.rs` 拆出 `sse_reasoning.rs` 状态机，Chat→Responses、Chat→Anthropic、Responses→Chat、Responses→Anthropic 四个方向转出 reasoning / thinking；Anthropic→Responses 与 Anthropic→Chat 同时处理 `thinking` / `redacted_thinking` / `signature_delta`，并用 `encrypted_content` 信封保留可重放签名。Anthropic 两个方向的黄金夹具本身不含 thinking，故能力矩阵那两格仍标 `false`（夹具所限，非缺口）。
- **priming deadline**：`stream_idle.rs` 在收到首个有效输出前按绝对时间判定超时，`response.created` / `in_progress` 等生命周期事件只转发不重置计时；一旦出现语义输出，再切换为按 chunk 的空闲超时。`stream_priming.rs` 集中定义语义事件判定。
- **黄金快照**：`golden_chat_to_anthropic.sse`、`golden_chat_to_responses.sse`、`golden_responses_to_anthropic.sse`、`golden_responses_to_chat.sse` 已刷新；`chat_to_anthropic` / `chat_to_responses` / `responses_to_anthropic` / `responses_to_chat` 能力矩阵的 `reasoning` 由 `false` 改为 `true`，`usage_in` 的已知缺口保持原样。

## 验证

- `cargo test --offline --locked --manifest-path src-tauri/Cargo.toml --lib`：2,118 通过、0 失败、25 忽略。
- `cargo clippy --offline --locked --manifest-path src-tauri/Cargo.toml --lib --all-targets -- -D warnings`：通过。
- `node scripts/check-ratchet.mjs`：通过；基线随本次拆分下调（`proxy.rs` 2310 → 2276、`convert.rs` 1656 → 1185、`sse.rs` 1207 → 959），`npm run gates` 中的 `ratchet:verify` 通过。
- `npm test`：86 个测试文件、743 通过、6 跳过；`npm run test:perf-report`：2 通过。
- `npm run gates`：通过；`npm run build`：通过（Vite 提示主包超过 500 kB，与本次改动无关）。
- 新增 `tools_meta.rs` 7 条单测覆盖 `functions` namespace 内 custom、顶层与 `functions` 历史互认、裸名歧义拒绝、普通 namespace function、`tool_search` 身份与 `response_identity`；新增 3 条 SSE 单测覆盖 Anthropic→Chat 的 `reasoning_content`、Responses→Anthropic 的签名回传与 `redacted_thinking` 的 `encrypted_content` 往返；另补 reasoning 重放、thinking 块/ID 上限、pending 缓冲边界和 `response.completed` 补扫文本回退的回归测试。
