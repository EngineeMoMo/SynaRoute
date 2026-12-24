import { Link } from "react-router-dom";
import { useLocalizedPath, useT } from "@/hooks/useLang";

/** 其他能力，每条链到功能页里对应的一组（anchor 是那一组的 id，见 FeaturesPage）。 */
const ITEMS = [
  { anchor: "policies", i18nPrefix: "more.policies" },
  { anchor: "models", i18nPrefix: "more.models" },
  { anchor: "brain", i18nPrefix: "more.brain" },
  { anchor: "cost", i18nPrefix: "more.cost" },
  { anchor: "manage", i18nPrefix: "more.manage" },
  { anchor: "logs", i18nPrefix: "more.logs" },
];

export function MoreAbilities() {
  const t = useT();
  const path = useLocalizedPath();
  return (
    <section aria-labelledby="more-title" className="border-t border-border">
      <div className="wrap grid gap-x-16 gap-y-8 py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.1fr)] lg:py-24">
        <div>
          <h2 id="more-title" className="title-section">
            {t("more.heading")}
          </h2>
          <p className="mt-5">
            <Link to={path("features")} className="link">
              {t("more.link")}
            </Link>
          </p>
        </div>
        <ul className="grid gap-x-12 sm:grid-cols-2">
          {ITEMS.map(({ anchor, i18nPrefix }) => (
            <li key={anchor} className="border-b border-border py-5">
              <h3 className="text-lg font-bold">
                <Link to={`${path("features")}#${anchor}`} className="underline-offset-4 hover:underline">
                  {t(`${i18nPrefix}.name`)}
                </Link>
              </h3>
              <p className="mt-1 text-text-secondary">{t(`${i18nPrefix}.desc`)}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
