import { describe, expect, it, vi } from "vitest";
import { APP_CATEGORY, APP_NAMES, APP_ORDER, CATEGORY_APP, groupManagedApps, isAppId, isDesktopManaged, resolveSelectedInstallation, updateForInstallation, visibleSidebarCategories, type ManagedApp } from "@/lib/apps";
import { createAppsApi } from "@/lib/bridge.apps";
import { ROUTING_CATEGORIES } from "@/lib/clientCategories";

function app(id: ManagedApp["id"], installed: boolean): ManagedApp {
  return {
    id,
    name: APP_NAMES[id],
    kind: "cli",
    category: APP_CATEGORY[id] ?? null,
    installed,
    version: installed ? "1.2.3" : null,
    path: installed ? "C:/apps/" + id : null,
    guideUrl: "https://example.com",
    methods: [],
    windowCommand: installed ? "cmd /c start \"\" cmd /k \"C:/apps/" + id + "\"" : null,
    installations: installed ? ["C:/apps/" + id] : [],
  };
}

describe("应用页清单（与 CC Switch 的 19 个应用一一对应）", () => {
  it("APP_ORDER 是 19 个不重复的 AppId，顺序与 CC Switch 默认顺序一致", () => {
    expect(APP_ORDER).toHaveLength(19);
    expect(new Set(APP_ORDER).size).toBe(19);
    expect(APP_ORDER.slice(0, 3)).toEqual(["claude-desktop", "kimi", "claude"]);
    expect(APP_ORDER[APP_ORDER.length - 1]).toBe("qoder");
    expect(APP_ORDER.every((id) => APP_NAMES[id].length > 0)).toBe(true);
  });

  it("11 个可路由分类都能在应用清单里找到唯一宿主", () => {
    expect(Object.keys(CATEGORY_APP).sort()).toEqual([...ROUTING_CATEGORIES].sort());
    for (const category of ROUTING_CATEGORIES) {
      expect(APP_ORDER).toContain(CATEGORY_APP[category]);
      expect(APP_CATEGORY[CATEGORY_APP[category]]).toBe(category);
    }
    expect(APP_ORDER.filter((id) => APP_CATEGORY[id]).length).toBe(ROUTING_CATEGORIES.length);
  });

  it("isAppId 只认清单里的 id", () => {
    expect(isAppId("claude")).toBe(true);
    expect(isAppId("claude-typo")).toBe(false);
  });

  it("只允许升级已检查的独立副本，桌面版附带的 CLI 仍可选中打开", () => {
    const opencode = app("opencode", true);
    const bundled = "C:/Desktop/resources/opencode-cli.exe";
    const second = "C:/other/opencode.exe";
    opencode.installations.push(bundled, second);
    opencode.desktopManagedPaths = [bundled];
    const update = { appId: opencode.id, path: opencode.path, localVersion: "1.2.3", latestVersion: "2.0.0", updateAvailable: true };
    expect(resolveSelectedInstallation(opencode, bundled)).toBe(bundled);
    expect(isDesktopManaged(opencode, bundled)).toBe(true);
    expect(isDesktopManaged(opencode, opencode.path)).toBe(false);
    expect(updateForInstallation(opencode, opencode.path, update)).toBe(update);
    expect(updateForInstallation(opencode, bundled, { ...update, path: bundled })).toBeUndefined();
    expect(updateForInstallation(opencode, second, update)).toBeUndefined();
    expect(updateForInstallation(opencode, second, { ...update, path: second, localVersion: "1.0.0" })?.localVersion).toBe("1.0.0");
  });

  it("groupManagedApps 按 installed 分组且不丢行", () => {
    const list = [app("claude", true), app("codex", false), app("kimi", true)];
    const grouped = groupManagedApps(list);
    expect(grouped.installed.map((a) => a.id)).toEqual(["claude", "kimi"]);
    expect(grouped.notInstalled.map((a) => a.id)).toEqual(["codex"]);
  });

  it("resolveSelectedInstallation 保留有效选择，失效时回退到默认副本", () => {
    const kimi = app("kimi", true);
    kimi.installations = ["C:/apps/kimi.exe", "C:/Users/me/.bun/bin/kimi.exe"];
    kimi.path = kimi.installations[0];
    expect(resolveSelectedInstallation(kimi, kimi.installations[1])).toBe(kimi.installations[1]);
    expect(resolveSelectedInstallation(kimi, "C:/apps/missing.exe")).toBe(kimi.installations[0]);
    expect(resolveSelectedInstallation(kimi)).toBe(kimi.installations[0]);
    const missing = app("codex", false);
    expect(resolveSelectedInstallation(missing, "C:/missing")).toBeNull();
  });

  it("APP_NAMES 与 APP_ORDER 是同一组 19 个 AppId", () => {
    expect(Object.keys(APP_NAMES).sort()).toEqual([...APP_ORDER].sort());
  });

  it("后端返回的 kind 标出 CC Switch 的 3 个桌面客户端，其余是 CLI", async () => {
    const { appsMock } = await import("@/lib/mockData.apps");
    const list = appsMock.list();
    expect(list.filter((a) => a.kind === "desktop").map((a) => a.id).sort()).toEqual([
      "claude-desktop",
      "workbuddy",
      "zcode",
    ]);
    expect(list.find((a) => a.id === "claude")!.kind).toBe("cli");
  });

  it("已安装应用带窗口打开命令，未安装为 null", async () => {
    const { appsMock } = await import("@/lib/mockData.apps");
    const list = appsMock.list();
    const kimi = list.find((a) => a.id === "kimi")!;
    expect(kimi.windowCommand).toContain("cmd /c start");
    expect(kimi.windowCommand).toContain("cmd /k");
    expect(list.find((a) => a.id === "codex")!.windowCommand).toBeNull();
    expect(() => appsMock.openWindow("codex")).toThrow();
  });

  it("openManagedAppWindow 把列表里的 path 一并传给后端", async () => {
    const calls: Array<{ command: string; args: Record<string, unknown> | undefined }> = [];
    const call = (async (command: string, args?: Record<string, unknown>) => {
      calls.push({ command, args });
      return undefined;
    }) as unknown as Parameters<typeof createAppsApi>[0];
    const api = createAppsApi(call);
    await api.openManagedAppWindow("claude", String.raw`C:\nvm4w\nodejs\claude.cmd`);
    expect(calls).toEqual([
      {
        command: "open_managed_app_window",
        args: { appId: "claude", path: String.raw`C:\nvm4w\nodejs\claude.cmd` },
      },
    ]);
  });

  it("侧栏工具组跟着 sidebarHiddenApps 隐藏分类，但至少保留一个", () => {
    expect(visibleSidebarCategories([])).toEqual(ROUTING_CATEGORIES);
    expect(visibleSidebarCategories(["kimi"])).toEqual(ROUTING_CATEGORIES.filter((c) => c !== "kimi"));
    expect(visibleSidebarCategories(ROUTING_CATEGORIES.map((c) => CATEGORY_APP[c]))).toEqual([ROUTING_CATEGORIES[0]]);
  });

  it("mock 升级检查只针对已安装应用，升级后不再提示有新版本", async () => {
    const { appsMock } = await import("@/lib/mockData.apps");
    expect(appsMock.checkUpdates()).toEqual([{ appId: "kimi", latestVersion: "2.11.0", updateAvailable: true }]);
    expect(appsMock.update("kimi").localVersion).toBe("2.11.0");
    expect(appsMock.checkUpdates().find((item) => item.appId === "kimi")?.updateAvailable).toBe(false);
  });

  it("mock 卸载会移除安装状态并提供手动卸载命令", async () => {
    const { appsMock } = await import("@/lib/mockData.apps");
    const plan = appsMock.uninstallPlan("kimi");
    expect(plan.command).toBe("npm uninstall -g @moonshot-ai/kimi-code");
    expect(plan.manual.map((item) => item.method)).toEqual(["npm", "pnpm", "yarn", "bun"]);
    expect(appsMock.uninstall("kimi").installed).toBe(false);
    expect(appsMock.checkUpdates()).toEqual([]);
  });

  it("应用升级与卸载的桥接命令名和参数", async () => {
    const calls: Array<{ command: string; args: Record<string, unknown> | undefined }> = [];
    const call = (async (command: string, args?: Record<string, unknown>) => {
      calls.push({ command, args });
      return undefined;
    }) as unknown as Parameters<typeof createAppsApi>[0];
    const api = createAppsApi(call);
    await api.checkManagedAppUpdates();
    await api.checkManagedAppUpdates({ kimi: "C:/Users/me/.bun/bin/kimi.exe" });
    await api.updateManagedApp("kimi");
    await api.updateManagedApp("kimi", "C:/Users/me/.bun/bin/kimi.exe");
    await api.getManagedAppWindowCommand("kimi", "C:/Users/me/.bun/bin/kimi.exe");
    await api.uninstallManagedApp("kimi", "C:/kimi.exe");
    await api.getAppUninstallPlan("kimi", "C:/kimi.exe");
    expect(calls).toEqual([
      { command: "check_managed_app_updates", args: { paths: null } },
      { command: "check_managed_app_updates", args: { paths: { kimi: "C:/Users/me/.bun/bin/kimi.exe" } } },
      { command: "update_managed_app", args: { appId: "kimi", path: null } },
      { command: "update_managed_app", args: { appId: "kimi", path: "C:/Users/me/.bun/bin/kimi.exe" } },
      { command: "get_managed_app_window_command", args: { appId: "kimi", path: "C:/Users/me/.bun/bin/kimi.exe" } },
      { command: "uninstall_managed_app", args: { appId: "kimi", path: "C:/kimi.exe" } },
      { command: "get_app_uninstall_plan", args: { appId: "kimi", path: "C:/kimi.exe" } },
    ]);
  });
});

describe("多副本安装（mock）", () => {
  it("按所选副本生成窗口命令，并拒绝已失效路径", async () => {
    vi.resetModules();
    const { appsMock } = await import("@/lib/mockData.apps");
    const kimi = appsMock.list().find((item) => item.id === "kimi")!;
    expect(kimi.installations).toHaveLength(2);
    const second = kimi.installations[1];
    expect(appsMock.windowCommand("kimi", second)).toContain(second);
    expect(() => appsMock.windowCommand("kimi", "C:/missing/kimi.exe")).toThrow();
    expect(() => appsMock.openWindow("kimi", "C:/missing/kimi.exe")).toThrow();
  });

  it("按所选副本卸载只移除该副本，其它副本保留", async () => {
    vi.resetModules();
    const { appsMock } = await import("@/lib/mockData.apps");
    const kimi = appsMock.list().find((item) => item.id === "kimi")!;
    const [first, second] = kimi.installations;
    const after = appsMock.uninstall("kimi", second);
    expect(after.installed).toBe(true);
    expect(after.installations).toEqual([first]);
    expect(after.path).toBe(first);
  });

  it("按 .bun 副本选择 bun 卸载方案，并支持按副本升级", async () => {
    vi.resetModules();
    const { appsMock } = await import("@/lib/mockData.apps");
    const kimi = appsMock.list().find((item) => item.id === "kimi")!;
    const second = kimi.installations[1];
    expect(appsMock.uninstallPlan("kimi", second).command).toContain("bun remove -g");
    expect(appsMock.update("kimi", second)).toMatchObject({ path: second, localVersion: "2.11.0" });
    expect(() => appsMock.update("kimi", "C:/missing/kimi.exe")).toThrow();
  });
});
