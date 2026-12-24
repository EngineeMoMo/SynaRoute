import { Link } from "react-router-dom";
import { SideIndex } from "@/components/SideIndex";
import { PageIcon, type PageIconId } from "@/components/ui/PageIcon";
import { useLang, useLocalizedPath, useT } from "@/hooks/useLang";
import { useSeo } from "@/hooks/useSeo";

/**
 * 全部功能，按用途分组。首页「还能做这些」链到这里的锚点，改 id 要同时改 MoreAbilities。
 * 每条的标题和说明在词条 <i18nPrefix>.name / .desc。
 */
const GROUPS: { id: string; icon: PageIconId; titleKey: string; guide?: string; items: { i18nPrefix: string }[] }[] = [
  {
    id: "failover",
    icon: "reliability",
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
    icon: "apps",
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
    icon: "models",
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
    icon: "policies",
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
    icon: "brain",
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
    icon: "skills",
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
    icon: "usage",
    titleKey: "features.cost.heading",
    items: [
      { i18nPrefix: "features.cost.usage" },
      { i18nPrefix: "features.cost.balance" },
      { i18nPrefix: "features.cost.budget" },
    ],
  },
  {
    id: "logs",
    icon: "logs",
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
    icon: "security",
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
    <div className="wrap page">
      <div className="mx-auto max-w-[44rem] text-center">
        <h1 className="title-page">{t("features.heading")}</h1>
        <p className="lead mt-5">{t("features.lead")}</p>
      </div>
      <div className="mt-12 grid gap-x-16 sm:mt-16 xl:grid-cols-[minmax(0,1fr)_11rem]">
        <div className="divide-y divide-border border-t border-border">
          {GROUPS.map(({ id, icon, titleKey, guide, items }) => (
            <section key={id} id={id} aria-labelledby={`${id}-title`} className="py-12 last:pb-0 sm:py-16">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                <PageIcon id={icon} size={44} />
                <h2 id={`${id}-title`} className="title-group mr-auto">
                  {t(titleKey)}
                </h2>
                {guide && (
                  <Link to={path(guide)} className="link">
                    {t(guide === "privacy" ? "privacy.title" : "features.guide")}
                  </Link>
                )}
              </div>
              <dl className="mt-9 grid gap-x-14 gap-y-9 md:grid-cols-2">
                {items.map(({ i18nPrefix }) => (
                  <div key={i18nPrefix}>
                    <dt className="font-title text-[1.125rem] font-semibold leading-snug">{t(`${i18nPrefix}.name`)}</dt>
                    <dd className="mt-1.5 text-text-secondary">{t(`${i18nPrefix}.desc`)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        <SideIndex items={GROUPS.map(({ id, titleKey }) => ({ id, text: t(titleKey) }))} className="xl:block" />
      </div>
    </div>
  );
}
