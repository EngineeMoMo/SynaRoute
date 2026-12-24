import { useEffect, useState, useSyncExternalStore } from "react";
import builtLatest from "virtual:latest-release";
import { siteConfig } from "@/config/site";
import { stripReleaseBoilerplate } from "@/lib/releaseNotes";
import { compareVersions, parseRelease, type ReleaseInfo, type ReleaseNote } from "@/lib/releases";

/**
 * 页面里的版本数据在构建时就写好了。官网不是每次发版都会重新部署，所以打开首页、下载页和
 * 更新日志时再问一次 GitHub 有没有更新的版本；问不到也不影响使用，照样显示构建时的数据。
 */

/** 等首屏忙完再发请求。 */
const CHECK_DELAY_MS = 800;
const TIMEOUT_MS = 10_000;
/** GitHub 匿名接口每小时只有 60 次，同一个标签页里只问一次。 */
const CACHE_KEY = "synaroute-newer-release";

interface LatestState {
  release: ReleaseInfo;
  /** 请求确实失败过才为 true；还没问、正在问都不算 */
  checkFailed: boolean;
}

const builtState: LatestState = { release: builtLatest, checkFailed: false };
let latest = builtState;
let checking = false;
const listeners = new Set<() => void>();

function publish(next: LatestState) {
  latest = next;
  listeners.forEach((listener) => listener());
}

async function fetchJson(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/vnd.github+json" },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    window.clearTimeout(timer);
  }
}

function readCache(): ReleaseInfo | null {
  try {
    const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) ?? "null") as ReleaseInfo | null;
    return cached && typeof cached.version === "string" && Array.isArray(cached.assets) ? cached : null;
  } catch {
    return null;
  }
}

function adoptIfNotOlder(release: ReleaseInfo) {
  if (compareVersions(release.version, latest.release.version) >= 0) publish({ release, checkFailed: false });
}

async function checkLatest() {
  if (checking) return;
  checking = true;
  const cached = readCache();
  if (cached) {
    adoptIfNotOlder(cached);
    return;
  }
  try {
    const parsed = parseRelease(await fetchJson(siteConfig.github.apiLatestRelease));
    if (!parsed) throw new Error("unexpected payload");
    const { body: _body, ...release } = parsed;
    adoptIfNotOlder(release);
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify(release));
    } catch {
      /* 隐私模式下可能写不进去，下一页再问一次就是了 */
    }
  } catch {
    // 留着机会：换一页再试一次，不把一次网络抖动记到整个会话
    checking = false;
    publish({ ...latest, checkFailed: true });
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 最新版本。第一次渲染一定是构建时的数据，和页面里已有的 HTML 一致。 */
export function useLatestRelease(): LatestState {
  const state = useSyncExternalStore(subscribe, () => latest, () => builtState);
  useEffect(() => {
    const timer = window.setTimeout(() => void checkLatest(), CHECK_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return state;
}

/**
 * 更新日志。构建时已有最近二十个版本，这里只补上构建之后新发布的。
 * 补的内容来自网络，渲染后再过一遍 DOMPurify；没有新版本时连解析器都不会下载。
 */
export function useReleaseNotes(built: ReleaseNote[]): { notes: ReleaseNote[]; checkFailed: boolean } {
  const [newer, setNewer] = useState<ReleaseNote[]>([]);
  const [checkFailed, setCheckFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    const newest = built[0]?.version;

    async function load() {
      const data = await fetchJson(siteConfig.github.apiReleases);
      if (!Array.isArray(data)) throw new Error("unexpected payload");
      const fresh = data
        .map(parseRelease)
        .filter((release) => release !== null)
        .filter((release) => !newest || compareVersions(release.version, newest) > 0);
      if (!fresh.length) return;
      const [{ renderMarkdown }, { default: DOMPurify }] = await Promise.all([
        import("@/lib/markdown"),
        import("dompurify"),
      ]);
      if (!alive) return;
      setNewer(
        fresh.map(({ version, publishedAt, body }) => ({
          version,
          publishedAt,
          html: DOMPurify.sanitize(renderMarkdown(stripReleaseBoilerplate(body), { headingOffset: 1 }).html, {
            ADD_ATTR: ["target"],
          }),
        })),
      );
    }

    const timer = window.setTimeout(() => {
      load().catch(() => {
        if (alive) setCheckFailed(true);
      });
    }, CHECK_DELAY_MS);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [built]);

  return { notes: newer.length ? [...newer, ...built] : built, checkFailed };
}
