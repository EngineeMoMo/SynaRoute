/**
 * 官网写出来的事实，逐条和程序代码核对。
 *
 * 官网和程序各自发布，程序改了规则、加了客户端，官网不会报错，只会一直写着旧说法。
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { clients } from "../site/src/data/clients";
import { en } from "../site/src/i18n/en";
import { zh } from "../site/src/i18n/zh";

const read = (path: string) => readFileSync(join(__dirname, "..", path), "utf8");

/** 取出 Rust 里的一个数字常量，去掉分隔用的下划线。 */
function constant(file: string, pattern: RegExp): number {
  const value = read(file).match(pattern)?.[1];
  if (!value) throw new Error(`${file} 里找不到 ${pattern}，常量改名后要更新这个测试`);
  return Number(value.replace(/_/g, ""));
}

/** 这些词条和文档都必须出现这几个数。用词边界匹配，免得 60 被 160 顶替。 */
function expectNumbers(texts: Record<string, string>, numbers: number[]) {
  for (const [name, text] of Object.entries(texts)) {
    for (const number of numbers) {
      expect(new RegExp(`(?<!\\d)${number}(?!\\d)`).test(text), `${name} 应该写着 ${number}：${text.slice(0, 120)}`).toBe(true);
    }
  }
}

describe("支持的客户端", () => {
  const source = read("src-tauri/src/model/category.rs");
  const rows = [...source.matchAll(/^\s*(?:#\[default\] )?(\w+), "([\w-]+)", "([^"]+)", (\d+), (?:true|false), (?:true|false);$/gm)];
  const automatic = source.match(/AUTO_CONFIG: \[Self; \d+\] = \[([^\]]+)\]/)?.[1].match(/Self::(\w+)/g) ?? [];

  it("清单、端口和接入方式与程序一致", () => {
    const app = rows.map(([, variant, id, , port]) => ({
      id,
      port: Number(port),
      automatic: automatic.includes(`Self::${variant}`),
    }));
    expect(app.length).toBeGreaterThan(8);
    expect(automatic.length).toBe(3);
    const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);
    expect(clients.map(({ id, port, automatic: auto }) => ({ id, port, automatic: auto })).sort(byId)).toEqual(app.sort(byId));
  });

  it("名称与程序一致", () => {
    const names = new Map(rows.map(([, , id, name]) => [id, name]));
    for (const { id, name } of clients) {
      expect(id === "claude-desktop" ? zh["board.claudeDesktop"] : name).toBe(names.get(id));
    }
  });

  it("文案里的数量与清单一致", () => {
    expect(zh["board.heading"]).toContain(`${clients.length} 个客户端`);
    expect(zh["docs.clients.title"]).toContain(`${clients.length} 个客户端`);
    expect(clients.length, "英文首页写的是 Eleven clients").toBe(11);
    expect(en["board.heading"]).toMatch(/^Eleven/);
  });
});

describe("换 Key 的规则", () => {
  const health = "src-tauri/src/health.rs";
  const routing = { "zh/routing.md": read("site/src/content/zh/routing.md"), "en/routing.md": read("site/src/content/en/routing.md") };

  it("连续失败几次、停用多久", () => {
    const threshold = constant(health, /BREAKER_THRESHOLD: u32 = (\d+)/);
    const seconds = constant(health, /BREAKER_COOLDOWN_MS: i64 = ([\d_]+)/) / 1000;
    expectNumbers({ zh: zh["features.failover.pause.desc"] }, [threshold, seconds]);
    expectNumbers({ zh: zh["rules.rejected.effect"] }, [threshold]);
    expectNumbers({ zh: zh["rules.rejected.back"], en: en["rules.rejected.back"] }, [seconds]);
    expectNumbers(routing, [threshold, seconds]);
  });

  it("单个模型停用多久", () => {
    const from = constant(health, /MODEL_LOCK_BASE_MS: i64 = ([\d_]+)/) / 60_000;
    const to = constant(health, /MODEL_LOCK_MAX_MS: i64 = ([\d_]+)/) / 60_000;
    expectNumbers({ zh: zh["rules.missing.back"], en: en["rules.missing.back"], ...routing }, [from, to]);
    expectNumbers(routing, [constant(health, /MODEL_LOCK_ESCALATE_AT: usize = (\d+)/)]);
  });

  it("限流最长等多久、多久没有新内容就结束", () => {
    const limit = constant("src-tauri/src/quota_window.rs", /MAX_WINDOW_SECS: i64 = (\d+)/) / 60;
    const idle = constant("src-tauri/src/upstream/stream_idle.rs", /IDLE_LIMIT: Duration = Duration::from_secs\((\d+)\)/);
    expectNumbers({ zh: zh["rules.limited.back"], en: en["rules.limited.back"], ...routing }, [limit]);
    expectNumbers({ zh: zh["features.failover.stall.desc"], en: en["features.failover.stall.desc"], ...routing }, [idle]);
  });
});

describe("联网和系统要求", () => {
  it("隐私政策写的检查更新间隔与程序一致", () => {
    const minutes = constant("src-tauri/src/update_watch.rs", /const POLL: Duration = Duration::from_secs\((\d+) \* 60\)/);
    expectNumbers({ zh: read("site/src/content/zh/privacy.md"), en: read("site/src/content/en/privacy.md") }, [minutes]);
  });

  it("Linux 的系统要求不低于发布时用的构建环境", () => {
    // 在哪个版本的 Ubuntu 上构建，就需要那个版本以上的 glibc
    const runner = read(".github/workflows/release.yml").match(/platform: 'ubuntu-(\d+\.\d+)'/)?.[1];
    expect(runner).toBeTruthy();
    for (const words of [zh, en]) expect(words["platform.linux.requires"].replace(/\u00a0/g, " ")).toContain(`Ubuntu ${runner}`);
  });

  it("macOS 的最低版本与安装包一致", () => {
    const minimum = JSON.parse(read("src-tauri/tauri.conf.json")).bundle.macOS.minimumSystemVersion.split(".")[0];
    for (const words of [zh, en]) expect(words["platform.macos.requires"]).toContain(`macOS ${minimum}`);
  });
});
