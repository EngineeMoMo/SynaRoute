//! Anthropic Messages ↔ Chat Completions 的非流式转换。
//! `#[path]` 挂在 `convert` 下，共享其辅助函数与中枢类型。

use super::*;

/// 将 Anthropic Messages 请求体转为 OpenAI Chat Completions 请求体。
pub fn anthropic_to_openai(body: &Value) -> Value {
    let mut out = serde_json::Map::new();
    out.insert("model".into(), body.get("model").cloned().unwrap_or(Value::Null));
    // 输出上限**只在源请求真有时才带**：OpenAI Chat 的 max_tokens 是可选项，
    // 源没给就该省略。此前这里 `unwrap_or(4096)` 会凭空造一个上限 —— 那与
    // 「代理不替客户端决定输出长度」直接冲突（见 proxy::apply_key_params 的定调）。
    if let Some(mt) = body.get("max_tokens") {
        out.insert("max_tokens".into(), mt.clone());
    }

    let mut messages: Vec<Value> = vec![];
    // system（string 或 block 数组）→ system 消息
    if let Some(sys) = anthropic_system_text(body) {
        messages.push(json!({ "role": "system", "content": sys }));
    }

    if let Some(arr) = body.get("messages").and_then(|m| m.as_array()) {
        for m in arr {
            let role = m.get("role").and_then(|r| r.as_str()).unwrap_or("user");
            let content = m.get("content");
            match content {
                // 字符串 content：直接透传
                Some(Value::String(s)) => {
                    messages.push(json!({ "role": role, "content": s }));
                }
                // block 数组：拆出 text / tool_use / tool_result
                Some(Value::Array(blocks)) => {
                    let mut text = String::new();
                    // 图片块 → OpenAI 的 `image_url` + inline data URL（形状与 session.rs 的
                    // `openai_user_content` 一致）。**必须翻译而不能丢**：此前 image 落进下面的
                    // `_ => {}` 被静默吞掉，上游只收到纯文字 → 模型回「我没有看到图片」，全程 200
                    // 无告警，用户只会怀疑模型或中转商；纯图消息还会让 text 为空、整条 user 消息
                    // 被跳过（messages 可能变空 → 上游 400）。跨协议是本项目核心能力，不是边缘路径。
                    let mut images: Vec<Value> = vec![];
                    let mut tool_calls: Vec<Value> = vec![];
                    let mut tool_results: Vec<Value> = vec![];
                    let mut thinking_blocks: Vec<Value> = vec![];
                    for b in blocks {
                        match b.get("type").and_then(|t| t.as_str()) {
                            Some("text") => {
                                if let Some(t) = b.get("text").and_then(|t| t.as_str()) {
                                    text.push_str(t);
                                }
                            }
                            Some("tool_use") => {
                                let args = b
                                    .get("input")
                                    .map(|i| i.to_string())
                                    .unwrap_or_else(|| "{}".into());
                                tool_calls.push(json!({
                                    "id": b.get("id").cloned().unwrap_or(json!("")),
                                    "type": "function",
                                    "function": {
                                        "name": b.get("name").cloned().unwrap_or(json!("")),
                                        "arguments": args
                                    }
                                }));
                            }
                            Some("tool_result") => {
                                // → OpenAI 独立的 role:"tool" 消息
                                tool_results.push(json!({
                                    "role": "tool",
                                    "tool_call_id": b.get("tool_use_id").cloned().unwrap_or(json!("")),
                                    "content": extract_text_content(b.get("content"))
                                }));
                            }
                            Some("image") => {
                                // Anthropic: {"type":"image","source":{"type":"base64",
                                //             "media_type":"image/png","data":"…"}}
                                // OpenAI   : {"type":"image_url","image_url":{"url":"data:image/png;base64,…"}}
                                // 也兼容 source.type=="url"（部分中转商直接给外链）。
                                let src = b.get("source");
                                let url = match src.and_then(|s| s.get("type")).and_then(|t| t.as_str()) {
                                    Some("url") => src
                                        .and_then(|s| s.get("url"))
                                        .and_then(|u| u.as_str())
                                        .map(|u| u.to_string()),
                                    _ => {
                                        let mt = src
                                            .and_then(|s| s.get("media_type"))
                                            .and_then(|m| m.as_str())
                                            .unwrap_or("image/png");
                                        src.and_then(|s| s.get("data"))
                                            .and_then(|d| d.as_str())
                                            .map(|d| format!("data:{mt};base64,{d}"))
                                    }
                                };
                                if let Some(url) = url {
                                    images.push(json!({
                                        "type": "image_url",
                                        "image_url": { "url": url }
                                    }));
                                }
                            }
                            // thinking / redacted_thinking：Anthropic 历史重放里的推理块。
                            // 转到 Chat 中枢时放进内部 reasoning 字段，供下游 Responses 或
                            // Anthropic 回程继续携带 signature / encrypted_content。
                            Some("thinking") | Some("redacted_thinking") => {
                                thinking_blocks.push(b.clone());
                            }
                            _ => {}
                        }
                    }
                    let (reasoning_text, reasoning_items) =
                        reasoning_from_anthropic_blocks(&thinking_blocks);
                    if role == "assistant" && !tool_calls.is_empty() {
                        // assistant + 工具调用：content 允许为 null
                        let c = if text.is_empty() { Value::Null } else { json!(text) };
                        let mut message =
                            json!({ "role": "assistant", "content": c, "tool_calls": tool_calls });
                        if let Some(obj) = message.as_object_mut() {
                            attach_reasoning(obj, &reasoning_text, reasoning_items.clone());
                        }
                        messages.push(message);
                    } else {
                        // **先 tool_results、后 user 文本**：一条 user 轮次可能同时含 tool_result 与
                        // text（如 [{tool_result},{text:"另外请…"}]）。OpenAI 要求 assistant.tool_calls
                        // 之后必须紧跟对应的 tool 消息，中间夹一条 role:"user" 会 400
                        // （"tool_call_ids did not have response messages"）。故先把 tool 结果贴上去
                        // 补齐上一条 assistant 的工具调用，再追加 user 文本（工具消息之后的 user 消息合法）。
                        messages.append(&mut tool_results);
                        if role == "assistant"
                            && (!reasoning_text.is_empty() || !reasoning_items.is_empty())
                        {
                            let mut message = json!({
                                "role": "assistant",
                                "content": if text.is_empty() { Value::Null } else { json!(text) }
                            });
                            if let Some(obj) = message.as_object_mut() {
                                attach_reasoning(obj, &reasoning_text, reasoning_items);
                            }
                            messages.push(message);
                        } else if !images.is_empty() {
                            // 有图 → content 必须是**数组**（OpenAI 的多模态形态）：文本块在前、
                            // 图片块在后，与 session.rs 的 openai_user_content 顺序一致。
                            // 纯图（text 为空）也要发出去，否则整条消息被跳过、图片彻底消失。
                            let mut parts: Vec<Value> = vec![];
                            if !text.is_empty() {
                                parts.push(json!({ "type": "text", "text": text }));
                            }
                            parts.append(&mut images);
                            messages.push(json!({ "role": role, "content": parts }));
                        } else if !text.is_empty() {
                            messages.push(json!({ "role": role, "content": text }));
                        }
                    }
                }
                _ => {}
            }
        }
    }
    out.insert("messages".into(), json!(messages));

    // 采样/控制字段透传（键名两协议一致）。
    // `stream_options` 一并透传：它是 Chat 的合法字段，用户显式给了就该带过去 —— 不透传的话
    // 下面的 `request_usage_in_stream` 看不到它，会把用户「刻意关掉 usage」的设置顶掉。
    // （这条是写测试时发现的：静默丢弃用户显式设置，正是本项目最忌讳的形态。）
    copy_through(body, &mut out, &["temperature", "top_p", "stream", "stream_options"]);
    request_usage_in_stream(&mut out);
    // 推理强度反向映射（补全对称）：legacy 的 budget_tokens 与新的 adaptive 形态**都要认**，
    // 只认一种就是静默丢掉另一种客户端设的档位。判据与取证见 thinking_effort 模块头。
    if let Some(effort) = super::super::thinking_effort::request_effort(body) {
        out.insert("reasoning".into(), json!({ "effort": effort }));
    }
    // Anthropic stop_sequences → OpenAI stop
    if let Some(s) = body.get("stop_sequences") {
        out.insert("stop".into(), s.clone());
    }
    // tools / tool_choice
    if let Some(t) = body.get("tools").and_then(anthropic_tools_to_openai) {
        out.insert("tools".into(), t);
    }
    if let Some(tc) = body.get("tool_choice") {
        let mapped = match tc.get("type").and_then(|t| t.as_str()) {
            Some("auto") => json!("auto"),
            Some("any") => json!("required"),
            Some("tool") => json!({ "type": "function", "function": { "name": tc.get("name").cloned().unwrap_or(json!("")) } }),
            // Anthropic（2024 末起）支持 {type:"none"} 禁用工具；OpenAI 的等价形式是**字符串** "none"，
            // 原样发对象 {"type":"none"} 会被严格 OpenAI 上游 400。
            Some("none") => json!("none"),
            // 未知形态不原样克隆（那会把 Anthropic 专有对象泄漏给 OpenAI 触发 400）——回落到 "auto"。
            _ => json!("auto"),
        };
        out.insert("tool_choice".into(), mapped);
    }
    Value::Object(out)
}

/// 将 OpenAI Chat Completions 请求体转为 Anthropic Messages 请求体。
pub fn openai_to_anthropic(body: &Value) -> Value {
    let mut out = serde_json::Map::new();
    out.insert("model".into(), body.get("model").cloned().unwrap_or(Value::Null));
    // Anthropic 的 `max_tokens` 必填，但**这里不负责凭空造一个**。
    //
    // 源请求给了就带上（含 Chat 的别名 `max_completion_tokens`）；源没给就先留空，
    // 由**知道目标 Key 与真实模型**的调用方按「窗口剩余 ∩ 模型最大输出」补齐
    // （见 `proxy::ensure_anthropic_max_tokens`）。此前这里 `unwrap_or(4096)`：
    // OpenAI 客户端本来没设上限，跨协议转到 Anthropic Key 后却被本地按 4096 截断，
    // 而用户只会以为是上游中转商的问题 —— 与本项目「不替客户端决定输出长度」的定调冲突。
    if let Some(mt) = body
        .get("max_tokens")
        .or_else(|| body.get("max_completion_tokens"))
    {
        out.insert("max_tokens".into(), mt.clone());
    }

    let mut system = String::new();
    let mut messages: Vec<Value> = vec![];
    // 连续的 role:"tool" 消息要合并进「一个 user 消息」的 tool_result 块（Anthropic 要求）。
    let mut pending_tool_results: Vec<Value> = vec![];
    let flush = |pending: &mut Vec<Value>, messages: &mut Vec<Value>| {
        if !pending.is_empty() {
            messages.push(json!({ "role": "user", "content": std::mem::take(pending) }));
        }
    };

    if let Some(arr) = body.get("messages").and_then(|m| m.as_array()) {
        for m in arr {
            let role = m.get("role").and_then(|r| r.as_str()).unwrap_or("user");
            if role == "tool" {
                // 累积为 tool_result 块，稍后并入 user 消息
                pending_tool_results.push(json!({
                    "type": "tool_result",
                    "tool_use_id": m.get("tool_call_id").cloned().unwrap_or(json!("")),
                    "content": extract_text_content(m.get("content"))
                }));
                continue;
            }
            // 遇到非 tool 消息，先把待定的 tool_result 收尾成一个 user 消息
            flush(&mut pending_tool_results, &mut messages);

            match role {
                // `developer` 与 `system` 同等对待：OpenAI 侧 developer 就是「开发者指令」，
                // 语义等价于旧的 system（o1 系起改名，Responses 协议沿用）。
                //
                // 此前 developer 落进下面的 `_ =>` 分支被降级成普通 user 消息。这不只是形式问题：
                // Codex 桌面端把**技能（skills）说明**放在 developer 消息里（`# Using skills` +
                // `### Available skills` 清单，实测 offset 见 docs/13 第十一节），其中含
                // 「Trigger rules: 用户点名或任务匹配时**必须**使用该 skill」这类强指令。
                // Anthropic 的 `system` 是独立字段、权重高于对话消息；降级成 user 后这些指令
                // 与用户自己的话混在一起，模型遵守程度下降。多条 developer 消息按出现顺序拼接。
                "system" | "developer" => {
                    let text = extract_text_content(m.get("content"));
                    if !text.is_empty() {
                        // 多段之间补换行，避免「上一段末尾」与「下一段开头」黏成一行改变语义。
                        if !system.is_empty() {
                            system.push_str("\n\n");
                        }
                        system.push_str(&text);
                    }
                }
                "assistant" => {
                    let text = extract_text_content(m.get("content"));
                    let mut blocks: Vec<Value> = anthropic_blocks_from_chat_message(m);
                    if !text.is_empty() {
                        blocks.push(json!({ "type": "text", "text": text }));
                    }
                    // tool_calls → tool_use 块
                    if let Some(tcs) = m.get("tool_calls").and_then(|t| t.as_array()) {
                        for tc in tcs {
                            let f = tc.get("function");
                            let input = f
                                .and_then(|f| f.get("arguments"))
                                .and_then(|a| a.as_str())
                                .and_then(|s| serde_json::from_str::<Value>(s).ok())
                                .unwrap_or(json!({}));
                            blocks.push(json!({
                                "type": "tool_use",
                                "id": tc.get("id").cloned().unwrap_or(json!("")),
                                "name": f.and_then(|f| f.get("name")).cloned().unwrap_or(json!("")),
                                "input": input
                            }));
                        }
                    }
                    // 空 assistant（无文本无工具）跳过，避免 Anthropic 400
                    if !blocks.is_empty() {
                        messages.push(json!({ "role": "assistant", "content": blocks }));
                    }
                }
                _ => {
                    // user（及未知 role 归一为 user）。多模态 content 不能只抽文本，否则
                    // Responses→Chat→Anthropic 会把图片静默删掉。
                    let content = if role == "user" {
                        openai_user_content_to_anthropic(m.get("content"))
                    } else {
                        Value::String(extract_text_content(m.get("content")))
                    };
                    if !content_is_empty(&content) {
                        messages.push(json!({ "role": "user", "content": content }));
                    }
                }
            }
        }
    }
    // 收尾：末尾若还有待定 tool_result
    flush(&mut pending_tool_results, &mut messages);

    out.insert("messages".into(), json!(messages));
    if !system.is_empty() {
        out.insert("system".into(), json!(system));
    }

    copy_through(body, &mut out, &["temperature", "top_p", "stream"]);
    // 推理强度：OpenAI reasoning.effort → Anthropic thinking.budget_tokens（两套机制的语义映射）。
    // Codex 改推理强度经此落到 Claude 上游的扩展思考预算；minimal/未知档不开思考。
    // 注意 Anthropic 开 thinking 时要求 temperature=1（否则 400），故一并归一。
    //
    // 只有已经有**真实输出上限**时才在这里打开 thinking：源请求没给 max_tokens 的跨协议
    // 情况，要等 proxy 层按目标模型窗口补齐后再判断（convert.rs 不知道 Key/真实模型，不能
    // 为了算 thinking 偷偷回退 4096）。
    if let Some(effort) = read_reasoning_effort(body) {
        match out.get("max_tokens").and_then(|v| v.as_u64()) {
            // 已有 max_tokens：直接算 thinking。
            Some(max_tokens) => {
                if let Some(budget) = effort_to_thinking_budget(&effort, max_tokens) {
                    out.insert(
                        "thinking".into(),
                        json!({ "type": "enabled", "budget_tokens": budget }),
                    );
                    // Anthropic 扩展思考要求 temperature 固定为 1（top_p 亦不可与 thinking 同用）。
                    out.insert("temperature".into(), json!(1));
                    out.remove("top_p");
                }
            }
            // 无 max_tokens（Codex 常态）：此刻算不了 thinking（budget 必须 < max_tokens），
            // 但**不能就此丢弃 effort** —— 否则 Codex→Anthropic 的扩展思考被静默关闭。
            // 暂存到私有字段，等 proxy::ensure_anthropic_output_budget 补完 max_tokens 后
            // 由 apply_pending_thinking 消费并移除。用 `_` 前缀标记这是内部中转字段、
            // 不该发给上游（apply_pending_thinking 会删掉它，兜底见那里）。
            None => {
                out.insert("_pending_effort".into(), json!(effort));
            }
        }
    }
    // OpenAI stop → Anthropic stop_sequences（Anthropic 要求数组）
    if let Some(s) = body.get("stop") {
        let seqs = match s {
            Value::String(_) => json!([s.clone()]),
            other => other.clone(),
        };
        out.insert("stop_sequences".into(), seqs);
    }
    // 结构化输出：Chat 的 `response_format` / Responses 的 `text.format` → Anthropic 的
    // `output_config.format`。三协议表达「我要符合这份 schema 的 JSON」的位置各不相同。
    //
    // 🔴 **不补这一向的表现正是本仓记过的那条**：请求 200、模型回散文、客户端 `JSON.parse`
    // 当场炸掉，而日志里毫无线索。此前 `response_format` 只在 Chat↔Responses 之间双向转，
    // 于是同一个客户端在 Chat/Responses Key 上好用、**故障转移落到 Anthropic Key 就坏**
    // —— 取决于用户碰巧路由到谁，最难复现的那种。
    //
    // 🔴 字段名是 `output_config.format`，**不是** `output_format`：后者是 beta 期的名字，
    // 官方文档明说新代码用前者（过渡期两者都还收，但那是会到期的）。写错的代价不是静默 ——
    // Anthropic 对未知顶层字段是 400，也就是每个结构化输出请求当场失败。
    // schema 形态与 Chat 的 `json_schema` 一致（`{type, schema}`），故直接复用既有转换。
    if let Some(fmt) = body
        .get("response_format")
        .and_then(chat_response_format_to_anthropic_format)
        .or_else(|| {
            body.get("text")
                .and_then(|t| t.get("format"))
                .and_then(responses_text_format_to_anthropic_format)
        })
    {
        out.insert("output_config".into(), json!({ "format": fmt }));
    }
    if let Some(t) = body.get("tools").and_then(openai_tools_to_anthropic) {
        out.insert("tools".into(), t);
    }
    if let Some(tc) = body.get("tool_choice") {
        let mapped = match tc {
            Value::String(s) if s == "auto" => json!({ "type": "auto" }),
            Value::String(s) if s == "required" => json!({ "type": "any" }),
            Value::String(s) if s == "none" => json!({ "type": "none" }), // Anthropic（2024末起）支持 none：禁用工具，勿再退回 auto（那会静默重新启用工具选择）
            Value::Object(_) => tc
                .get("function")
                .and_then(|f| f.get("name"))
                .map(|n| json!({ "type": "tool", "name": n.clone() }))
                .unwrap_or(json!({ "type": "auto" })),
            _ => json!({ "type": "auto" }),
        };
        out.insert("tool_choice".into(), mapped);
    }
    Value::Object(out)
}

/// 将 OpenAI Chat Completions 响应体转为 Anthropic Messages 响应体。
/// 文本与**工具调用**都转（tool_calls → tool_use 块）。
/// 用于下游是 Anthropic 客户端、上游 Key 是 OpenAI 协议的跨协议故障转移。
pub fn openai_resp_to_anthropic(body: &Value) -> Value {
    // OpenAI: choices[0].message.{content,tool_calls}、finish_reason、usage.{prompt,completion}_tokens
    let choice0 = body
        .get("choices")
        .and_then(|c| c.as_array())
        .and_then(|arr| arr.first());
    let message = choice0.and_then(|c| c.get("message"));
    let text = message
        .and_then(|m| m.get("content"))
        .and_then(|c| c.as_str())
        .unwrap_or("");
    let model = body.get("model").cloned().unwrap_or(Value::Null);
    let id = body
        .get("id")
        .and_then(|i| i.as_str())
        .map(|s| s.to_string())
        .unwrap_or_else(|| format!("msg_{}", uuid_like()));
    let finish = choice0
        .and_then(|c| c.get("finish_reason"))
        .and_then(|r| r.as_str())
        .unwrap_or("end_turn");
    // OpenAI finish_reason → Anthropic stop_reason
    let stop_reason = match finish {
        "stop" => "end_turn",
        "length" => "max_tokens",
        "tool_calls" | "function_call" => "tool_use",
        other => other,
    };
    let input_tokens = body
        .get("usage")
        .and_then(|u| u.get("prompt_tokens"))
        .and_then(|t| t.as_u64())
        .unwrap_or(0);
    let output_tokens = body
        .get("usage")
        .and_then(|u| u.get("completion_tokens"))
        .and_then(|t| t.as_u64())
        .unwrap_or(0);
    // content 块：文本（非空才发）+ 每个 tool_call 一个 tool_use 块。
    // 工具必须翻译：早期实现只取文本，却把 finish_reason:"tool_calls" 映射成
    // stop_reason:"tool_use"，产出「声明了工具调用但 content 里没有 tool_use 块」的自相矛盾响应
    // → 下游客户端（Claude 桌面端 / CLI）无工具可执行，表现为模型从不调用工具。
    let mut content: Vec<Value> = message
        .map(anthropic_blocks_from_chat_message)
        .unwrap_or_default();
    if !text.is_empty() {
        content.push(json!({ "type": "text", "text": text }));
    }
    if let Some(tcs) = message.and_then(|m| m.get("tool_calls")).and_then(|t| t.as_array()) {
        for tc in tcs {
            let f = tc.get("function");
            let name = f
                .and_then(|f| f.get("name"))
                .and_then(|n| n.as_str())
                .unwrap_or("");
            if name.is_empty() {
                continue;
            }
            let raw_args = f
                .and_then(|f| f.get("arguments"))
                .and_then(|a| a.as_str())
                .unwrap_or("");
            // Anthropic 的 tool_use.input 必须是 JSON **对象**；Chat 的 arguments 是 JSON 字符串。
            // 解析失败/为空时兜底空对象，避免下游 schema 校验直接报错。
            let input = serde_json::from_str::<Value>(raw_args.trim())
                .ok()
                .filter(|v| v.is_object())
                .unwrap_or_else(|| json!({}));
            let id = tc
                .get("id")
                .and_then(|i| i.as_str())
                .map(|s| s.to_string())
                .unwrap_or_else(|| format!("toolu_{}", uuid_like()));
            content.push(json!({ "type": "tool_use", "id": id, "name": name, "input": input }));
        }
    }
    // 全空（既无文本又无工具）时保留一个空文本块：Anthropic 响应的 content 不应为空数组。
    if content.is_empty() {
        content.push(json!({ "type": "text", "text": "" }));
    }
    json!({
        "id": id,
        "type": "message",
        "role": "assistant",
        "model": model,
        "content": content,
        "stop_reason": stop_reason,
        "stop_sequence": Value::Null,
        "usage": { "input_tokens": input_tokens, "output_tokens": output_tokens }
    })
}

/// 将 Anthropic Messages 响应体转为 OpenAI Chat Completions 响应体。
/// 文本与**工具调用**都转（tool_use 块 → tool_calls）。
/// 用于下游是 OpenAI 客户端、上游 Key 是 Anthropic 协议的跨协议故障转移。
pub fn anthropic_resp_to_openai(body: &Value) -> Value {
    // Anthropic: content[].{text,tool_use}、stop_reason、usage.{input,output}_tokens
    let text = extract_text_content(body.get("content"));
    let model = body.get("model").cloned().unwrap_or(Value::Null);
    let id = body
        .get("id")
        .and_then(|i| i.as_str())
        .map(|s| s.to_string())
        .unwrap_or_else(|| format!("chatcmpl-{}", uuid_like()));
    let stop_reason = body
        .get("stop_reason")
        .and_then(|r| r.as_str())
        .unwrap_or("end_turn");
    // Anthropic stop_reason → OpenAI finish_reason
    let finish = match stop_reason {
        "end_turn" | "stop_sequence" => "stop",
        "max_tokens" => "length",
        "tool_use" => "tool_calls",
        other => other,
    };
    let prompt_tokens = body
        .get("usage")
        .and_then(|u| u.get("input_tokens"))
        .and_then(|t| t.as_u64())
        .unwrap_or(0);
    let completion_tokens = body
        .get("usage")
        .and_then(|u| u.get("output_tokens"))
        .and_then(|t| t.as_u64())
        .unwrap_or(0);
    // content[] 里的 tool_use 块 → Chat 的 tool_calls（input 对象序列化回 arguments JSON 字符串）。
    // 与 [`openai_resp_to_anthropic`] 对称：任一侧只搬文本，跨协议故障转移就会静默吃掉工具调用。
    let mut tool_calls: Vec<Value> = vec![];
    if let Some(blocks) = body.get("content").and_then(|c| c.as_array()) {
        for b in blocks {
            if b.get("type").and_then(|t| t.as_str()) != Some("tool_use") {
                continue;
            }
            let name = b.get("name").and_then(|n| n.as_str()).unwrap_or("");
            if name.is_empty() {
                continue;
            }
            let arguments = b
                .get("input")
                .map(|i| i.to_string())
                .unwrap_or_else(|| "{}".to_string());
            let call_id = b
                .get("id")
                .and_then(|i| i.as_str())
                .map(|s| s.to_string())
                .unwrap_or_else(|| format!("call_{}", uuid_like()));
            tool_calls.push(json!({
                "id": call_id,
                "type": "function",
                "function": { "name": name, "arguments": arguments }
            }));
        }
    }
    let mut message = serde_json::Map::new();
    message.insert("role".into(), json!("assistant"));
    let (reasoning_text, reasoning_items) = body
        .get("content")
        .and_then(Value::as_array)
        .map(|blocks| reasoning_from_anthropic_blocks(blocks))
        .unwrap_or_default();
    attach_reasoning(&mut message, &reasoning_text, reasoning_items);
    // Chat 语义：有工具调用时 content 可为 null；无则给文本（可能是空串）。
    message.insert(
        "content".into(),
        if text.is_empty() && !tool_calls.is_empty() {
            Value::Null
        } else {
            json!(text)
        },
    );
    if !tool_calls.is_empty() {
        message.insert("tool_calls".into(), json!(tool_calls));
    }
    json!({
        "id": id,
        "object": "chat.completion",
        "created": jiff::Timestamp::now().as_second(),
        "model": model,
        "choices": [ {
            "index": 0,
            "message": Value::Object(message),
            "finish_reason": finish
        } ],
        "usage": {
            "prompt_tokens": prompt_tokens,
            "completion_tokens": completion_tokens,
            "total_tokens": prompt_tokens + completion_tokens
        }
    })
}
