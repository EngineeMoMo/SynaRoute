/** 站点名称、链接和联系方式只在这里出现一次。 */

const GITHUB_OWNER = "EngineeMoMo";
const GITHUB_REPO = "SynaRoute";
const repoUrl = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`;
const apiUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}`;

export const siteConfig = {
  name: "SynaRoute",

  /** 换域名时一起改 scripts/routes.mjs 的 SITE_URL、public/CNAME 和 public/robots.txt。 */
  url: "https://synaroute.mofamilys.com",

  github: {
    url: repoUrl,
    releases: `${repoUrl}/releases`,
    latestRelease: `${repoUrl}/releases/latest`,
    issues: `${repoUrl}/issues`,
    /** 匿名可调用，每个 IP 每小时 60 次，所以调用处都要能承受失败。 */
    apiLatestRelease: `${apiUrl}/releases/latest`,
    apiReleases: `${apiUrl}/releases?per_page=20`,
  },

  author: {
    name: GITHUB_OWNER,
    url: `https://github.com/${GITHUB_OWNER}`,
    email: "mhm292117@163.com",
  },

  /** 链接分享图，由 scripts/gen-og.mjs 生成。 */
  ogImage: { zh: "/og-zh.png", en: "/og.png" },

  /** 访问统计默认关闭：两项都填了才会加载脚本。启用前先改隐私政策。 */
  analytics: {
    scriptUrl: "",
    websiteId: "",
  },
} as const;
