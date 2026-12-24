import { describe, it, expect } from "vitest";
import { translate } from "@/lib/i18n";

/**
 * 词典的结构检查。这些问题在程序里都不报错，只会表现成：英文界面露出中文、界面上显示
 * `settings.foo` 这种键名、星号或花括号原样露出来，而且往往藏在没人点开的角落。
 *
 * 分片用 `import.meta.glob` 自动收集，新增 `i18n.xxx.ts` 不用改这里。以前是手写清单，
 * 有四个分片一直没登记，也就一直没被检查。用 Vite 的 `?raw` 而不是 node:fs 读源码：
 * src 的 tsconfig 面向浏览器，没有 node 类型。
 *
 * 组件里直接写死文字（没有走词条）不在检查范围内，靠复核。
 */
const SOURCES = Object.entries(
  import.meta.glob<string>(["./i18n*.ts", "!./i18n.test.ts"], { query: "?raw", import: "default", eager: true }),
).map(([path, src]) => ({ name: path.slice(2), src: src.replace(/\r\n/g, "\n") }));

/** 每个分片导出的两份字典，名字以 Zh、En 结尾。用来确认分片真的接进了主词典。 */
const CHUNKS = Object.entries(
  import.meta.glob<Record<string, Record<string, string>>>(["./i18n.*.ts", "!./i18n.test.ts"], { eager: true }),
).map(([path, exported]) => {
  const pick = (suffix: string) => Object.entries(exported).find(([name]) => name.endsWith(suffix))?.[1] ?? {};
  return { name: path.slice(2), zh: pick("Zh"), en: pick("En") };
});

/** 按缩进两格的 `"key":` 抽取键名，再按两份字典各自的起始位置分开。写在它们前面的是两种语言共用的名字。 */
function dictKeysOf(name: string, src: string) {
  const zhStart = src.search(/^(?:export )?const (?:\w+Zh|zh)\b/m);
  const enStart = src.search(/^(?:export )?const (?:\w+En|en)\b/m);
  expect(zhStart, `${name} 里应有 zh 字典`).toBeGreaterThanOrEqual(0);
  expect(enStart, `${name} 里应有 en 字典`).toBeGreaterThan(zhStart);
  const all = [...src.matchAll(/^ {2}"([^"]+)":/gm)].map((m) => ({ k: m[1], i: m.index ?? 0 }));
  return {
    zh: all.filter((x) => x.i > zhStart && x.i < enStart).map((x) => x.k),
    en: all.filter((x) => x.i > enStart).map((x) => x.k),
  };
}

function dictKeys() {
  const zh: string[] = [];
  const en: string[] = [];
  for (const s of SOURCES) {
    const k = dictKeysOf(s.name, s.src);
    zh.push(...k.zh);
    en.push(...k.en);
  }
  return { zh, en };
}

describe("i18n 结构判据", () => {
  it("zh 与 en 的键完全对称，且各自无重复键", () => {
    const { zh, en } = dictKeys();
    expect(zh.length, "zh 字典不应为空").toBeGreaterThan(100);

    const zhSet = new Set(zh);
    const enSet = new Set(en);
    expect(zh.filter((k) => !enSet.has(k)), "这些键 zh 有、en 缺（英文界面会露出中文）").toEqual([]);
    expect(en.filter((k) => !zhSet.has(k)), "这些键 en 有、zh 缺").toEqual([]);

    // 重复键：对象字面量里后者静默覆盖前者，改了前一处会「怎么改都不生效」。
    // 跨文件重复同样要抓：分片里重写一条 i18n.ts 已有的 key，展开顺序决定谁生效，
    // 而那个顺序在 i18n.ts 里是隐式的。
    const dup = (a: string[]) => [...new Set(a.filter((k, i) => a.indexOf(k) !== i))];
    expect(dup(zh), "zh 重复键（含跨分片重复）").toEqual([]);
    expect(dup(en), "en 重复键（含跨分片重复）").toEqual([]);
  });

  /**
   * 拆出去的分片必须真的被 `i18n.ts` 展开进主词典。
   *
   * 只校验分片自身的对称性是不够的：一个**没被 import、没被展开**的分片同样能通过
   * 对称性检查，而界面上那一整页词条会全部回退成原始 key。
   */
  it("拆出的词典分片都已接进主词典", () => {
    for (const chunk of CHUNKS) {
      for (const key of Object.keys(chunk.zh)) {
        expect(translate("zh", key), `${chunk.name}: ${key} 未被展开进 zh 主词典`).not.toBe(key);
      }
      for (const key of Object.keys(chunk.en)) {
        expect(translate("en", key), `${chunk.name}: ${key} 未被展开进 en 主词典`).not.toBe(key);
      }
      // 反向判据：空分片会让上面两个循环空转、测试恒绿
      expect(Object.keys(chunk.zh).length, `${chunk.name} 分片不应为空`).toBeGreaterThan(3);
    }
    expect(CHUNKS.length, "一个分片都没收集到").toBeGreaterThan(10);
  });

  it("缺失/未知键有可预期的回退，不渲染空串", () => {
    // 已知键正常取词
    expect(translate("zh", "common.save")).toBeTruthy();
    expect(translate("en", "common.save")).toBeTruthy();
    // 未知键回退到 key 本身而非空串（空串会让按钮变成一个看不见的方块）
    expect(translate("en", "definitely.missing.key")).toBe("definitely.missing.key");
  });

  /**
   * 词条值里不许出现 Markdown 语法。
   *
   * 界面把词条当**纯文本**渲染（全仓没有任何地方对它跑 markdown），所以 `**x**` 会把星号
   * 原样显示给用户。本轮真踩到过：会话页的删除确认框显示成「**此操作不可逆**」，
   * 而它恰恰是最需要用户认真读的那句话。
   *
   * 官网侧有一条同名策略门（`no-markdown-in-i18n-values`），但它只扫 `site/` 的文案 ——
   * 应用侧这条缝此前没人管。剥注释再扫：这些文件的注释里大量使用 `**强调**`。
   */
  it("词条值里不含 Markdown 语法（界面按纯文本渲染）", () => {
    for (const s of SOURCES) {
      const code = s.src
        .replace(/\/\*[\s\S]*?\*\//g, "") // 块注释
        .split("\n")
        .filter((l) => !/^\s*(\/\/|\*)/.test(l)) // 行注释与块注释续行
        .join("\n");
      const hits = [...code.matchAll(/\*\*|\[[^\]\n]*\]\(/g)].map((m) => m[0]);
      expect(hits, `${s.name} 的词条值里有 Markdown 语法（会把符号原样显示给用户）`).toEqual([]);
    }
  });

  it("英文词条按数量选单复数", () => {
    expect(translate("en", "category.noticeTripped", { n: 1 })).toBe("1 key paused");
    expect(translate("en", "category.noticeTripped", { n: 2 })).toBe("2 keys paused");
    expect(translate("en", "sessions.summaryMismatched", { n: "1,204" })).toBe("1,204 point elsewhere");
  });

  it("中文里，值以汉字结尾就不留空格，以英文结尾才留", () => {
    expect(translate("zh", "overview.todo.noKeys", { client: "Claude 桌面端" })).toBe("Claude 桌面端没有启用的 Key，请求会失败");
    expect(translate("zh", "overview.todo.noKeys", { client: "Claude CLI" })).toBe("Claude CLI 没有启用的 Key，请求会失败");
    expect(translate("en", "overview.todo.noKeys", { client: "桌面端" })).toBe("桌面端 has no enabled key, so requests fail");
  });

  it("占位写法正确，两种语言用到的变量相同，也没有 key(s) 这种写法", () => {
    const { zh, en } = dictKeys();
    const names = (text: string) => [...new Set([...text.matchAll(/\{(\w+)[|}]/g)].map((m) => m[1]))].sort().join(",");
    const broken = (text: string) => /[{}]/.test(text.replace(/\{\{\w+\}\}|\{\w+(?:\|[^{|}]*\|[^{|}]*)?\}/g, ""));
    // 请求头那一条是 JSON 示例，本来就带花括号
    expect(zh.filter((key) => key !== "customHeaders.placeholder" && (broken(translate("zh", key)) || broken(translate("en", key))))).toEqual([]);
    expect(en.filter((key) => names(translate("zh", key)) !== names(translate("en", key)))).toEqual([]);
    // 「Timeout (s)」里是「秒」
    expect(en.filter((key) => translate("en", key).includes("(s)") && key !== "balance.timeout")).toEqual([]);
  });
});
