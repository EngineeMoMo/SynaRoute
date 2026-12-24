# 第三方组件声明

本产物内含以下第三方材料。

## OpenAI Codex —— 模型系统提示词

- **文件**：[`src-tauri/src/tools/codex_base_instructions.md`](src-tauri/src/tools/codex_base_instructions.md)
- **来源**：<https://github.com/openai/codex> 的 `codex-rs/models-manager/prompt.md`
- **取用时间 / 大小**：2026-08-28，20903 字节，逐字节未改
- **许可**：Apache License 2.0（<https://www.apache.org/licenses/LICENSE-2.0>）
- **原始声明**（openai/codex 的 `NOTICE`）：

  ```
  OpenAI Codex
  Copyright 2025 OpenAI

  This project includes code derived from [Ratatui](https://github.com/ratatui/ratatui),
  licensed under the MIT license.
  Copyright (c) 2016-2022 Florian Dehau
  Copyright (c) 2023-2025 The Ratatui Developers
  ```

### 为什么必须逐字带上它，而不是自己写一份

Codex 的模型目录（`model_catalog_json`）要求每个模型条目**至少有** `base_instructions` 或
`model_messages.instructions_template` 之一，缺了则**启动即报错**。而在没有目录的今天，
Codex 对未知模型（也就是走 SynaRoute 路由的每一个非 GPT 模型）用的正是这份 `prompt.md`
—— 见 `models-manager/src/model_info.rs` 的 `model_info_from_slug`：
`instructions_template: Some(BASE_INSTRUCTIONS.to_string())`，而
`BASE_INSTRUCTIONS = include_str!("../prompt.md")`。

它的 `# Tool Guidelines` / `## Shell commands` / `## update_plan` 三节是工具使用契约。
换成一份自写的短提示词，等于**静默削弱现有的工具调用能力** —— 而那恰恰是本功能
必须保住的东西。逐字带上是唯一零退化的做法。

它也是**模型中性**的：全文无 `GPT` 字样（那句 "a coding agent based on GPT-5" 在
`DEFAULT_PERSONALITY_HEADER` 常量里，不在这份文件里），故用于 claude / glm / deepseek
不会出现自相矛盾的自我描述。

### 已知代价

这份副本**冻结在取用时的版本**。Codex 日后修改 `prompt.md`，我们不会自动跟随。
影响面是「行为准则渐进落后」，不是断崖式失效 —— 工具的**格式契约**由 Codex 按
`tool_mode` 在运行时自己生成，不在这份文件里。升级 Codex 支持基线时应一并重新取用。

## CC Switch —— 应用品牌图标与安装命令

- **文件**：`src/assets/apps/` 下的 18 个品牌图标（`antigravity.svg`、`claude.svg`、`codebuddy.svg`、`deepseek.svg`、`gemini.svg`、`githubcopilot.svg`、`grok.svg`、`hermes.png`、`kimi.svg`、`minimax.svg`、`omp.svg`、`openai.svg`、`openclaw.svg`、`opencode.svg`、`pi.svg`、`qoder.svg`、`workbuddy.svg`、`zcode.png`）。官网也用其中的 12 个，`site/src/assets/hermes.webp` 是缩小的 `hermes.png`
- **来源**：<https://github.com/farion1231/cc-switch>（`origin/main`）的 `src/icons/extracted/index.ts` 内联 SVG 注册表（`src/components/shell/AppGlyph.tsx` 的图标映射）；安装命令来自同仓库 `src/config/appInstallers.json` 与 `src/components/apps/installCommands.ts`
- **取用时间**：2026-12-20
- **许可**：MIT License（Copyright (c) 2025 Jason Young）
- **改动**：`kimi.svg` 里的 `currentColor` 改为 `#1783FF`（作为 `<img>` 渲染时 `currentColor` 不是有效颜色）；其余图标逐字节取用。安装命令逐字照抄，只按平台筛选 Windows 项。
- **许可全文**：

  ```
  MIT License

  Copyright (c) 2025 Jason Young

  Permission is hereby granted, free of charge, to any person obtaining a copy
  of this software and associated documentation files (the "Software"), to deal
  in the Software without restriction, including without limitation the rights
  to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
  copies of the Software, and to permit persons to whom the Software is
  furnished to do so, subject to the following conditions:

  The above copyright notice and this permission notice shall be included in all
  copies or substantial portions of the Software.

  THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
  IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
  FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
  AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
  LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
  OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
  SOFTWARE.
  ```

## 程序和官网的字体 —— Inter 与 Noto Sans SC

- **文件**：`public/fonts/`（桌面程序，打包时一起嵌入）下的 `inter.woff2`、`han.woff2`，`site/public/fonts/`（官网）下的 `inter.woff2`、`title.woff2`
- **来源**：Google Fonts。Inter <https://github.com/rsms/inter>，Noto Sans SC <https://github.com/notofonts/noto-cjk>
- **取用时间**：2026-12-24
- **许可**：SIL Open Font License 1.1（Inter：Copyright 2020 The Inter Project Authors；Noto Sans SC：Copyright 2014-2021 Adobe，保留字体名「Source」）
- **改动**：只保留用到的字符和字重。`inter.woff2` 是拉丁字母、数字和常用符号；`han.woff2` 是 GB2312 的 6763 个常用汉字；`title.woff2` 只有官网文案里出现的汉字。样式表里汉字子集的名字是「SynaRoute Han」和「SynaRoute Title」，没有使用保留字体名
- **许可全文**：两个目录各有一份 `LICENSE.txt`，随程序和网站一起发布
- **更新**：改了官网的中文文案后，在 `site/` 目录运行 `npm run fonts`。程序的两个字体和文案无关，要重做时照 `site/scripts/gen-fonts.mjs` 开头的命令

## 官网的系统标志 —— Simple Icons

- **文件**：`site/src/components/ui/PlatformIcon.tsx` 里苹果和 Linux 的图形
- **来源**：Simple Icons <https://github.com/simple-icons/simple-icons>
- **许可**：CC0 1.0，可以自由使用。图形所代表的商标归各自的所有者
