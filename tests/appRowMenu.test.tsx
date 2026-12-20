import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AppRowMenu } from "@/components/AppRowMenu";

const noop = () => {};

describe("已安装行「更多操作」菜单", () => {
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
