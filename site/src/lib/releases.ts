import { siteConfig } from "@/config/site";
import type { Platform } from "@/data/platforms";

export interface ReleaseAsset {
  name: string;
  size: number;
}

export interface ReleaseInfo {
  version: string;
  publishedAt: string;
  /** 空数组表示不知道有哪些安装包，下载按钮这时指向发布页 */
  assets: ReleaseAsset[];
}

export interface ReleaseNote {
  version: string;
  publishedAt: string;
  /** 渲染好的说明；空串表示这个版本没写说明 */
  html: string;
}

export interface Download {
  href: string;
  size: number;
  /** true 表示没找到对应的安装包，链接指向 GitHub 发布页 */
  isReleasePage: boolean;
}

export function releaseUrl(version: string): string {
  return `${siteConfig.github.releases}/tag/${encodeURIComponent(version)}`;
}

function assetUrl(release: ReleaseInfo, asset: ReleaseAsset): string {
  return `${siteConfig.github.releases}/download/${encodeURIComponent(release.version)}/${encodeURIComponent(asset.name)}`;
}

function find(release: ReleaseInfo, pattern: RegExp): Download | null {
  const asset = release.assets.find(({ name }) => pattern.test(name));
  return asset ? { href: assetUrl(release, asset), size: asset.size, isReleasePage: false } : null;
}

/** 平台的主安装包；找不到时指向发布页，任何时候都有一个能点的入口。 */
export function resolveDownload(platform: Platform, release: ReleaseInfo): Download {
  return (
    find(release, platform.assetPattern) ?? {
      href: siteConfig.github.latestRelease,
      size: 0,
      isReleasePage: true,
    }
  );
}

/**
 * 同平台的其它架构和包格式（Intel 版 dmg、deb、rpm）。
 * 找不到的那一个直接不列：一个指向发布页的「Intel」链接会让人以为点进去就是 Intel 包。
 */
export function resolveExtraDownloads(platform: Platform, release: ReleaseInfo): (Download & { label: string })[] {
  return (platform.extraDownloads ?? []).flatMap(({ label, assetPattern }) => {
    const download = find(release, assetPattern);
    return download ? [{ ...download, label }] : [];
  });
}

/** 比较 `v0.1.130` 这样的版本号，大于 0 表示 a 更新。 */
export function compareVersions(a: string, b: string): number {
  const parts = (version: string) => version.replace(/^v/i, "").split(/[.-]/).map((part) => Number.parseInt(part, 10) || 0);
  const [left, right] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const difference = (left[i] ?? 0) - (right[i] ?? 0);
    if (difference) return difference;
  }
  return 0;
}

/** 只取页面用得到的字段，形状不对就返回 null（接口变了也不会把怪东西画到页面上）。 */
export function parseRelease(raw: unknown): (ReleaseInfo & { body: string }) | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { tag_name, published_at, assets, body, draft, prerelease } = raw as Record<string, unknown>;
  if (typeof tag_name !== "string" || !tag_name || draft === true || prerelease === true) return null;
  return {
    version: tag_name,
    publishedAt: typeof published_at === "string" ? published_at : "",
    body: typeof body === "string" ? body : "",
    assets: Array.isArray(assets)
      ? assets.flatMap((asset: { name?: unknown; size?: unknown } | null) =>
          typeof asset?.name === "string" ? [{ name: asset.name, size: typeof asset.size === "number" ? asset.size : 0 }] : [],
        )
      : [],
  };
}
