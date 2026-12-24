import { useRef, useState, useEffect } from "react";
import { Button } from "@/components/ui/Button";
import { RadioList } from "@/components/ui/RadioList";
import { Section } from "@/components/ui/Section";
import { api } from "@/lib/bridge";
import { useT } from "@/lib/useT";
import type { CategoryType } from "@/types";
import type { PrivacyConfig, PrivacyMode, SensitiveScan } from "@/lib/routingPolicies";
import { RoutingField, routingInput } from "./routing/RoutingFields";

const MODES: PrivacyMode[] = ["off", "warn", "block", "redact"];
const CREDENTIALS = ["api_key", "private_key", "token"];
const note = "max-w-[46rem] text-xs leading-relaxed text-text-secondary";

export function SensitiveContentPanel({ category, value, onChange, terms, onTermsChange, locked, busy, onError }: {
  category: CategoryType; value: PrivacyConfig; onChange: (value: PrivacyConfig) => void;
  terms: string | null; onTermsChange: (terms: string | null) => void; locked: boolean; busy: boolean; onError: (error: unknown) => void;
}) {
  const t = useT();
  const [text, setText] = useState("");
  const [result, setResult] = useState<SensitiveScan | null>(null);
  const [scanning, setScanning] = useState(false);
  const generation = useRef(0);
  useEffect(() => () => { generation.current++; }, []);
  const scan = async () => {
    const token = ++generation.current; setScanning(true); setResult(null);
    try { const next = await api.previewSensitiveContent(category, text, value.credentials, value.emails, value.phones); if (generation.current === token) setResult(next); }
    catch (error) { if (generation.current === token) onError(error); }
    finally { if (generation.current === token) setScanning(false); }
  };
  return <>
    <Section title={t("routing.privacy.mode")}>
      <RadioList
        label={t("routing.privacy.mode")}
        value={value.mode}
        disabled={busy}
        onChange={(mode) => onChange({ ...value, mode })}
        items={MODES.map((mode) => ({ value: mode, label: t(`routing.privacy.${mode}`), desc: t(`routing.privacy.${mode}Desc`) }))}
      />
    </Section>
    <Section title={t("routing.privacy.detect")} className="space-y-2">
      {(["credentials", "emails", "phones"] as const).map((field) => (
        <label key={field} className="flex items-center gap-2.5">
          <input type="checkbox" checked={value[field]} disabled={busy} onChange={(e) => { setResult(null); onChange({ ...value, [field]: e.target.checked }); }} />
          {t(`routing.privacy.${field}`)}
        </label>
      ))}
    </Section>
    <Section title={t("routing.finding.custom")} className="space-y-3">
      <p>{t("routing.privacy.termCount", { n: value.termCount })}</p>
      <label className="flex items-center gap-2.5"><input type="checkbox" checked={terms !== null} disabled={locked || busy} onChange={(e) => onTermsChange(e.target.checked ? "" : null)} />{t("routing.privacy.replaceTerms")}</label>
      {terms !== null && <RoutingField label={t("routing.privacy.terms")}><textarea className={routingInput} rows={4} autoComplete="off" spellCheck={false} value={terms} disabled={locked || busy} onChange={(e) => onTermsChange(e.target.value)} /></RoutingField>}
      <p className={note}>{t("routing.privacy.termsHint")}</p>
      <p className={note}>{t("routing.privacy.replaceHint")}</p>
    </Section>
    <Section title={t("routing.privacy.test")} className="space-y-3">
      <p className={note}>{t("routing.privacy.testHint")}</p>
      <p className={note}>{t("routing.privacy.savedTermsTest")}</p>
      <RoutingField label={t("routing.privacy.testText")}><textarea className={routingInput} rows={4} value={text} autoComplete="off" spellCheck={false} maxLength={65536} disabled={scanning} onChange={(e) => { setText(e.target.value); setResult(null); }} /></RoutingField>
      <Button size="sm" variant="outline" disabled={busy || scanning || !text || locked} onClick={() => void scan()}>{t(scanning ? "common.loading" : "routing.privacy.testRun")}</Button>
      {result && <div className="space-y-2" role="status">
        {Object.keys(result.counts).length
          ? <dl className="grid w-fit grid-cols-[auto_auto] gap-x-6 gap-y-1">{Object.entries(result.counts).map(([kind, count]) => <div key={kind} className="contents"><dt className="text-text-secondary">{t(`routing.finding.${CREDENTIALS.includes(kind) ? "credential" : kind}`)}</dt><dd className="font-bold tabular-nums">{count}</dd></div>)}</dl>
          : <p>{t("routing.privacy.testEmpty")}</p>}
        {result.limited ? <p>{t("routing.privacy.testLimited")}</p> : <pre className="whitespace-pre-wrap break-all bg-surface p-3 text-xs leading-relaxed">{result.redacted}</pre>}
      </div>}
    </Section>
    <Section title={t("routing.privacy.notCovered")} className="space-y-3">
      <p className={note}>{t("routing.privacy.hint")}</p>
      <p className={note}>{t("routing.privacy.limits")}</p>
      <p className={note}>{t("routing.privacy.logNote")}</p>
    </Section>
  </>;
}
