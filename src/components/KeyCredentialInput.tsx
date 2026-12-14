import { useEffect, useState } from "react";
import { Eye, EyeOff, RefreshCw } from "lucide-react";
import { api } from "@/lib/bridge";
import { ROUTING_CATEGORIES } from "@/lib/clientCategories";
import { useT } from "@/lib/useT";
import type { ProviderKey } from "@/types";

export interface CredentialDraft {
  secret: string;
  secretLoadedFromVault: boolean;
  credentialRef: string | null;
}

interface Props {
  initial: ProviderKey | null;
  persistedId: string;
  value: CredentialDraft;
  className: string;
  onChange: (draft: CredentialDraft) => void;
  onError: (message: string) => void;
}

export function KeyCredentialInput({ initial, persistedId, value, className, onChange, onError }: Props) {
  const translate = useT();
  const { credentialRef, secret } = value;
  const [credentialSources, setCredentialSources] = useState<ProviderKey[]>([]);
  const [showSecret, setShowSecret] = useState(false);
  const [revealing, setRevealing] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all(ROUTING_CATEGORIES.map((category) => api.listKeys(category)))
      .then((lists) => {
        if (!active) return;
        const byId = new Map(lists.flat().map((key) => [key.id, key]));
        setCredentialSources(
          [...byId.values()].filter(
            (key) => key.id !== persistedId && (key.hasSecret || key.id === initial?.credentialRef),
          ),
        );
      })
      .catch(() => {
        if (active) setCredentialSources([]);
      });
    return () => {
      active = false;
    };
  }, [initial?.credentialRef, persistedId]);

  const toggleShowSecret = async () => {
    if (!showSecret && !secret && initial?.hasSecret && initial.id && credentialRef === (initial.credentialRef ?? null)) {
      setRevealing(true);
      try {
        const plain = await api.revealSecret(initial.id);
        if (plain) onChange({ ...value, secret: plain, secretLoadedFromVault: true });
      } catch (error) {
        onError(translate("editor.errRevealSecret", { err: String(error) }));
      } finally {
        setRevealing(false);
      }
    }
    setShowSecret((visible) => !visible);
  };

  return (
    <>
      <select
        className={`${className} mb-1.5`}
        value={credentialRef ?? ""}
        disabled={revealing}
        onChange={(event) => onChange({ credentialRef: event.target.value || null, secret: "", secretLoadedFromVault: false })}
        aria-label={translate("editor.credentialSource")}
      >
        <option value="">{translate("editor.credentialOwn")}</option>
        {credentialSources.map((source) => (
          <option key={source.id} value={source.id}>
            {translate("editor.credentialReuse", { name: source.name, category: source.categoryId })}
          </option>
        ))}
      </select>
      {credentialRef && (
        <p className="mb-1.5 text-[11px] text-text-muted">{translate("editor.credentialReuseHint")}</p>
      )}
      <div className="relative">
        <input
          type={showSecret ? "text" : "password"}
          className={`${className} font-mono pr-9`}
          value={secret}
          disabled={revealing}
          onChange={(event) => {
            const next = event.target.value;
            onChange({ secret: next, secretLoadedFromVault: false, credentialRef: next ? null : credentialRef });
          }}
          placeholder={initial?.hasSecret ? "••••••••" : "sk-..."}
        />
        <button
          type="button"
          onClick={toggleShowSecret}
          disabled={revealing}
          title={showSecret ? translate("editor.hideSecret") : translate("editor.showSecret")}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-text-muted hover:text-text-secondary disabled:opacity-50"
        >
          {revealing ? <RefreshCw size={14} className="animate-spin" /> : showSecret ? <EyeOff size={14} /> : <Eye size={14} />}
        </button>
      </div>
    </>
  );
}
