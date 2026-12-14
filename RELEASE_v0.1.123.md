# SynaRoute v0.1.123

## 八个 Agent 独立接入

- 在侧栏直接选择 OpenCode、Grok Build、Hermes Agent、Pi、MiniMax Code、OpenClaw、Oh My Pi 或 Kimi Code。每个客户端单独管理 Key、模型、路由、端口和日志。OpenCode 支持 1.x 和 2.x 配置格式。
- 启动代理只在本机监听。可先预览或复制配置片段，确认写入时自动备份原文件。停止代理后如需恢复原配置，点击「撤回接入改动」。
- 在 Key 编辑器的「密钥来源」里可以引用已有 Key。更新来源密钥后，引用它的客户端会一起生效。删除来源 Key 前需要先解除引用。

**升级提示**　如果曾用 Codex 模型池接入 OpenCode，请在新的 OpenCode 页面添加 Key 或引用已有密钥，启动代理后重新核对端口和配置。原有 Codex 和 Claude 配置保持不变。

## Linux 无界面部署

- 新增容器部署示例，可独立运行路由服务并导出 OpenCode 2.x 配置。容器镜像不随桌面版本自动发布。
