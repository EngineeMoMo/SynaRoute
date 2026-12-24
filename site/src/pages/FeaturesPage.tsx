import { Link } from "react-router-dom";
import { SideIndex } from "@/components/SideIndex";
import { useLang, useLocalizedPath, useT } from "@/hooks/useLang";
import { useSeo } from "@/hooks/useSeo";

/**
 * 全部功能，按用途分组。首页「还能做这些」链到这里的锚点，改 id 要同时改 MoreAbilities。
 * 每条的标题和说明在词条 <i18nPrefix>.name / .desc。
 */
const GROUPS = [
  {
    id: "failover",
    titleKey: "features.failover.heading",
    guide: "docs/routing",
    items: [
      { i18nPrefix: "features.failover.switch" },
      { i18nPrefix: "features.failover.pause" },
      { i18nPrefix: "features.failover.model" },
      { i18nPrefix: "features.failover.limits" },
      { i18nPrefix: "features.failover.stall" },
      { i18nPrefix: "features.failover.header" },
    ],
  },
  {
    id: "clients",
    titleKey: "features.clients.heading",
    guide: "docs/clients",
    items: [
      { i18nPrefix: "features.clients.separate" },
      { i18nPrefix: "features.clients.automatic" },
      { i18nPrefix: "features.clients.confirm" },
      { i18nPrefix: "features.clients.codex" },
      { i18nPrefix: "features.clients.tray" },
      { i18nPrefix: "features.clients.lan" },
    ],
  },
  {
    id: "models",
    titleKey: "features.models.heading",
    guide: "docs/cli",
    items: [
      { i18nPrefix: "features.models.protocol" },
      { i18nPrefix: "features.models.mapping" },
      { i18nPrefix: "features.models.tiers" },
      { i18nPrefix: "features.models.vendors" },
    ],
  },
  {
    id: "policies",
    titleKey: "features.policies.heading",
    guide: "docs/routing",
    items: [
      { i18nPrefix: "features.policies.scenes" },
      { i18nPrefix: "features.policies.affinity" },
      { i18nPrefix: "features.policies.intent" },
      { i18nPrefix: "features.policies.privacy" },
    ],
  },
  {
    id: "brain",
    titleKey: "features.brain.heading",
    guide: "docs/brain",
    items: [
      { i18nPrefix: "features.brain.consult" },
      { i18nPrefix: "features.brain.summary" },
      { i18nPrefix: "features.brain.tools" },
      { i18nPrefix: "features.brain.write" },
      { i18nPrefix: "features.brain.mcp" },
    ],
  },
  {
    id: "manage",
    titleKey: "features.manage.heading",
    guide: "docs/skills",
    items: [
      { i18nPrefix: "features.manage.sessions" },
      { i18nPrefix: "features.manage.skills" },
      { i18nPrefix: "features.manage.apps" },
    ],
  },
  {
    id: "cost",
    titleKey: "features.cost.heading",
    items: [
      { i18nPrefix: "features.cost.usage" },
      { i18nPrefix: "features.cost.balance" },
      { i18nPrefix: "features.cost.budget" },
    ],
  },
  {
    id: "logs",
    titleKey: "features.logs.heading",
    items: [
      { i18nPrefix: "features.logs.requests" },
      { i18nPrefix: "features.logs.live" },
      { i18nPrefix: "features.logs.reliability" },
      { i18nPrefix: "features.logs.report" },
    ],
  },
  {
    id: "data",
    titleKey: "features.data.heading",
    guide: "privacy",
    items: [
      { i18nPrefix: "features.data.storage" },
      { i18nPrefix: "features.data.encryption" },
      { i18nPrefix: "features.data.logs" },
      { i18nPrefix: "features.data.move" },
      { i18nPrefix: "features.data.remove" },
      { i18nPrefix: "features.data.risk" },
    ],
  },
];

export default function FeaturesPage() {
  const t = useT();
  const path = useLocalizedPath();
  useSeo({ title: t("features.heading"), description: t("features.seoDesc"), lang: useLang() });

  return (
    <div className="wrap grid gap-x-16 pt-12 lg:grid-cols-[minmax(0,1fr)_15rem] lg:pt-16">
      <div>
        <h1 className="title-page">{t("features.heading")}</h1>
        <p className="mt-5 max-w-[40em] text-lg text-text-secondary">{t("features.lead")}</p>
        {GROUPS.map(({ id, titleKey, guide, items }) => (
          <section key={id} id={id} aria-labelledby={`${id}-title`} className="mt-14 border-t border-border pt-8 lg:mt-20">
            <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2">
              <h2 id={`${id}-title`} className="title-section !text-[clamp(1.6rem,1.3rem+1.2vw,2.2rem)]">
                {t(titleKey)}
              </h2>
              {guide && (
                <Link to={path(guide)} className="link">
                  {t(guide === "privacy" ? "privacy.title" : "features.guide")}
                </Link>
              )}
            </div>
            <dl className="mt-3">
              {items.map(({ i18nPrefix }) => (
                <div key={i18nPrefix} className="grid gap-x-8 gap-y-1 border-b border-border py-5 last:border-b-0 md:grid-cols-[13rem_minmax(0,1fr)]">
                  <dt className="text-lg font-bold leading-relaxed">{t(`${i18nPrefix}.name`)}</dt>
                  <dd className="max-w-[44em] leading-relaxed text-text-secondary">{t(`${i18nPrefix}.desc`)}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <SideIndex
        items={GROUPS.map(({ id, titleKey }) => ({ id, text: t(titleKey) }))}
        className="sticky top-8 hidden self-start lg:block"
      />
    </div>
  );
}
