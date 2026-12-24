import { ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { BrainArt, CostArt, LogsArt, ManageArt, ModelsArt, PoliciesArt } from "@/components/home/AbilityArt";
import { SectionHead } from "@/components/home/SectionHead";
import { PageIcon, type PageIconId } from "@/components/ui/PageIcon";
import { useLocalizedPath, useT } from "@/hooks/useLang";
import { cn } from "@/lib/utils";

/** 其他能力，每块链到功能页里对应的一组（anchor 是那一组的 id，见 FeaturesPage）。 */
const ITEMS: { anchor: string; icon: PageIconId; i18nPrefix: string; Art: () => JSX.Element; span: string; wide?: boolean }[] = [
  { anchor: "policies", icon: "policies", i18nPrefix: "more.policies", Art: PoliciesArt, span: "md:col-span-2 lg:col-span-3" },
  { anchor: "models", icon: "models", i18nPrefix: "more.models", Art: ModelsArt, span: "md:col-span-2 lg:col-span-3" },
  { anchor: "brain", icon: "brain", i18nPrefix: "more.brain", Art: BrainArt, span: "lg:col-span-2" },
  { anchor: "cost", icon: "usage", i18nPrefix: "more.cost", Art: CostArt, span: "lg:col-span-2" },
  { anchor: "manage", icon: "skills", i18nPrefix: "more.manage", Art: ManageArt, span: "md:col-span-2" },
  { anchor: "logs", icon: "logs", i18nPrefix: "more.logs", Art: LogsArt, span: "md:col-span-2 lg:col-span-6", wide: true },
];

export function MoreAbilities() {
  const t = useT();
  const path = useLocalizedPath();
  return (
    <section aria-labelledby="more-title" className="section wrap !pt-0">
      <SectionHead
        id="more-title"
        title={t("more.heading")}
        link={
          <Link to={path("features")} className="link">
            {t("more.link")}
          </Link>
        }
      />
      <ul className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-2 lg:mt-12 lg:grid-cols-6">
        {ITEMS.map(({ anchor, icon, i18nPrefix, Art, span, wide }) => (
          <li
            key={anchor}
            className={cn(
              "tile group relative flex flex-col gap-9 p-7 transition-colors duration-200 hover:bg-surface-hover sm:p-9",
              wide && "lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center lg:gap-14",
              span,
            )}
          >
            <div>
              <div className="flex items-start justify-between">
                <PageIcon id={icon} size={44} />
                <ChevronRight
                  size={22}
                  strokeWidth={2}
                  aria-hidden="true"
                  className="mt-0.5 text-text-muted transition-transform duration-200 group-hover:translate-x-0.5"
                />
              </div>
              <div className="statement mt-5">
                <h3>
                  {/* 整块都能点：链接的热区铺满色块 */}
                  <Link to={`${path("features")}#${anchor}`} className="before:absolute before:inset-0 before:rounded-tile">
                    {t(`${i18nPrefix}.name`)}
                  </Link>
                  {t("common.stop")}
                </h3>
                <p>{t(`${i18nPrefix}.desc`)}</p>
              </div>
            </div>
            <div aria-hidden="true" className="mt-auto leading-normal">
              <Art />
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-5 text-sm text-text-secondary">{t("more.sample")}</p>
    </section>
  );
}
