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
  /** 这一处一运行就报错。 */
  broken?: boolean;
  /** 单个应用探测失败时的原因；其余应用仍会正常返回。 */
  error?: string | null;
}

/** 手动卸载命令（来自 CC Switch 的 Windows 卸载命令表）。 */
export interface AppUninstallCommand {
  method: string;
  label: string;
  command: string;
}

/** 卸载弹窗所需：自动卸载将执行的命令（无则 null）、这条命令不管而要接着删的文件、可复制的全部手动命令。 */
export interface AppUninstallPlan {
  command: string | null;
  leftovers: string[];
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
  /** 默认的那一处一运行就报错；其余的要等「检查更新」才会试。 */
  broken?: boolean;
  path: string | null;
  guideUrl: string;
  methods: AppInstallMethod[];
  /** 已安装时可以复制到终端里运行的打开命令；未安装为 null。 */
  windowCommand: string | null;
  /** 探测到的全部安装路径（第一条即 path），一处一条；多于一条 = 多副本安装。 */
  installations: string[];
  /** installations 里随桌面版一起装的命令行程序：能在终端里用，升级和卸载归桌面版管。 */
  desktopManagedPaths?: string[];
  /** installations 里的桌面应用。Codex 的命令行版和桌面版在同一行，要靠它分清。 */
  desktopCopies?: { path: string; version: string | null }[];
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

/** 这一处是桌面应用，还是命令行程序。 */
export function isDesktopCopy(app: ManagedApp, path: string | null): boolean {
  return app.kind === "desktop" || app.desktopCopies?.some((copy) => copy.path === path) === true;
}

/** 命令行版还没装。Codex 只装了桌面版时也算「已安装」，但命令行版仍然要能从这一行装。 */
export function lacksCommandLine(app: ManagedApp): boolean {
  return app.kind === "cli" && app.installations.every((path) => isDesktopCopy(app, path));
}

/** 这一处的版本。检测时只读了默认副本和桌面应用的，其余为 null。 */
export function installationVersion(app: ManagedApp, path: string | null): string | null {
  if (path === app.path) return app.version;
  return app.desktopCopies?.find((copy) => copy.path === path)?.version ?? null;
}

/** 这一处一运行就报错：可能更新到一半断了，也可能文件被删了。 */
export function isBroken(app: ManagedApp, path: string | null, update?: AppUpdateInfo): boolean {
  return update?.broken ?? (path !== null && path === app.path && app.broken === true);
}

/** 升级完的记录：版本是后端重新试运行那一处得到的，最新版本沿用「检查更新」时查到的。 */
export function recordUpdated(updates: Record<string, AppUpdateInfo>, updated: AppUpdateInfo): Record<string, AppUpdateInfo> {
  const latestVersion = updates[updated.appId]?.latestVersion ?? updated.localVersion ?? null;
  return { ...updates, [updated.appId]: { ...updated, latestVersion } };
}

/** 没升级成功的记录：写上原因。本来好好的那一处可能升到一半坏了，所以「没坏」的旧结论不能留，看重新检测的结果。 */
export function recordFailed(updates: Record<string, AppUpdateInfo>, appId: string, error: string): Record<string, AppUpdateInfo> {
  const before = updates[appId];
  return before ? { ...updates, [appId]: { ...before, broken: before.broken || undefined, error } } : updates;
}

/** 重新检测时忘掉「坏了」的旧结论：用户可能刚在终端里重装过那一处。其余的更新结果照旧保留。 */
export function withoutBroken(updates: Record<string, AppUpdateInfo>): Record<string, AppUpdateInfo> {
  return Object.fromEntries(Object.entries(updates).filter(([, update]) => !update.broken));
}

export function updateForInstallation(app: ManagedApp, path: string | null, update?: AppUpdateInfo) {
  if (!app.installed || !path || isDesktopManaged(app, path) || isDesktopCopy(app, path) || update?.appId !== app.id) return undefined;
  return (update.path ?? app.path) === path ? update : undefined;
}

/** 能不能自动卸载。包早就卸载了、只剩它留下的文件时，没有命令可运行，但文件还能删。 */
export function canUninstall(plan: AppUninstallPlan | null): boolean {
  return plan !== null && (plan.command !== null || plan.leftovers.length > 0);
}

/** 卸载 OpenClaw 时要说明的那一句。系统里不会有后台服务时（没有 systemd 的 Linux），后端不给「移除服务」那一条，也就不用说。 */
export function openclawUninstallHint(app: ManagedApp, plan: AppUninstallPlan | null) {
  if (app.id !== "openclaw") return null;
  if (app.installations.length > 1) return "apps.uninstallOpenclawSharedHint";
  const removesService = plan === null || plan.manual.some((item) => item.method === "openclaw");
  return removesService ? "apps.uninstallOpenclawHint" : null;
}
