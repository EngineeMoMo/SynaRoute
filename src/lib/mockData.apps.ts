import { APP_CATEGORY, APP_NAMES, APP_ORDER, type AppId, type AppInstallMethod, type AppUninstallCommand, type AppUninstallPlan, type AppUpdateInfo, type ManagedApp } from "./apps";

/** 浏览器预览用（vite dev 才加载；生产构建不会走这些分支）。 */
const installed = new Set<AppId>(["claude-desktop", "kimi"]);
const versions: Partial<Record<AppId, string>> = { kimi: "2.10.1" };
/** 浏览器预览的「最新版本」：用于演示「检查更新 → 升级」。 */
const LATEST: Partial<Record<AppId, string>> = { kimi: "2.11.0" };

function isNewerVersion(latest: string, current: string): boolean {
  const a = latest.split(".").map((part) => Number.parseInt(part, 10) || 0);
  const b = current.split(".").map((part) => Number.parseInt(part, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const left = a[i] ?? 0;
    const right = b[i] ?? 0;
    if (left !== right) return left > right;
  }
  return false;
}
/** 桌面客户端（与 Rust `AppDef.kind` 对齐的演示数据）。 */
const DESKTOP_APPS: ReadonlySet<AppId> = new Set(["claude-desktop", "workbuddy", "zcode"]);

function method(id: string, label: string, command: string, recommended = false): AppInstallMethod {
  return { id, label, command, recommended };
}

/** 与 Rust `app_manager.rs` 的 Windows 渠道表一致（浏览器预览不能走真后端）。 */
const METHODS: Partial<Record<AppId, AppInstallMethod[]>> = {
  "claude-desktop": [method("winget", "WinGet", "winget install --id Anthropic.Claude --exact", true)],
  claude: [
    method("npm", "npm", "npm install -g @anthropic-ai/claude-code@latest --ignore-scripts=false --include=optional --allow-scripts=@anthropic-ai/claude-code", true),
    method("pnpm-build", "pnpm", "pnpm add -g --allow-build=@anthropic-ai/claude-code @anthropic-ai/claude-code@latest"),
    method("yarn", "Yarn", "yarn global add @anthropic-ai/claude-code"),
    method("bun", "Bun", "bun install -g --trust @anthropic-ai/claude-code@latest"),
    method("powershell", "PowerShell", "irm https://claude.ai/install.ps1 | iex"),
    method("cmd", "Command Prompt (CMD)", "curl -fsSL https://claude.ai/install.cmd -o install.cmd && install.cmd && del install.cmd"),
    method("winget", "WinGet", "winget install --id Anthropic.ClaudeCode --exact"),
    method("scoop", "Scoop", "scoop install claude-code"),
  ],
  codex: [
    method("npm", "npm", "npm install -g @openai/codex@latest", true),
    method("pnpm", "pnpm", "pnpm add -g @openai/codex@latest"),
    method("yarn", "Yarn", "yarn global add @openai/codex"),
    method("bun", "Bun", "bun install -g @openai/codex@latest"),
    method("powershell", "PowerShell", "irm https://chatgpt.com/codex/install.ps1 | iex"),
    method("winget", "WinGet", "winget install --id OpenAI.Codex --exact"),
    method("scoop", "Scoop", "scoop install codex"),
  ],
  gemini: [
    method("npm", "npm", "npm install -g @google/gemini-cli@latest", true),
    method("pnpm", "pnpm", "pnpm add -g @google/gemini-cli@latest"),
    method("yarn", "Yarn", "yarn global add @google/gemini-cli"),
    method("bun", "Bun", "bun install -g @google/gemini-cli@latest"),
    method("npx", "npx", "npx @google/gemini-cli"),
  ],
  grok: [
    method("npm", "npm", "npm install -g @xai-official/grok@latest --ignore-scripts=false --include=optional --allow-scripts=@xai-official/grok", true),
    method("pnpm-build", "pnpm", "pnpm add -g --allow-build=@xai-official/grok @xai-official/grok@latest"),
    method("yarn", "Yarn", "yarn global add @xai-official/grok"),
    method("bun", "Bun", "bun install -g --trust @xai-official/grok@latest"),
    method("powershell", "PowerShell", "irm https://x.ai/cli/install.ps1 | iex"),
    method("winget", "WinGet", "winget install --id xAI.GrokBuild --exact"),
  ],
  opencode: [
    method("npm-modern", "npm 11.16+", "npm install -g --ignore-scripts=false --allow-scripts=@opencode/cli @opencode/cli", true),
    method("npm-legacy", "npm ≤ 11.15", "npm install -g --ignore-scripts=false @opencode/cli"),
    method("bun", "Bun", "bun install -g --trust @opencode/cli"),
    method("yarn", "Yarn", "yarn global add @opencode/cli"),
    method("pnpm-build", "pnpm", "pnpm add -g --allow-build=@opencode/cli @opencode/cli"),
    method("viteplus", "Vite+", "vp install -g @opencode/cli"),
    method("mise", "mise ≥ 2026.10.9", "mise use -g opencode"),
    method("winget", "WinGet", "winget install --id Anomaly.OpenCode --exact"),
    method("scoop", "Scoop", "scoop install opencode"),
    method("chocolatey", "Chocolatey", "choco install opencode"),
  ],
  openclaw: [
    method("npm-modern", "npm 11.16+", "npm install -g openclaw@latest --allow-scripts=openclaw", true),
    method("npm-legacy", "npm ≤ 11.15", "npm install -g openclaw@latest"),
    method("pnpm-build", "pnpm", "pnpm add -g --allow-build=openclaw openclaw@latest"),
    method("yarn", "Yarn", "yarn global add openclaw@latest"),
    method("powershell", "PowerShell", "irm https://openclaw.ai/install.ps1 | iex"),
  ],
  hermes: [method("powershell", "PowerShell", "iex (irm https://hermes-agent.nousresearch.com/install.ps1)", true)],
  pi: [
    method("npm", "npm", "npm install -g --ignore-scripts @earendil-works/pi-coding-agent", true),
    method("pnpm", "pnpm", "pnpm add -g @earendil-works/pi-coding-agent"),
    method("yarn", "Yarn", "yarn global add @earendil-works/pi-coding-agent"),
    method("bun", "Bun", "bun install -g @earendil-works/pi-coding-agent"),
    method("powershell", "PowerShell", "irm https://pi.dev/install.ps1 | iex"),
  ],
  mcode: [
    method("npm", "npm", "npm install -g @minimax-ai/code@latest --ignore-scripts=false --include=optional \"--allow-scripts=@minimax-ai/code,better-sqlite3\" --registry=https://registry.npmjs.org/", true),
    method("powershell", "PowerShell", "irm https://filecdn.minimax.chat/public/install.ps1 | iex"),
  ],
  kimi: [
    method("npm", "npm", "npm install -g @moonshot-ai/kimi-code", true),
    method("pnpm", "pnpm", "pnpm add -g @moonshot-ai/kimi-code"),
    method("yarn", "Yarn", "yarn global add @moonshot-ai/kimi-code"),
    method("bun", "Bun", "bun install -g @moonshot-ai/kimi-code"),
    method("powershell", "PowerShell", "irm https://code.kimi.com/kimi-code/install.ps1 | iex"),
  ],
  dsh: [
    method("npm", "npm", "npm install -g @deepseek-ai/dsh@latest --engine-strict", true),
    method("pnpm", "pnpm", "pnpm add -g @deepseek-ai/dsh@latest"),
    method("bun", "Bun", "bun install -g @deepseek-ai/dsh@latest"),
    method("npx-webui", "npx (Web UI)", "npx @deepseek-ai/dsh web"),
  ],
  agy: [method("powershell", "PowerShell", "irm https://antigravity.google/cli/install.ps1 | iex", true)],
  omp: [
    method("bun", "Bun", "bun install -g @oh-my-pi/pi-coding-agent@latest"),
    method("powershell", "PowerShell", "irm https://omp.sh/install.ps1 | iex", true),
  ],
  copilot: [
    method("npm", "npm", "npm install -g @github/copilot@latest", true),
    method("pnpm", "pnpm", "pnpm add -g @github/copilot@latest"),
    method("yarn", "Yarn", "yarn global add @github/copilot"),
    method("bun", "Bun", "bun install -g @github/copilot@latest"),
    method("winget", "WinGet", "winget install --id GitHub.Copilot --exact"),
    method("winget-prerelease", "WinGet (Prerelease)", "winget install --id GitHub.Copilot.Prerelease --exact"),
  ],
  codebuddy: [
    method("npm", "npm", "npm install -g @tencent-ai/codebuddy-code", true),
    method("pnpm", "pnpm", "pnpm add -g @tencent-ai/codebuddy-code"),
    method("yarn", "Yarn", "yarn global add @tencent-ai/codebuddy-code"),
    method("bun", "Bun", "bun install -g @tencent-ai/codebuddy-code"),
    method("powershell", "PowerShell", "irm https://www.codebuddy.cn/cli/install.ps1 | iex"),
  ],
  qoder: [
    method("npm", "npm", "npm install -g @qoder-ai/qodercli@latest", true),
    method("pnpm", "pnpm", "pnpm add -g @qoder-ai/qodercli@latest"),
    method("yarn", "Yarn", "yarn global add @qoder-ai/qodercli"),
    method("bun", "Bun", "bun install -g @qoder-ai/qodercli@latest"),
    method("powershell", "PowerShell", "irm https://qoder.com/install.ps1 | iex"),
    method("cmd", "Command Prompt (CMD)", "curl -fsSL https://qoder.com/install.cmd -o install.cmd && install.cmd"),
  ],
};
const GUIDES: Partial<Record<AppId, string>> = {
  "claude-desktop": "https://claude.com/download",
  claude: "https://claude.com/product/claude-code",
  codex: "https://github.com/openai/codex/releases/latest",
  gemini: "https://geminicli.com/docs/get-started/installation/",
  grok: "https://x.ai/build",
  opencode: "https://opencode.ai/docs/#cli",
  openclaw: "https://docs.openclaw.ai/install",
  hermes: "https://hermes-agent.nousresearch.com",
  pi: "https://pi.dev/",
  mcode: "https://code.minimax.io/about",
  kimi: "https://www.kimi.com/products/download",
  dsh: "https://www.deepseek.com/en/harness/",
  agy: "https://antigravity.google/download#antigravity-cli",
  omp: "https://github.com/can1357/oh-my-pi/releases/latest",
  copilot: "https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/install-copilot-cli",
  workbuddy: "https://www.workbuddy.cn/",
  codebuddy: "https://www.codebuddy.cn/",
  zcode: "https://zcode.z.ai/#all-downloads",
  qoder: "https://qoder.com/",
};

function find(appId: string): ManagedApp {
  const app = APP_ORDER.find((id) => id === appId);
  if (!app) throw new Error(`未知应用：${appId}`);
  const isInstalled = installed.has(app);
  const kind = DESKTOP_APPS.has(app) ? "desktop" : "cli";
  const path = isInstalled ? `C:\\Users\\preview\\AppData\\Local\\Programs\\${APP_NAMES[app]}\\app.exe` : null;
  return {
    id: app,
    name: APP_NAMES[app],
    kind,
    category: APP_CATEGORY[app] ?? null,
    installed: isInstalled,
    version: versions[app] ?? null,
    path,
    guideUrl: GUIDES[app] ?? "https://github.com",
    methods: METHODS[app] ?? [],
    windowCommand: path === null ? null : kind === "desktop" ? `cmd /c start "" "${path}"` : `cmd /c start "" cmd /k "${path}"`,
    installations: path === null ? [] : app === "kimi" ? [path, "C:/Users/preview/.bun/bin/kimi.exe"] : [path],
  };
}

const UNINSTALL_COMMANDS: Partial<Record<AppId, AppUninstallCommand[]>> = {
  kimi: [
    { method: "npm", label: "npm", command: "npm uninstall -g @moonshot-ai/kimi-code" },
    { method: "pnpm", label: "pnpm", command: "pnpm remove -g @moonshot-ai/kimi-code" },
    { method: "yarn", label: "Yarn", command: "yarn global remove @moonshot-ai/kimi-code" },
    { method: "bun", label: "bun", command: "bun remove -g @moonshot-ai/kimi-code" },
  ],
  claude: [
    { method: "npm", label: "npm", command: "npm uninstall -g @anthropic-ai/claude-code" },
    { method: "winget", label: "WinGet", command: "winget uninstall --id Anthropic.ClaudeCode --exact" },
  ],
};

export const appsMock = {
  list(): ManagedApp[] {
    return APP_ORDER.map((id) => find(id));
  },
  install(appId: string, methodId: string): ManagedApp {
    const app = find(appId);
    if (!app.installed) {
      const chosen = app.methods.find((m) => m.id === methodId);
      if (!chosen) throw new Error("请选择可用的安装方式");
      installed.add(app.id);
      versions[app.id] = "1.0.0";
    }
    return find(appId);
  },
  openWindow(appId: string, path?: string | null): void {
    const app = find(appId);
    if (!app.installed) throw new Error(`未安装 ${app.name}`);
    if (path !== undefined && path !== null && path !== app.path) throw new Error("应用路径已失效，请重新检测");
    // 浏览器预览里没有真窗口可开，仅做存在性校验。
  },
  checkUpdates(): AppUpdateInfo[] {
    return APP_ORDER.flatMap((id) => {
      const app = find(id);
      const latest = LATEST[id];
      if (!app.installed || !app.version || !latest) return [];
      return [{ appId: id, latestVersion: latest, updateAvailable: isNewerVersion(latest, app.version) }];
    });
  },
  update(appId: string): ManagedApp {
    const app = find(appId);
    if (!app.installed) throw new Error(`未安装 ${app.name}`);
    const latest = LATEST[app.id];
    if (latest) versions[app.id] = latest;
    return find(appId);
  },
  uninstall(appId: string): ManagedApp {
    const app = find(appId);
    if (!app.installed) throw new Error(`未安装 ${app.name}`);
    installed.delete(app.id);
    delete versions[app.id];
    return find(appId);
  },
  uninstallPlan(appId: string): AppUninstallPlan {
    const app = find(appId);
    const manual = UNINSTALL_COMMANDS[app.id] ?? [];
    const command = (manual.find((item) => item.method === "npm") ?? manual[0])?.command ?? null;
    return { command, manual };
  },
};
