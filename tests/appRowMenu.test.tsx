import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AppRowMenu } from "@/components/AppRowMenu";
import { AppSection } from "@/components/AppList";
import type { ManagedApp } from "@/lib/apps";

const noop = () => {};

describe("已安装行「更多操作」菜单", () => {
  it("桌面版附带副本提示归属并隐藏升级，切回独立副本才显示已匹配的版本", () => {
    const standalone = "C:/bin/opencode.exe";
    const bundled = "C:/desktop/resources/opencode-cli.exe";
    const app: ManagedApp = {
      id: "opencode", name: "OpenCode", category: "opencode", kind: "cli", installed: true,
      path: standalone, version: "2.1.0", methods: [], guideUrl: "", windowCommand: standalone,
      installations: [standalone, bundled], desktopManagedPaths: [bundled],
    };
    const render = (path: string) => renderToStaticMarkup(
      <AppSection
        title="已安装" apps={[app]} selectedInstallations={{ opencode: path }}
        openingId={null} updatingId={null} checkingUpdates={false}
        updates={{ opencode: { appId: app.id, path: standalone, latestVersion: "2.2.0", updateAvailable: true } }}
        hiddenSidebarApps={[]} sidebarCount={2} onInstall={noop} onOpenCategory={noop}
        onOpenWindow={noop} onShowWindowCommand={noop} onUpdate={noop} onUninstall={noop}
        onSelectInstallation={noop} onToggleSidebar={noop}
      />,
    );
    const desktopRow = render(bundled);
    expect(desktopRow).toContain("随 OpenCode Desktop 安装");
    expect(desktopRow).toContain("打开终端");
    expect(desktopRow).not.toContain("2.1.0");
    expect(desktopRow).not.toContain("2.2.0");
    const standaloneRow = render(standalone);
    expect(standaloneRow).not.toContain("随 OpenCode Desktop 安装");
    expect(standaloneRow).toContain("2.1.0");
    expect(standaloneRow).toContain("2.2.0");
  });

  it("把次要操作收进一个带 aria-haspopup 的菜单按钮", () => {
    const html = renderToStaticMarkup(
      <AppRowMenu
        appName="Kimi Code"
        hasWindowCommand
        hasManage
        canUninstall
        onShowWindowCommand={noop}
        onManage={noop}
        onUninstall={noop}
      />,
    );
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("更多操作（Kimi Code）");
    expect(html).not.toContain('role="menu"');
  });

  it("没有任何次要操作时不渲染按钮", () => {
    const html = renderToStaticMarkup(
      <AppRowMenu
        appName="X"
        hasWindowCommand={false}
        hasManage={false}
        canUninstall={false}
        onShowWindowCommand={noop}
        onManage={noop}
        onUninstall={noop}
      />,
    );
    expect(html).toBe("");
  });
});
