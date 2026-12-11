export const categoryZh = {
  "opencode.title": "接入 OpenCode 2.x",
  "opencode.hint": "使用此池的模型和独立的本机监听端口，不接管 Codex。关闭 SynaRoute 后需重新启动 OpenCode 入口。",
  "opencode.instructions": "新配置可直接使用下方 JSON。已有 opencode.json(c) 时只合并 providers.synaroute，不替换整份文件；在 OpenCode 的 /models 中选择 synaroute 下的模型。模型或端口变更后请重新获取配置。",
  "opencode.copy": "复制 OpenCode 配置",
  "opencode.copied": "已复制 OpenCode 配置",
  "category.emptyHint": "添加一条厂商 Key 后，SynaRoute 才能开始转发并在失败时自动接管。",
};

export const categoryEn = {
  "opencode.title": "Connect OpenCode 2.x",
  "opencode.hint": "Use this pool through a separate loopback listener without taking over Codex. Start it again after restarting SynaRoute.",
  "opencode.instructions": "Use the JSON for a new config, or merge only providers.synaroute into an existing opencode.json(c). Select a synaroute model in /models. Refresh the config if the port or models change.",
  "opencode.copy": "Copy OpenCode config",
  "opencode.copied": "OpenCode config copied",
  "category.emptyHint": "Add a provider key to start forwarding and automatic failover.",
};
