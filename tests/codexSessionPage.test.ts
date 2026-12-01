// 会话页的两条跨语言判据。**编译器管不到这两条缝，而分叉的表现都是静默的。**
//
// 本仓已在同一类接线盲区上栽过十几次（`route_meta` / `lan_guard` 的 peer /
// `log_rotate` 的写线程 / `key_flags` 的 checkbox …）：Rust 侧的行为用例直调函数、
// 照样全绿，而前端那一行改坏了就是缺陷本体。

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { sessionsEn, sessionsZh } from "@/lib/i18n.sessions";
import { chooseKnownTarget } from "@/pages/CodexSessionsPage";
import type { CodexProviderTargetList } from "@/types";

const page = readFileSync("src/pages/CodexSessionsPage.tsx", "utf8");
const rustOps = readFileSync("src-tauri/src/tools/codex_session_ops.rs", "utf8");

/** 剥掉 `//` 行注释：判据说「代码里必须/不许出现某形态」，那就只能看代码。 */
const code = (src: string) =>
  src
    .split("\n")
    .filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*"))
    .join("\n");

describe("会话页与后端的两处契约", () => {
  it("同步目标只能从后端真实候选里选，不得留下空白但可写的幽灵值", () => {
    const base: CodexProviderTargetList = {
      current: "openai",
      ours: "synaroute",
      prefs: { autoSyncDisabled: false, lastTarget: "stale-provider" },
      targets: [
        { id: "openai", sources: ["config"], isCurrent: true, available: true },
        { id: "relay", sources: ["rollout"], isCurrent: false, available: false },
      ],
    };
    expect(chooseKnownTarget(base, "also-stale")).toBe("openai");
    expect(chooseKnownTarget({ ...base, prefs: { ...base.prefs, lastTarget: "relay" } }, "")).toBe(
      "openai",
    );
    expect(chooseKnownTarget({ ...base, targets: [] }, "")).toBe("");
    expect(chooseKnownTarget({ ...base, targets: base.targets.map((option) => ({ ...option, available: false })) }, "openai")).toBe("");
  });

  it("SynaRoute 可用时默认同步目标优先选择它", () => {
    const options: CodexProviderTargetList = {
      current: "openai",
      ours: "synaroute",
      prefs: { autoSyncDisabled: false, lastTarget: "openai" },
      targets: [
        { id: "openai", sources: ["config"], isCurrent: true, available: true },
        { id: "synaroute", sources: ["config"], isCurrent: false, available: true },
      ],
    };
    expect(chooseKnownTarget(options, "")).toBe("synaroute");
    expect(chooseKnownTarget(options, "openai")).toBe("openai");
  });

  /**
   * 🔴 「指向别处」这个数字只能有**一个**来源。
   *
   * 后端 `view::enrich` 逐行判定并累加 `stats.mismatched`，前端必须直接用它。前端自己再
   * `rows.filter(...)` 算一遍的话，两处口径迟早漂移，而漂移的表现是「表头说 3 条指向别处、
   * 表里只标红 1 行」—— 用户不知道该信哪个，而两个数字都看起来像是真的。
   */
  it("统计数字取自后端，前端不许自己再算一遍", () => {
    const src = code(page);
    expect(src, "必须直接用后端算好的那个数字").toContain("data?.stats.mismatched");
    expect(src, "「模型已失效」的条数同理").toContain("data?.stats.modelGone");
    expect(src).toContain("<SessionBrowser data={data}");
    expect(src.split(".provider !== data.currentProvider").length - 1).toBe(0);
  });

  /**
   * 🔴 「立刻同步」**必须先弹确认**，不许直接落盘。
   *
   * 它改的是用户的对话文件，而同步目标现在是个可以任选的下拉（能指向任何 provider id）——
   * 误操作的代价比只有「同步到 synaroute」那一版高得多。本仓刚在大脑聚合那轮定下同一条纪律：
   * 让用户确认的必须是他看到的那份（那里为此把落盘拆成了 Phase2a 预览 + Phase2b 写入）。
   *
   * 判据钉「按钮点的是 setConfirmingSync，而 api.syncCodexSessions 只在确认那一步被调」——
   * 少了确认框的表现不是报错，而是**点一下就改了几百个文件**。
   */
  it("立刻同步必须经确认框，按钮本身不许直接调后端", () => {
    const src = code(page);
    expect(src, "同步按钮应当只是打开确认框").toContain("onClick={() => setConfirmingSync(true)}");
    // `doSync` 里那一处是唯一的调用点，且它由确认按钮触发。
    expect(src.split("api.syncCodexSessions(").length - 1, "同步只能有一个调用点").toBe(1);
    expect(src, "确认按钮才是真正执行的那个").toContain("onClick={() => void doSync()}");
    for (const key of ["sessions.syncConfirmTitle", "sessions.syncConfirmOk"]) {
      expect(src, `确认框缺 ${key}`).toContain(key);
    }
  });

  it("willChange 为 0 时也披露本地索引清理与备份", () => {
    for (const [lang, dict] of [
      ["zh", sessionsZh],
      ["en", sessionsEn],
    ] as const) {
      const none = dict["sessions.syncConfirmNone"];
      expect(none, `${lang} 不能把 cleanup-only 说成无动作`).toMatch(/本地侧栏的索引|local sidebar entries/);
      expect(none, `${lang} 必须披露写库前备份`).toMatch(/备份|back(?:up|ing up)/i);
      expect(none, `${lang} 必须披露不删对话文件`).toMatch(/不(?:会)?删除|does not delete/i);
    }
  });

  it("同步确认数量跟随当前筛选结果", () => {
    expect(code(page)).toContain("data.page.filteredTotal");
    expect(code(page)).toContain("data.page.providerCounts[target]");
  });

  it("provider 同步与 ID 修复的确认文案明确分开", () => {
    for (const dict of [sessionsZh, sessionsEn]) {
      for (const key of ["sessions.syncConfirmBody", "sessions.syncConfirmNone"] as const) {
        expect(dict[key]).toMatch(/退出 Codex|quit Codex/);
        expect(dict[key]).toMatch(/不修复工具 ID|不会执行工具 ID 修复|does not repair tool IDs|or repair tool IDs/);
      }
      expect(dict["sessions.repair.hint"]).toContain("call_id");
      expect(dict["sessions.repair.confirm"]).toMatch(/独立备份|independent backup/);
      expect(dict["sessions.repair.confirm"]).toMatch(/不撤销|does not undo/);
    }
  });

  it("修复入口先扫描后确认，并显示进度、跳过原因和备份路径", () => {
    const panel = readFileSync("src/components/SessionIdRepairPanel.tsx", "utf8");
    expect(page).toContain("<SessionIdRepairPanel");
    expect(panel).toContain("api.previewCodexSessionIdRepair(update)");
    expect(panel).toContain("api.applyCodexSessionIdRepair(token, update)");
    expect(panel).toContain("preview?.files.length");
    expect(panel).toContain("inFlight.current");
    expect(panel).toContain("result.backupDir");
    expect(panel).toContain("preview.issues");
    expect(panel).toContain("<SessionMaintenanceProgress");
    expect(page).toContain("disabled={!o.available}");
    const bridge = readFileSync("src/lib/bridge.ts", "utf8");
    expect(bridge).toContain("onProgress: channel");
  });

  /**
   * 🔴 确认框里承诺的备份目录，必须**就是后端真的写进去的那个**。
   *
   * 删除是本应用唯一会主动删用户对话记录的地方，而这句文案是用户判断「删错了还能不能救」
   * 的唯一依据。后端把目录名改了而文案没跟上，用户会去一个不存在的目录里找他的对话 ——
   * 同本仓「摘掉一个信息源时必须把所有指向它的指路文案一起改」那条（401 响应体指向日志页，
   * 而令牌已经只剩指纹）。
   */
  it("删除确认文案里的备份目录与 Rust 侧一致", () => {
    const m = /const BACKUP_KIND: &str = "([^"]+)"/.exec(rustOps);
    expect(m, "没从 codex_session_ops.rs 解析到 BACKUP_KIND —— 判据空转了，先修解析").not.toBe(
      null,
    );
    const kind = m![1];
    for (const [lang, dict] of [
      ["zh", sessionsZh],
      ["en", sessionsEn],
    ] as const) {
      expect(dict["sessions.confirmBody"], `${lang} 的删除确认文案没提备份目录 ${kind}`).toContain(
        kind,
      );
    }
  });

  /**
   * 五个新命令都要在前端真的被调到。
   *
   * 策略门 `invoke-command-must-exist` 查的是「前端调的名字在 Rust 有定义」（正向），
   * Rust 侧那条 `the_sync_commands_must_be_registered_in_the_handler_list` 查的是注册。
   * 两者都不管**页面有没有真的接上按钮** —— 而「后端做好了、界面上点不到」这个形态本仓
   * 也发生过（`headers_json` 是纯后端死字段，文档却写着「Key 编辑器里那个输入框」）。
   */
  it("同步与索引清理的入口真的接在页面上", () => {
    const src = code(page);
    for (const fn of [
      "listCodexProviderTargets",
      "syncCodexSessions",
      "setCodexSessionAutoSync",
      "auditCodexSessionIndex",
      "pruneCodexSessionIndex",
    ]) {
      expect(src, `${fn} 没有任何调用点 —— 后端做好了但界面上点不到`).toContain(`api.${fn}(`);
    }
  });

  it("刷新按钮必须显示进行中状态并锁住重复点击", () => {
    // 忙态/转圈/最短时长/禁用锁现在收在共享 `RefreshButton` 里（见
    // tests/refreshButton.test.ts）。本页只需把它接上、并传对两条文案 ——
    // 判据钉**性质**（用了共享按钮 + 传对 label），不钉早先那份手写 JSX 的字面量。
    const src = code(page);
    expect(src, "刷新必须走共享的 RefreshButton，不再各写一份").toContain("<RefreshButton");
    expect(src, "idle 文案").toContain('idleLabel={t("sessions.refresh")}');
    expect(src, "busy 文案").toContain('busyLabel={t("sessions.refreshing")}');
    expect(sessionsZh["sessions.refreshing"]).toBe("刷新中…");
    expect(sessionsEn["sessions.refreshing"]).toBe("Refreshing…");
  });
});
