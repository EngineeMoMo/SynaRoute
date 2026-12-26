import type { Dict } from "./index";

/**
 * English copy. The rules are the same as in zh.ts: plain text only, nothing the code cannot back up.
 *
 * Page names, buttons and settings are written exactly as the app's English interface shows them.
 */
export const en: Dict = {
  // ---------- Shared ----------
  "common.skipToContent": "Skip to content",
  "common.loading": "Opening…",
  "common.copy": "Copy",
  "common.copied": "Copied",
  "common.toggleTheme": "Switch between light and dark",
  "common.otherLanguage": "中文",
  "common.onThisPage": "On this page",
  "common.colon": ": ",
  "common.stop": ". ",
  "common.updated": "Last updated {date}",

  "nav.main": "Main",
  "nav.features": "Features",
  "nav.clients": "Supported clients",
  "nav.docs": "Docs",
  "nav.changelog": "Changelog",
  "nav.download": "Download",
  "nav.menu": "Menu",
  "nav.close": "Close",

  "footer.tagline": "API routing on your own computer. When a key fails, the request moves to the next one.",
  "footer.product": "Product",
  "footer.more": "More",
  "footer.source": "Source on GitHub",
  "footer.issues": "Report a problem",
  "footer.copyright": "© {year} SynaRoute. The source is public; no open-source license is attached yet.",

  // ---------- Home ----------
  "home.seoTitle": "SynaRoute: when one API key fails, the request carries on",
  "home.seoDesc":
    "SynaRoute runs on your computer and takes requests from Claude, Codex and nine other clients. When a key fails, the same request moves to the next one. Free for Windows, macOS and Linux.",
  "home.download.heading": "Download",
  "home.download.link": "Installation notes and other versions",

  "hero.line1.heading": "One key fails.",
  "hero.line2.heading": "The request carries on.",
  "hero.lead":
    "SynaRoute runs on your computer and takes requests from Claude, Codex and nine other clients. When the first key returns an error, the same request moves to the next key. You don't switch anything.",
  "hero.download.windows": "Download for Windows",
  "hero.download.macos": "Download for macOS",
  "hero.download.linux": "Download for Linux",
  "hero.download.other": "Choose an installer",
  "hero.free": "Free, no account.",
  "hero.others.windows": "macOS and Linux",
  "hero.others.macos": "Intel Macs and other systems",
  "hero.others.linux": "deb, rpm and other systems",
  "hero.freeAll": "Free, no account. For Windows, macOS and Linux.",

  "demo.heading": "Take one down",
  "demo.body": "Keys are tried from top to bottom. When one fails, the same request goes to the next. The client doesn't resend anything.",
  "demo.label": "Demo: take any key down and watch the request move to the next one",
  "demo.send": "Send another request",
  "demo.primary": "Primary",
  "demo.cut": "Take down",
  "demo.cutOne": "Take {name} down",
  "demo.restore": "Bring back",
  "demo.restoreOne": "Bring {name} back",
  "demo.trying": "Trying",
  "demo.wait": "Sending the request…",
  "demo.failed": "503",
  "demo.failedNext": "503, next key",
  "demo.down": "Down",
  "demo.hit": "200 in {ms} ms",
  "demo.standby": "Standby",
  "demo.sayAll": "All three work, so the first is used.",
  "demo.sayNext": "{cut} failed, {hit} took over within the same request.",
  "demo.sayThird": "Two keys failed, {hit} took over within the same request.",
  "demo.sayBehind": "The request takes {hit}. Keys behind it don't matter.",
  "demo.sayNone": "All three are down. The client gets a clear error.",

  "board.heading": "Eleven clients, each on its own line",
  "board.body":
    "Every client has its own port, key list and model mapping. Changing a key for Claude CLI never touches Codex.",
  "board.link": "How to connect each client",
  "board.port": "Port {port}",
  "board.automatic.title": "Press Start and it is connected",
  "board.automatic.desc": "Start backs up and rewrites the client's config. Stop puts it back.",
  "board.confirm.title": "See the change, then write it",
  "board.confirm.desc":
    "Preview what will be written. Copy it and edit the file yourself, or confirm and let SynaRoute write it. You can undo it later.",
  "board.claudeDesktop": "Claude Desktop",

  "rules.heading": "When the key changes",
  "rules.body":
    "It depends on what the upstream returned. In every case this request goes on to the next key. What differs is how long the failed key sits out.",
  "rules.colCode": "Response",
  "rules.colReason": "Reason",
  "rules.colEffect": "What happens to the key",
  "rules.colBack": "When it comes back",
  "rules.backShort": "Resumes",
  "rules.rejected.name": "Key rejected",
  "rules.rejected.effect": "Paused after 3 failures in a row",
  "rules.rejected.back": "After 60 seconds",
  "rules.missing.name": "Model not enabled",
  "rules.missing.effect": "Only this model is paused. Other models on the same key still work",
  "rules.missing.back": "After 2 minutes, doubling each time it fails again, up to 30 minutes",
  "rules.limited.name": "Rate limited",
  "rules.limited.effect": "Not held against the key. Skipped for as long as the upstream asks",
  "rules.limited.back": "When the upstream says so, at most 5 minutes",
  "rules.broken.name": "Upstream fault",
  "rules.broken.effect": "Not held against the key",
  "rules.broken.back": "Not paused. The next request tries it first again",
  "rules.timeout.code": "Timeout",
  "rules.timeout.name": "No connection, or no reply in time",
  "rules.timeout.effect": "Paused after 3 failures in a row",
  "rules.timeout.back": "After 60 seconds",
  "rules.empty.code": "Balance 0",
  "rules.empty.name": "Credit used up",
  "rules.empty.effect": "Moved to the end, used only when nothing else works",
  "rules.empty.back": "When a later check finds credit again",
  "rules.end":
    "If every key fails, the client gets a clear error, with a suggested wait time whenever a retry makes sense.",
  "rules.link": "Read the full rules",

  "screens.heading": "See where each request went",
  "screens.sample": "Screenshots show example data.",
  "screens.open": "Open the full image: {name}",
  "screens.overview.title": "Routing overview",
  "screens.overview.desc": "Which clients are running, the key in use and the keys that are down, all on one page.",
  "screens.client.title": "Client page",
  "screens.client.desc": "A client's keys in the order they are tried. Drag to reorder. Status and balance sit next to each.",
  "screens.usage.title": "Usage",
  "screens.usage.desc":
    "Tokens and estimated cost by client, model and key. When a cost can't be worked out, it says why.",
  "screens.brain.title": "Brain Aggregation",
  "screens.brain.desc": "Ask several models the same question, then let the decider you chose give the final answer.",
  "screens.sessions.title": "Sessions",
  "screens.sessions.desc":
    "Find local Codex and Claude sessions by project and copy a command to resume them. Deleting makes a backup first.",

  "more.heading": "What else it does",
  "more.link": "See every feature",
  "more.policies.name": "Routing policies",
  "more.policies.desc":
    "Save sets of choices as scenes, keep a conversation on one line, pick a model by question, and check for sensitive content before sending.",
  "more.models.name": "Protocols and model mapping",
  "more.models.desc":
    "Converts between Anthropic, OpenAI Chat and Responses, so a backup key can come from a different vendor.",
  "more.brain.name": "Brain Aggregation",
  "more.brain.desc":
    "Several models answer the same question and a decider gives the final answer. Claude Code can call it too.",
  "more.cost.name": "Usage and cost",
  "more.cost.desc": "Counts tokens and estimates cost by key and model, checks balances, and flags budgets you set.",
  "more.manage.name": "Sessions, Skills and apps",
  "more.manage.desc": "Tidy up past sessions, sync Skills between clients, and install or update common AI apps.",
  "more.logs.name": "Logs and troubleshooting",
  "more.logs.desc": "Look up which key served each request, how many it tried and how long it took.",

  "more.sample": "The pictures show example data.",
  "art.askTests": "Unit tests",
  "art.askTranslate": "Translation",
  "art.askOther": "Anything else",
  "art.sends": "Client sends",
  "art.receives": "Vendor receives",
  "art.decider": "Decider",
  "art.week": "This week",

  "data.heading": "Your keys stay on your computer",
  "data.source": "Check the source on GitHub",
  "data.stored.name": "Where they are",
  "data.stored.desc":
    "Keys are encrypted on this computer: with your Windows account, with Keychain on macOS, or with a master password you set on Linux. There is no account and no cloud sync.",
  "data.sent.name": "Who gets them",
  "data.sent.desc":
    "Requests, health checks and balance checks go to the vendors you entered, carrying the matching key. On its own, SynaRoute only checks for new versions and downloads a public price list. Every other online feature waits until you turn it on or click it.",
  "data.access.name": "Who can connect",
  "data.access.desc": "Only this computer, by default. If you allow LAN access, other devices need a token.",
  "data.collected.name": "What isn't collected",
  "data.collected.desc": "No usage statistics, and logs are never uploaded. By default logs don't include conversations.",

  "faq.heading": "Common questions",
  "faq.free.q": "Does it cost anything?",
  "faq.free.a":
    "No. There is no account and no usage limit. You bring your own API keys from a vendor or relay, and they charge you for the models.",
  "faq.running.q": "Does it have to stay open?",
  "faq.running.a":
    "Yes, while you use a client. Closing the window is fine: it stays in the system tray and keeps routing. If you quit from the tray, clients can't connect until you start it again. To go back to a direct connection, press Stop first, which restores the config of Claude CLI, Claude Desktop and Codex. For the other clients, use “Revert managed changes”.",
  "faq.manual.q": "How is this different from editing the client's config myself?",
  "faq.manual.a":
    "A config file points at one vendor. When it fails, you have to notice and edit it again. SynaRoute lines up your keys, and when one returns an error, the same request goes on to the next. It also records which key was used and why it changed.",
  "faq.update.q": "How do I update?",
  "faq.update.a":
    "SynaRoute checks for new versions regularly, and one click installs an update. Updates are signed and verified. You can also download a new installer and run it over the old version; your settings and keys stay.",
  "faq.source.q": "Is it open source?",
  "faq.source.a":
    "The source is public on GitHub. You can read it and build it yourself. The repository has no open-source license yet, so strictly speaking it isn't open-source software.",
  "faq.help.q": "Where do I ask for help?",
  "faq.help.a":
    "Open an issue on GitHub or email the author. Attaching the diagnostics report from Settings makes problems easier to trace. The report contains no keys.",

  // ---------- Platforms and downloads ----------
  "platform.windows.name": "Windows",
  "platform.windows.requires": "Windows 10 (1809) or later, 64-bit",
  "platform.windows.package": "Download exe",
  "platform.macos.name": "macOS",
  "platform.macos.requires": "macOS 11 or later",
  "platform.macos.package": "Download for Apple silicon",
  "platform.linux.name": "Linux",
  "platform.linux.requires": "64-bit. Ubuntu\u00a022.04, Debian\u00a012 or later (glibc 2.35)",
  "platform.linux.package": "Download AppImage",

  "download.seoTitle": "Download SynaRoute",
  "download.seoDesc":
    "Download SynaRoute for Windows, macOS or Linux. Free, no account. Includes what to do about system warnings during installation, and how updates work.",
  "download.heading": "Download SynaRoute",
  "download.lead": "Free, no account.",
  "download.version": "Current version {version}, released {date}.",
  "download.versionOnly": "Current version {version}.",
  "download.notes": "What changed in this version",
  "download.checkFailed": "Could not go online to check for a newer version.",
  "download.releases": "All past versions",
  "download.onGithub": "Get it on GitHub",
  "download.yourSystem": "Your system",
  "download.windowsTitle": "Windows says “Unknown publisher”",
  "download.windowsNote":
    "The installer has no code signing certificate yet, so SmartScreen may stop it the first time. Click “More info”, then “Run anyway”. If you want to be sure, compare the installer's SHA-256 with the one on the GitHub releases page first.",
  "download.macTitle": "Opening it on macOS for the first time",
  "download.macNote":
    "The app is not signed with an Apple developer certificate or notarized, so macOS may say it can't verify the developer or that the app is damaged. Drag SynaRoute to Applications, then open Terminal and run this command:",
  "download.macHint":
    "Enter your Mac login password when asked. Nothing shows on screen while you type. If you installed it somewhere else, change the path in the command.",
  "download.linuxTitle": "Set a master password on Linux",
  "download.linuxNote":
    "The Linux version encrypts its key vault with a master password. After installing, turn it on in Settings under Security & Encryption, then add keys. If you forget it, the keys can't be recovered and you have to enter them again. An AppImage has to be made executable before it will run.",
  "download.updateTitle": "Updating",
  "download.updateNote":
    "SynaRoute checks for new versions regularly, and one click installs an update. You can also download a new installer here and run it over the old version. Settings, keys and usage records are kept.",
  "download.updateOld":
    "Versions 0.1.23 and earlier can't receive updates, because the signing key for updates has changed since then. Download an installer from this page and install it over the old version once. Updates work normally after that.",
  "download.next": "Installed? Connect your first client",

  // ---------- Features ----------
  "features.heading": "Features",
  "features.lead": "Everything SynaRoute does, grouped by purpose. Setup steps are in the guides linked next to the headings.",
  "features.seoDesc":
    "All SynaRoute features: automatic key switching, eleven clients, protocol conversion, routing policies, Brain Aggregation, session and Skills management, usage and cost, logs and troubleshooting.",
  "features.guide": "Read the guide",

  "features.failover.heading": "Automatic key switching",
  "features.failover.switch.name": "Within the same request",
  "features.failover.switch.desc":
    "When a key returns an error, the request goes straight on to the next one and the client doesn't resend anything. Keys that offer the requested model are tried first, then your own order applies.",
  "features.failover.pause.name": "Pausing a broken key",
  "features.failover.pause.desc":
    "If a key is rejected, can't be reached or times out 3 times in a row, it is paused for 60 seconds and then put back.",
  "features.failover.model.name": "Pausing a single model",
  "features.failover.model.desc":
    "If a key doesn't have a model enabled, only that model is paused and the others keep working. The pause starts at 2 minutes and doubles each time it fails again, up to 30 minutes.",
  "features.failover.limits.name": "Stepping around rate limits",
  "features.failover.limits.desc":
    "If the upstream says when to come back, the key is skipped until then, for at most 5 minutes. Rate limits and the upstream's own faults are not held against the key.",
  "features.failover.stall.name": "Ending answers that hang",
  "features.failover.stall.desc":
    "If the upstream sends nothing for 180 seconds in the middle of an answer, the request ends and the client is told, instead of waiting forever.",
  "features.failover.header.name": "The route in a response header",
  "features.failover.header.desc":
    "Every successful answer carries an X-SynaRoute-Decision line with the key, the model, the number of tries and the time taken. It contains no addresses or key values.",

  "features.clients.heading": "Connecting clients",
  "features.clients.separate.name": "Separate settings per client",
  "features.clients.separate.desc":
    "Keys, order, port and model mapping are separate for each client. If several clients need the same key, one can refer to a key you already added, so you don't enter it twice.",
  "features.clients.automatic.name": "Three clients in one click",
  "features.clients.automatic.desc":
    "For Claude CLI, Claude Desktop and Codex, Start backs up and writes the client's config, and Stop restores it.",
  "features.clients.confirm.name": "Eight clients with a preview",
  "features.clients.confirm.desc":
    "For OpenCode, Grok Build, Hermes Agent, Pi, MiniMax Code, OpenClaw, Oh My Pi and Kimi Code, you see what will be written first. Nothing is written until you confirm, and you can undo it later.",
  "features.clients.codex.name": "Any model in the Codex menu",
  "features.clients.codex.desc":
    "SynaRoute writes a model catalog for Codex, so your models show up in Codex's own menu, with reasoning levels. Restart Codex after changing the model list.",
  "features.clients.tray.name": "System tray and startup",
  "features.clients.tray.desc":
    "Closing the window leaves it in the system tray, where you can start or stop routing and change the first key. It can start with the system.",
  "features.clients.lan.name": "Sharing on your network",
  "features.clients.lan.desc":
    "Only this computer can connect by default. If you allow LAN access, devices on the same network can use the Claude CLI, Claude Desktop and Codex entries with a token. The other eight always stay on this computer.",

  "features.models.heading": "Models and protocols",
  "features.models.protocol.name": "Three protocols, converted",
  "features.models.protocol.desc":
    "Anthropic Messages, OpenAI Chat Completions and OpenAI Responses convert into each other, including streaming and tool calls. Your first key and your backups don't have to come from the same vendor.",
  "features.models.mapping.name": "Model mapping",
  "features.models.mapping.desc":
    "When a vendor's model name isn't one the client knows, add a mapping and the client keeps using the familiar name. Each key can also have a fallback model.",
  "features.models.tiers.name": "Models by tier",
  "features.models.tiers.desc":
    "Claude asks for Haiku, Sonnet, Opus or Fable depending on the task. You can choose the actual model for each one.",
  "features.models.vendors.name": "Common vendors built in",
  "features.models.vendors.desc":
    "Pick a vendor when adding a key and the address and protocol are filled in. If yours isn't listed, enter the address yourself.",

  "features.policies.heading": "Routing policies",
  "features.policies.scenes.name": "Scenes",
  "features.policies.scenes.desc":
    "Save the first key, model and reasoning level as a set. When you switch, you preview the changes before applying them. Routing policies work with Claude CLI, Claude Desktop and Codex, and are all off by default.",
  "features.policies.affinity.name": "Session affinity",
  "features.policies.affinity.desc":
    "Keeps a turn or a whole conversation on the key that last worked. If that key fails, hits a limit or runs out of credit, the request still moves on.",
  "features.policies.intent.name": "Model by intent",
  "features.policies.intent.desc":
    "Choose an Auto entry in the client and a judge model first works out what kind of question it is, then hands it to the model you picked for that. It costs one extra call per new question. If judging fails, the default model is used.",
  "features.policies.privacy.name": "Sensitive content checks",
  "features.policies.privacy.desc":
    "Looks for API keys, email addresses, phone numbers and your own terms before a request goes out. It can warn, block, or mask them. Checks run on your computer and can miss things or flag harmless text.",

  "features.brain.heading": "Brain Aggregation",
  "features.brain.consult.name": "Several models, one answer",
  "features.brain.consult.desc":
    "Ask several models the same question at once, then let the decider you chose give the final answer. There are ready-made focuses for debugging, comparing options and code review.",
  "features.brain.summary.name": "Two ways to combine",
  "features.brain.summary.desc":
    "Compress the answers before they reach the decider to save tokens, or pass them on in full to keep every detail.",
  "features.brain.tools.name": "Letting members read code",
  "features.brain.tools.desc":
    "Members can look through files in the working folder with read-only tools. It is off by default, because every extra round sends the whole conversation again and uses more quota.",
  "features.brain.write.name": "Files are listed before writing",
  "features.brain.write.desc":
    "When files need to change, a preview lists what will be created, replaced or rejected. Nothing is written until you click, and replaced files are backed up first.",
  "features.brain.mcp.name": "Calling it from coding tools",
  "features.brain.mcp.desc":
    "Once connected, Claude Code and Codex get a synaroute_ai tool that accepts a project folder and images. It returns an answer and never edits your files.",

  "features.manage.heading": "Sessions, Skills and apps",
  "features.manage.sessions.name": "Sessions",
  "features.manage.sessions.desc":
    "Find local Codex, Claude Code and Claude Desktop sessions by project and copy a command to resume them. Deleting makes a backup first. Codex sessions can also be archived or exported to Markdown.",
  "features.manage.skills.name": "Skills",
  "features.manage.skills.desc":
    "Install Skills from GitHub, a ZIP file or a local folder, and choose whether they go to Claude CLI, Codex or Antigravity. Changes are listed before anything is written, and Skills a tool already had can be backed up and taken over. For Claude Desktop, export a ZIP and upload it.",
  "features.manage.apps.name": "Apps",
  "features.manage.apps.desc":
    "See which of 19 common AI apps are installed and in which version, and install, update or remove them. Copies from the Microsoft Store, an installer, npm or Homebrew are all recognised, and if an app is installed more than once, each copy is handled separately.",

  "features.cost.heading": "Usage and cost",
  "features.cost.usage.name": "Usage",
  "features.cost.usage.desc":
    "Counts tokens by client, model and key, and estimates cost from public prices. If your relay charges a different rate, enter a multiplier. When a cost can't be worked out, it says why instead of showing 0.",
  "features.cost.balance.name": "Balance",
  "features.cost.balance.desc":
    "See the remaining credit right on the key. Known sites need no setup, and if a site has no balance to read, it says so. A key that has run out moves to the end.",
  "features.cost.budget.name": "Budgets",
  "features.cost.budget.desc":
    "Set a cumulative budget in US dollars for a key. Once it is reached, the usage page flags it and other keys are tried first. Requests are never blocked.",

  "features.logs.heading": "Logs and troubleshooting",
  "features.logs.requests.name": "Logs",
  "features.logs.requests.desc":
    "Search and open every request to see which key it used, how the model name was resolved, what the upstream returned and how many keys it tried. Conversations are not recorded by default.",
  "features.logs.live.name": "Requests in progress",
  "features.logs.live.desc": "See which step each request is at, and stop one that is stuck.",
  "features.logs.reliability.name": "Reliability",
  "features.logs.reliability.desc": "Which keys and models are paused, and when they come back, on one page.",
  "features.logs.report.name": "Diagnostics report",
  "features.logs.report.desc": "Export everything needed to trace a problem in one click. Keys are removed first.",

  "features.data.heading": "Data and security",
  "features.data.storage.name": "Where data is kept",
  "features.data.storage.desc":
    "Settings and the key vault are in the SynaRoute folder inside your system's application data folder. Settings shows where the logs are, and you can change it.",
  "features.data.encryption.name": "How keys are encrypted",
  "features.data.encryption.desc":
    "Windows uses its account encryption (DPAPI) and macOS uses Keychain. On both you can switch to a master password. Linux requires one. If you forget it, the keys can't be recovered.",
  "features.data.logs.name": "What logs contain",
  "features.data.logs.desc":
    "By default only the time, key, model and status code. “Log model calls” also records the conversation, so turn it off again when you are done troubleshooting.",
  "features.data.move.name": "Moving to another computer",
  "features.data.move.desc":
    "Export your settings to a file and import it on the new computer. If you include keys, they are encrypted again with a passphrase you choose.",
  "features.data.remove.name": "Removing everything",
  "features.data.remove.desc":
    "Press Stop to restore the client configs, quit the app, then delete the application data folder and the log folder. Files you exported yourself have to be deleted separately.",
  "features.data.risk.name": "What to watch out for",
  "features.data.risk.desc":
    "Other programs on this computer can reach the local port too, so don't open it to the internet. Encryption protects a copied file. It can't protect against software already running under your account.",

  // ---------- Docs ----------
  "docs.seoTitle": "Documentation",
  "docs.seoDesc":
    "SynaRoute documentation: connect Claude CLI, Codex and nine other clients, set key switching rules and routing policies, and use Brain Aggregation, MCP and Skills.",
  "docs.heading": "Docs",
  "docs.lead":
    "New here? Start with “Setting up Claude CLI”. For any other client, see “Connecting each client”.",
  "docs.all": "All guides",
  "docs.mistake": "Found a mistake?",
  "docs.edit": "Edit this page on GitHub",
  "docs.cli.title": "Setting up Claude CLI",
  "docs.cli.desc": "From installation to the first answer: what gets written, how a model is chosen, and what to check when it fails.",
  "docs.clients.title": "Connecting each client",
  "docs.clients.desc": "Default port, config file and model selection for all eleven clients, and how to undo the changes.",
  "docs.routing.title": "Key switching and routing policies",
  "docs.routing.desc":
    "What makes a key change and for how long, and how to set up scenes, session affinity, model by intent and sensitive content checks.",
  "docs.brain.title": "Using Brain Aggregation",
  "docs.brain.desc": "Choose members and a decider, run a consultation, then preview and write files.",
  "docs.mcp.title": "Connecting through MCP",
  "docs.mcp.desc": "Call Brain Aggregation directly from Claude Code and Codex.",
  "docs.skills.title": "Skills and Claude Desktop",
  "docs.skills.desc": "Sync Skills between clients, and why Claude Desktop needs a ZIP upload.",

  // ---------- Other pages ----------
  "changelog.heading": "Changelog",
  "changelog.seoDesc": "Release dates and notes for the last twenty versions of SynaRoute, taken from GitHub releases.",
  "changelog.lead": "The last twenty versions, taken from GitHub releases.",
  "changelog.checkFailed":
    "Could not go online to check for newer versions. Below is what this site had when it was last updated.",
  "changelog.noNotes": "No release notes were written for this version.",
  "changelog.empty": "No releases to show right now.",

  "privacy.title": "Privacy policy",
  "privacy.seoDesc": "What data the SynaRoute app and website handle: where it is kept, who receives it and how to delete it.",
  "terms.title": "Terms of use",
  "terms.seoDesc": "What to know before using SynaRoute: what you may do with it, your own API keys, costs and responsibility.",

  "notFound.heading": "Nothing here",
  "notFound.desc": "The link may be out of date, or the address may have a typo.",
  "notFound.home": "Go to the home page",
};
