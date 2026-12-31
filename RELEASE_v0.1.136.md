# SynaRoute v0.1.136

## 思考过程与协议转换

- 跨协议转发时，Chat、Responses、Anthropic 之间的思考内容会保留下来，不再在转换后消失；带签名的思考内容可以在下一轮对话中继续使用。
- Responses 和 Anthropic 的思考内容被上游拒绝重放时，会自动摘掉这部分内容并用同一把 Key 重试一次，不再让整轮请求直接失败。
- 同时带有 `encrypted_content` 和明文内容的 reasoning item，重放时保留明文；没有签名的思考内容不会伪造成 Anthropic thinking 块。
- 流式响应在 `response.completed` 之前会先补扫已缓冲的思考文本，避免结束事件过早清掉内容。

## Codex 工具

- 可以识别 `functions` 等 namespace 里的 `custom` 工具（如 `exec`、`apply_patch`），请求声明、历史记录和 `tool_choice` 使用同一身份。
- 上游返回时还原 `custom_tool_call`、`tool_search_call` 及 namespace 字段；裸名有歧义时不再猜测。
- Chat 上游把工具名拆成多片返回时，会按增量拼接完整工具名。

## 流式响应与稳定性

- Responses 在收到第一段有效输出前使用绝对超时，`response.created`、`in_progress` 等生命周期事件不会不断续命；超时设为 `0` 仍表示关闭。
- 为思考块数量、reasoning ID 记录、pending 缓冲和工具名长度增加上限，异常长的流不会无限占用内存。
- 修正思考文本回退、`response.completed` 清理顺序和部分流式状态边界问题。

## 兼容性

- 同协议转发保持原样透传；现有 Key、配置和会话数据不需要迁移。
