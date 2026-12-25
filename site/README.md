# SynaRoute 官网

[synaroute.mofamilys.com](https://synaroute.mofamilys.com) 的源码。和桌面应用在同一个仓库，但有自己的
`package.json`、依赖和构建产物，改这里不影响应用的构建。和应用共用的只有上一级的 `tailwind.config.js` 和 `src/assets/apps` 里的客户端图标。

## 本地开发

需要 Node 22 以上，以及装好的 Chrome 或 Edge（构建和截图用它，找不到时用环境变量 `CHROME_PATH` 指定）。

| 命令（在 `site/` 里运行） | 做什么 |
|---|---|
| `npm run dev` | 开发服务器，端口 1430 |
| `npm run build` | 完整构建和全部检查，约 15 秒 |
| `npm run preview` | 打开构建好的网站，端口 1430 |
| `npm run review` | 检查每个页面在五种宽度下有没有横向溢出、文字重叠、文字被图片或色块盖住；后面加页面路径会拍长图，见脚本开头的说明 |
| `npm run check` | 只跑词条、字体和文案检查，几秒 |
| `npm run fonts` | 改了中文文案后重新生成标题字体（要联网） |
| `npm run shots` | 重拍程序截图 |
| `npm run icons` | 重新生成网站图标和分享图 |
| `npm run check:seo:live` | 检查线上网站的收录条件 |

开发服务器和预览都不会返回真正的 404 状态，未知网址的表现以构建时的检查为准。

## 构建做了什么

`npm run build` 依次运行下面这些步骤，任何一步不通过就停下。

1. **词条**：`check-i18n.mjs` 检查代码用到的词条两种语言都有、没有多余的，文档标题和词条一致。
2. **标题字体**：`gen-fonts.mjs --check` 检查中文文案用到的字，字体文件里都有。
3. **类型**：`tsc`。
4. **发布数据**：`fetch-releases.mjs` 从 GitHub 取最近 20 个版本，写进页面。取不到时沿用上次的，再没有就让下载按钮指向发布页，不会让构建失败。
5. **两次 Vite 构建**：一份给浏览器，一份给 Node 渲染页面。
6. **Markdown**：`check-markdown.mjs` 确认正文里写的 HTML 标签和可疑链接只会显示成文字。
7. **透明度类**：`check-opacity.mjs` 检查 `bg-x/8` 这类类名真的生成了样式。Tailwind 遇到标度外的数值不报错，只是没有效果。
8. **后处理**：`postbuild.mjs` 生成 `404.html` 和站点地图，核对截图一张不多一张不少，检查有没有用到 Safari 15.0 没有的接口。
9. **预渲染**：`prerender.mjs` 把每个页面渲染成带正文的 HTML，再用浏览器逐个打开，确认脚本接管后内容一个字都不变、没有报错、没有连到站外。
10. **收录条件**：`check-seo.mjs`，见下面的 SEO 一节。
11. **文案和代码规则**：`check-forbidden.mjs`，每条规则为什么存在写在脚本注释里。

仓库根目录的测试另外检查官网：`tests/siteFacts.test.ts` 把客户端、端口、次数、时长和系统要求与程序源码对照，
`tests/colorContrast.test.ts` 计算两种主题的文字对比度，`tests/siteSeo.test.ts` 和 `tests/siteI18n.test.ts` 检查网址归一和词条规则。

## 目录

```
scripts/routes.mjs       全站页面的唯一清单：站点地图、预渲染、检查都读它
src/
├── App.tsx              路由表和换页后的滚动位置
├── entry-server.tsx     预渲染入口
├── config/site.ts       网址、GitHub 地址、邮箱、统计开关
├── data/                客户端、下载平台、文档目录、截图清单
├── i18n/{zh,en}.ts      文案
├── content/{zh,en}/     文档、隐私政策、用户协议（Markdown）
├── lib/                 页面头部、主题、发布数据、Markdown 渲染
├── hooks/               取词、页面头部、最新版本
├── components/home/     首页各段，RoutingDemo 是「断开一条试试」那个能点的演示
├── components/          顶栏、页脚、下载列表和几个小组件
└── pages/               每个页面一个文件
```

## 常见改动

- **改文案**：改 `src/i18n/zh.ts` 和 `en.ts`。值是纯文本，写 `**加粗**` 会原样显示星号。
- **改中文文案**：构建提示字体里缺字时运行 `npm run fonts`，把 `public/fonts` 和 `scripts/fonts-covered.json` 一起提交。标题、按钮和加粗的汉字用自带的思源黑体，只带文案里出现的六百多个字，不到 90 KB。
- **加页面**：`src/App.tsx` 的路由表和 `scripts/routes.mjs` 各加一条。
- **加文档**：上面两处不用动路由表，只改 `routes.mjs` 和 `src/data/docs.ts`，再放好两种语言的 Markdown。
- **程序加了客户端**：改 `src/data/clients.ts`，漏了 `tests/siteFacts.test.ts` 会报错。
- **发了新平台的安装包**：改 `src/data/platforms.ts`，确认 `assetPattern` 能认出 Release 里的文件名，再补 `platform.<id>.*` 和 `hero.*.<id>` 词条。
- **发新版本**：不用改官网。页面打开后会向 GitHub 确认有没有更新的版本。静态页面里的版本号、下载链接和更新日志要重新部署一次才会变：等 Release 公开后，在 Actions 里手动运行 Deploy site，或者推送一个改了 `site/**` 的提交。公开之前部署，写进页面的还是旧版本。
- **程序界面变了**：重拍截图，见下一节。
- **改颜色**：桌面应用的 `src/styles.css` 和这里的 `src/styles.css` 各有一份同样的变量，仓库根目录的 `npm run check:forbidden` 会核对。只有整页的底色 `--page` 和色块 `--tile` 是网站自己的。没有直接引用应用那份，是因为里面的 `body { overflow: hidden }` 会让网页滚不动。
- **客户端图标**：和程序共用 `src/assets/apps`，在 `src/components/ui/AppIcon.tsx` 里登记。
- **改首页大标题或演示的文字**：运行 `npm run icons`，分享图里有同样的内容。
- **改壁纸**：改 `scripts/gen-wallpaper.mjs` 里的颜色或参数后用 Node 运行它，再运行 `npm run icons`，分享图的背景也是它。
- **改品牌图形**：`src/components/ui/Logo.tsx` 和 `scripts/gen-favicon.mjs` 两处一起改，再运行 `npm run icons`。
- **加联网请求、Cookie 或统计**：先改 `src/content/{zh,en}/privacy.md`。

## 程序截图

`public/screenshots/{zh,en}/` 里的图由 `npm run shots` 拍摄：打开程序的浏览器预览，中英两种界面、深浅两种主题各拍一套。
界面是真的，数据是 `src/lib/mockData.showcase.ts` 里专门为截图写的示例，不含真实密钥和账号。

1. 在仓库根目录运行 `npm run dev`（端口 1420）。
2. 在 `site/` 里运行 `npm run shots`。只重拍几张时设置环境变量 `CAPTURE_ONLY=usage,brain`。
3. 看一遍新图再提交。脚本遇到报错页面会停下，英文界面里出现中文会提醒；没看到「模拟数据」标记也会停下，因为画面里可能是真实数据。

要增减截图，改 `src/data/screenshots.ts`、脚本里的 `NAV` 和 `screens.<id>.*` 词条。

## 外观

颜色、字体、图标和程序是同一套，规则见 `docs/03-UIUX设计文档.md` 第 3 节。网站照着产品页来排，字更大、留白更多：

- 整页是白底，深色是纯黑。内容放在灰色的大圆角块里（`.tile`），块不画边线，里面的演示和插图用白色小块；表格和列表只用细线隔开。
- 程序截图摆在壁纸上（`.stage` 加 `.wallpaper`），几乎占满屏幕宽度。每张截图的背景颜色跟着程序里那个页面的图标走，写在 `src/data/screenshots.ts` 的 `hue`。手机上放大到能看清字，窗口从右边伸出屏幕。
- 标题很大、靠左；只有首屏、截图和下载这几段居中。色块里的说明把开头几个字写成标题的颜色，后面接灰字（`.statement`）。
- 实心紫色只给主按钮，以及演示和插图里选中的那一项。其余按钮是灰底胶囊（`.quiet`），顶栏的「下载」是黑底白字，深色里反过来。
- 只用常规和 600 两种字重。600 的汉字来自 `title.woff2`，常规的汉字用访客系统里的字体，不下载。
- 更新日志的内容来自 GitHub，事先不知道有哪些字，所以那里的标题用系统字体（`.prose-notes`）。
- 居中的中文说明只在标点处换行（`.clauses`、`.lead`）；数字和后面的单位不拆开，由 `useT` 处理。
- Windows 开着对比度主题时，系统会换掉所有自定义颜色，只靠底色画出来的图形会消失。`src/styles.css` 最后一段用系统颜色把它们重画，色块和按钮描一圈线，主按钮和选中的用系统的选中色。新加这类图形时在那里补上，漏了的话仓库根目录的 `tests/forcedColors.test.tsx` 会报错。
- 自己会动的只有首屏的窗口，它随着往下滚动升上来；演示点了才动。系统设置了「减少动态效果」时直接显示结果。

## 部署

推送到 `master` 并且改了 `site/**` 时，`.github/workflows/deploy-site.yml` 自动构建并发布到 GitHub Pages，发布后再检查一遍线上网址。也可以在 Actions 里手动运行。

仓库设置只需要做一次：Settings → Pages 的 Source 选 GitHub Actions，Custom domain 填 `synaroute.mofamilys.com` 并勾选 Enforce HTTPS；域名商处加一条 CNAME，`synaroute` 指向 `engineemomo.github.io`。`public/CNAME` 不能删，少了它每次部署都会清掉自定义域名。

换域名时一起改：`scripts/routes.mjs` 的 `SITE_URL`、`src/config/site.ts` 的 `url`、`public/CNAME`、`public/robots.txt`，以及 `index.html` 里的默认标签。

## SEO / 预渲染 / sitemap（收到 Google「站点地图 404」先读这一节）

规则：

- 根网址 `/` 直接返回完整的英文首页，不跳转，canonical 是 `/en`。不加 meta refresh，不用脚本跳转，也不按浏览器语言跳转。
- 规范网址不带扩展名和结尾斜杠。带斜杠、`.html`、`/index.html` 的写法显示同一个页面，canonical 指向规范网址。
- 每个页面写成 `<路由>.html` 和 `<路由>/index.html` 两份，GitHub Pages 怎么解析都返回 200。
- 未知网址保留原样，返回真正的 404，带 `noindex`，没有 canonical。
- 每页页脚有到另一种语言同一页的普通链接，关掉 JavaScript 也能从 `/` 走到每一个页面。
- 站点地图只列规范网址，不列 `/`，也不写 `lastmod`（构建日期不代表内容更新的日期）。

这些都由构建里的 `prerender.mjs` 和 `check-seo.mjs` 检查，部署后 `check-live-seo.mjs` 用同一套规则检查线上。不要为了让构建通过而删掉检查。

收到 Search Console 报告时，先看线上，别急着改代码：

1. 从报告里导出具体网址，保留协议、主机和路径。`mofamilys.com` 是整个域名的资源，报告里可能是别的主机。
2. 运行 `npm run check:seo:live`。单个网址用 `curl -s -o /dev/null -w "%{http_code}" -A "Googlebot/2.1" <网址>` 看状态，再看返回的正文、canonical 和 robots。返回 200 只说明能打开，不代表能收录。
3. 按原因处理：
   - **未找到（404）**：先确认现在是不是真的 404。报告会滞后，曾经有一次全部网址线上都正常，报告说的是旧数据。
   - **重定向错误**：`curl -sS -L -D - -o /dev/null --max-redirs 10 "<网址>"`，逐跳看 `Location`。
   - **已发现，尚未编入索引**：确认它在站点地图里，也能从首页的链接走到。
   - **已抓取，尚未编入索引**：用「测试实际网址」看 Google 看到的正文，再看它选了哪个规范网址。
4. 确认线上没问题后，在 Search Console 里对 `/zh` 和 `/en` 请求编入索引。什么时候收录由 Google 决定，不承诺时间。

## 文案准则

- 只写代码里能核对的事实。不写「绝对安全」，不编用户数、下载量、评价和审计。
- 仓库公开，但没有 LICENSE 文件，所以写「源码公开」，不写「开源」。
- 按钮写清楚点了会发生什么，同一件事从头到尾用同一个叫法。
