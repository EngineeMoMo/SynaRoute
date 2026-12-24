/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // 语义色 token —— 与 CSS 变量绑定，便于深浅主题切换（见 03-UIUX设计文档 §3.1）
        window: "rgb(var(--window) / <alpha-value>)",
        background: "rgb(var(--background) / <alpha-value>)",
        group: "rgb(var(--group) / <alpha-value>)",
        surface: "rgb(var(--surface) / <alpha-value>)",
        "surface-hover": "rgb(var(--surface-hover) / <alpha-value>)",
        // 标签和占位用的灰底。
        fill: "rgb(var(--fill) / <alpha-value>)",
        // 用到而没在这里注册的颜色不报错，只是一条 CSS 都不生成（scripts/check-tailwind-tokens.mjs 会查）。
        "surface-elevated": "rgb(var(--surface-elevated) / <alpha-value>)",
        "surface-overlay": "rgb(var(--surface-overlay) / <alpha-value>)",
        border: "rgb(var(--border) / <alpha-value>)",
        "border-strong": "rgb(var(--border-strong) / <alpha-value>)",
        input: "rgb(var(--border) / <alpha-value>)",
        ring: "rgb(var(--primary) / <alpha-value>)",
        scrim: "rgb(var(--scrim) / <alpha-value>)",
        "text-primary": "rgb(var(--text-primary) / <alpha-value>)",
        "text-secondary": "rgb(var(--text-secondary) / <alpha-value>)",
        "text-muted": "rgb(var(--text-muted) / <alpha-value>)",
        primary: {
          DEFAULT: "rgb(var(--primary) / <alpha-value>)",
          deep: "rgb(var(--primary-deep) / <alpha-value>)",
          // 实心按钮的底色，比 primary 略深一点，白字才够清楚。
          solid: "rgb(var(--primary-solid) / <alpha-value>)",
          foreground: "rgb(var(--primary-foreground) / <alpha-value>)",
        },
        route: {
          DEFAULT: "rgb(var(--route) / <alpha-value>)",
          deep: "rgb(var(--route-deep) / <alpha-value>)",
          foreground: "rgb(var(--route-foreground) / <alpha-value>)",
        },
        success: "rgb(var(--success) / <alpha-value>)",
        warning: {
          DEFAULT: "rgb(var(--warning) / <alpha-value>)",
          soft: "rgb(var(--warning-soft) / <alpha-value>)",
        },
        danger: {
          DEFAULT: "rgb(var(--danger) / <alpha-value>)",
          foreground: "rgb(var(--danger-foreground) / <alpha-value>)",
        },
        info: "rgb(var(--info) / <alpha-value>)",
      },
      // 文字用单独的一组值：同一个红（或紫、绿、橙、蓝）画线够清楚，写小字就不够。
      // 所以 bg-danger / border-danger 取 --danger，text-danger 取 --danger-text。
      // 对比度由 tests/colorContrast.test.ts 逐项计算。
      textColor: {
        primary: { DEFAULT: "rgb(var(--primary-text) / <alpha-value>)" },
        route: { DEFAULT: "rgb(var(--route-text) / <alpha-value>)" },
        success: "rgb(var(--success-text) / <alpha-value>)",
        warning: { DEFAULT: "rgb(var(--warning-text) / <alpha-value>)" },
        danger: { DEFAULT: "rgb(var(--danger-text) / <alpha-value>)" },
        info: "rgb(var(--info-text) / <alpha-value>)",
      },
      // 圆角逐层收小：弹窗 18，分组 12，输入框 9。按钮、标签和开关是整圆。
      borderRadius: {
        dialog: "18px",
        card: "12px",
        control: "9px",
      },
      // 自带字体最粗到 600。粗体一律落在这一档，标题和正文的差别靠字号，不靠加粗。
      fontWeight: {
        bold: "600",
      },
      // 默认的 12px 对汉字偏小，说明文字一律 13px；12px 只给角标和数字单位。官网用自己的字号，不继承这一条。
      fontSize: {
        xs: ["13px", "1.5"],
      },
      // Tailwind 3.4 的 opacity 标度只有 5 的倍数，`bg-warning/8`、`bg-danger/12` 这类
      // 非 5 倍数的透明度修饰符**不会报错，只是一条 CSS 规则都不生成** —— 元素照常渲染，
      // 只是底色悄悄没了。全仓有 20 处这么写（各类警告横幅 + Badge 的全部彩色变体），
      // 一直表现为「有边框有字色、独独没有底色」，因为看着仍像个提示框而长期没被发现。
      // 在此把这两档补进标度，而不是把 20 处类名改成 /10 —— 保住设计稿原本的 8%/12%。
      // 判据：`npm run build` 后 `dist/assets/*.css` 里应能搜到 `.bg-primary\/12`（tests/silentClassNoop.test.ts 在查）。
      opacity: {
        8: "0.08",
        12: "0.12",
      },
      fontFamily: {
        // 与 styles.css 里 body 的字体一致：苹果系统用自己的，其余用随程序带的 Inter 和思源黑体
        sans: [
          "-apple-system",
          "BlinkMacSystemFont",
          "Inter",
          '"PingFang SC"',
          '"SynaRoute Han"',
          '"Segoe UI"',
          '"Microsoft YaHei UI"',
          '"Microsoft YaHei"',
          "system-ui",
          "sans-serif",
        ],
        mono: [
          "ui-monospace",
          '"SF Mono"',
          "SFMono-Regular",
          "Menlo",
          // 就是 Cascadia Code，字重调细了一点，见 styles.css
          '"SynaRoute Mono"',
          "Consolas",
          // 汉字用正文的黑体；不写的话 Windows 会用宋体，字距也散
          '"PingFang SC"',
          '"SynaRoute Han"',
          '"Microsoft YaHei"',
          "monospace",
        ],
      },
      // 阴影的值在 styles.css 的 :root / .dark 各一组（浅色的低透明度在深色底上看不出来）。
      boxShadow: {
        control: "var(--shadow-control)",
        raised: "var(--shadow-raised)",
        elevated: "var(--shadow-elevated)",
        dialog: "var(--shadow-dialog)",
      },
    },
  },
  plugins: [],
};
