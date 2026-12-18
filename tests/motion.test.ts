import { afterEach, describe, expect, it, vi } from "vitest";
import { startViewTransition } from "@/lib/motion";

afterEach(() => vi.unstubAllGlobals());

describe("navigation during a view transition", () => {
  it("can switch clients synchronously without freezing input for a snapshot", () => {
    const start = vi.fn();
    vi.stubGlobal("document", { startViewTransition: start });
    const visited: string[] = [];
    for (const client of ["hermes", "mcode", "codex"]) {
      startViewTransition(() => visited.push(client), { animate: false });
    }
    expect(visited).toEqual(["hermes", "mcode", "codex"]);
    expect(start).not.toHaveBeenCalled();
  });

  it("commits each navigation once in click order even when the first callback starts late", () => {
    let runFirst!: () => void;
    const skipTransition = vi.fn();
    const start = vi.fn((update: () => void) => {
      runFirst = update;
      return { skipTransition, ready: Promise.resolve(), updateCallbackDone: Promise.resolve(), finished: Promise.resolve() };
    });
    vi.stubGlobal("document", { startViewTransition: start });
    const visited: string[] = [];
    startViewTransition(() => visited.push("hermes"));
    startViewTransition(() => visited.push("mcode"));
    expect(skipTransition).toHaveBeenCalledOnce();
    startViewTransition(() => visited.push("codex"), { animate: false });
    runFirst();
    expect(visited).toEqual(["hermes", "mcode", "codex"]);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("keeps navigation working after the browser refuses to start a transition", () => {
    vi.stubGlobal("document", { startViewTransition: () => { throw new Error("unavailable"); } });
    const navigate = vi.fn();
    startViewTransition(navigate);
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it("navigates immediately when reduced motion is requested", () => {
    const start = vi.fn();
    vi.stubGlobal("window", { matchMedia: () => ({ matches: true }) });
    vi.stubGlobal("document", { startViewTransition: start });
    const navigate = vi.fn();
    startViewTransition(navigate);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
  });
});
