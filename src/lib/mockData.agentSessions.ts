import type { AgentClient, AgentSessionList } from "./agentSessions";
import { SHOWCASE, showcaseAgentSessions } from "./mockData.showcase";

export function mockAgentSessions(client: AgentClient): AgentSessionList {
  if (SHOWCASE) return { warnings: [], rows: client === "claude" ? showcaseAgentSessions() : [] };
  return { warnings: [], rows: client === "claude" ? [
    { key: "preview-claude-cli", client, surface: "cli", id: "preview-cli", title: "检查接口重试逻辑", cwd: "D:/Projects/api-service", updatedAtMs: 1796100000000, archived: false, path: "~/.claude/projects/api-service/preview-cli.jsonl", resumeCommand: "claude --resume preview-cli" },
    { key: "preview-claude-desktop", client, surface: "desktop", id: "local_preview-desktop", title: "完善桌面端会话列表", cwd: "D:/Projects/desktop-app", updatedAtMs: 1796090000000, archived: true, path: "Claude/claude-code-sessions/account/org/local_preview-desktop.json", resumeCommand: "claude --resume preview-desktop" },
  ] : [
    { key: "preview-grok", client, surface: "cli", id: "preview-grok", title: "分析构建失败原因", cwd: "D:/Projects/api-service", updatedAtMs: 1796080000000, archived: false, path: "~/.grok/sessions/session_search.sqlite", resumeCommand: "grok --resume preview-grok" },
  ] };
}
