/**
 * 支持的客户端、默认端口和接入方式。
 *
 * 顺序和数值与应用里的 src-tauri/src/model/category.rs 一致，
 * 仓库根目录的 tests/siteFacts.test.ts 会逐条核对，应用加了客户端这里没跟上就会报错。
 */
export interface Client {
  id: string;
  /** 产品名，两种语言写法相同；Claude 桌面端例外，用词条 board.claudeDesktop */
  name: string;
  port: number;
  /** true：点「启动」自动改写客户端配置；false：先预览，确认后才写入 */
  automatic: boolean;
}

export const clients: Client[] = [
  { id: "claude-cli", name: "Claude CLI", port: 47100, automatic: true },
  { id: "codex", name: "Codex", port: 47101, automatic: true },
  { id: "claude-desktop", name: "Claude Desktop", port: 47102, automatic: true },
  { id: "opencode", name: "OpenCode", port: 47103, automatic: false },
  { id: "grok", name: "Grok Build", port: 47104, automatic: false },
  { id: "hermes", name: "Hermes Agent", port: 47105, automatic: false },
  { id: "pi", name: "Pi", port: 47106, automatic: false },
  { id: "mcode", name: "MiniMax Code", port: 47107, automatic: false },
  { id: "openclaw", name: "OpenClaw", port: 47108, automatic: false },
  { id: "omp", name: "Oh My Pi", port: 47109, automatic: false },
  { id: "kimi", name: "Kimi Code", port: 47110, automatic: false },
];
