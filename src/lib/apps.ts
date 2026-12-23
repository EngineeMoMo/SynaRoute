import { ROUTING_CATEGORIES } from "@/lib/clientCategories";
import type { CategoryType } from "@/types";

/** CC Switch「应用」页使用的 19 个客户端 ID，保持一一对应。 */
export type AppId =
  | "claude"
  | "claude-desktop"
  | "codex"
  | "gemini"
  | "grok"
  | "opencode"
  | "openclaw"
  | "hermes"
  | "pi"
  | "mcode"
  | "kimi"
  | "dsh"
  | "agy"
  | "omp"
  | "copilot"
  | "workbuddy"
  | "codebuddy"
  | "zcode"
  | "qoder";

export interface AppInstallMethod {
  id: string;
  label: string;
  command: string;
  recommended: boolean;
}

/** 检查更新（npm registry / 官方发布源）的结果条目。 */
export interface AppUpdateInfo {
  appId: string;
  path?: string | null;
  localVersion?: string | null;
  latestVersion: string | null;
  updateAvailable: boolean;
  /** 单个应用探测失败时的原因；其余应用仍会正常返回。 */
  error?: string | null;
}

/** 手动卸载命令（来自 CC Switch 的 Windows 卸载命令表）。 */
export interface AppUninstallCommand {
  method: string;
  label: string;
  command: string;
}

/** 卸载弹窗所需：自动卸载将执行的命令（无则 null）+ 可复制的全部手动命令。 */
export interface AppUninstallPlan {
  command: string | null;
  manual: AppUninstallCommand[];
}

/** 客户端类型（与后端 `AppKind` 一致）：cli 走终端，desktop 直接开应用窗口。 */
export type AppKind = "cli" | "desktop";

export interface ManagedApp {
  id: AppId;
  name: string;
  kind: AppKind;
  /** 能接入 SynaRoute 路由的分类；仅可安装、尚不能路由的应用为 null。 */
  category: CategoryType | null;
  installed: boolean;
  version: string | null;
  path: string | null;
  guideUrl: string;
  methods: AppInstallMethod[];
  /** 已安装时可直接复制的「窗口打开命令」；未安装为 null。 */
  windowCommand: string | null;
  /** 探测到的全部可执行文件路径（第一条即 path）；多于一条 = 多副本安装。 */
  installations: string[];
  desktopManagedPaths?: string[];
}

export const APP_NAMES: Record<AppId, string> = {
  claude: "Claude Code",
  "claude-desktop": "Claude Desktop",
  codex: "Codex",
  gemini: "Gemini CLI",
  grok: "Grok Build",
  opencode: "OpenCode",
  openclaw: "OpenClaw",
  hermes: "Hermes",
  pi: "Pi",
  mcode: "MiniMax Code",
  kimi: "Kimi Code",
  dsh: "DeepSeek Harness",
  agy: "Antigravity",
  omp: "Oh My Pi",
  copilot: "GitHub Copilot CLI",
  workbuddy: "WorkBuddy",
  codebuddy: "CodeBuddy CLI",
  zcode: "ZCode",
  qoder: "Qoder CLI",
};

/** 与 CC Switch 默认应用顺序一致，也是后端 `APPS` 的展示顺序。 */
export const APP_ORDER: AppId[] = [
  "claude-desktop",
  "kimi",
  "claude",
  "codex",
  "gemini",
  "grok",
  "opencode",
  "openclaw",
  "hermes",
  "pi",
  "mcode",
  "dsh",
  "agy",
  "omp",
  "copilot",
  "workbuddy",
  "codebuddy",
  "zcode",
  "qoder",
];

export const CATEGORY_APP: Record<CategoryType, AppId> = {
  "claude-cli": "claude",
  "claude-desktop": "claude-desktop",
  codex: "codex",
  opencode: "opencode",
  grok: "grok",
  hermes: "hermes",
  pi: "pi",
  mcode: "mcode",
  openclaw: "openclaw",
  omp: "omp",
  kimi: "kimi",
};


export const APP_CATEGORY = Object.fromEntries(
  (Object.entries(CATEGORY_APP) as [CategoryType, AppId][]).map(([category, app]) => [app, category]),
) as Partial<Record<AppId, CategoryType>>;

/**
 * 侧栏「工具」组实际显示的分类：`sidebarHiddenApps` 里列出的 app 对应的分类不显示。
 * 至少保留一个 —— 否则用户把工具组全关掉后，再也没有入口能打开「应用」页把它们打开。
 */
export function visibleSidebarCategories(hidden: readonly string[]): CategoryType[] {
  const visible = ROUTING_CATEGORIES.filter((category) => !hidden.includes(CATEGORY_APP[category]));
  return visible.length > 0 ? visible : [ROUTING_CATEGORIES[0]];
}

const APP_IDS = new Set<string>(APP_ORDER);

export function isAppId(value: string): value is AppId {
  return APP_IDS.has(value);
}

export function groupManagedApps(apps: ManagedApp[]): { installed: ManagedApp[]; notInstalled: ManagedApp[] } {
  return {
    installed: apps.filter((app) => app.installed),
    notInstalled: apps.filter((app) => !app.installed),
  };
}

/** 多副本安装时，选中路径必须仍在当前探测结果里；否则回退到默认副本。 */
export function resolveSelectedInstallation(app: ManagedApp, selected?: string | null): string | null {
  if (selected && app.installations.includes(selected)) return selected;
  return app.path ?? app.installations[0] ?? null;
}

export function isDesktopManaged(app: ManagedApp, path: string | null): boolean {
  return path !== null && app.desktopManagedPaths?.includes(path) === true;
}

export function updateForInstallation(app: ManagedApp, path: string | null, update?: AppUpdateInfo) {
  if (!app.installed || !path || isDesktopManaged(app, path) || update?.appId !== app.id) return undefined;
  return (update.path ?? app.path) === path ? update : undefined;
}
