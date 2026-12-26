import type { Dict } from "./index";

/**
 * 中文文案。
 *
 * - 值是纯文本，页面不解析 Markdown。
 * - 只写代码里能核对的事实。客户端、端口、次数和时长由仓库根目录的 tests/siteFacts.test.ts
 *   对照源码检查。
 * - 仓库没有 LICENSE 文件，所以写「源码公开」，不写「开源」。
 * - 不写「绝对安全」这类说法，不编用户数、下载量和评价。
 * - 标题和按钮用网站自带的字体，里面只有这里出现过的字，改了文案要运行 `npm run fonts`，
 *   忘了的话构建会报出缺哪些字。
 */
export const zh: Dict = {
  // ---------- 通用 ----------
  "common.skipToContent": "跳到正文",
  "common.loading": "正在打开…",
  "common.copy": "复制",
  "common.copied": "已复制",
  "common.toggleTheme": "切换深浅色",
  "common.otherLanguage": "English",
  "common.onThisPage": "本页内容",
  "common.colon": "：",
  "common.stop": "。",
  "common.updated": "最后更新：{date}",

  "nav.main": "主导航",
  "nav.features": "功能",
  "nav.clients": "支持的客户端",
  "nav.docs": "文档",
  "nav.changelog": "更新日志",
  "nav.download": "下载",
  "nav.menu": "菜单",
  "nav.close": "关闭",

  "footer.tagline": "装在你电脑上的 API 路由。一条 Key 断了，请求自己换到下一条。",
  "footer.product": "产品",
  "footer.more": "其他",
  "footer.source": "GitHub 源码",
  "footer.issues": "提交问题",
  "footer.copyright": "© {year} SynaRoute。源码公开，尚未附带开源许可证。",

  // ---------- 首页 ----------
  "home.seoTitle": "SynaRoute：一条 API Key 断了，请求照走",
  "home.seoDesc":
    "SynaRoute 装在你的电脑上，接住 Claude、Codex 等 11 个客户端的请求。主 Key 报错时，同一次请求里直接换下一条。免费，支持 Windows、macOS 和 Linux。",
  "home.download.heading": "下载",
  "home.download.link": "安装说明和其他版本",

  "hero.line1.heading": "一条 Key 断了，",
  "hero.line2.heading": "请求照走。",
  "hero.lead":
    "SynaRoute 装在你的电脑上，接住 Claude、Codex 等 11 个客户端的请求。主 Key 报错时，同一次请求里直接换下一条，不用你去切。",
  "hero.download.windows": "下载 Windows 版",
  "hero.download.macos": "下载 macOS 版",
  "hero.download.linux": "下载 Linux 版",
  "hero.download.other": "选择安装包",
  "hero.free": "免费，不用注册。",
  "hero.others.windows": "macOS 和 Linux 版",
  "hero.others.macos": "Intel 芯片版和其他系统",
  "hero.others.linux": "deb、rpm 和其他系统",
  "hero.freeAll": "免费，不用注册。支持 Windows、macOS 和 Linux。",

  "demo.heading": "断开一条试试",
  "demo.body": "Key 从上往下排队。前一条报错，同一次请求接着试下一条，客户端不用重发。",
  "demo.label": "演示：断开任意一条 Key，看请求怎么换到下一条",
  "demo.send": "再发一次请求",
  "demo.primary": "主 Key",
  "demo.cut": "断开",
  "demo.cutOne": "断开 {name}",
  "demo.restore": "恢复",
  "demo.restoreOne": "恢复 {name}",
  "demo.trying": "正在试",
  "demo.wait": "正在发请求…",
  "demo.failed": "503",
  "demo.failedNext": "503，换下一条",
  "demo.down": "已断开",
  "demo.hit": "200，{ms} ms",
  "demo.standby": "待命",
  "demo.sayAll": "三条都通，请求走第 1 条。",
  "demo.sayNext": "{cut} 断了，{hit} 在同一次请求里接走。",
  "demo.sayThird": "前两条都断了，{hit} 在同一次请求里接走。",
  "demo.sayBehind": "请求走 {hit}，排在后面的断了也不影响。",
  "demo.sayNone": "三条都断了，客户端会收到明确的报错。",

  "board.heading": "11 个客户端，各走各的线",
  "board.body": "每个客户端有自己的端口、Key 列表和模型映射。给 Claude CLI 换 Key，不会动到 Codex。",
  "board.link": "看每个客户端怎么接",
  "board.port": "端口 {port}",
  "board.automatic.title": "点「启动」就接好",
  "board.automatic.desc": "启动时备份并改写客户端配置，停止时还原。",
  "board.confirm.title": "先看改动，再写入",
  "board.confirm.desc": "先预览要写的内容，可以复制自己改，也可以确认后写入，之后能撤回。",
  "board.claudeDesktop": "Claude 桌面端",

  "rules.heading": "什么时候换 Key",
  "rules.body": "看上游返回了什么。不管是哪一种，这次请求都会接着试下一条，区别只在这条 Key 要停多久。",
  "rules.colCode": "返回",
  "rules.colReason": "原因",
  "rules.colEffect": "这条 Key 怎么处理",
  "rules.colBack": "什么时候恢复",
  "rules.backShort": "恢复",
  "rules.rejected.name": "密钥被拒",
  "rules.rejected.effect": "连续失败 3 次后停用",
  "rules.rejected.back": "60 秒后",
  "rules.missing.name": "这个模型没开通",
  "rules.missing.effect": "只停这一个模型，同一条 Key 的其他模型照用",
  "rules.missing.back": "2 分钟起，再失败就翻倍，最长 30 分钟",
  "rules.limited.name": "限流",
  "rules.limited.effect": "不算它的错，按上游说的时间先跳过",
  "rules.limited.back": "上游给的时间，最长 5 分钟",
  "rules.broken.name": "上游故障",
  "rules.broken.effect": "不算它的错",
  "rules.broken.back": "不停用，下次请求照样先试",
  "rules.timeout.code": "超时",
  "rules.timeout.name": "连不上，或等太久没回应",
  "rules.timeout.effect": "连续失败 3 次后停用",
  "rules.timeout.back": "60 秒后",
  "rules.empty.code": "余额 0",
  "rules.empty.name": "额度用完",
  "rules.empty.effect": "排到最后，别的都不行才用它",
  "rules.empty.back": "再次查到有余额时",
  "rules.end": "全部 Key 都失败时，客户端会收到明确的报错，能重试的还会带上建议的等待时间。",
  "rules.link": "看完整规则",

  "screens.heading": "请求走到哪，打开就能看见",
  "screens.sample": "截图里是示例数据。",
  "screens.open": "打开原图：{name}",
  "screens.overview.title": "路由总览",
  "screens.overview.desc": "哪些客户端在运行，现在用哪条 Key，哪条断了，一页看完。",
  "screens.client.title": "客户端页",
  "screens.client.desc": "这个客户端的 Key 从上到下排队，拖动就能改先后，状态和余额都写在旁边。",
  "screens.usage.title": "用量统计",
  "screens.usage.desc": "按客户端、模型和 Key 看 token 和估算花费，算不出来的会写明原因。",
  "screens.brain.title": "大脑聚合",
  "screens.brain.desc": "同一个问题问几个模型，再由你选的决策者给出最后的回答。",
  "screens.sessions.title": "会话管理",
  "screens.sessions.desc": "按项目找 Codex 和 Claude 的本地会话，复制命令接着聊，删除前自动备份。",

  "more.heading": "还能做这些",
  "more.link": "看全部功能",
  "more.policies.name": "路由策略",
  "more.policies.desc": "保存成套的场景，让一段对话留在同一条线路，按问题选模型，发出前检查敏感信息。",
  "more.models.name": "协议转换和模型映射",
  "more.models.desc": "Anthropic、OpenAI Chat 和 Responses 三种协议互转，备用 Key 可以来自另一家厂商。",
  "more.brain.name": "大脑聚合",
  "more.brain.desc": "几个模型各自回答同一个问题，再由决策者给出最后的回答，也能在 Claude Code 里调用。",
  "more.cost.name": "用量和花费",
  "more.cost.desc": "按 Key 和模型统计 token、估算花费，查余额，设预算提醒。",
  "more.manage.name": "会话、Skills 和应用",
  "more.manage.desc": "整理历史会话，在客户端之间同步 Skills，安装和更新常用的 AI 应用。",
  "more.logs.name": "日志和排障",
  "more.logs.desc": "每次请求走了哪条 Key、换了几次、花了多久，都能查到。",

  "more.sample": "图里是示例数据。",
  "art.askTests": "写单元测试",
  "art.askTranslate": "翻译文档",
  "art.askOther": "其他问题",
  "art.sends": "客户端发出",
  "art.receives": "厂商收到",
  "art.decider": "决策者",
  "art.week": "本周花费",

  "data.heading": "密钥存在本机",
  "data.source": "在 GitHub 核对源码",
  "data.stored.name": "存在哪",
  "data.stored.desc":
    "密钥加密后存在本机：Windows 用系统账户加密，macOS 用钥匙串，Linux 用你设的主口令。没有账号，也不做云端同步。",
  "data.sent.name": "发给谁",
  "data.sent.desc":
    "转发、健康检查和余额查询都发到你在 Key 里填的厂商，带着对应的密钥。程序自己只会检查新版本、下载公开的模型价格表，其他联网功能要你先打开或点击。",
  "data.access.name": "谁能连",
  "data.access.desc": "默认只有这台电脑能连。打开局域网共享后，其他设备要带上令牌。",
  "data.collected.name": "不收集什么",
  "data.collected.desc": "没有使用统计，也不上传日志。日志默认不记对话内容。",

  "faq.heading": "常见问题",
  "faq.free.q": "收费吗？",
  "faq.free.a": "不收费，不用注册，也没有次数限制。你需要自备厂商或中转站的 API Key，调用模型的费用由它们收取。",
  "faq.running.q": "要一直开着吗？",
  "faq.running.a":
    "用的时候要开着。平时关掉窗口就行，它会留在系统托盘继续转发。从托盘退出后客户端就连不上了，下次启动会接着转发。想改回直连，先在程序里点「停止」，Claude CLI、Claude 桌面端和 Codex 的配置会还原；其他客户端用「撤回接入改动」。",
  "faq.manual.q": "和自己改客户端配置有什么不同？",
  "faq.manual.a":
    "自己改，一次只能指向一家，断了要自己发现、再改一遍。SynaRoute 把你的 Key 排成一队，前一条报错，同一次请求就接着试下一条，还会记下走了哪条、为什么换。",
  "faq.update.q": "怎么更新？",
  "faq.update.a":
    "程序会定期检查新版本，有更新时点一下就能装，更新包带签名校验。也可以下载新安装包直接覆盖，配置和密钥都会保留。",
  "faq.source.q": "是开源软件吗？",
  "faq.source.a":
    "源码公开在 GitHub，可以查看，也可以自己构建。仓库还没有附带开源许可证，所以严格来说还不算开源软件。",
  "faq.help.q": "出了问题去哪问？",
  "faq.help.a": "在 GitHub 提交问题，或者发邮件给作者。附上设置页导出的诊断报告更容易查清楚，报告里不含密钥。",

  // ---------- 平台与下载 ----------
  "platform.windows.name": "Windows",
  "platform.windows.requires": "Windows 10（1809）或更新，64 位",
  "platform.windows.package": "下载 exe",
  "platform.macos.name": "macOS",
  "platform.macos.requires": "macOS 11 或更新",
  "platform.macos.package": "下载 dmg（Apple 芯片）",
  "platform.linux.name": "Linux",
  "platform.linux.requires": "64 位，Ubuntu\u00a022.04、Debian\u00a012 或更新的系统（glibc 2.35）",
  "platform.linux.package": "下载 AppImage",

  "download.seoTitle": "下载 SynaRoute",
  "download.seoDesc":
    "下载 SynaRoute 的 Windows、macOS 和 Linux 安装包，免费，不用注册。附安装时的系统提示怎么处理，以及怎么更新。",
  "download.heading": "下载 SynaRoute",
  "download.lead": "免费，不用注册。",
  "download.version": "当前版本 {version}，{date}发布。",
  "download.versionOnly": "当前版本 {version}。",
  "download.notes": "这个版本改了什么",
  "download.checkFailed": "没能联网确认是否有更新的版本。",
  "download.releases": "全部历史版本",
  "download.onGithub": "去 GitHub 下载",
  "download.yourSystem": "你的系统",
  "download.windowsTitle": "Windows 提示「未知发布者」",
  "download.windowsNote":
    "安装包还没有代码签名证书，第一次运行时 SmartScreen 可能会拦一下。点「更多信息」，再点「仍要运行」。不放心的话，先到 GitHub 发布页核对安装包的 SHA-256。",
  "download.macTitle": "macOS 第一次打开",
  "download.macNote":
    "程序没有苹果开发者签名，也没有经过公证，第一次打开时系统可能提示「无法验证开发者」或「已损坏」。先把 SynaRoute 拖进「应用程序」，再打开「终端」运行这条命令：",
  "download.macHint": "按提示输入 Mac 的登录密码，输入时屏幕上不会显示字符。装在别的位置时，把命令里的路径改掉。",
  "download.linuxTitle": "Linux 先设主口令",
  "download.linuxNote":
    "Linux 版用主口令加密密钥库。装好后先到「设置」的「安全与加密」里启用主口令，再添加 Key。主口令忘了就找不回密钥，只能重新填写。用 AppImage 的话，要先给文件加上可执行权限。",
  "download.updateTitle": "怎么更新",
  "download.updateNote":
    "程序会定期检查新版本，有更新时点一下就能装。也可以在这里下载新安装包直接覆盖，配置、密钥和用量记录都会保留。",
  "download.updateOld":
    "v0.1.23 和更早的版本收不到更新，因为更新用的签名密钥换过。请在本页下载安装包覆盖安装一次，之后就能正常更新。",
  "download.next": "装好了，接入第一个客户端",

  // ---------- 功能页 ----------
  "features.heading": "功能",
  "features.lead": "SynaRoute 能做的事都在这里，按用途分组。怎么设置，看标题旁边的「使用说明」。",
  "features.seoDesc":
    "SynaRoute 的全部功能：自动换 Key、接入 11 个客户端、协议转换、路由策略、大脑聚合、会话与 Skills 管理、用量花费和日志排障。",
  "features.guide": "使用说明",

  "features.failover.heading": "自动换 Key",
  "features.failover.switch.name": "同一次请求里换",
  "features.failover.switch.desc":
    "一条 Key 报错，请求马上接着试下一条，客户端不用重发。能提供这个模型的 Key 先试，再按你排的顺序来。",
  "features.failover.pause.name": "停用坏掉的 Key",
  "features.failover.pause.desc": "密钥被拒、连不上或超时，连续 3 次后停用 60 秒，到点自动放回来。",
  "features.failover.model.name": "只停一个模型",
  "features.failover.model.desc":
    "这条 Key 没开通某个模型时，只停这一个模型，其他模型照用。从 2 分钟起，再失败就翻倍，最长 30 分钟。",
  "features.failover.limits.name": "限流时先跳过",
  "features.failover.limits.desc":
    "上游说了多久以后再来，就按它说的时间跳过这条 Key，最长 5 分钟。限流和上游自己的故障都不算这条 Key 的错。",
  "features.failover.stall.name": "卡住的回答会结束",
  "features.failover.stall.desc": "回答到一半，上游 180 秒没有再发内容，就结束这次请求并告诉客户端，不会一直等。",
  "features.failover.header.name": "响应头写明线路",
  "features.failover.header.desc":
    "每个成功的回答都带一行 X-SynaRoute-Decision，写着用了哪条 Key、哪个模型、试了几次、花了多久。里面没有地址和密钥。",

  "features.clients.heading": "接入客户端",
  "features.clients.separate.name": "每个客户端一套配置",
  "features.clients.separate.desc":
    "Key、顺序、端口和模型映射都分开。几个客户端要用同一个密钥时，可以引用已有的 Key，不用填两遍。",
  "features.clients.automatic.name": "三个客户端一键接好",
  "features.clients.automatic.desc":
    "Claude CLI、Claude 桌面端和 Codex：点「启动」时备份并写入客户端配置，点「停止」就还原。",
  "features.clients.confirm.name": "八个客户端先看再写",
  "features.clients.confirm.desc":
    "OpenCode、Grok Build、Hermes Agent、Pi、MiniMax Code、OpenClaw、Oh My Pi 和 Kimi Code：先预览要写的内容，确认后才动文件，之后可以撤回。",
  "features.clients.codex.name": "Codex 菜单里选任何模型",
  "features.clients.codex.desc":
    "接入时给 Codex 写一份模型目录，你配的模型会出现在它自己的菜单里，也能调思考强度。改了模型列表要重开一次 Codex。",
  "features.clients.tray.name": "托盘和自启动",
  "features.clients.tray.desc": "关掉窗口后留在系统托盘，右键可以启停转发、切换主 Key。可以设成开机自动启动。",
  "features.clients.lan.name": "共享给局域网",
  "features.clients.lan.desc":
    "默认只有这台电脑能连。打开共享后，同一网络里的设备带上令牌就能用 Claude CLI、Claude 桌面端和 Codex 的入口，其他八个始终只在本机。",

  "features.models.heading": "模型和协议",
  "features.models.protocol.name": "三种协议互转",
  "features.models.protocol.desc":
    "Anthropic Messages、OpenAI Chat Completions 和 OpenAI Responses 可以互相转换，流式回答和工具调用也行。主 Key 和备用 Key 不必是同一家。",
  "features.models.mapping.name": "模型映射",
  "features.models.mapping.desc":
    "厂商的模型名和客户端认的不一样时，配一条映射，客户端照旧用熟悉的名字。还可以给每条 Key 设一个兜底模型。",
  "features.models.tiers.name": "按档位换模型",
  "features.models.tiers.desc":
    "Claude 会按任务轻重请求 Haiku、Sonnet、Opus 或 Fable。每一档实际用哪个模型，可以分别指定。",
  "features.models.vendors.name": "内置常用厂商",
  "features.models.vendors.desc": "新增 Key 时选好厂商，地址和协议会自动填上。不在列表里的，自己填地址也行。",

  "features.policies.heading": "路由策略",
  "features.policies.scenes.name": "场景方案",
  "features.policies.scenes.desc":
    "把主 Key、模型和思考档位存成一套，换场景时先预览改动再应用。路由策略目前支持 Claude CLI、Claude 桌面端和 Codex，默认都是关闭的。",
  "features.policies.affinity.name": "会话保持",
  "features.policies.affinity.desc":
    "同一轮或整段对话尽量留在上次成功的 Key 上。这条 Key 断了、限流了或没余额，照样会换。",
  "features.policies.intent.name": "按意图选模型",
  "features.policies.intent.desc":
    "在客户端里选 Auto 入口后，先由一个判断模型看问题属于哪类，再交给你指定的模型。每个新问题多一次判断调用，判断失败就用默认模型。",
  "features.policies.privacy.name": "敏感内容检查",
  "features.policies.privacy.desc":
    "发出前检查密钥、邮箱、手机号和你自己加的词，可以只提醒、拦下来，或者遮住再发。检查都在本机做，有可能漏检或误报。",

  "features.brain.heading": "大脑聚合",
  "features.brain.consult.name": "几个模型一起答",
  "features.brain.consult.desc":
    "同一个问题同时问几个模型，再由你选的决策者给出最后的回答。排查问题、方案对比和代码审查有现成的场景。",
  "features.brain.summary.name": "两种汇总方式",
  "features.brain.summary.desc": "可以先压缩各家的回答再交给决策者，省额度；也可以把全文交过去，信息最全。",
  "features.brain.tools.name": "让成员读代码",
  "features.brain.tools.desc":
    "允许成员用只读工具查看工作目录里的文件。默认关闭，因为每多查一轮都要重发整段对话，费额度。",
  "features.brain.write.name": "写文件前先看清单",
  "features.brain.write.desc":
    "需要改文件时先生成预览，列出新建、覆盖和被拒绝的文件，你点了才写。覆盖前会备份原文件。",
  "features.brain.mcp.name": "在编程工具里调用",
  "features.brain.mcp.desc":
    "接入后，Claude Code 和 Codex 里会多一个 synaroute_ai 工具，可以带上项目目录和截图。它只返回回答，不改你的文件。",

  "features.manage.heading": "会话、Skills 和应用",
  "features.manage.sessions.name": "会话管理",
  "features.manage.sessions.desc":
    "按项目找 Codex、Claude Code 和 Claude 桌面端的本地会话，复制命令接着聊。删除前先备份；Codex 会话还能归档、导出成 Markdown。",
  "features.manage.skills.name": "Skills 管理",
  "features.manage.skills.desc":
    "从 GitHub、ZIP 或本地文件夹安装 Skills，选好同步给 Claude CLI、Codex 还是 Antigravity。改动前先列清单，工具里原有的 Skills 可以备份后接管。Claude 桌面端可以导出 ZIP 再上传。",
  "features.manage.apps.name": "应用管理",
  "features.manage.apps.desc":
    "看 19 个常用 AI 应用装没装、是什么版本，直接安装、更新或卸载。从应用商店、安装包、npm 或 Homebrew 装的都认得出；同一个应用装了几份，也能分开管。",

  "features.cost.heading": "用量和花费",
  "features.cost.usage.name": "用量统计",
  "features.cost.usage.desc":
    "按客户端、模型和 Key 统计 token，按公开价格估算花费。中转站有折扣就填计费倍率。算不出来的会写明原因，不会显示成 0。",
  "features.cost.balance.name": "余额查询",
  "features.cost.balance.desc":
    "在 Key 上直接看还剩多少额度。认得的站点不用设置，查不到就如实说查不到。余额用完的 Key 会排到最后。",
  "features.cost.budget.name": "预算提醒",
  "features.cost.budget.desc":
    "给 Key 设一个累计预算（美元）。到了以后用量页会标出来，转发时先用别的 Key，但不会拦住请求。",

  "features.logs.heading": "日志和排障",
  "features.logs.requests.name": "运行日志",
  "features.logs.requests.desc":
    "每次请求走了哪条 Key、模型换成了什么、上游返回了什么、换了几次，都能搜索、展开看。默认不记对话内容。",
  "features.logs.live.name": "正在进行的请求",
  "features.logs.live.desc": "看每个请求进行到哪一步，卡住了可以直接停掉。",
  "features.logs.reliability.name": "可靠性",
  "features.logs.reliability.desc": "哪条 Key 停着、哪个模型停着、什么时候恢复，一页看全。",
  "features.logs.report.name": "诊断报告",
  "features.logs.report.desc": "一键导出排查问题要用的信息，密钥会先去掉。",

  "features.data.heading": "数据和安全",
  "features.data.storage.name": "数据存在哪",
  "features.data.storage.desc":
    "配置和密钥库在系统应用数据目录的 SynaRoute 文件夹里。日志的位置能在设置里看到，也可以改。",
  "features.data.encryption.name": "密钥怎么加密",
  "features.data.encryption.desc":
    "Windows 用系统自带的账户加密（DPAPI），macOS 用钥匙串，两边都可以改用主口令。Linux 必须设主口令。主口令忘了就找不回密钥。",
  "features.data.logs.name": "日志记什么",
  "features.data.logs.desc":
    "默认只记时间、Key、模型和状态码。打开「记录调用模型日志」后会连对话内容一起记，排查完记得关掉。",
  "features.data.move.name": "换电脑",
  "features.data.move.desc": "把配置导出成文件，到新电脑上导入。带密钥导出时，会用你设的口令重新加密。",
  "features.data.remove.name": "怎么删干净",
  "features.data.remove.desc":
    "先点「停止」还原客户端配置，再退出程序，删掉应用数据文件夹和日志文件夹。自己导出过的文件要另外删。",
  "features.data.risk.name": "要留意的地方",
  "features.data.risk.desc":
    "同一台电脑上的其他程序也能连到转发端口，不要把端口开到公网。加密能防文件被拷走，防不了已经在你账户下运行的程序。",

  // ---------- 文档 ----------
  "docs.seoTitle": "使用文档",
  "docs.seoDesc":
    "SynaRoute 使用文档：接入 Claude CLI、Codex 等 11 个客户端，设置换 Key 规则与路由策略，使用大脑聚合、MCP 和 Skills。",
  "docs.heading": "文档",
  "docs.lead": "第一次用，先看「Claude CLI 接入手册」。用别的客户端，看「11 个客户端怎么接」。",
  "docs.all": "全部文档",
  "docs.mistake": "发现写错了？",
  "docs.edit": "在 GitHub 上改这一页",
  "docs.cli.title": "Claude CLI 接入手册",
  "docs.cli.desc": "从安装到跑通：写入了哪些配置，模型怎么选中，遇到问题怎么查。",
  "docs.clients.title": "11 个客户端怎么接",
  "docs.clients.desc": "每个客户端的默认端口、要写的文件、怎么选模型，以及怎么撤回。",
  "docs.routing.title": "换 Key 规则与路由策略",
  "docs.routing.desc": "什么情况会换 Key、停多久，以及场景、会话保持、意图选模和敏感内容检查怎么设。",
  "docs.brain.title": "大脑聚合使用说明",
  "docs.brain.desc": "选成员和决策者，发起会诊，预览并写入文件。",
  "docs.mcp.title": "MCP 接入手册",
  "docs.mcp.desc": "让 Claude Code 和 Codex 直接调用大脑聚合。",
  "docs.skills.title": "Skills 管理与 Claude 桌面端",
  "docs.skills.desc": "在客户端之间同步 Skills，以及 Claude 桌面端为什么要上传 ZIP。",

  // ---------- 其他页面 ----------
  "changelog.heading": "更新日志",
  "changelog.seoDesc": "SynaRoute 最近二十个版本的发布日期和改动说明，内容来自 GitHub 发布页。",
  "changelog.lead": "最近二十个版本，内容来自 GitHub 发布页。",
  "changelog.checkFailed": "没能联网确认有没有更新的版本，下面是网站上次更新时的内容。",
  "changelog.noNotes": "这个版本没有单独写发布说明。",
  "changelog.empty": "暂时没有发布记录。",

  "privacy.title": "隐私政策",
  "privacy.seoDesc": "SynaRoute 程序和官网分别处理哪些数据：存在哪、发给谁、怎么删除。",
  "terms.title": "用户协议",
  "terms.seoDesc": "使用 SynaRoute 前要了解的约定：许可范围、自备 API 密钥、费用和责任。",

  "notFound.heading": "这里没有页面",
  "notFound.desc": "链接可能过期了，或者网址打错了。",
  "notFound.home": "回首页",
};
