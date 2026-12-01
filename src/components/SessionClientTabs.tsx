import { SESSION_CLIENTS, type SessionClientTab } from "@/lib/agentSessions";
import { useT } from "@/lib/useT";
import { Button } from "./ui/Button";

export function SessionClientTabs({ value, disabled, onChange, counts = {} }: {
  value: SessionClientTab; disabled: boolean; onChange: (value: SessionClientTab) => void; counts?: Partial<Record<SessionClientTab, number>>;
}) {
  const t = useT();
  const tabs: { value: SessionClientTab; label: string }[] = [
    { value: "codex", label: "Codex" }, { value: "claude", label: "Claude Code / Desktop" },
    { value: "grok", label: "Grok" }, { value: "all", label: t("agents.all") },
  ];
  return <div role="group" aria-label={t("agents.clients")} className="flex flex-wrap gap-2">
    {tabs.filter((tab) => tab.value === "all" || SESSION_CLIENTS.includes(tab.value)).map((tab) => <Button key={tab.value} variant={tab.value === value ? "primary" : "outline"} size="sm"
      disabled={disabled} aria-pressed={tab.value === value} onClick={() => onChange(tab.value)}>{tab.label}{counts[tab.value] !== undefined && <span className="text-xs opacity-75">{counts[tab.value]}</span>}</Button>)}
  </div>;
}
