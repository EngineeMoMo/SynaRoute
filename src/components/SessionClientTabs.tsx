import { SESSION_CLIENTS, type SessionClientTab } from "@/lib/agentSessions";
import { useT } from "@/lib/useT";
import { Choices } from "./ui/Choices";

export function SessionClientTabs({ value, disabled, onChange, counts = {} }: {
  value: SessionClientTab; disabled: boolean; onChange: (value: SessionClientTab) => void; counts?: Partial<Record<SessionClientTab, number>>;
}) {
  const t = useT();
  const tabs: { value: SessionClientTab; label: string }[] = [
    { value: "all", label: t("agents.all") }, { value: "codex", label: "Codex" },
    { value: "claude", label: "Claude Code / Desktop" }, { value: "grok", label: "Grok" },
  ];
  return <Choices chips label={t("agents.clients")} value={value} disabled={disabled} onChange={onChange}
    items={tabs.filter((tab) => tab.value === "all" || SESSION_CLIENTS.includes(tab.value)).map((tab) => ({ ...tab, count: counts[tab.value] }))} />;
}
