import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { translate } from "../src/lib/i18n";

/**
 * 弹窗、抽屉、小菜单的键盘规则只有一份实现（`useModalLayer` / `PopoverPanel`）。
 *
 * 本仓没有 jsdom，真实的按键行为要在浏览器里看；这里守的是「所有弹层都接在那一份上」：
 * 漏接的表现是静默的 —— 弹窗照样能打开，只是 Tab 会跑到背后、Esc 没反应，或一次 Esc 关掉两层。
 */
const root = join(__dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const code = (path: string) =>
  read(path).replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

function sources(dir = "src"): string[] {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !entry.name.includes(".test.") ? [path] : [];
  });
}

describe("弹层的键盘规则", () => {
  it("声明了 dialog 的地方都接在 useModalLayer 上", () => {
    expect(code("src/components/ui/DialogFrame.tsx")).toContain("useModalLayer(");
    const declaring = sources().filter((path) => /role=(?:"(?:alert)?dialog"|\{[^}]*dialog)/.test(code(path)));
    expect(declaring.length).toBeGreaterThanOrEqual(3);
    const loose = declaring.filter((path) => !/useModalLayer\(|<DialogFrame/.test(code(path)));
    expect(loose, "这些弹窗没有接上共用的键盘规则").toEqual([]);
  });

  it("盖住整页的弹层不自己监听 Esc", () => {
    // 提示气泡与拖动排序也听 Esc，但它们不是弹窗，也不拦截按键。
    const allowed = new Set(["src/lib/useModalLayer.ts", "src/components/ui/Tooltip.tsx", "src/lib/useKeyDrag.ts"]);
    const listening = sources().filter(
      (path) => !allowed.has(path) && /(?:window|document)\.addEventListener\("keydown"/.test(code(path)) && code(path).includes('"Escape"'),
    );
    expect(listening).toEqual([]);
  });

  it("内部控件处理完 Esc 后要拦下它，否则外层弹窗会一起关掉", () => {
    for (const path of ["src/components/ui/Combobox.tsx", "src/components/ui/Popover.tsx", "src/components/ContextWindowInput.tsx"]) {
      const handler = code(path).match(/"Escape"[\s\S]{0,160}/)?.[0];
      expect(handler, `${path} 里没有 Esc 处理`).toBeTruthy();
      expect(handler, `${path} 处理了 Esc 却没有 preventDefault`).toContain("preventDefault()");
    }
  });

  it("菜单和下拉列表都用 PopoverPanel，按钮带上展开状态", () => {
    for (const path of ["src/components/ui/StatusBarPicker.tsx", "src/components/AppRowMenu.tsx", "src/pages/BrainPage.tsx"]) {
      const text = code(path);
      expect(text, path).toContain("<PopoverPanel popover={menu}");
      expect(text, path).toContain("ref={menu.trigger}");
      expect(text, path).toContain("aria-expanded={menu.open}");
      expect(text, path).toMatch(/role="(?:option|menuitem)"/);
    }
  });
});

describe("Key 编辑器不丢掉没保存的内容", () => {
  const editor = code("src/components/KeyEditor.tsx");
  const app = code("src/App.tsx");

  it("关闭按钮、取消按钮、背景和 Esc 走同一个关闭入口", () => {
    expect(editor).toMatch(/useModalLayer\([^,]+, requestClose\)/);
    // onClose 只该出现在「真的关」那几处：直接接到按钮上就绕过了确认。
    expect(editor).not.toMatch(/onClick=\{onClose\}/);
    expect(editor).not.toMatch(/onMouseDown=\{[^}]*onClose\(\)/);
  });

  it("切页、换一条 Key 编辑都先问编辑器", () => {
    for (const entry of ["handleNav", "openAdd", "openEdit", "openDuplicate"]) {
      const body = app.match(new RegExp(`const ${entry} = [\\s\\S]{0,220}`))?.[0];
      expect(body, `App.tsx 里没有 ${entry}`).toBeTruthy();
      expect(body, `${entry} 没有经过 leaveEditor`).toContain("leaveEditor(");
    }
  });

  it("确认框的文案两种语言都有", () => {
    for (const key of ["editor.discardTitle", "editor.discardBody", "editor.discard", "editor.keepEditing"]) {
      for (const lang of ["zh", "en"] as const) expect(translate(lang, key), `${lang} ${key}`).not.toBe(key);
    }
  });
});

describe("快捷键", () => {
  it("快捷键指向的标记真的在页面上", () => {
    const app = code("src/App.tsx");
    const pages = sources().filter((path) => path !== "src/App.tsx").map(code).join("\n");
    for (const marker of ["data-page-add", "data-page-search"]) {
      expect(app, `App 没有用到 ${marker}`).toContain(`[${marker}]`);
      expect(pages.split(marker).length - 1, `没有页面带 ${marker}`).toBeGreaterThanOrEqual(2);
    }
  });
});
