import type { Dict } from "./index";

/**
 * English copy.
 *
 * Mirrors every key in `zh.ts`. Same content rules apply: only claims that can be
 * verified against the source, no "100% secure", no invented audits, no fabricated
 * user counts. The repository is public but ships **no license file**, so the wording
 * is consistently "source available", never "open source".
 */
export const en: Dict = {
  "routingSite.title": "See the route. Choose how it behaves.",
  "routingSite.intro": "Five released capabilities bring inspection, scene switching, affinity, model selection and sensitive-content checks into one local workflow.",
  "routingSite.overview": "Routing overview",
  "routingSite.overviewBody": "Compare configuration and recent route attempts across three client categories without confusing settings with actual outcomes.",
  "routingSite.scenes": "Scenes",
  "routingSite.scenesBody": "Save primary keys, models and effort fallbacks. Preview before applying, without changing login state or starting proxies.",
  "routingSite.affinity": "Session affinity",
  "routingSite.affinityBody": "Prefer successful routes within a turn or session while respecting circuit breakers, quotas, balance and budgets.",
  "routingSite.intent": "Intent routing",
  "routingSite.intentBody": "Explicitly select an Auto entry to match tasks to models, with a default fallback. Judge calls may incur charges.",
  "routingSite.privacy": "Sensitive content checks",
  "routingSite.privacyBody": "Detect, warn or block locally with encrypted custom terms. Warnings still send original text; detection is not a complete safety guarantee.",
  "routingSite.showExample": "View interface example (click image to enlarge)",
  "routingSite.exampleNote": "Browser preview with Chinese UI and sample data. Unsaved drafts illustrate setup controls, not enabled policies.",
  "routingSite.guide": "Read the setup and usage guide",

  // ---------- Common ----------
  "common.download": "Download",
  "common.viewGithub": "View on GitHub",
  "common.docs": "Docs",
  "common.comingSoon": "Coming soon",
  "common.copy": "Copy",
  "common.copied": "Copied",
  "common.close": "Close",
  "common.backHome": "Back to home",
  "common.loading": "Loading…",
  "common.retry": "Retry",
  "common.openInGithub": "View on GitHub",
  "common.skipToContent": "Skip to main content",
  "common.backToTop": "Back to top",
  "common.toggleTheme": "Toggle dark/light mode",
  "common.toggleLang": "Switch language",
  "common.openMenu": "Open menu",
  "common.closeMenu": "Close menu",

  // ---------- Nav ----------
  "nav.home": "Home",
  "nav.brain": "Brain",
  "nav.features": "Features",
  "nav.apps": "Apps",
  "nav.screenshots": "Screenshots",
  "nav.download": "Download",
  "nav.docs": "Docs",
  "nav.changelog": "Changelog",
  "nav.github": "GitHub",

  // ---------- Hero ----------
  // ⚠️ Was "Windows desktop app · …" while macOS and Linux have shipped since
  // v0.1.33 (all three entries in data/platforms.ts are `available`, and the
  // download section on the same page shows three downloadable cards).
  // The platform list belongs to PlatformBadges right below; this badge only
  // claims the three things we can point at in code.
  "hero.badge": "Desktop app · Runs entirely on your machine · No account",
  "hero.pageTitle": "SynaRoute — A local routing workspace for AI tools",
  "hero.titleLead": "Your AI routes.",
  "hero.titleTail": "All in one place.",
  "hero.desc":
    "A local API routing proxy that manages keys and models from multiple vendors for Claude CLI, the Claude desktop app and the Codex desktop app.",
  "hero.descSecond":
    "When a key fails, the next one takes over inside the same request. Keep client profiles, model mappings and route health in one place.",
  "hero.ctaPrimary": "Download for Windows",
  "hero.ctaFor": "Download for {platform}",
  "hero.ctaWindows": "Download for Windows",
  "hero.ctaOtherPlatforms": "Other platforms & architectures",
  "hero.ctaPickPlatform": "Not your system? Pick a platform",
  "hero.ctaPrimaryMacHint": "No macOS installer is available for this release",
  "hero.ctaSecondary": "View on GitHub",
  "hero.versionPrefix": "Current version",
  "hero.previewStatus": "Sample data",
  "hero.previewLabel": "Routing workspace",
  "hero.previewDetail": "Keys, models and route health",
  "hero.signalFailover": "Failover inside the same request",
  "hero.signalProfiles": "Separate client profiles",
  "hero.signalAffinity": "Session-aware routing",
  "hero.screenshotAlt":
    "SynaRoute main window: the Claude CLI category listing several vendor keys with priority order, health status and the local proxy endpoint",

  // ---------- Benefits ----------
  "benefits.title": "Why you'd want it",
  "benefits.subtitle": "The things multi-key users do by hand every day, handed off to a resident app.",

  "benefits.failover.name": "Automatic failover",
  "benefits.failover.desc": "When a key is exhausted or blocked, the next one takes over within the same request.",
  // 原先这句写「you don't feel the switch」——而你**会**感知到：429 响应头透传、
  // 日志记录主/备 Key 与重试次数、诊断响应头带 `attempts=N`。源码就是这么做的，
  // 而这句话是错的。「你不会感知」指的是**无需手动介入**（自动的），
  // 而不是字面的「不知道发生了切换」。已改成精确的描述。
  // 下半段是原 `features.failover.desc` 并进来的（那张 half 大卡已删，
  // 理由见 `data/features.ts` 顶部）。
  //
  // 🔴 与 `zh.ts` 同一条纪律（那边有完整取证）：**不许把两层弹性混成一层**。
  //   Key 级熔断 = 常量 3 次 / 固定 60s（`BREAKER_THRESHOLD` / `BREAKER_COOLDOWN_MS`）；
  //   指数退避**只属**模型锁那层（120s × 2^n，夹 30min）。
  //   ❌ 不许写 "after configured attempts"（没有那个设置项）、
  //   ❌ 不许写 "provider-aware retry budgets"（全仓零匹配：预算是全局单值，超时按 Key）。
  "benefits.failover.more":
    "Two layers. A key that fails three times in a row is parked for 60 seconds and skipped, rejoining automatically when the window expires. Separately, when one model is unavailable on one key, only that model is parked — keyed on the real upstream model name, so an alias can't slip past it — starting at two minutes and doubling up to thirty. Upstream's own trouble (rate limits, 5xx) is not charged against the key, and rate-limit retry hints are passed through to the client rather than swallowed.",

  "benefits.threeClients.name": "Three clients, kept separate",
  "benefits.threeClients.desc":
    "Claude CLI, the Claude desktop app and the Codex desktop app each get their own category, and their configs never bleed into each other.",
  "benefits.threeClients.more":
    "Every category has its own key list, primary key, proxy port and model mappings. Swapping a key for the CLI leaves the desktop app untouched.",

  "benefits.local.name": "Keys stored locally",
  "benefits.local.desc": "Config and keys are stored locally, not uploaded to a SynaRoute cloud. Keys authenticate requests to the upstream endpoints you configure.",
  "benefits.local.more": "Windows defaults to account-bound DPAPI; macOS keeps a random encryption key in Keychain. Both can switch to master-password mode. Linux requires a master password and has no fixed-key fallback. Master-password mode uses Argon2id + AES-256-GCM and requires unlocking each launch; forgotten passwords cannot recover keys.",

  "benefits.protocol.name": "Protocol conversion",
  "benefits.protocol.desc": "When the client speaks one protocol and the vendor hears another, the proxy translates.",
  // 这一段并进了原 `features.protocol.desc` 的内容（那张 half 大卡已删，理由见
  // `data/features.ts` 顶部）。末句「not necessarily the same provider」是这条能力
  // 真正值钱的地方 —— 它让故障转移可以跨厂商，而不只是同厂商多 Key。
  "benefits.protocol.more":
    "Anthropic Messages, OpenAI Chat Completions, and OpenAI Responses convert bidirectionally, covering streaming and non-streaming, tool use, and multi-turn history. This also means failover can cross protocols — the primary and backup keys are not necessarily the same provider.",

  // ---------- Features ----------
  "features.title": "The full toolset",
  "features.subtitle": "From keys, clients and protocols to route inspection, policy control and session history.",

  // `features.failover.*` and `features.protocol.*` removed — they were the same things
  // told twice, with identical id to the two in `benefits`. The mechanism explanations
  // have been merged into `benefits.failover.more` and `benefits.protocol.more`.
  // See the rationale at the top of `data/features.ts`.
  // 🔴 Do NOT add them back here: `check-forbidden`'s dead-key rule will report them
  // as unused, and the real cost is the homepage's prime real estate getting occupied
  // by the same thing twice, taking up ~600px.

  "features.mapping.name": "Model mapping",
  "features.mapping.short": "Map a vendor's real model names onto the names your client expects.",
  "features.mapping.desc":
    "Third-party vendors rarely use the model names your client asks for. Add a mapping and the client keeps calling the name it knows while the proxy translates it to the vendor's real one. You can also set a fallback model for when a candidate key doesn't offer the requested one at all.",

  "features.brain.name": "Brain aggregation",
  "features.brain.short": "Several models answer the same question in parallel; a decider writes the final answer.",
  "features.brain.desc":
    "Configure a set of members (a key plus a model) that answer in parallel, then hand their results to a chosen decider model. Summarisation can be compressed or full-context. Members can optionally read files from the working directory for reference, and images can be passed in as input.",

  "features.secret.name": "Encrypted key storage",
  "features.secret.short": "Encrypted local storage; master password required on Linux, optional on Windows and macOS.",
  "features.secret.desc": "Windows defaults to account-bound DPAPI; macOS keeps a random encryption key in Keychain. Both can switch to master-password mode. Linux requires a master password and has no fixed-key fallback. Master-password mode uses Argon2id + AES-256-GCM and requires unlocking each launch; forgotten passwords cannot recover keys.",

  "features.apply.name": "One-click client setup",
  "features.apply.short": "Hit Start and the proxy endpoint is written into your client's config.",
  "features.apply.desc":
    "Starting the proxy writes the endpoint into the matching client's config file and stopping it restores the original — with a backup taken before any write. Each of the three clients gets its own fields, so they never overwrite one another. You can preview exactly what will be written before committing.",

  "features.logs.name": "Request logs",
  "features.logs.short": "Every forward is inspectable after the fact.",
  "features.logs.desc":
    "Records when a request was forwarded, which key served it, what the requested model resolved to, what status upstream returned and whether a failover happened. Searchable, with a diagnostic report you can export. Logging full conversation bodies is a separate switch that's off by default.",

  "features.portable.name": "Config import & export",
  "features.portable.short": "Take your whole setup with you; import by merging or replacing.",
  "features.portable.desc":
    "Exports carry a checksum. Because key ciphertext is bound to the local Windows account and won't decrypt elsewhere, exports that include keys are re-encrypted with a passphrase you choose. Machine-local runtime state such as ports and log paths is deliberately left out.",

  "features.tray.name": "Tray & autostart",
  "features.tray.short": "Lives in the tray; start/stop proxies and switch primary keys from there.",
  "features.tray.desc":
    "The tray icon reflects whether proxies are running. Its menu starts and stops each category's proxy and switches the primary key. Optional autostart launches the app minimised to the tray with Windows.",

  // ---------- Four capabilities added in 0.1.30~0.1.33 ----------

  "features.diag.name": "Diagnostic headers",
  "features.diag.short": "Every response carries one pasteable line: which key served it, how many retries.",
  "features.diag.desc":
    "Responses include X-SynaRoute-Decision (key / model / attempts / latency on one line) plus request id, upstream status and version. No more guessing which key served a given request — just paste the line. Base URLs and keys are deliberately never included: some relays put the token in the URL path, so echoing the URL would echo the credential.",

  "features.resilience.name": "Per-model lockout",
  "features.resilience.short": "One unavailable model no longer takes the whole key down with it.",
  "features.resilience.desc":
    "The most common relay failure is «this key does not have that one model enabled», while every other model on it works fine. That used to trip the whole key for a minute. Now backoff is per model, keyed on the upstream real model name (keying the public alias would be bypassed by simply using another alias). Three simultaneously locked models on one key escalate to a full breaker — otherwise a key that serves nothing would sit at the front of the pool forever.",

  "features.usage.name": "Usage & cost",
  "features.usage.short": "Tokens by category and key, with spend estimated from a built-in price table.",
  "features.usage.desc":
    "A built-in price table for current models across vendors (including the cache-hit rates, which differ per vendor). Spend is estimated per key; if your relay gives a discount, one cost multiplier calibrates it. When an amount cannot be computed the panel says why instead of showing 0 — and it shows the date the price table was last verified so you can judge how much to trust the estimate.",

  "features.balance.name": "Balance lookup",
  "features.balance.short": "See how much credit is left on a relay, right on the key card.",
  "features.balance.desc":
    "Recognised sites work with zero configuration (endpoint matched by domain; for NewAPI-style sites the internal quota-unit ratio is read live). Unrecognised sites are probed against a few common endpoints and the one that answers is remembered. If nothing answers it says so plainly rather than passing off a quota ceiling as a balance — that would be a wrong number you would believe.",

  // ---------- Two more, covering 0.1.41~0.1.42 ----------
  // Adding them also satisfies a layout constraint: `third` must be a multiple of 6
  // (both the 2-column sm grid and the 3-column lg grid have to come out even).
  // With 10 entries the desktop grid left one orphan card. See data/features.ts.
  "features.lan.name": "LAN sharing",
  "features.lan.short": "Optionally let other devices on your network use this machine's proxy — with a token.",
  "features.lan.desc":
    "By default it listens on loopback only. Turn LAN sharing on and other devices on the same network can connect, but anything that is not this machine has to present an access token. The token is shown, copied and regenerated from the settings page; logs and diagnostic reports keep only its first 8 characters, so a log you paste somewhere cannot give your credit away. The listener binds IPv4 and IPv6 together, so you don't get «some machines connect, some don't».",

  "features.codexModels.name": "Codex model picker",
  "features.codexModels.short": "Puts non-GPT models into Codex's own model menu.",
  "features.codexModels.desc":
    "Connecting Codex also writes a model catalog for it to read, so the models you configured — including non-GPT names like Claude or GLM — show up in its model menu, with reasoning-effort levels attached. Those levels are derived from the upstream protocol: vendors that only have a thinking on/off switch deliberately get none, because changing the level in Codex would do nothing for them. Changing the model list needs Codex restarted once.",

  // ---------- Routing and session capabilities added after v0.1.94 ----------
  "features.overview.name": "Routing overview",
  "features.overview.short": "Compare all three clients with their latest observed route attempts.",
  "features.overview.desc":
    "Keep configured routes, the key and model that actually served them, current status and streaming activity in one view. Configuration stays separate from observed outcomes, so troubleshooting does not depend on guesswork.",

  "features.policies.name": "Routing policies",
  "features.policies.short": "Save scenes, keep sessions on a route, select models by intent and check sensitive text.",
  "features.policies.desc":
    "Preview scene changes before applying them. Session affinity still respects circuit breakers, quotas, balance and budgets. Intent routing falls back to the default model when judging fails. Sensitive-content checks can warn or block before forwarding, with custom terms encrypted locally.",

  "features.sessions.name": "Codex session management",
  "features.sessions.short": "Browse, sync, archive and export local Codex conversation history.",
  "features.sessions.desc":
    "Find history by project or time, inspect the provider and model recorded for each conversation, and spot sessions whose configuration has changed. Export Markdown, archive in bulk or delete with a recoverable backup made first.",

  "features.activeRequests.name": "Live request control",
  "features.activeRequests.short": "See requests in flight and stop one when you need to.",
  "features.activeRequests.desc":
    "Requests expose routing, queued, waiting, receiving and stopping phases together with the actual model, key and retry details. Stopping follows the proxy chain to cancel the upstream request, so a stuck stream can finish cleanly.",

  "features.traffic.name": "Live route activity",
  "features.traffic.short": "Watch the routing overview change as requests pass through the proxy.",
  "features.traffic.desc":
    "Active requests update their state and progress, then leave an inspectable latest attempt when a stream ends. The route view puts configured choices and observed request results on the same timeline.",

  "features.reliability.name": "Reliability overview",
  "features.reliability.short": "See circuit breakers, rate limits, balance, budgets and concurrency in one place.",
  "features.reliability.desc":
    "Lay out the current effect of all five resilience layers for each key, including skipped keys, locked models and recovery conditions. That gives failures the context a single response cannot show.",

  // ---------- Brain aggregation spotlight ----------
  // Only claims the app actually delivers. The "decider is required" and "tools are off
  // by default and cost more" notes are deliberate: state the cost up front.
  "brain.badge": "Signature capability",
  "brain.title": "Let several models think it through, then have one decide",
  "brain.subtitle":
    "The same question goes to multiple models in parallel, then a decider model you pick synthesises the final answer. Useful for code review, design work and hard debugging — tasks where a single model tends to miss angles.",

  "brain.flow.members": "Members answer in parallel",
  "brain.flow.membersHint": "2–4 key + model pairs, running at once",
  "brain.flow.merge": "Merge",
  "brain.flow.mergeHint": "Condense to save quota, or pass everything through",
  "brain.flow.decider": "Decider concludes",
  "brain.flow.deciderHint": "Required — pick your strongest model",

  "brain.cap.strategy.title": "Two merge strategies",
  "brain.cap.strategy.desc":
    "Condensed merge has a summariser trim each answer first, which saves quota when you have several members. Full context hands the decider every answer verbatim, which keeps the most information. Concurrency cap and per-member timeout are both adjustable.",
  "brain.cap.retrieval.title": "Reads your code on demand",
  "brain.cap.retrieval.desc":
    "You can enable a set of read-only tools so members decide for themselves which files to read, what to search for and which symbols to look up. The tools never write files or run commands, and stay inside the working directory. Off by default — every round resends the full history, so it costs noticeably more quota.",
  "brain.cap.images.title": "Accepts images",
  "brain.cap.images.desc":
    "Error screenshots and design mockups work as input: up to 4 images, 5MB each. If any image fails validation the whole call errors out and tells you why — it never silently drops one and hands you an answer that didn't actually look at it.",
  "brain.cap.mcp.title": "Also works as an MCP tool",
  "brain.cap.mcp.desc":
    "Turn on the MCP server and Codex CLI or Claude Code can call it directly. That channel only returns suggestions and never touches your files — your client still makes every edit.",

  "brain.ctaDocs": "Read the guide",
  "brain.ctaMcp": "Use it via MCP",
  "brain.screenshotAlt":
    "Brain aggregation settings: member list, final decider, merge strategy, concurrency and timeout",

  // ---------- App management spotlight ----------
  "apps.badge": "App management",
  "apps.title": "Your AI apps, managed in the same place",
  "apps.subtitle":
    "See installation status, version and path for 19 common clients, with install methods and official icons aligned with CC Switch. Multiple copies, window commands, updates and uninstalls all live on one page.",
  "apps.cap.catalog.title": "One app catalogue",
  "apps.cap.catalog.desc":
    "See installation status, version and path for 19 common clients, grouped into installed and not installed; icons and install methods align with CC Switch.",
  "apps.cap.install.title": "Install commands, ready to use",
  "apps.cap.install.desc":
    "The install dialog lists available npm, pnpm, bun, Yarn, WinGet, Homebrew and other channels with the exact command — copy it or run it from the app.",
  "apps.cap.multi.title": "Switch between installations",
  "apps.cap.multi.desc":
    "Pick a copy when a client is installed in several places. Opening a window, checking updates, upgrading and uninstalling all act on that path; a stale copy prompts a rescan.",
  "apps.cap.window.title": "Window commands",
  "apps.cap.window.desc":
    "Generate a window command for the selected copy, whether CLI or desktop app. The dialog supports copying, direct launch, loading and error states.",
  "apps.cap.updates.title": "Updates, upgrades and uninstall",
  "apps.cap.updates.desc":
    "Check each app for available updates and upgrade in bulk without one failure blocking the rest. Upgrades and uninstalls verify path and install ownership, with copyable commands as the fallback.",
  "apps.cta": "Download SynaRoute",
  "apps.screenshotAlt":
    "App management view: installed and not-installed apps, with two Kimi Code installations and a copy selector",
  "apps.screenshotNote": "Browser preview screenshot with sample data.",

  // ---------- Screenshots ----------
  "screenshots.title": "A look at the app",
  "screenshots.subtitle":
    "Captured from the app's browser preview mode; all data shown is sample data. Click to enlarge.",
  "screenshots.enlarge": "Click to enlarge",
  "screenshots.placeholder": "Screenshot placeholder (image not available yet)",
  "screenshots.prev": "Previous",
  "screenshots.next": "Next",

  "screenshots.category.title": "Key management",
  "screenshots.category.desc":
    "A card list where you reorder priority, toggle keys on and off, and see health results and the proxy endpoint.",
  "screenshots.brain.title": "Brain aggregation",
  "screenshots.brain.desc": "Configure the members that answer in parallel, the decider model and how results are merged.",
  "screenshots.logs.title": "Request logs",
  "screenshots.logs.desc":
    "Which key served each forward, what the model resolved to and what upstream returned — searchable and expandable.",
  "screenshots.settings.title": "Settings",
  "screenshots.settings.desc":
    "Theme, language, ports, logging and security switches — each one spelling out what it costs to turn on.",
  "screenshots.vendors.title": "Vendor management",
  "screenshots.vendors.desc": "Keep the base URLs and protocol types you use often, ready to pick when adding a key.",

  "screenshots.overview.title": "Routing overview",
  "screenshots.overview.desc": "Compare the three clients, their latest route attempts and live request activity.",
  "screenshots.policies.title": "Routing policies",
  "screenshots.policies.desc": "Manage scenes, session affinity, intent routing and sensitive-content checks, with a preview before applying.",
  "screenshots.sessions.title": "Codex session management",
  "screenshots.sessions.desc": "Search local conversation history, inspect providers and models, then archive, delete or export Markdown.",
  "screenshots.apps.title": "App management",
  "screenshots.apps.desc": "See local app status, versions and install paths, and switch copies when a client is installed more than once.",

  // ---------- Download ----------
  "download.title": "Download",
  "download.subtitle": "Free to use. No account required.",
  "download.pageTitle": "Download SynaRoute",
  "download.version": "Version",
  "download.minOS": "Requires",
  "download.format": "Package",
  "download.size": "Size",
  "download.button": "Download",
  "download.buttonComingSoon": "Coming soon",
  "download.recommended": "Recommended for you",
  "download.macNote": "No macOS installer is available for this release. Check the release page for the latest status.",
  "download.linuxNote": "No Linux installer is available for this release. Check the release page for the latest status.",
  "download.otherBuilds": "Other builds:",
  "download.fallbackNote":
    "Couldn't fetch the latest release from GitHub, so the known version is shown below. You can also go straight to the releases page.",
  "download.allReleases": "See all releases",
  "download.verifyTitle": "About the install warning",
  "download.verifyDesc":
    "The installer isn't code-signed yet, so Windows SmartScreen may warn about an unknown publisher. If that concerns you, check the file size against the GitHub release page before installing.",
  "download.verifyMacTitle": "First launch on macOS",
  "download.verifyMacDesc":
    "The macOS app isn't signed with an Apple Developer ID certificate or notarized yet, so the first launch may be blocked with an unidentified-developer or “damaged” warning. Drag SynaRoute.app into Applications, then open Terminal and run the command below to remove this app's quarantine flag. Open SynaRoute again afterward:",
  "download.verifyMacHint":
    "Enter your Mac login password and press Return; no characters appear while you type. If you installed the app elsewhere, replace the path with its actual location.",
  "download.updateTitle": "About updates",
  "download.updateDesc":
    "The app checks for updates itself and prompts you in-app, so you don't need to come back here to download new versions.",
  // The line above is **false** for anyone still on v0.1.23 or earlier — their in-app updater
  // is permanently broken, and the app's own "up to date" / signature-error message doesn't say
  // what to do. This page is the only channel that reaches them (they receive no updates, so they
  // never see the improved error copy we ship in newer builds).
  "download.updateLegacyTitle": "If you are on v0.1.23 or earlier",
  "download.updateLegacyDesc":
    "In-app updates no longer work on those versions: the update signing key was rotated, and the public key " +
    "baked into older builds cannot verify newer signatures — so it will keep reporting a verification failure " +
    "or stay on the old version no matter how many times you retry. Download the installer from this page and " +
    "install over your existing copy once; updates will work normally afterwards. Your settings, keys and usage " +
    "history live in the system application-data directory and are not affected by reinstalling.",

  // ---------- Steps ----------
  "steps.title": "Three steps to get going",
  "steps.subtitle": "You don't have to read the whole manual first.",

  "steps.s1.title": "Download and install",
  "steps.s1.desc": "Grab the installer and run through it. The local config folder is created on first launch.",
  "steps.s2.title": "Add a vendor key",
  // 🔴 P1-1：原文「Saving … runs one health check」——而源码里**保存时不探测**。
  // `KeyEditor.tsx:423` 的 `handleSave` → `api.upsertKey` → `lib.rs::upsert_key`
  // → `store.rs:560` → **零探测**。探测点是 `health.rs::check_all_categories`
  // （后台定时任务）+ 手动「测试查询」按钮。已删掉那半；模型列表那半是对的。
  // 这条与 `zh.ts` 的同名键是**同一句话的两份副本**，改一份必须改另一份。
  "steps.s2.desc": "On Linux, first enable a master password in Settings → Security. Choose a client category, add a key and enter the vendor endpoint and secret. Saving fetches the available models.",
  // 🔴 原 `steps.s4.*` 改名为 `steps.afterStart*`（组件已改用新键，`zh.ts` 已跟上，
  // 而这边漏了 → **英文页会露中文**，官网 `i18n-zh-en-parity` 那道门就是为此而设）。
  //
  // 🔴 顺带修掉这条里那句 "without you noticing" —— 它与
  // `benefits.failover.desc` 上方注释里已经判定为假的**是同一句话**：你**会**感知到
  // （429 响应头透传、日志记主/备 Key 与重试次数、诊断响应头带 `attempts=N`）。
  // 那次只改了 `benefits` 那一处，这份副本留了下来 —— 正是本仓
  // 「修完一处分叉要顺着引用链把副本都改掉」那条纪律说的失效形态。
  "steps.afterStart": "Use your tools as usual",
  "steps.afterStartDesc":
    "Go back to Claude Code or Codex and work normally. Requests route through the local proxy; when a key breaks the next one picks up within the same request, and the proxy keeps the accounting plus diagnostic response headers and logs for when you need them.",
  // 🔴 P1-1 第三条：主动给出迁移路径（不然熟手看完没找到迁移入口
  // 会以为「不支持」）。口径：「**功能平级的开源替代**」，不贬不抬不拉踩。
  "steps.s3.title": "Hit Start",
  "steps.s3.desc":
    "Starting the local proxy writes its endpoint into the matching client's config file, after backing up the original.",
  // 🔴 P3-12：Claude Code CLI 有最低版本要求。gateway model discovery 走
  // `anthropic.experimental.features.gateway.models`，该字段 **2.1.245+** 才是 JSON
  // 形态（2.1.244 及更早是 `string[]` → 类型对不上报错）。不闸的话老用户能选模型、
  // 点进去报错，而不知道原因在版本。
  // ⚠️ 末句**不要写成 `claude version`**：那个命令自己回显的叫法是 `claude --version`，
  // 且没有该子命令（`claude version` 会报 unknown command）。
  "steps.cliMinVersion": "Claude Code CLI minimum version",
  "steps.cliMinVersionDesc":
    "The CLI needs 2.1.245 or newer for the proxy to take over model discovery. Older versions still connect, but error out when you pick a model. To update, run npx @anthropic-ai/claude@latest from any directory — it overwrites the old version itself. Check what you have with claude --version.",

  // ---------- Security ----------
  "security.title": "Data & privacy",
  "security.subtitle": "All of this describes what the app actually does; you can check it against the source.",

  "security.storage.title": "Where data lives",
  "security.storage.desc": "Config (config.json) and keys (secrets.enc) live in the user data directory: usually %APPDATA%\\SynaRoute on Windows, ~/Library/Application Support/SynaRoute on macOS, and $XDG_DATA_HOME/SynaRoute (or ~/.local/share/SynaRoute) on Linux. Logs may be elsewhere; check the actual path in Settings.",

  "security.encryption.title": "How keys are stored",
  "security.encryption.desc": "Windows defaults to account-bound DPAPI; macOS keeps a random encryption key in Keychain. Both can switch to master-password mode. Linux requires a master password and has no fixed-key fallback. Master-password mode uses Argon2id + AES-256-GCM and requires unlocking each launch; forgotten passwords cannot recover keys.",

  "security.network.title": "What goes out over the network",
  "security.network.desc":
    "By default, only the upstream vendor requests you configured, a check against the GitHub releases page when looking for updates, and a daily download of a public model price file (used to estimate costs; it carries no local data). With the optional dynamic reasoning on, task text goes to the decision service you chose; selecting an enabled Auto routing entry may send the latest user text and rule descriptions to the chosen judge model and incur charges; confirming one-click Laya setup downloads Python and dependencies from their official sources and the model from Hugging Face (or, with the optional mirror on, from the third-party mirror hf-mirror.com). No usage data, no analytics, no accounts, no config sync.",

  "security.logs.title": "About logging",
  "security.logs.desc": "Logs contain metadata by default; enabling conversation logging includes message bodies and system prompts, so use it only temporarily for troubleshooting. Windows/Linux prefer logs beside the executable, falling back to SynaRoute/logs in the user data directory if unwritable. macOS defaults to ~/Library/Logs/SynaRoute. Custom log directories are supported; check Settings for the active path.",

  "security.delete.title": "Removing your data",
  "security.delete.desc": "Before uninstalling, stop the proxy and restore client configuration. Note the data and log directories in Settings, then quit. Remove the SynaRoute data folder (including config, vault and backups), the active log directory, and any previously used custom log directories. Separately remove exported configs, diagnostic reports and client config backups from their saved locations. Deleting only the data directory is not a complete cleanup.",

  "security.source.title": "Source code",
  "security.source.desc":
    "The source is public on GitHub, so everything above is verifiable. Note that the project does not currently ship an open-source license.",

  "security.risk.title": "Risks worth knowing",
  "security.risk.desc":
    "The local proxy listens on a loopback address, so other programs on the same machine can in principle reach that endpoint. Don't expose the proxy port to the internet. Also note that DPAPI protects against the file being copied away — it does not protect against software already running under your account.",

  // ---------- FAQ ----------
  "faq.title": "Frequently asked questions",
  // FAQ was the only one of the seven SectionTitle blocks without a lead line,
  // leaving 48px of empty space between the heading and the accordion.
  "faq.subtitle": "The ten questions people actually ask. Every answer describes what the app really does.",

  "faq.q1": "Does it cost anything?",
  "faq.a1":
    "No. There's no account to create, no paid tier and no usage cap. You bring your own API keys from whichever vendors you use.",

  "faq.q2": "Which operating systems are supported?",
  // ⚠️ This used to say "Windows only … a macOS build is in development … no Linux
  // build planned", while all three platforms have shipped since v0.1.33 and the
  // download section on the same page offers all three. Rewritten to match reality.
  "faq.a2":
    "Windows, macOS and Linux. Windows 10 (1809) and later; macOS 11+ with separate dmg builds for Apple silicon and Intel; Linux ships as AppImage, deb and rpm and needs glibc 2.31+. The download section highlights the build for your system, and every other platform and architecture stays visible next to it.",

  "faq.q3": "Where are my data and keys stored?",
  "faq.a3": "Config and the encrypted vault live in the local SynaRoute user data folder; logs may be elsewhere. Keys are not uploaded to a SynaRoute cloud, but authenticate requests to your configured upstream endpoints. Check the log path in Settings when cleaning up.",

  "faq.q4": "Do I need to sign in?",
  "faq.a4": "No. There's no account system and no multi-device config sync.",

  "faq.q5": "How do I update?",
  "faq.a5":
    "The app checks for new versions and prompts you in-app, where you can update directly. You can also download a newer installer from the GitHub releases page at any time and install over the top.",

  "faq.q6": "How do I report a problem?",
  "faq.a6":
    "Open an issue on GitHub or email the author. Attaching the file produced by the app's \"export diagnostic report\" makes problems much easier to pin down — that report doesn't contain plaintext keys.",

  "faq.q7": "Is there auto-update?",
  "faq.a7":
    "Yes. The app checks the releases page for newer versions and prompts you; update packages are signature-checked.",

  "faq.q8": "Is it open source?",
  "faq.a8":
    "The source is public on GitHub and you're free to read it and build it yourself. To be precise, though: the project doesn't ship an open-source license yet, so strictly speaking it isn't open-source software.",

  "faq.q9": "Could it get hold of my API keys?",
  "faq.a9":
    "You enter your keys yourself; they're encrypted and stored on your machine and only used to call the vendor endpoints you configured. There's no code path that sends keys to the author or any third party, and you can verify that in the source.",

  "faq.q10": "How is this different from just editing the client config myself?",
  "faq.a10":
    "Editing config by hand points you at one vendor at a time, and when it breaks you have to notice and edit again. SynaRoute puts a local proxy in front so requests hand off between keys automatically, while giving you visual management, health checks and request logs.",

  // ---------- Final CTA ----------
  // Split in two, same reason as hero.titleLead/Tail. English does NOT get
  // whitespace-nowrap (see Hero.tsx) — the split only exists so the Chinese
  // half can be locked; English still wraps naturally with text-balance.
  "cta.titleLead": "Let your keys cover for each other, ",
  "cta.titleTail": "and your models think together",
  "cta.desc": "Free, entirely local, no account needed.",

  // ---------- Footer ----------
  "footer.tagline":
    "A local API routing proxy for Claude CLI, the Claude desktop app and the Codex desktop app: many keys backing each other up, many models answering together.",
  "footer.product": "Product",
  "footer.resources": "Resources",
  "footer.legal": "Legal",
  "footer.contact": "Contact",
  "footer.privacy": "Privacy policy",
  "footer.terms": "Terms of use",
  "footer.email": "Email",
  "footer.authorSite": "Author @{name}",
  "footer.copyright": "© {year} SynaRoute. All rights reserved.",
  "footer.sourceNote": "Source available on GitHub (no open-source license attached yet).",

  // ---------- Platforms ----------
  "platform.windows.name": "Windows",
  "platform.windows.format": "exe · NSIS installer",
  "platform.macos.name": "macOS",
  "platform.macos.format": "dmg",
  "platform.linux.name": "Linux",
  "platform.linux.format": "AppImage",

  // ---------- Docs ----------
  "docs.title": "Documentation",
  "docs.subtitle": "Everything from installing to wiring up your clients.",
  "docs.onThisPage": "On this page",
  "docs.backToDocs": "Back to docs",
  "docs.editOnGithub": "View the source document on GitHub",
  "docs.notFound": "That document doesn't exist.",

  "docs.cli.title": "Claude CLI setup guide",
  "docs.cli.desc":
    "Install to working, end to end — what gets written to your config, how models are picked, and common problems.",
  "docs.brain.title": "Brain aggregation guide",
  "docs.brain.desc":
    "Set up several models answering in parallel, summarisation and the final decider, with what each setting means.",
  "docs.mcp.title": "MCP setup guide",
  "docs.mcp.desc": "Expose brain aggregation as an MCP tool for Codex CLI and Claude Code.",
  "docs.skills.title": "Skills management and Claude Desktop",
  "docs.skills.desc": "Learn local CLI / Codex sync, symlink settings, and the Desktop ZIP upload workflow.",

  // ---------- Changelog ----------
  "changelog.title": "Changelog",
  "changelog.subtitle": "Release notes pulled from the GitHub releases page.",
  "changelog.loadFailed": "Couldn't load the changelog from GitHub.",
  "changelog.loadFailedHint":
    "This is usually a network issue or API rate limiting. You can read the releases page directly instead.",
  "changelog.empty": "No releases yet.",
  // For releases that have nothing left once the per-release boilerplate is
  // stripped. A sentence rather than an em dash — a dash reads like a load failure.
  "changelog.noNotes": "No separate release notes were written for this version.",
  "changelog.viewOnGithub": "View this release on GitHub",

  // ---------- Privacy ----------
  "privacy.title": "Privacy policy",
  "privacy.updated": "Last updated: {date}",

  // ---------- Terms ----------
  "terms.title": "Terms of use",
  "terms.updated": "Last updated: {date}",

  // ---------- 404 ----------
  "notFound.title": "Page not found",
  "notFound.desc": "There's no page at that address — the link may be out of date or mistyped.",
};
