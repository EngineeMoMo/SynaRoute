import appConfig from "../tailwind.config.js";

/**
 * 官网 Tailwind 配置。
 *
 * 颜色、圆角、阴影和 8 / 12 两档透明度直接取自桌面应用的 tailwind.config.js，不另抄一份，
 * 应用改了主色官网跟着变。Tailwind 3.4 的透明度标度默认只有 5 的倍数，写 `bg-warning/8`
 * 不报错、也不生成规则，所以那两档必须一起继承（scripts/check-opacity.mjs 会核对）。
 *
 * @type {import('tailwindcss').Config}
 */
const { fontSize: _appSizes, fontFamily: appFonts, ...shared } = appConfig.theme.extend;

// 西文用自带的 Inter。--marks 见 styles.css：弯引号、省略号和破折号在中英文里要用不同的字形。
const latin = ["Inter", "var(--marks)"];
// 正文的汉字用访客系统里的字体，不下载
const han = ['"PingFang SC"', '"Hiragino Sans GB"', '"Microsoft YaHei"', '"Noto Sans SC"', "system-ui", "sans-serif"];

export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      ...shared,
      colors: {
        ...shared.colors,
        // 整页的底色和色块的底色，只有网页用
        page: "rgb(var(--page) / <alpha-value>)",
        tile: "rgb(var(--tile) / <alpha-value>)",
      },
      fontFamily: {
        sans: [...latin, ...han],
        // 标题的汉字用自带的思源黑体，只含标题里出现的字，所以只能给标题用
        title: [...latin, '"SynaRoute Title"', ...han],
        mono: appFonts.mono,
      },
      boxShadow: {
        ...shared.boxShadow,
        icon: "var(--shadow-icon)",
      },
      borderRadius: {
        ...shared.borderRadius,
        // 网页上的色块比程序里大得多，圆角也大
        tile: "28px",
      },
      maxWidth: {
        // 文档和条款的正文宽度，中文一行约 42 个字
        prose: "720px",
      },
    },
  },
  plugins: [],
};
