import appConfig from "../tailwind.config.js";

/**
 * 官网 Tailwind 配置。
 *
 * 颜色、圆角和 8 / 12 两档透明度直接取自桌面应用的 tailwind.config.js，不另抄一份，
 * 应用改了主色官网跟着变。Tailwind 3.4 的透明度标度默认只有 5 的倍数，写 `bg-warning/8`
 * 不报错、也不生成规则，所以那两档必须一起继承（scripts/check-opacity.mjs 会核对）。
 *
 * @type {import('tailwindcss').Config}
 */
const { boxShadow: _appShadows, fontSize: _appSizes, fontFamily: appFonts, ...shared } = appConfig.theme.extend;

const han = ['"PingFang SC"', '"Hiragino Sans GB"', '"Microsoft YaHei"', '"Noto Sans SC"', "sans-serif"];

export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      ...shared,
      fontFamily: {
        // 正文用系统字体：先取各平台自己的拉丁字体，再取它的中文字体
        sans: ["-apple-system", "BlinkMacSystemFont", '"Segoe UI"', ...han],
        // 标题：拉丁字母用 Barlow，汉字用自带的特粗子集（见 styles.css 的 @font-face）
        heading: ["Barlow", '"SynaRoute Han"', ...han],
        // 站名、数字、端口：路牌一类的字形
        label: ["Bahnschrift", "Barlow", '"DIN Alternate"', ...han],
        mono: appFonts.mono,
      },
      maxWidth: {
        // 文档和条款的正文宽度，中文一行约 42 个字
        prose: "720px",
      },
    },
  },
  plugins: [],
};
