import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseChannels } from "@/lib/titleBar";

const read = (path: string) => readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), "utf8").replace(/\r\n/g, "\n");

describe("标题栏跟窗口同色", () => {
  it("只认三个 0 到 255 的整数", () => {
    expect(parseChannels(" 239 239 244 ")).toEqual([239, 239, 244]);
    for (const value of ["", "#EFEFF4", "239 239", "239 239 256", "239 239 -1", "239 239 1.5", "239 239 244 / 0.5"]) {
      expect(parseChannels(value), value).toBeNull();
    }
  });

  // 变量换一种写法，标题栏就会悄悄变回系统的灰色，不报错。
  it("浅色和深色的窗口底色都取得出来，而且不是同一个颜色", () => {
    const colors = [...read("src/styles.css").matchAll(/^\s*--window: ([^;]+);/gm)].map((match) => parseChannels(match[1]));
    expect(colors).toHaveLength(2);
    expect(colors).not.toContain(null);
    expect(colors[0]).not.toEqual(colors[1]);
  });

  it("换主题时会去染标题栏，命令也注册了", () => {
    expect(read("src/store.ts")).toMatch(/classList\.toggle\("dark", isDark\);\s*void syncTitleBar\(isDark\);/);
    const registered = read("src-tauri/src/lib.rs");
    expect(registered.slice(registered.indexOf("generate_handler!["))).toContain("title_bar::tint_title_bar,");
  });
});
