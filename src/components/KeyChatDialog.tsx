import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, MessageSquare, X, Send, Square } from "lucide-react";
import { Button, IconButton } from "@/components/ui/Button";
import { Combobox } from "@/components/ui/Combobox";
import { DialogBody, DialogFooter, DialogFrame, DialogHeader, dialogTitle } from "@/components/ui/DialogFrame";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { Meta } from "@/components/ui/Meta";
import { Tooltip } from "@/components/ui/Tooltip";
import { api } from "@/lib/bridge";
import { conversationError, keyChatModels, KeyChatRun, type KeyChatMessage, type KeyChatReply } from "@/lib/keyChat";
import { useT } from "@/lib/useT";
import { useStore } from "@/store";
import { protocolLabel, type ProviderKey } from "@/types";

const inputClass = "sr-control w-full px-3 py-2 text-sm placeholder:text-text-muted disabled:opacity-50";

export function KeyChatButton({ provider }: { provider: ProviderKey }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const translate = useT();
  return <>
    <Tooltip content={translate("keyChat.title")} side="top">
      <Button size="icon" variant="ghost" aria-label={translate("keyChat.title")} onClick={() => setOpen(true)}>
        <MessageSquare size={14} />
      </Button>
    </Tooltip>
    {open && createPortal(<KeyChatDialog key={`${provider.id}:${provider.baseUrl}:${provider.protocol}`} provider={provider} onClose={close} />, document.body)}
  </>;
}

export function KeyChatDialog({ provider, onClose }: { provider: ProviderKey; onClose: () => void }) {
  const translate = useT();
  const showToast = useStore((state) => state.showToast);
  const models = keyChatModels(provider);
  const [model, setModel] = useState(models[0] ?? "");
  const [messages, setMessages] = useState<KeyChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [pendingText, setPendingText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reply, setReply] = useState<KeyChatReply | null>(null);
  const active = useRef<KeyChatRun | null>(null);
  const mounted = useRef(true);
  const transcript = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const modelId = useId();

  const stopFailure = useCallback((reason: unknown) => {
    showToast("error", String((reason as Error)?.message ?? reason));
  }, [showToast]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      void active.current?.cancel().catch(stopFailure);
    };
  }, [stopFailure]);

  useEffect(() => {
    if (transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [messages, pendingText]);

  const clear = () => {
    if (active.current) return;
    setMessages([]); setDraft(""); setReply(null); setError(null);
  };

  const submit = async () => {
    if (active.current || !draft.trim() || !model.trim() || !provider.hasSecret) return;
    const history: KeyChatMessage[] = [...messages, { role: "user", content: draft.trim() }];
    const invalid = conversationError(history);
    if (invalid) { setError(translate(invalid)); return; }
    const run = new KeyChatRun((started) => api.stopActiveRequest(started.categoryId, started.requestId));
    active.current = run;
    setBusy(true); setStopping(false); setError(null); setPendingText(draft.trim());
    try {
      const result = await api.testKeyConversation({
        keyId: provider.id, baseUrl: provider.baseUrl, protocol: provider.protocol,
        model: model.trim(), messages: history,
      }, (started) => { void run.onStarted(started).catch(stopFailure); });
      if (!mounted.current || active.current !== run || run.cancelled) return;
      setMessages([...history, { role: "assistant", content: result.text }]);
      setReply(result); setDraft("");
    } catch (reason) {
      if (mounted.current && active.current === run) {
        setError(run.cancelled ? translate("keyChat.stopped") : String((reason as Error)?.message ?? reason));
      }
    } finally {
      if (active.current === run) {
        active.current = null;
        if (mounted.current) {
          setBusy(false); setStopping(false); setPendingText(null);
          requestAnimationFrame(() => composer.current?.focus());
        }
      }
    }
  };

  const stop = () => {
    const run = active.current;
    if (!run) return;
    setStopping(true);
    void run.cancel().catch((reason) => {
      stopFailure(reason);
      if (mounted.current) setStopping(false);
    });
  };

  // 高度写死：对话变长时窗口不跟着长高，输入框始终在同一个位置。
  return <DialogFrame size="xl" ariaLabel={translate("keyChat.title")} onClose={onClose} className="h-[min(680px,90vh)]">
    <DialogHeader>
      <div className="min-w-0">
        <h2 className={dialogTitle}>{translate("keyChat.title")}</h2>
        <Meta className="mt-0.5" items={[<span className="text-text-primary">{provider.name}</span>, protocolLabel(provider.protocol), provider.baseUrl]} />
      </div>
      <IconButton variant="ghost" label={translate("common.close")} onClick={onClose} icon={<X size={16} aria-hidden="true" />} />
    </DialogHeader>
    <DialogBody className="flex flex-col gap-3">
      <p className="text-xs leading-relaxed text-text-secondary">{translate("keyChat.scope")}</p>
      <div className="flex items-center gap-3 text-xs text-text-secondary">
        <label htmlFor={modelId} className="shrink-0">{translate("keyChat.model")}</label>
        <div className="min-w-0 flex-1">
          <Combobox id={modelId} className={inputClass} value={model} options={models} maxLength={200} disabled={busy}
            placeholder={translate("keyChat.modelPlaceholder")} emptyHint={translate("keyChat.modelPlaceholder")}
            onChange={(value) => { if (value !== model) { clear(); setModel(value); } }} />
        </div>
        <span className="shrink-0">{translate("keyChat.modelNote")}</span>
      </div>
      {!provider.hasSecret && <InlineAlert tone="warning" role="alert">{translate("keyChat.missingSecret")}</InlineAlert>}
      <div ref={transcript} role="log" aria-label={translate("keyChat.transcript")} aria-live="polite" className="min-h-20 flex-1 divide-y divide-border overflow-y-auto border-y border-border">
        {messages.length === 0 && !pendingText && <p className="py-3 text-xs text-text-secondary">{translate("keyChat.empty")}</p>}
        {messages.map((message, index) => <Turn key={index} who={translate(message.role === "user" ? "keyChat.you" : "keyChat.assistant")}>{message.content}</Turn>)}
        {pendingText && <Turn who={translate("keyChat.you")}>{pendingText}</Turn>}
        {busy && <p role="status" className="flex items-center gap-2 py-3 text-xs text-text-secondary"><Loader2 size={13} className="animate-spin" aria-hidden="true" />{translate(stopping ? "active.stopping" : "keyChat.waiting")}</p>}
      </div>
      {reply && <Meta items={[
        translate("keyChat.result", { model: reply.model }),
        translate("keyChat.latency", { ms: reply.latencyMs }),
        reply.usage ? translate("keyChat.usage", { input: reply.usage.input + (reply.usage.cacheRead ?? 0) + (reply.usage.cacheCreation ?? 0), output: reply.usage.output }) : translate("keyChat.noUsage"),
        reply.truncated && <span className="text-warning">{translate("keyChat.truncated")}</span>,
      ]} />}
      {error && <InlineAlert tone="danger" role="alert" className="whitespace-pre-wrap break-words">{error}</InlineAlert>}
      <textarea ref={composer} data-autofocus aria-label={translate("keyChat.prompt")} placeholder={translate("keyChat.prompt")}
        className={`${inputClass} min-h-16 shrink-0 resize-none`} value={draft} maxLength={8000} disabled={busy}
        onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
            event.preventDefault(); void submit();
          }
        }} />
    </DialogBody>
    <DialogFooter className="items-end gap-6">
      <p className="min-w-0 flex-1 text-xs leading-relaxed text-text-secondary">{translate("keyChat.billing")}</p>
      <div className="flex shrink-0 gap-2">
        <Button size="sm" variant="ghost" disabled={busy || (!messages.length && !draft)} onClick={clear}>{translate("keyChat.clear")}</Button>
        {busy ? <Button size="sm" variant="danger-outline" disabled={stopping} onClick={stop}><Square size={13} aria-hidden />{translate("active.stop")}</Button>
          : <Button size="sm" disabled={!draft.trim() || !model.trim() || !provider.hasSecret} onClick={() => void submit()}><Send size={13} aria-hidden />{translate("keyChat.send")}</Button>}
      </div>
    </DialogFooter>
  </DialogFrame>;
}

/** 对话里的一段：谁说的在左，内容在右。 */
function Turn({ who, children }: { who: string; children: string }) {
  return <div className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-3 py-3">
    <div className="text-xs leading-6 text-text-secondary">{who}</div>
    <div className="whitespace-pre-wrap break-words text-sm leading-6 text-text-primary">{children}</div>
  </div>;
}
