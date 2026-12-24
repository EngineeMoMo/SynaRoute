// 模型映射区（档位快捷映射 + 精确映射 + 桌面端对外名体检）的本地化词条。
//
// 从 i18n.ts 拆出来的（那边冻结在棘轮上、余量为 0）。粒度按**界面区块**分，
// 与 i18n.fields.ts / i18n.usage.ts 同一口径。
//
// ⚠️ zh 与 en 的 key 集合必须完全一致，且**本文件必须在 src/lib/i18n.test.ts 的 SOURCES
// 与 CHUNKS 两张表里各有一条** —— 否则这一整页词条会静默脱离对称性保护
// （`usage.*` 那 32 条就这么脱管过一次）。

type Dict = Record<string, string>;

export const mappingZh: Dict = {
  // 桌面端对外模型名即时校验（UX#4）。不合规名会被桌面端**静默过滤**，全被过滤则选择器为空。
  "editor.desktopNameBadRow":
    "「{name}」会被 Claude 桌面端过滤掉：对外名须含 claude/opus/sonnet/haiku 之一，且不能含 glm/gpt/grok/deepseek 等厂商名。",
  "editor.desktopNameFixTo": "改为 {name}",
  "editor.desktopNameBadBanner": "{n} 个对外模型名不被 Claude 桌面端接受，它加载配置时会删掉这些名字。全删完的话模型菜单是空的，打开会话报 ModelsNotDiscoveredError。",
  "editor.desktopNameFixAll": "一键加映射（{n} 条）",
  "editor.desktopNameFixAllHint":
    "给模型列表里每个模型各加一条映射：不合规的换成建议的合规对外名，其余保持原名。上游仍然请求真实模型名。",
  "editor.desktopNamePrefixUseless": "注意：claude-synaroute- 前缀对桌面端无效，厂商名黑名单优先。",
  "editor.comboNoModels": "先拉取或添加模型，或直接输入模型名",
  "editor.tierTitle": "档位映射",
  "editor.tierHint": "Claude Code 按任务轻重请求不同档位的模型，在这里指定每一档实际用哪个。留空的档位不改写；下面的模型映射优先于档位。",
  "editor.tierHaiku": "快（Haiku）",
  "editor.tierSonnet": "中（Sonnet）",
  "editor.tierOpus": "强（Opus）",
  "editor.tierFable": "最强（Fable）",
  "editor.mappingTitle": "模型映射",
  "editor.addMapping": "添加映射",
  "editor.noMapping": "还没有映射，客户端直接看到模型列表里的名字。",
  // 三列各自的表头。「对外名」这个词对用户没有意义，故一并说明它是什么。
  "editor.mappingColReal": "真实模型",
  "editor.mappingColOutward": "对外名（自动生成）",
  "editor.mappingColDisplay": "菜单显示名",
  "editor.mappingHint": "选好真实模型就行：对外名会自动生成一个客户端认的名字，菜单里默认显示真实模型名。请求始终发给真实模型。",
  // 🔴 如实告知副作用：填了显示名后，桌面端会把它写进系统提示词。
  // 隐瞒一个「你已经知道会发生」的行为，与承诺一件做不到的事同样糟。
  "editor.mappingDisplayNote": "填了显示名，Claude 桌面端会在系统提示词里加一句「本部署把该模型标注为 …」。模型因此知道自己不是 Claude，一般是好事，但它看到的上下文确实变了。",
};

export const mappingEn: Dict = {
  "editor.desktopNameBadRow": "Claude Desktop will drop “{name}”: an exposed name must contain one of claude/opus/sonnet/haiku and must not contain a vendor name such as glm/gpt/grok/deepseek.",
  "editor.desktopNameFixTo": "Change to {name}",
  "editor.desktopNameBadBanner": "Claude Desktop does not accept {n} of the exposed model names and drops them when it loads the config. If all of them are dropped, the model picker is empty and opening a chat fails with ModelsNotDiscoveredError.",
  "editor.desktopNameFixAll": "Add mappings ({n})",
  "editor.desktopNameFixAllHint": "Adds one mapping for every model in the list: names it rejects get a suggested one, the rest keep theirs. Requests still go to the real upstream model.",
  "editor.desktopNamePrefixUseless": "Note: the claude-synaroute- prefix does not help here, because the vendor blocklist takes precedence.",
  "editor.comboNoModels": "Fetch or add models first, or just type a model name",
  "editor.tierTitle": "Tier mapping",
  "editor.tierHint": "Claude Code asks for a different tier depending on the task. Choose which model each tier really uses. Empty tiers are left alone; the model mappings below take priority over tiers.",
  "editor.tierHaiku": "Fast (Haiku)",
  "editor.tierSonnet": "Medium (Sonnet)",
  "editor.tierOpus": "Strong (Opus)",
  "editor.tierFable": "Strongest (Fable)",
  "editor.mappingTitle": "Model mapping",
  "editor.addMapping": "Add mapping",
  "editor.noMapping": "No mappings yet. Clients see the names from the model list.",
  "editor.mappingColReal": "Real model",
  "editor.mappingColOutward": "Exposed name (auto)",
  "editor.mappingColDisplay": "Menu label",
  "editor.mappingHint": "Just pick the real model: an exposed name the client accepts is generated for you, and menus show the real model name by default. Requests always go to the real model.",
  "editor.mappingDisplayNote": "With a label set, Claude Desktop adds a line to the system prompt saying the administrator of this deployment labeled the model that way. The model then knows it isn't Claude. That is usually a good thing, but it does change the context the model sees.",
};
