import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { codexAgentSessions, defaultAgentFilters, filterAgentSessions, groupAgentSessions, resumeInProject, sessionClientName, type AgentSession } from "@/lib/agentSessions";
import { mockAgentSessions } from "@/lib/mockData.agentSessions";
import { mockCodexSessions } from "@/lib/mockData.sessions";
import { AgentSessionBrowser } from "@/components/AgentSessionBrowser";
import { SessionClientTabs } from "@/components/SessionClientTabs";
import { sessionsEn, sessionsZh } from "@/lib/i18n.sessions";

const rows = () => [...mockAgentSessions("claude").rows, ...mockAgentSessions("grok").rows];
const render = (sessions: AgentSession[]) => renderToStaticMarkup(createElement(AgentSessionBrowser, {
  rows: sessions, disabled: false, onCopy: async () => {}, onDelete: () => {},
}));

describe("multi-client sessions", () => {
  it("combines token search with archive and surface filters", () => {
    const data = rows();
    expect(filterAgentSessions(data, { ...defaultAgentFilters, query: "desktop desktop-app", archive: "archived", surface: "desktop" }))
      .toEqual([data[1]]);
    expect(filterAgentSessions(data, { ...defaultAgentFilters, query: "Grok api-service" })).toEqual([data[2]]);
    expect(filterAgentSessions(data, { ...defaultAgentFilters, query: "api-service absent" })).toEqual([]);
    expect(filterAgentSessions(data, { ...defaultAgentFilters, query: "D:\\Projects\\api-service" })).toHaveLength(2);
  });

  it("groups matching Windows project paths across clients and preserves Unix case", () => {
    const data = rows();
    data[2].cwd = "d:\\projects\\api-service\\";
    const groups = groupAgentSessions(filterAgentSessions(data, defaultAgentFilters), true);
    expect(groups[0].rows.map((row) => row.client)).toEqual(["claude", "grok"]);
    expect(groupAgentSessions([{ ...data[0], cwd: "/work/A" }, { ...data[2], cwd: "/work/a" }], true)).toHaveLength(2);
    expect(groupAgentSessions(data, false)[0].rows).toHaveLength(3);
  });

  it("uses source-specific keys when clients share a session ID", () => {
    const data = rows().map((row) => ({ ...row, id: "same-id" }));
    expect(new Set(filterAgentSessions(data, defaultAgentFilters).map((row) => row.key)).size).toBe(3);
    expect(sessionClientName(data[1])).toBe("Claude Desktop");
  });

  it("keeps Codex internal threads out of the combined list", () => {
    const data = mockCodexSessions();
    const user = { ...data.rows[0], internal: false, threadSource: "user", threadId: "12345678-1234-1234-1234-123456789abc" };
    const converted = codexAgentSessions([user, { ...user, relPath: "guardian", internal: true }]);
    expect(converted).toHaveLength(1);
    expect(converted[0].resumeCommand).toBe("codex resume 12345678-1234-1234-1234-123456789abc");
    expect(codexAgentSessions([{ ...user, threadId: "--help; command" }])[0].resumeCommand).toBeNull();
  });

  it("renders all supported clients and keeps missing resume IDs disabled", () => {
    const html = render(rows().map((row, index) => index === 1 ? { ...row, resumeCommand: null } : row));
    expect(html).toContain("Claude Desktop");
    expect(html).toContain("Claude Code");
    expect(html).toContain("Grok");
    expect(html).toContain("disabled=\"\"");
    expect(html).toContain("claude --resume preview-cli");
    expect(html).not.toContain("claude --resume local_");
  });

  it("previews five sessions per project and handles malformed timestamps", () => {
    const data = Array.from({ length: 73 }, (_, index) => ({ ...rows()[0], key: `session-${index}`, id: `session-${index}`, updatedAtMs: index === 0 ? Number.MAX_VALUE : index }));
    const html = render(data);
    expect((html.match(/<li /g) ?? []).length).toBe(5);
    expect(html).toContain("68");
  });

  it("searches beyond the first group preview and limits the combined display to 300", () => {
    const data = Array.from({ length: 430 }, (_, index) => ({ ...rows()[0], key: `session-${index}`, title: `search result ${index}` }));
    const html = renderToStaticMarkup(createElement(AgentSessionBrowser, {
      rows: data, disabled: false, onCopy: async () => {}, onDelete: () => {}, filters: { ...defaultAgentFilters, query: "search result" }, total: 430,
    }));
    expect((html.match(/<li /g) ?? []).length).toBe(300);
    expect(html).toContain("430");
  });

  it("copies the working directory with shell-safe quoting and the actual CLI ID", () => {
    const row = { ...rows()[0], cwd: "D:\\O'Brien\\$(command)", resumeCommand: "claude --resume valid-id" };
    expect(resumeInProject(row, true)).toBe("Set-Location -LiteralPath 'D:\\O''Brien\\$(command)'; if ($?) { claude --resume valid-id }");
    expect(resumeInProject({ ...row, cwd: "/work/it's $HOME" }, false)).toBe("cd -- '/work/it'\\''s $HOME' && claude --resume valid-id");
    expect(resumeInProject({ ...row, resumeCommand: null })).toBeNull();
  });

  it("exposes client tabs as an accessible mutually exclusive group", () => {
    const html = renderToStaticMarkup(createElement(SessionClientTabs, { value: "claude", disabled: false, onChange: () => {} }));
    expect(html).toContain('role="group"');
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html.match(/<button /g)).toHaveLength(3);
    expect(html).toContain("Claude Code / Desktop");
    expect(html).not.toContain("Grok");
  });

  it("provides matching English and Chinese copy for local scope and backups", () => {
    const keys = Object.keys(sessionsZh).filter((key) => key.startsWith("agents."));
    expect(keys.sort()).toEqual(Object.keys(sessionsEn).filter((key) => key.startsWith("agents.")).sort());
    expect(sessionsZh["agents.deleteConfirm"]).toContain("备份");
    expect(sessionsEn["agents.deleteConfirm"]).toContain("backed up");
    expect(sessionsEn["agents.scope"]).toContain("cloud chats are not listed");
  });
});
