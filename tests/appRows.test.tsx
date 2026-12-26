import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppSection } from "@/components/AppList";
import * as popover from "@/components/ui/Popover";
import { installationVersion, isDesktopCopy, lacksCommandLine, openclawUninstallHint, recordUpdated, updateForInstallation, withoutBroken, type AppUpdateInfo, type ManagedApp } from "@/lib/apps";
import { appsMock } from "@/lib/mockData.apps";
import { UninstallDialog } from "@/pages/AppsPage";

const noop = () => {};
const CLI = String.raw`C:\npm\codex.cmd`;
const DESKTOP = String.raw`C:\Program Files\WindowsApps\OpenAI.Codex_26.1218.6710.0_x64__2p2nqsd0c76g0`;

function codex(...installations: string[]): ManagedApp {
  const path = installations[0] ?? null;
  return {
    id: "codex", name: "Codex", category: "codex", kind: "cli", methods: [], guideUrl: "",
    installed: path !== null,
    path,
    version: path === null ? null : path === CLI ? "0.98.0" : "26.1218.6710",
    windowCommand: path && `cmd /c ${path}`,
    installations,
    desktopCopies: installations.includes(DESKTOP) ? [{ path: DESKTOP, version: "26.1218.6710" }] : [],
  };
}

function render(app: ManagedApp, selected?: string, update?: AppUpdateInfo): string {
  return renderToStaticMarkup(
    <AppSection
      title="已安装" apps={[app]} selectedInstallations={selected ? { [app.id]: selected } : {}}
      openingId={null} updatingId={null} checkingUpdates={false}
      updates={update ? { [app.id]: update } : {}} hiddenSidebarApps={[]} sidebarCount={2}
      onInstall={noop} onOpenCategory={noop} onOpenWindow={noop} onShowWindowCommand={noop}
      onUpdate={noop} onUninstall={noop} onSelectInstallation={noop} onToggleSidebar={noop}
    />,
  );
}

describe("Codex 一行同时管命令行版和桌面版", () => {
  // 「更多」菜单点开才渲染，这里让它一直开着，才看得到里面有哪些项。
  beforeEach(() => {
    vi.spyOn(popover, "usePopover").mockReturnValue({ open: true, trigger: { current: null }, toggle: noop, close: noop });
  });
  afterEach(() => vi.restoreAllMocks());

  it("只装了桌面版：显示版本、能打开，升级和卸载不在这里，仍能装命令行版", () => {
    const row = render(codex(DESKTOP));
    expect(row).toContain("26.1218.6710");
    expect(row).toContain("打开窗口");
    expect(row).toContain("这是桌面版");
    expect(row).toContain("安装命令行版");
    expect(row).not.toContain("打开终端");
    expect(row).not.toContain("处安装");
    expect(row).not.toContain("卸载</button>");
  });

  it("两种都装了：默认操作命令行版，切到桌面版后按桌面版处理", () => {
    const app = codex(CLI, DESKTOP);
    const update = { appId: app.id, path: CLI, localVersion: "0.98.0", latestVersion: "0.99.0", updateAvailable: true };

    const cli = render(app, undefined, update);
    expect(cli).toContain("发现 2 处安装");
    expect(cli).toContain(`桌面版：${DESKTOP}`);
    expect(cli).toContain(`${CLI}（默认）`);
    expect(cli).toContain("0.98.0");
    expect(cli).toContain("0.99.0");
    expect(cli).toContain("打开终端");
    expect(cli).toContain("卸载</button>");
    expect(cli).not.toContain("这是桌面版");
    expect(cli).not.toContain("安装命令行版");

    const desktop = render(app, DESKTOP, { ...update, path: DESKTOP });
    expect(desktop).toContain("26.1218.6710");
    expect(desktop).toContain("打开窗口");
    expect(desktop).toContain("这是桌面版");
    expect(desktop).not.toContain("0.98.0");
    expect(desktop).not.toContain("0.99.0");
    expect(desktop).not.toContain("卸载</button>");
  });

  it("纯桌面应用装了两份：各显示各的版本，不加「桌面版」字样", () => {
    const [store, setup] = [String.raw`C:\Program Files\WindowsApps\Claude`, String.raw`D:\Claude\Claude.exe`];
    const claude: ManagedApp = {
      ...codex(store, setup), id: "claude-desktop", name: "Claude Desktop", kind: "desktop", version: "20.3155.1",
      desktopCopies: [{ path: store, version: "20.3155.1" }, { path: setup, version: "1.2.0" }],
    };
    expect(render(claude)).toContain("20.3155.1");
    const second = render(claude, setup);
    expect(second).toContain("1.2.0");
    expect(second).not.toContain("20.3155.1");
    expect(second).toContain("打开窗口");
    expect(second).not.toContain("桌面版");
    expect(second).not.toContain("安装命令行版");
  });

  it("命令行版有没有装，不受桌面版影响", () => {
    expect(lacksCommandLine(codex())).toBe(true);
    expect(lacksCommandLine(codex(DESKTOP))).toBe(true);
    expect(lacksCommandLine(codex(CLI))).toBe(false);
    expect(lacksCommandLine(codex(CLI, DESKTOP))).toBe(false);
    expect(lacksCommandLine({ ...codex(DESKTOP), kind: "desktop" })).toBe(false);

    const both = codex(CLI, DESKTOP);
    expect([CLI, DESKTOP, null].map((path) => isDesktopCopy(both, path))).toEqual([false, true, false]);
    expect([CLI, DESKTOP, "C:/other"].map((path) => installationVersion(both, path))).toEqual(["0.98.0", "26.1218.6710", null]);
    const update = { appId: both.id, path: DESKTOP, latestVersion: "9.9.9", updateAvailable: true };
    expect(updateForInstallation(both, DESKTOP, update)).toBeUndefined();
  });

  it("装命令行版时只找到桌面版，不能报安装成功", () => {
    const page = readFileSync("src/pages/AppsPage.tsx", "utf8");
    const handler = page.slice(page.indexOf("const handleInstalled"), page.indexOf("const handleSelectInstallation"));
    expect(handler).toContain("apps.installSuccess");
    expect(handler).toContain("lacksCommandLine(updated)");
  });
});

describe("跑不起来的副本", () => {
  const HEALTHY = String.raw`C:\npm\claude.cmd`;
  const BROKEN = String.raw`C:\nvm\v22.9.0\claude.cmd`;
  const HINT = "一运行就报错";
  const claude = (rest: Partial<ManagedApp>): ManagedApp => ({
    ...codex(HEALTHY, BROKEN), id: "claude", name: "Claude Code", category: "claude-cli", version: "2.1.352", broken: false, ...rest,
  });

  it("切过去检查更新后，说明它坏了，版本是安装记录里的，并且能升级", () => {
    const update: AppUpdateInfo = { appId: "claude", path: BROKEN, localVersion: "2.1.232", latestVersion: "2.1.352", updateAvailable: true, broken: true };
    const row = render(claude({}), BROKEN, update);
    expect(row).toContain(HINT);
    expect(row).toContain(">2.1.232<");
    expect(row).toContain("新版本 2.1.352");
    expect(row).toContain("升级</button>");
    // 切回好的那一处，说明要跟着消失。
    expect(render(claude({}), HEALTHY, update)).not.toContain(HINT);
  });

  it("坏的是默认副本时，不用检查更新就说明", () => {
    const app = claude({ installations: [BROKEN, HEALTHY], path: BROKEN, version: "2.1.232", broken: true });
    expect(render(app)).toContain(HINT);
    expect(render(app, HEALTHY)).not.toContain(HINT);
  });

  it("升级完显示这一处的新版本，不再提示升级，说明消失", () => {
    const before: AppUpdateInfo = { appId: "claude", path: BROKEN, localVersion: "2.1.232", latestVersion: "2.1.352", updateAvailable: true, broken: true };
    const done: AppUpdateInfo = { appId: "claude", path: BROKEN, localVersion: "2.1.352", latestVersion: null, updateAvailable: false, broken: false };
    const { claude: record } = recordUpdated({ claude: before }, done);
    expect(record.latestVersion).toBe("2.1.352");
    // 坏的那处是默认副本时，重新检测的结果还没回来，也不能再说它坏了。
    for (const app of [claude({}), claude({ installations: [BROKEN, HEALTHY], path: BROKEN, version: "2.1.232", broken: true })]) {
      const row = render(app, BROKEN, record);
      expect(row).toContain(">2.1.352<");
      expect(row).not.toContain(HINT);
      expect(row).not.toContain("升级</button>");
    }
    // 单个升级和全部升级都要用后端给的结果。
    const page = readFileSync("src/pages/AppsPage.tsx", "utf8");
    expect(page.split("recordUpdated(previous, updated)")).toHaveLength(3);
  });

  it("版本换了、后面那一步却出了错：新版本和说明都要显示", () => {
    const before: AppUpdateInfo = { appId: "claude", path: HEALTHY, localVersion: "2.1.232", latestVersion: "2.1.352", updateAvailable: true, broken: false };
    const error = "版本已经换成 2.1.352，但升级命令失败（退出码 1）：\nnpm error";
    const { claude: record } = recordUpdated({ claude: before }, { ...before, localVersion: "2.1.352", latestVersion: null, updateAvailable: false, error });
    const row = render(claude({ installations: [HEALTHY], path: HEALTHY }), HEALTHY, record);
    expect(row).toContain(">2.1.352<");
    expect(row).toContain("但升级命令失败（退出码 1）");
    expect(row).not.toContain("升级</button>");
  });

  it("重装后点「重新检测」，旧的说明不留着，别的更新结果不丢", () => {
    const stale: AppUpdateInfo = { appId: "claude", path: BROKEN, localVersion: "2.1.232", latestVersion: "2.1.352", updateAvailable: true, broken: true };
    const other: AppUpdateInfo = { appId: "opencode", latestVersion: "1.19.7", updateAvailable: true, broken: false };
    expect(withoutBroken({ claude: stale, opencode: other })).toEqual({ opencode: other });
    // 按钮要真的走这一步，并且接着重新检测。
    const page = readFileSync("src/pages/AppsPage.tsx", "utf8").replaceAll("\r\n", "\n");
    const rescan = page.split("const handleRescan = useCallback(() => {")[1]?.split("}, [load]);")[0] ?? "";
    expect(rescan).toContain("setUpdates(withoutBroken);");
    expect(rescan).toContain("return load();");
    expect(page).toContain("onRefresh={handleRescan}");
  });

  it("后端两处都用这个字段名", () => {
    for (const [file, name] of [["app_manager.rs", "ManagedApp"], ["app_manager_updates.rs", "AppUpdateInfo"]]) {
      const source = readFileSync(`src-tauri/src/${file}`, "utf8");
      const start = source.indexOf(`pub struct ${name} {`);
      expect(source.slice(start, source.indexOf("\n}", start))).toContain("pub broken: bool,");
    }
  });
});

describe("卸载窗口", () => {
  const windowFor = (rest: Partial<ManagedApp>) =>
    renderToStaticMarkup(<UninstallDialog target={{ app: { ...codex(CLI), ...rest }, path: CLI }} onClose={noop} onUninstalled={noop} />);
  const OPENCLAW = { id: "openclaw", name: "OpenClaw", category: null };

  it("还有别的 OpenClaw 时，说明服务会留着，不让人去移除它", () => {
    const shared = windowFor({ ...OPENCLAW, installations: [CLI, String.raw`C:\nvm\v22.9.0\openclaw.cmd`] });
    expect(shared).toContain("只删这一处的软件包，不动服务");
    expect(shared).toContain("openclaw gateway install --force");
    expect(shared).not.toContain("请先运行标着 OpenClaw 的那条命令");
    expect(windowFor(OPENCLAW)).not.toContain("gateway install");
    // 后端也按「一共装了几处」来定，两边对不上，说明就成了假话。
    const backend = readFileSync("src-tauri/src/app_manager_uninstall.rs", "utf8");
    const plan = backend.split("pub(crate) fn plan_uninstall(")[1]?.split(/\r?\n}/)[0] ?? "";
    expect(plan).toContain("app.installations.len() > 1");
    // 没有 systemd 的 Linux 要在这里分出来。那种系统在别处跑测试时遇不到，只能看代码。
    expect(plan).toContain("!may_have_service(current_platform(), ");
  });

  it("没有 systemd 的 Linux 里不会有后台服务，不说要先移除它", () => {
    const single: ManagedApp = { ...codex(CLI), ...OPENCLAW };
    const { manual } = appsMock.uninstallPlan("openclaw");
    expect(openclawUninstallHint(single, { command: null, manual })).toBe("apps.uninstallOpenclawHint");
    // 后端这时不给「移除服务」那一条。
    expect(openclawUninstallHint(single, { command: null, manual: manual.slice(1) })).toBeNull();
  });

  it("OpenClaw 要先移除后台服务，这一点只在它的窗口里说明", () => {
    const openclaw = windowFor(OPENCLAW);
    // 认不出安装方式时窗口里没有「卸载」按钮，所以这句话不能让人去点它。
    expect(openclaw).toContain("要先移除它再删软件包。自动卸载会按这个顺序来");
    expect(openclaw).toContain("请先运行标着 OpenClaw 的那条命令");
    expect(windowFor({})).not.toContain("后台服务");

    // 说明里提到的那条命令，要真的在手动命令里，并且排在第一条。
    const backend = readFileSync("src-tauri/src/app_manager_uninstall.rs", "utf8");
    const first = backend.split("\n").find((line) => line.includes('m("openclaw", ')) ?? "";
    const service = "openclaw uninstall --service --yes --non-interactive";
    expect(first).toContain(`m("openclaw", "openclaw", "OpenClaw", "${service}", ALL)`);
    // 浏览器预览里也一样，免得说明和看到的命令对不上。
    const demo = appsMock.uninstallPlan("openclaw");
    expect(demo.manual[0]).toEqual({ method: "openclaw", label: "OpenClaw", command: service });
    expect(demo.command).toBe(`${service} && npm uninstall -g openclaw`);
  });
});
