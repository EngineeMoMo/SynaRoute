import { createRefreshQueue } from "./refreshQueue";

export const AGENT_CLIENTS = [
  { id: "opencode", name: "OpenCode", format: "JSONC" },
  { id: "grok", name: "Grok Build", format: "TOML" },
  { id: "hermes", name: "Hermes Agent", format: "YAML" },
  { id: "pi", name: "Pi", format: "JSON" },
  { id: "mcode", name: "MiniMax Code", format: "YAML" },
  { id: "openclaw", name: "OpenClaw", format: "JSON5" },
  { id: "kimi", name: "Kimi Code", format: "TOML" },
  { id: "omp", name: "Oh My Pi", format: "YAML" },
  { id: "opencode-v1", name: "OpenCode 1.x", format: "JSONC" },
] as const;

export type ConfigAgent = typeof AGENT_CLIENTS[number]["id"];
export type AgentConfigAction = "preview" | "apply" | "restore";
export interface AgentConfigChange {
  path: string;
  kind: "added" | "changed" | "removed";
}
export interface AgentConfigView {
  path: string;
  config: string | null;
  revision: string;
  canApply: boolean;
  canRestore: boolean;
  current: boolean;
  issue: string | null;
  changes: AgentConfigChange[];
}

export function createAgentPreview(
  read: () => Promise<AgentConfigView>,
  accept: (view: AgentConfigView) => void,
) {
  const refresh = createRefreshQueue(
    async (after: Promise<AgentConfigView> | null) => {
      if (after) await after.catch(() => {});
      return read();
    },
    (view) => accept(view),
  );
  return (after: Promise<AgentConfigView> | null = null) => refresh(after);
}
