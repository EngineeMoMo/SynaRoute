import { afterEach, describe, expect, it, vi } from "vitest";

const plugin = vi.hoisted(() => ({ open: vi.fn(async () => {}) }));
const api = vi.hoisted(() => ({ openExternalUrl: vi.fn(async () => {}) }));
vi.mock("@tauri-apps/plugin-shell", () => plugin);
vi.mock("@/lib/bridge", () => ({ api }));

import { openExternalUrl } from "@/lib/openExternal";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("打开网页", () => {
  // Linux 上插件启动的浏览器会拿到 AppImage 里的旧版库，所以由后端来开；另外两个系统照旧。
  it.each([
    ["Win32", plugin.open, api.openExternalUrl],
    ["MacIntel", plugin.open, api.openExternalUrl],
    ["Linux x86_64", api.openExternalUrl, plugin.open],
  ])("%s", async (platform, used, unused) => {
    vi.stubGlobal("navigator", { platform });
    await openExternalUrl(" https://synaroute.com/zh ");
    expect(used).toHaveBeenCalledExactlyOnceWith("https://synaroute.com/zh");
    expect(unused).not.toHaveBeenCalled();
  });

  it("只开网址", async () => {
    for (const platform of ["Win32", "Linux x86_64"]) {
      vi.stubGlobal("navigator", { platform });
      for (const other of ["", "file:///etc/passwd", "synaroute://import"]) {
        await expect(openExternalUrl(other)).rejects.toThrow("拒绝打开");
      }
    }
    expect(plugin.open).not.toHaveBeenCalled();
    expect(api.openExternalUrl).not.toHaveBeenCalled();
  });
});
