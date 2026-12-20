import { describe, expect, it } from "vitest";
import { APP_CATEGORY, APP_NAMES, APP_ORDER, CATEGORY_APP, groupManagedApps, isAppId, visibleSidebarCategories, type ManagedApp } from "@/lib/apps";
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

  it("groupManagedApps 按 installed 分组且不丢行", () => {
    const list = [app("claude", true), app("codex", false), app("kimi", true)];
    const grouped = groupManagedApps(list);
    expect(grouped.installed.map((a) => a.id)).toEqual(["claude", "kimi"]);
    expect(grouped.notInstalled.map((a) => a.id)).toEqual(["codex"]);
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
    expect(appsMock.update("kimi").version).toBe("2.11.0");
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
    await api.updateManagedApp("kimi");
    await api.uninstallManagedApp("kimi", "C:/kimi.exe");
    await api.getAppUninstallPlan("kimi", "C:/kimi.exe");
    expect(calls).toEqual([
      { command: "check_managed_app_updates", args: undefined },
      { command: "update_managed_app", args: { appId: "kimi" } },
      { command: "uninstall_managed_app", args: { appId: "kimi", path: "C:/kimi.exe" } },
      { command: "get_app_uninstall_plan", args: { appId: "kimi", path: "C:/kimi.exe" } },
    ]);
  });
});
