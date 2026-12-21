import type { Dict } from "./index";

/**
 * 中文文案（基准语言）。
 *
 * 内容准则（对应需求模板第 24 节「禁止事项」）：
 * - 只写代码里能取证的事实：版本、路径、加密方式、支持平台都有出处。
 * - 不写「绝对安全 / 100% 安全」，不虚构安全审计与隐私认证。
 * - 不虚构用户数、下载量、媒体报道、合作伙伴。
 * - 仓库是 public 但**没有 LICENSE 文件**，因此一律表述为「源码公开」，不称「开源」。
 */
export const zh: Dict = {
  "routingSite.title": "看清线路，再决定如何路由",
  "routingSite.intro": "五项已发布能力，把查看、切换、保持、选模和敏感检查放在同一套本地工作流中。",
  "routingSite.overview": "路由总览",
  "routingSite.overviewBody": "并列查看三类客户端的配置与最近线路尝试，不把配置值当成实际结果。",
  "routingSite.scenes": "场景方案",
  "routingSite.scenesBody": "保存常用主 Key、模型与档位兜底；先预览再应用，不改登录态、不启动代理。",
  "routingSite.affinity": "会话保持",
  "routingSite.affinityBody": "按本轮或整个会话尽量保留成功线路，仍服从熔断、配额、余额和预算。",
  "routingSite.intent": "意图选模",
  "routingSite.intentBody": "主动选择 Auto 入口后按任务匹配目标模型，判断失败回默认；判断调用可能产生费用。",
  "routingSite.privacy": "敏感内容检查",
  "routingSite.privacyBody": "本地检测、提醒或拦截，自定义词加密保存。提醒仍发送原文，检测不等于完整安全保证。",
  "routingSite.showExample": "查看界面示例（点击图片放大）",
  "routingSite.exampleNote": "浏览器预览截图，中文界面与示例数据；未保存草稿仅演示配置入口，不代表已启用。",
  "routingSite.guide": "查看配置与使用步骤",

  // ---------- 通用 ----------
  "common.download": "立即下载",
  "common.viewGithub": "查看 GitHub",
  "common.docs": "使用文档",
  "common.comingSoon": "即将推出",
  "common.copy": "复制",
  "common.copied": "已复制",
  "common.close": "关闭",
  "common.backHome": "返回首页",
  "common.loading": "加载中…",
  "common.retry": "重试",
  "common.openInGithub": "在 GitHub 上查看",
  "common.skipToContent": "跳到主要内容",
  "common.backToTop": "返回顶部",
  "common.toggleTheme": "切换深色/浅色模式",
  "common.toggleLang": "切换语言",
  "common.openMenu": "打开菜单",
  "common.closeMenu": "关闭菜单",

  // ---------- 导航 ----------
  "nav.home": "首页",
  "nav.brain": "大脑聚合",
  "nav.features": "功能",
  "nav.apps": "应用管理",
  "nav.screenshots": "产品截图",
  "nav.download": "下载",
  "nav.docs": "使用文档",
  "nav.changelog": "更新日志",
  "nav.github": "GitHub",

  // ---------- Hero ----------
  // ⚠️ 这条原先写的是「Windows 桌面软件」，而 v0.1.33 起 macOS 与 Linux 都已发布
  // （`data/platforms.ts` 三条全是 available，下载区就摆着三张卡）——
  // 首屏第一句话与同页下载区互相矛盾。平台清单交给下方的 PlatformBadges，
  // 这条徽标只说「是桌面软件、在本机跑、不用注册」这三件都能取证的事。
  "hero.badge": "桌面软件 · 全部本地运行 · 无需注册账号",
  "hero.pageTitle": "SynaRoute — 面向 AI 工具的本地路由工作区",
  "hero.titleLead": "所有 AI 路由，",
  "hero.titleTail": "一处管理。",
  "hero.desc":
    "在本机管理模型与 API Key，让 Claude、Codex 等工具用上更可靠的连接。",
  "hero.descSecond":
    "主 Key 报错时，同一次请求里自动换到下一条。客户端档案、模型映射和线路状态，都在一个地方看清楚。",
  "hero.ctaPrimary": "下载 Windows 版",
  // 三个平台都已发布（v0.1.33 起同时出 exe / dmg×2 / AppImage+deb+rpm），
  // 故主 CTA 按访客所在平台取词，而不是恒写「Windows 版」。
  "hero.ctaFor": "下载 {platform} 版",
  "hero.ctaWindows": "下载 Windows 版",
  "hero.ctaOtherPlatforms": "其它平台与架构",
  // 认错平台而没有出路 = 用户下到装不上的包，故这一条必须显眼。
  "hero.ctaPickPlatform": "没认出你的系统？手动选择平台",
  "hero.ctaPrimaryMacHint": "当前版本暂无可用的 macOS 安装包",
  "hero.ctaSecondary": "查看 GitHub",
  "hero.versionPrefix": "当前版本",
  "hero.previewStatus": "示例数据",
  "hero.previewLabel": "路由工作区",
  "hero.previewDetail": "Key、模型与线路状态",
  "hero.signalFailover": "同一次请求内自动接管",
  "hero.signalProfiles": "客户端档案彼此分开",
  "hero.signalAffinity": "按会话保持线路",
  "hero.screenshotAlt": "SynaRoute 主界面：Claude CLI 分类下的多个厂商 Key 列表，含优先级排序、健康状态与代理端点",

  // ---------- 核心优势 ----------
  "benefits.title": "为什么需要它",
  "benefits.subtitle": "多 Key 用户每天都在手动做的事，交给一个常驻程序去做。",

  // 🔴 这条是全站最重要的一句话，因为它要回答的是「我已经有一个 Key 切换器了」。
  // 原文是「按优先级顺次**切换**到下一个可用 Key」—— 而「切换」正是同类工具
  // 托盘菜单里那个动词，读者的第一反应是「这个我已经有了」。真正的分水岭是：
  // 切换器同一时刻只有一条 Key 生效、失败要你自己发现再去切；我们是全部 Key
  // 同时在池子里，换 Key 发生在**同一次请求内部**（`proxy.rs` 的候选循环，
  // `store.rs::candidates_for` → `model_pool::rank_candidates` 给出候选顺序）。
  // 所以这条的名称与描述一律**按结果写**，机制细节降到 `.more`。
  "benefits.failover.name": "不用你去切",
  "benefits.failover.desc":
    "主 Key 用完了或被封了，同一次请求里就换到下一条，不用你自己发现然后手动去切。",
  // 原先这句写「你感知不到这次切换」——而你**会**感知到：429 响应头透传、
  // 日志记录主/备 Key 与重试次数、诊断响应头带 `attempts=N`。源码就是这么做的，
  // 而这句话是错的。「你感知不到」指的是**无需手动介入**（自动的），
  // 而不是字面的「不知道发生了切换」。已改成精确的描述。
  // 下半段是原 `features.failover.desc` 并进来的（那张 half 大卡已删，
  // 理由见 `data/features.ts` 顶部）。
  //
  // 🔴 这条改过三次，每次都是因为**把两层弹性混成一层**。现在的写法逐句对应源码：
  //   - 「连续失败三次 / 停用 60 秒」= `health.rs` 的 `BREAKER_THRESHOLD: u32 = 3`
  //     与 `BREAKER_COOLDOWN_MS: i64 = 60_000`，**都是编译期常量**。
  //     ❌ 不许写「达到配置的次数」——没有任何设置项能改它，那是句假话。
  //   - 「某个模型不可用只停那一个模型」= 第二层 `model_locks`，退避
  //     `MODEL_LOCK_BASE_MS(120s) × 2^n` 夹到 `MODEL_LOCK_MAX_MS(30min)`。
  //     ❌ 指数退避**只属这一层**，Key 级熔断是固定 60 秒。写成「熔断带指数退避」是错的。
  //   - 「键是上游真实模型名」= 只对**模型锁**成立（换个别名绕不过去）。
  //   - 「上游自己抖动不算这条 Key 的账」= `status_counts_against_breaker` 里
  //     5xx / 429 / 400 / 422 刻意不计熔断。这是真正的差异点，比堆术语值钱。
  // ❌ 不许写「厂商感知的重试预算」：全仓零匹配。`failover_total_budget_ms` 是
  //    **全局单值**，`key_timeout` 是**按 Key**（`key.params.timeout_ms`），
  //    重试路径里一个 `vendor` 引用都没有。
  "benefits.failover.more":
    "两层：一条 Key 连续失败三次会被停用 60 秒、期间直接跳过，到点自动放回；而某个模型在某条 Key 上不可用时只停那一个模型（按上游真实模型名记，换个别名绕不过去），停用时长从 2 分钟起翻倍、最长 30 分钟。上游自己抖动（限流、5xx）不算这条 Key 的账，限流的重试提示原样透传给客户端而不是被吞掉。",

  "benefits.threeClients.name": "三个客户端分开管",
  "benefits.threeClients.desc": "Claude CLI、Claude 桌面端、Codex 桌面端各有独立分类，配置互不干扰。",
  "benefits.threeClients.more":
    "每个分类有自己的 Key 列表、主 Key、代理端口与模型映射。给 CLI 换 Key 不会动到桌面端。",

  "benefits.local.name": "密钥本地保存",
  "benefits.local.desc": "配置与密钥本地保存，不上传 SynaRoute 云端。调用上游时，密钥用于向你配置的厂商端点鉴权。",
  "benefits.local.more": "Windows 默认使用 DPAPI，将密文绑定当前用户账户；macOS 使用系统钥匙串保管随机加密密钥。两者均可切换为主口令模式。Linux 必须先设置主口令，不提供固定密钥回退。主口令模式使用 Argon2id + AES-256-GCM，每次启动需解锁，忘记口令无法恢复密钥。",

  "benefits.protocol.name": "协议自动转换",
  "benefits.protocol.desc": "客户端说的和厂商听的不是一种协议时，由代理层在中间做转换。",
  // 这一段并进了原 `features.protocol.desc` 的内容（那张 half 大卡已删，理由见
  // `data/features.ts` 顶部）。末句「主备 Key 不必来自同一家厂商」是这条能力
  // 真正值钱的地方 —— 它让故障转移可以跨厂商，而不只是同厂商多 Key。
  "benefits.protocol.more":
    "Anthropic Messages、OpenAI Chat Completions、OpenAI Responses 三种协议双向互转，覆盖流式与非流式、工具调用、多轮历史。这也意味着故障转移可以跨协议 —— 主备 Key 不必来自同一家厂商。",

  // ---------- 核心功能 ----------
  // 🔴 标题原先是「其他功能」，而顶栏那个「功能」链接就落在这个区块
  // （`data/nav.ts` 的 hash=features → `Features.tsx` 的 `<Section id="features">`）。
  // 也就是说：读者点「功能」，落地看到「其他功能」—— 会以为跳错了位置；而这一屏
  // 装的正是排障响应头、单模型锁定、用量花费、余额查询、局域网共享、Codex 模型
  // 选择器，是目标开发者最会买单的部分，被标题自己贬成了附录。
  // 副标题也从「内部三分类」改成「读者会得到什么」。
  // ⚠️ 标题别写成带数量的说法（「12 项能力」之类）—— `data/features.ts` 的条目数
  // 受「必须是 6 的倍数」约束会变（见该文件注释与 `check-grid-rows` 那道门），
  // 数字写进文案就会静默过期。
  "features.title": "完整能力",
  "features.subtitle":
    "从 Key、客户端和协议管理，到线路观察、策略控制与历史会话。",

  "features.mapping.name": "模型映射",
  "features.mapping.short": "把厂商的真实模型名，映射成客户端认识的名字。",
  // 「降级」是内部词（CLAUDE.md 的叫法），用户视角是「用兜底模型顶上」。
  "features.mapping.desc":
    "第三方厂商的模型名往往和客户端期望的对不上。配置一条映射后，客户端仍按熟悉的名字调用，代理层负责翻译成厂商真实模型名。还可以指定一个兜底模型：某条 Key 不提供客户端请求的那个模型时，用兜底模型顶上。",

  "features.brain.name": "大脑聚合",
  "features.brain.short": "多个模型并行解答同一个问题，再由决策者产出最终答案。",
  "features.brain.desc":
    "配置若干「成员」（Key + 模型的组合）并行回答，然后交给指定的决策模型汇总。汇总方式可选压缩汇总或全量上下文。成员还可以按需读取工作目录里的文件作为参考，也支持传图片作为输入。",

  // `features.failover.*` 与 `features.protocol.*` 已删 —— 它们与 `benefits` 的
  // 同名两条是同一件事讲两遍（两处 id 逐字同名）。机制长文分别并进了
  // `benefits.failover.more` 与 `benefits.protocol.more`。理由见 `data/features.ts` 顶部。
  // 🔴 别在这里重新加回来：`check-forbidden` 的死键判据会报未使用，而更实际的代价是
  // 首页最靠前的黄金位置又被同一件事占掉约 600px。

  "features.secret.name": "加密密钥存储",
  "features.secret.short": "密钥加密存于本地；Linux 强制主口令，Windows 与 macOS 可选。",
  "features.secret.desc": "Windows 默认使用 DPAPI，将密文绑定当前用户账户；macOS 使用系统钥匙串保管随机加密密钥。两者均可切换为主口令模式。Linux 必须先设置主口令，不提供固定密钥回退。主口令模式使用 Argon2id + AES-256-GCM，每次启动需解锁，忘记口令无法恢复密钥。",

  "features.apply.name": "一键接入客户端",
  "features.apply.short": "点「启动」，自动把代理端点写进客户端配置。",
  "features.apply.desc":
    "启动代理时自动写入对应客户端的配置文件，停止时自动还原，并在写入前备份原配置。三个客户端各写各的字段，互不覆盖。界面里可以先预览将要写入的内容再决定。",

  "features.logs.name": "运行日志",
  "features.logs.short": "每次转发发生了什么，都能查。",
  "features.logs.desc":
    "记录转发时间、命中哪个 Key、请求的模型被解析成了什么、上游返回什么状态、是否发生了转移。支持搜索与导出诊断报告。记录完整对话正文的开关默认关闭，需要排障时才临时打开。",

  "features.portable.name": "配置导入导出",
  "features.portable.short": "整套配置可打包带走，支持合并或覆盖导入。",
  "features.portable.desc":
    "导出的文件带校验值。因为密钥密文与本机账户绑定、换机器解不出，含密钥的导出会用你设定的口令重新加密。端口、日志目录这类本机运行态不随导出走。",

  "features.tray.name": "托盘与自启动",
  "features.tray.short": "常驻托盘，可快速启停代理与切换主 Key。",
  "features.tray.desc":
    "托盘图标按代理运行状态变化。右键菜单可分别启停三个分类的代理、快速切换主 Key。可选开机自启动，随系统启动时最小化到托盘。",

  // ---------- 下面四条是 0.1.30~0.1.33 新增的能力 ----------
  // 官网原先一个字都没提，而它们恰恰是目标用户（开发者）最会买单的部分。
  // 每一条都只写软件真的能做的事，并把代价一并写出来。

  "features.diag.name": "排障响应头",
  "features.diag.short": "每个回答都带一行可粘贴的路由信息：走了哪条 Key、切了几次。",
  "features.diag.desc":
    "响应头里带 X-SynaRoute-Decision（key / model / attempts / latency 一行）以及请求 ID、上游状态码、版本号。出问题时不必再猜「刚才那次是走哪条 Key 的」，把这一行贴出来就够了。头里刻意不放地址与密钥 —— 有些中转站把令牌放在 URL 路径里，回显地址等于把密钥回显给客户端。",

  "features.resilience.name": "单模型锁定",
  "features.resilience.short": "某个模型不可用时只挡那一个，不再连坐整条 Key。",
  "features.resilience.desc":
    "中转站最常见的失败是「这条 Key 的某个模型没开通」，对它服务的其它模型完全正常。此前这类失败三次就把整条 Key 停用一分钟，把好模型一起误伤。现在按模型单独退避，锁的是上游真实模型名（锁对外名换个别名就绕过去了）。同一条 Key 上锁了三个模型才升级为整条熔断 —— 否则一条「什么都不通」的 Key 会永远赖在候选池首位。",

  "features.usage.name": "用量与花费统计",
  "features.usage.short": "按分类与 Key 统计 token，并按内置单价表估算花费。",
  "features.usage.desc":
    "内置各厂商在役模型的单价表（含缓存命中价逐厂商不同的那部分），按 Key 估算花费；中转站有折扣时填一个计费倍率即可校准。算不出金额时会说明为什么算不出，而不是显示 0 —— 界面上还标着单价表的核对日期，让你自己判断这个估算值得信几分。",

  "features.balance.name": "余额查询",
  "features.balance.short": "直接在 Key 卡片上看中转站还剩多少额度。",
  "features.balance.desc":
    "认得出的站点零配置就能查（按域名匹配端点，NewAPI 系还会现场读取它自己的计费单位换算比率）；认不出的站点会按序探测几个常见端点并把命中的那个记下来。查不到就如实说「这个站点没有余额接口」，不拿配额上限之类的数字冒充余额 —— 那会给出一个你会当真的错数字。",

  // ---------- 下面两条补齐 0.1.41~0.1.42 的能力 ----------
  // 加它们同时解决一个排版约束：`third` 必须是 6 的倍数（sm 两列与 lg 三列都要排满），
  // 原先 10 条会在桌面端留一张孤卡。详见 data/features.ts 的注释。
  "features.lan.name": "局域网共享",
  "features.lan.short": "可选让同网段的设备也用这台机器的代理，非本机必须带令牌。",
  "features.lan.desc":
    "默认只监听本机回环地址。开启后同网段设备也能连，但非本机来源一律要校验接入令牌才放行 —— 令牌在设置页里查看、复制、重新生成，日志与诊断报告里只留前 8 位指纹，避免随手贴出的日志把额度送人。监听同时绑 IPv4 与 IPv6，不会出现「有的机器连得上、有的连不上」。",

  "features.codexModels.name": "Codex 模型选择器",
  "features.codexModels.short": "让非 GPT 模型出现在 Codex 自己的模型菜单里。",
  "features.codexModels.desc":
    "接入 Codex 时会顺带写一份模型目录给它读，于是你配的模型（包括 Claude、GLM 这类非 GPT 的名字）会直接出现在它的模型菜单里，并带上思考强度档位。档位按上游协议推导：只有「思考开关」而没有档位的厂商刻意不声明 —— 声明了在 Codex 里调也不会有任何效果。改完模型列表要重开一次 Codex 才生效。",

  // ---------- v0.1.94 之后的路由与会话能力 ----------
  "features.overview.name": "路由总览",
  "features.overview.short": "并排查看三个客户端的配置与最近线路尝试。",
  "features.overview.desc":
    "把配置值、实际命中的 Key、模型、当前状态和流式请求放在同一页，实时线路活动会随着请求更新。配置写了什么与请求实际上走了什么分开呈现，排查时不用猜。",

  "features.policies.name": "路由策略",
  "features.policies.short": "保存场景方案，保持会话线路，按意图选模并检查敏感内容。",
  "features.policies.desc":
    "场景在应用前先预览改动；会话保持仍服从熔断、配额、余额与预算；意图选模失败会回默认模型；敏感内容检查可在请求发出前提醒或拦截。自定义词加密保存在本机。",

  "features.sessions.name": "Codex 会话管理",
  "features.sessions.short": "浏览、同步、归档和导出本地 Codex 历史会话。",
  "features.sessions.desc":
    "按项目或时间查找历史会话，查看记录对应的 provider 与模型，识别配置已变化的记录。支持导出 Markdown、批量归档与删除，删除前会先备份可恢复副本。",

  "features.activeRequests.name": "实时请求控制",
  "features.activeRequests.short": "查看正在转发的请求，必要时从界面停止。",
  "features.activeRequests.desc":
    "请求会显示路由、排队、等待、接收和停止中的阶段，以及实际模型、Key 与重试信息。停止操作会沿代理链路取消上游请求，让卡住的流式请求可以及时收尾。",

  "features.traffic.name": "实时线路活动",
  "features.traffic.short": "让路由总览随着请求经过代理实时变化。",
  "features.traffic.desc":
    "活动请求会持续更新状态与进度，流式响应结束后留下可核对的最近尝试。线路图把当前配置和实际请求结果放在同一条时间线上。",

  "features.reliability.name": "可靠性总览",
  "features.reliability.short": "一页查看熔断、限流、余额、预算和并发状态。",
  "features.reliability.desc":
    "把五层弹性机制对每条 Key 的当前影响展开，查看哪些 Key 被跳过、哪些模型被锁定以及恢复条件，避免只从一次失败响应反推整条链路。",

  // ---------- 大脑聚合专区 ----------
  // 只写软件真的能做的事。「决策者必填」「工具调用默认关且更耗额度」这两条
  // 是刻意写进来的：先说清代价，用户装了之后不会觉得被夸大宣传骗了。
  "brain.badge": "特色能力",
  "brain.title": "让多个模型一起想，再由一个模型拍板",
  "brain.subtitle":
    "同一个问题交给多个模型并行回答，再由你指定的决策模型综合出最终结论。适合代码审查、方案设计、疑难排查这类单个模型容易漏视角的任务。",

  "brain.flow.members": "成员并行回答",
  "brain.flow.membersHint": "2～4 个 Key + 模型的组合，同时开跑",
  "brain.flow.merge": "汇总",
  "brain.flow.mergeHint": "压缩汇总省额度，或全量上下文保信息",
  "brain.flow.decider": "决策者产出结论",
  "brain.flow.deciderHint": "必填，建议选能力最强的那个模型",

  "brain.cap.strategy.title": "两种汇总策略",
  "brain.cap.strategy.desc":
    "压缩汇总先让汇总模型把各家答案精简，成员多时更省额度；全量上下文把原答案整份交给决策者，信息最全。并发上限与单成员超时都可调。",
  "brain.cap.retrieval.title": "按需读你的代码",
  "brain.cap.retrieval.desc":
    "可开启一组只读工具，让成员自己决定读哪个文件、搜什么关键词、看哪个符号。工具永不写文件、不执行命令，且限制在工作目录内。默认关闭——每轮都要重发完整历史，额度消耗明显更高。",
  "brain.cap.images.title": "支持传图",
  "brain.cap.images.desc":
    "报错截图、界面稿都可以作为输入。最多 4 张、单张不超过 5MB。任何一张不合规会整次报错说明原因，不会静默丢掉某张图让你拿到一个「其实没看图」的答案。",
  "brain.cap.mcp.title": "也能当 MCP 工具用",
  "brain.cap.mcp.desc":
    "开启 MCP 服务器后，Codex CLI 与 Claude Code 可以直接调用它。这条通道只返回建议、绝不改你的文件，所有修改仍由你的客户端执行。",

  "brain.ctaDocs": "看使用说明",
  "brain.ctaMcp": "作为 MCP 工具接入",
  "brain.screenshotAlt": "大脑聚合配置界面：参与成员列表、最终决策者、聚合策略与并发超时设置",

  // ---------- 应用管理专区 ----------
  "apps.badge": "应用管理",
  "apps.title": "常用 AI 应用，也在同一个地方管理",
  "apps.subtitle":
    "集中查看 19 个常用客户端的安装状态、版本与路径，安装方式和官方图标与 CC Switch 对齐。多副本、窗口命令、更新和卸载都收进一个页面。",
  "apps.cap.catalog.title": "统一应用目录",
  "apps.cap.catalog.desc":
    "集中显示 19 个常用客户端的安装状态、版本与路径，已安装和未安装分组呈现；图标与安装方式对齐 CC Switch。",
  "apps.cap.install.title": "安装命令可复制可执行",
  "apps.cap.install.desc":
    "安装弹窗列出 npm、pnpm、bun、Yarn、WinGet、Homebrew 等可用渠道和实际命令，可复制，也可直接在应用内执行。",
  "apps.cap.multi.title": "多副本安装切换",
  "apps.cap.multi.desc":
    "同一客户端有多处安装时可先选副本；打开窗口、检查更新、升级与卸载都只作用于所选路径，副本失效会提示重新检测。",
  "apps.cap.window.title": "窗口打开命令",
  "apps.cap.window.desc":
    "按所选副本实时生成窗口命令，区分 CLI 与桌面应用；弹窗支持复制、直接打开，并显示加载与失败状态。",
  "apps.cap.updates.title": "更新、升级与卸载",
  "apps.cap.updates.desc":
    "逐个应用检查可用版本并支持批量升级，单个失败不影响其它应用。升级与卸载会校验路径和安装归属，无法自动处理时提供可复制命令。",
  "apps.cta": "下载 SynaRoute",
  "apps.screenshotAlt": "应用管理界面：已安装与未安装应用分组，Kimi Code 显示两处安装副本及副本选择器",
  "apps.screenshotNote": "浏览器预览截图，数据为示例数据。",

  // ---------- 截图 ----------
  "screenshots.title": "界面一览",
  "screenshots.subtitle": "以下截图取自软件的浏览器预览模式，数据为示例数据。点击可放大。",
  "screenshots.enlarge": "点击放大",
  "screenshots.placeholder": "产品截图占位（图片暂未提供）",
  "screenshots.prev": "上一张",
  "screenshots.next": "下一张",

  "screenshots.category.title": "Key 管理",
  "screenshots.category.desc": "卡片式列表，可拖动优先级、切换启用状态、查看健康探测结果与代理端点。",
  "screenshots.brain.title": "大脑聚合",
  "screenshots.brain.desc": "配置并行解答的成员、决策模型与汇总方式。",
  "screenshots.logs.title": "运行日志",
  "screenshots.logs.desc": "每次转发的命中 Key、模型解析结果与上游状态，可搜索、可展开细节。",
  "screenshots.settings.title": "设置",
  "screenshots.settings.desc": "主题、语言、端口、日志与安全相关开关，每个开关都写明了代价。",
  "screenshots.vendors.title": "厂商管理",
  "screenshots.vendors.desc": "维护常用厂商的地址与协议类型，新增 Key 时直接选用。",

  "screenshots.overview.title": "路由总览",
  "screenshots.overview.desc": "并列查看三个客户端的配置、最近线路尝试与实时请求活动。",
  "screenshots.policies.title": "路由策略",
  "screenshots.policies.desc": "管理场景、会话保持、意图选模与敏感内容检查，并在应用前预览变化。",
  "screenshots.sessions.title": "Codex 会话管理",
  "screenshots.sessions.desc": "搜索本地历史会话，检查 provider 与模型，归档、删除或导出 Markdown。",
  "screenshots.apps.title": "应用管理",
  "screenshots.apps.desc": "集中查看本机应用状态、版本与安装路径；同一客户端有多处安装时可切换副本。",

  // ---------- 下载 ----------
  "download.title": "下载",
  "download.subtitle": "免费使用，无需注册账号。",
  "download.pageTitle": "下载 SynaRoute",
  "download.version": "版本",
  "download.minOS": "系统要求",
  "download.format": "安装包格式",
  "download.size": "大小",
  "download.button": "下载",
  "download.buttonComingSoon": "即将推出",
  "download.recommended": "推荐给你",
  "download.macNote": "当前版本暂无可用的 macOS 安装包，请查看发布页获取最新状态。",
  "download.linuxNote": "当前版本暂无可用的 Linux 安装包，请查看发布页获取最新状态。",
  "download.otherBuilds": "其它架构 / 格式：",
  "download.fallbackNote": "无法从 GitHub 获取最新版本信息，以下为已知版本。你也可以直接前往发布页查看。",
  "download.allReleases": "查看全部历史版本",
  "download.verifyTitle": "关于安装时的系统提示",
  "download.verifyDesc":
    "安装包目前没有代码签名证书，Windows SmartScreen 可能提示「未知发布者」。如果介意，可以在 GitHub 发布页核对文件大小后再安装。",
  "download.verifyMacTitle": "macOS 首次打开",
  "download.verifyMacDesc":
    "macOS 版本暂未使用 Apple Developer ID 证书签名，也未完成公证，首次打开可能提示「无法验证开发者」或「已损坏」。先将 SynaRoute.app 拖入「应用程序」文件夹，再打开「终端」执行以下命令，移除此应用的隔离标记后重新打开：",
  "download.verifyMacHint":
    "输入 Mac 登录密码并按回车（输入时不会显示字符）。若安装在其他位置，请将命令中的路径改为实际路径。",
  "download.updateTitle": "关于更新",
  "download.updateDesc": "软件内置更新检查，有新版本时会在界面上提示，无需手动来官网重新下载。",
  // 上面那句对停在 v0.1.23 及更早的用户**是假的** —— 他们的应用内更新已永久失效,
  // 而软件里那句「已是最新」或验签失败提示不会说明该怎么办。这是唯一能触达他们的渠道
  // （他们收不到任何更新，也就看不到我们在新版里改好的错误文案）。
  "download.updateLegacyTitle": "如果你在用 v0.1.23 或更早的版本",
  "download.updateLegacyDesc":
    "这些版本的应用内更新已经失效：更新签名密钥更换过，旧版本内嵌的公钥无法验证新版本的签名，" +
    "所以它会一直提示校验失败或停在旧版本，重试多少次都一样。请在本页手动下载安装包，覆盖安装一次即可恢复正常更新。" +
    "配置、Key 和用量记录都存在系统的应用数据目录里，重装不会丢。",

  // ---------- 使用步骤 ----------
  "steps.title": "三步开始使用",
  "steps.subtitle": "不用读完整份文档也能跑起来。",

  "steps.s1.title": "下载并安装",
  "steps.s1.desc": "下载安装包，按向导完成安装。首次启动会自动创建本地配置目录。",
  "steps.s2.title": "添加厂商 Key",
  // 🔴 P1-1：原文「保存时会自动拉取该厂商的可用模型列表并做一次健康检查」——
  // 而源码里**保存时不探测**。`KeyEditor.tsx:423` 的 `handleSave` → `api.upsertKey` →
  // `lib.rs` 的 `upsert_key` → `store.rs:560` → **零探测**。探测点是
  // `health.rs::check_all_categories`（后台定时任务）+ 手动「测试查询」那个按钮
  // （`KeyEditor.tsx:406` 的 `handleTest`）。这是 P1-1 第二条「假承诺」
  // （第一条是「四步」里那个「你不会感知到切换」，已在 `benefits.failover.desc` 里修）。
  // 删掉那句；模型列表那半是对的（`discover_models_for` 在 insert 与 update 里都调了）。
  "steps.s2.desc": "Linux 用户先在「设置 → 安全」启用主口令。选择客户端分类，新增 Key 并填入厂商地址与密钥，保存时会拉取可用模型列表。",
  // 同时加上迁移路径（P1-1 第三条）：把 steps 尾段从「这就完成了」改成主动指路。
  "steps.afterStart": "照常使用就行",
  "steps.afterStartDesc":
    "回到 Claude Code 或 Codex 正常使用。请求经由本地代理转发，Key 出问题时自动接力到下一条，代理记账并提供排障响应头与日志。",
  // 🔴 P1-1 第三条：主动给出迁移路径（不然熟手看完没找到迁移入口
  // 会以为「不支持」）。口径：「**功能平级的开源替代**」，不贬不抬不拉踩。
  // 语气收在「照搬配置」上——那是唯一不再费力的路（3 分钟 vs 每个 Key 手填一遍），
  // 同级别工具的熟手会在意的是这个。
  "steps.s3.title": "点「启动」",
  "steps.s3.desc":
    "启动本地代理，SynaRoute 会自动把代理端点写入对应客户端的配置文件（写入前先备份原文件）。",
  // 🔴 P3-12：Claude Code CLI 有最低版本要求。起因是 gateway model discovery
  // 走 `anthropic.experimental.features.gateway.models`（需 JSON 形态的 models 响应，
  // 而老版本期望它是字符串数组 → 类型对不上报错），那个字段是 **2.1.245+** 才有的
  // （2.1.244 及更早是 `string[]`，有三条判据都压这个版本边界，不是瞎写的）。
  // 不闸的话 Claude Code 能选模型、点进去 404 或 401，而老用户不知道原因在版本。
  // 本段文案顺着「怎么更新」那条自然疑问给出答案。
  // ⚠️ 末句**不要写成「claude version」**：那个命令自己回显的叫法是 `claude --version`
  // 并且没有子命令（`claude version` 会报 unknown command）。
  "steps.cliMinVersion": "Claude Code CLI 最低版本要求",
  "steps.cliMinVersionDesc":
    "CLI 需要 2.1.245 或更新版本才能让代理接管模型发现。老版本仍能连上代理，但会在选模型时报错。更新 CLI 只需在任意目录跑 npx @anthropic-ai/claude@latest，它会自己覆盖掉旧版本；可以用 claude --version 查看当前版本。",

  // ---------- 安全与隐私 ----------
  "security.title": "数据与隐私",
  "security.subtitle": "以下都是软件的实际行为，可以对照源码核对。",

  "security.storage.title": "数据存在哪里",
  "security.storage.desc": "配置 config.json 与密钥库 secrets.enc 位于用户应用数据目录的 SynaRoute 文件夹：Windows 通常为 %APPDATA%\\SynaRoute，macOS 为 ~/Library/Application Support/SynaRoute，Linux 为 $XDG_DATA_HOME/SynaRoute（未设置时为 ~/.local/share/SynaRoute）。日志可能位于其他目录，请在设置中确认实际路径。",

  "security.encryption.title": "密钥如何保存",
  "security.encryption.desc": "Windows 默认使用 DPAPI，将密文绑定当前用户账户；macOS 使用系统钥匙串保管随机加密密钥。两者均可切换为主口令模式。Linux 必须先设置主口令，不提供固定密钥回退。主口令模式使用 Argon2id + AES-256-GCM，每次启动需解锁，忘记口令无法恢复密钥。",

  "security.network.title": "会往外发什么",
  "security.network.desc":
    "默认只有你自己配置的上游厂商请求、检查新版本时对 GitHub 发布页的请求，以及每天一次下载公开的模型价格文件（用于估算花费，不携带任何本机数据）。开启可选的「动态思考」后，问题文本会发给你选择的判断服务；选择已启用的 Auto 路由入口时，最新用户文本与规则说明可能发给指定判断模型并产生费用；确认一键部署 Laya 时会从官方源下载 Python 与依赖，并从 Hugging Face 下载模型（开启可选的镜像下载后改为第三方镜像 hf-mirror.com）。不收集使用数据，不做行为统计，没有账号体系，也不做配置同步。",

  "security.logs.title": "关于日志",
  "security.logs.desc": "默认日志仅记录元信息；开启「记录调用模型日志」后会包含对话正文与系统提示词，仅建议临时排障使用。Windows/Linux 优先写入可执行文件同级 logs，不可写时回退应用数据目录的 SynaRoute/logs；macOS 默认 ~/Library/Logs/SynaRoute。支持自定义日志目录，以设置页显示的路径为准。",

  "security.delete.title": "如何彻底删除数据",
  "security.delete.desc": "卸载前先停止代理并恢复客户端配置，在设置中记下应用数据目录与日志目录，然后退出应用。删除 SynaRoute 应用数据文件夹（含配置、密钥库及备份），另行删除实际日志目录及曾使用的自定义日志目录。自行导出的配置、诊断报告及客户端配置备份也需按保存位置单独清理；只删除应用数据目录并不保证清理完整。",

  "security.source.title": "源码",
  "security.source.desc":
    "源码公开在 GitHub，上述行为都可以自行核对。请注意本项目目前尚未附带开源许可证。",

  "security.risk.title": "需要你注意的风险",
  "security.risk.desc":
    "本地代理监听在回环地址上，同一台机器上的其他程序理论上可以访问该端点。请不要把代理端口暴露到公网。另外，DPAPI 加密防的是文件被复制走，不防已经登录了你账户的程序。",

  // ---------- FAQ ----------
  "faq.title": "常见问题",
  // 七个用 SectionTitle 的区块里，FAQ 原先是唯一没有引导句的 —— 标题下面
  // 空着 48px 直接接手风琴，与其余六块的节奏不一致。
  "faq.subtitle": "下面十条是最常被问到的。答案都对应软件的实际行为。",

  "faq.q1": "这个软件收费吗？",
  "faq.a1": "免费。不需要注册账号，没有付费功能，也没有使用次数限制。你只需要自备各厂商的 API Key。",

  "faq.q2": "支持哪些操作系统？",
  // ⚠️ 这条原先写「目前只有 Windows 版……macOS 正在开发中……暂无 Linux 计划」，
  // 而 v0.1.33 起三个平台同时出包（data/platforms.ts 三条全是 available），
  // 同一页的下载区就摆着三张可下载的卡 —— 自相矛盾。按实际发布物重写。
  "faq.a2":
    "Windows、macOS、Linux 都有。Windows 10 (1809) 及以上；macOS 11+，Apple 芯片与 Intel 各一个 dmg；Linux 提供 AppImage、deb、rpm 三种包，需要 glibc 2.31+。下载区会按你的系统高亮推荐的那一个，其它平台与架构始终并列可见。",

  "faq.q3": "我的数据和密钥存在哪里？",
  "faq.a3": "配置和加密密钥库保存在本机用户应用数据目录的 SynaRoute 文件夹，日志可位于其他目录。密钥不上传 SynaRoute 云端，但会用于向你配置的上游端点鉴权。清理时请同时检查设置中的日志路径。",

  "faq.q4": "需要登录账号吗？",
  "faq.a4": "不需要。软件没有账号体系，也不做多设备配置同步。",

  "faq.q5": "怎么升级到新版本？",
  "faq.a5":
    "软件内置更新检查，发现新版本会在界面上提示并可直接更新。你也可以随时从 GitHub 发布页手动下载新版安装包覆盖安装。",

  "faq.q6": "遇到问题怎么反馈？",
  "faq.a6":
    "在 GitHub 提交 Issue，或发邮件给作者。反馈时附上软件内「导出诊断报告」生成的文件会更容易定位问题——该报告不含密钥明文。",

  "faq.q7": "支持自动更新吗？",
  "faq.a7": "支持。软件会检查发布页上的新版本并提示更新，更新包带签名校验。",

  "faq.q8": "源码公开吗？",
  "faq.a8":
    "源码公开在 GitHub 上，可以自行查阅和构建。需要说明的是，项目目前还没有附带开源许可证，因此严格来说不属于「开源软件」。",

  "faq.q9": "它会不会拿到我的 API Key？",
  "faq.a9":
    "Key 由你自己填写、加密存放在你的电脑上，只在转发请求时用于向你配置的厂商地址发起调用。软件没有把密钥发往作者或任何第三方的代码路径，你可以在源码里核对这一点。",

  "faq.q10": "和直接改客户端配置文件比，有什么区别？",
  "faq.a10":
    "手动改配置一次只能指向一个厂商，出问题要人工发现并再改一次。SynaRoute 让请求先经过本地代理，由代理在多个 Key 之间自动接力，同时保留可视化管理、健康检查与运行日志。",

  // ---------- 底部 CTA ----------
  // 标题拆两段，理由同 hero.titleLead/Tail：中文没有词边界，390px 下整句会断成
  // 「让多／个模型一起想」这种半个词。两段各自套 whitespace-nowrap 即可。
  "cta.titleLead": "让多个 Key 互为备份，",
  "cta.titleTail": "让多个模型一起想",
  "cta.desc": "免费使用，全部本地运行，不需要注册账号。",

  // ---------- 页脚 ----------
  "footer.tagline": "面向 Claude CLI、Claude 桌面端与 Codex 桌面端的本地 API 路由代理：多 Key 互为备份，多模型协同作答。",
  "footer.product": "产品",
  "footer.resources": "资源",
  "footer.legal": "条款",
  "footer.contact": "联系",
  "footer.privacy": "隐私政策",
  "footer.terms": "用户协议",
  "footer.email": "邮箱",
  "footer.authorSite": "作者 @{name}",
  "footer.copyright": "© {year} SynaRoute. 保留所有权利。",
  "footer.sourceNote": "源码公开在 GitHub（尚未附带开源许可证）。",

  // ---------- 平台 ----------
  "platform.windows.name": "Windows",
  "platform.windows.format": "exe · NSIS 安装包",
  "platform.macos.name": "macOS",
  "platform.macos.format": "dmg",
  "platform.linux.name": "Linux",
  "platform.linux.format": "AppImage",

  // ---------- 文档 ----------
  "docs.title": "使用文档",
  "docs.subtitle": "从安装到接入的完整说明。",
  "docs.onThisPage": "本页目录",
  "docs.backToDocs": "返回文档索引",
  "docs.editOnGithub": "在 GitHub 上查看原文",
  "docs.notFound": "没有找到这篇文档。",

  "docs.cli.title": "Claude CLI 接入手册",
  "docs.cli.desc": "从安装到跑通的完整步骤，含配置写入说明、模型选择规则与常见问题。",
  "docs.brain.title": "大脑聚合使用说明",
  "docs.brain.desc": "配置多个模型并行解答、汇总与最终决策，含参数含义与排查思路。",
  "docs.mcp.title": "MCP 接入手册",
  "docs.mcp.desc": "把大脑聚合作为 MCP 工具接入 Codex CLI 与 Claude Code。",
  "docs.skills.title": "Skills 管理与 Claude 桌面端",
  "docs.skills.desc": "了解 CLI / Codex 的本地同步、软链接设置，以及桌面端导出 ZIP 后上传的流程。",

  // ---------- 更新日志 ----------
  "changelog.title": "更新日志",
  "changelog.subtitle": "版本记录来自 GitHub 发布页。",
  "changelog.loadFailed": "无法从 GitHub 加载更新日志。",
  "changelog.loadFailedHint": "可能是网络问题或接口调用频率限制，你可以直接前往发布页查看。",
  "changelog.empty": "暂无发布记录。",
  // 剥掉每个版本都重复的样板文字后确实没有正文的版本（只发了包、没写说明）。
  // 用一句话而不是一个「—」：破折号看起来像加载失败。
  "changelog.noNotes": "这个版本没有单独写发布说明。",
  "changelog.viewOnGithub": "在 GitHub 上查看这个版本",

  // ---------- 隐私政策 ----------
  "privacy.title": "隐私政策",
  "privacy.updated": "最后更新：{date}",

  // ---------- 用户协议 ----------
  "terms.title": "用户协议",
  "terms.updated": "最后更新：{date}",

  // ---------- 404 ----------
  "notFound.title": "页面不存在",
  "notFound.desc": "你访问的地址没有对应的页面，可能是链接过期或输入有误。",
};
