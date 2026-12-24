import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * 配色的对比度。数值直接取自两份样式表，改了颜色这里会重新计算。
 * 文字要求 4.5:1，线条、图标和控件边框要求 3:1（WCAG 2.2 AA）。
 */
type Rgb = [number, number, number];

const varsOf = (path: string, selector: string): Record<string, string> => {
  const css = readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const block = css.match(new RegExp(`${selector.replace(".", "\\.")}\\s*\\{([^}]*)\\}`));
  return Object.fromEntries([...(block?.[1] ?? "").matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
};

const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const over = (fg: Rgb, bg: Rgb, alpha: number) => fg.map((c, i) => c * alpha + bg[i] * (1 - alpha)) as Rgb;

const SURFACES = ["background", "surface", "surface-hover", "group"];
/** 只有一边有的底色：应用的窗口和弹窗分组，官网的整页和色块。 */
const OWN_SURFACES = ["window", "dialog-group", "page", "tile"];
const STATES = ["primary", "success", "warning", "danger", "info"];

describe.each(["src/styles.css", "site/src/styles.css"])("%s 的配色", (path) => {
  describe.each([
    ["浅色", ":root"],
    ["深色", ".dark"],
  ])("%s", (_theme, selector) => {
    // 深色只写与浅色不同的项，没写的沿用 :root。
    const vars = { ...varsOf(path, ":root"), ...varsOf(path, selector) };
    const color = (name: string): Rgb => {
      const parts = (vars[name] ?? "").split(/\s+/).map(Number);
      expect(parts, `${path} 的 ${selector} 里 --${name} 应是三个数字`).toHaveLength(3);
      expect(parts.every(Number.isFinite), `--${name} 不是数字：${vars[name]}`).toBe(true);
      return parts as Rgb;
    };

    it.each(["text-primary", "text-secondary", "text-muted", ...STATES.map((s) => `${s}-text`)])("--%s 在每种底色上都能看清", (name) => {
      const own = OWN_SURFACES.filter((surface) => surface in vars);
      expect(own, `${path} 应有两种自己的底色`).toHaveLength(2);
      for (const bg of [...SURFACES, ...own]) {
        const ratio = contrast(color(name), color(bg));
        expect(ratio, `--${name} 在 --${bg} 上只有 ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
      }
    });

    it.each(STATES)("--%s-text 写在自己的 12%% 底纹上也能看清", (state) => {
      for (const bg of ["background", "surface"]) {
        const ratio = contrast(color(`${state}-text`), over(color(state), color(bg), 0.12));
        expect(ratio, `--${state}-text 在 ${bg} 的底纹上只有 ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
      }
    });

    // 提醒的底色是一个单独的实色（官网没有这种提醒条，不定义它）。
    it.runIf("warning-soft" in vars).each(["text-primary", "text-secondary", "warning-text"])("--%s 写在提醒的底色上能看清", (name) => {
      const ratio = contrast(color(name), color("warning-soft"));
      expect(ratio, `--${name} 在 --warning-soft 上只有 ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
    });

    it.each([
      ["primary-foreground", "primary-solid"],
      ["primary-foreground", "primary"],
      ["primary-foreground", "primary-deep"],
      ["danger-foreground", "danger"],
    ])("--%s 压在实心的 --%s 上能看清", (fg, bg) => {
      expect(contrast(color(fg), color(bg))).toBeGreaterThanOrEqual(4.5);
    });

    it.each(["border-strong", ...STATES])("--%s 画的线和控件边框能看清", (name) => {
      for (const bg of ["background", "surface"]) {
        const ratio = contrast(color(name), color(bg));
        expect(ratio, `--${name} 在 --${bg} 上只有 ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(3);
      }
    });
  });
});
