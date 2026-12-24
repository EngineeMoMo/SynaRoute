/**
 * 构建前取一次 GitHub 发布数据，让版本号、下载链接、安装包大小和更新日志直接写进页面。
 *
 * 页面打开时就有这些内容，不用等浏览器再去请求；浏览器稍后只确认有没有更新的版本。
 *
 * 取不到时不让构建失败：上次取到的数据还在就沿用，否则页面用应用当前的版本号，
 * 下载按钮指向 GitHub 发布页。CI 会传 GITHUB_TOKEN，匿名请求每小时只有 60 次，
 * 而 Actions 的出口地址是共用的。
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = "EngineeMoMo/SynaRoute";
const COUNT = 20;
const file = join(dirname(fileURLToPath(import.meta.url)), "../node_modules/.cache/synaroute-site/releases.json");

function normalize(release) {
  if (!release || typeof release.tag_name !== "string" || release.draft || release.prerelease) return [];
  return [
    {
      version: release.tag_name,
      publishedAt: release.published_at ?? "",
      name: release.name ?? "",
      body: release.body ?? "",
      assets: (release.assets ?? []).map(({ name, size }) => ({ name, size })),
    },
  ];
}

async function fetchReleases() {
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "synaroute-site-build" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const response = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=${COUNT}`, {
    headers,
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const releases = (await response.json()).flatMap(normalize);
  if (!releases.length) throw new Error("没有取到任何正式版本");
  return releases;
}

try {
  const releases = await fetchReleases();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(releases, null, 1)}\n`, "utf8");
  console.log(`[releases] 已取到 ${releases.length} 个版本，最新 ${releases[0].version}`);
} catch (error) {
  let previous = null;
  try {
    previous = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    /* 没有上次的数据，用应用版本号 */
  }
  console.warn(
    previous
      ? `[releases] ⚠ 没取到发布数据（${error.message}），沿用上次的 ${previous[0]?.version}`
      : `[releases] ⚠ 没取到发布数据（${error.message}），下载按钮会指向 GitHub 发布页`,
  );
}
