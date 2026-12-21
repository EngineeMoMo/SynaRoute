import {
  Download,
  Layers,
  LayoutGrid,
  PackagePlus,
  RefreshCw,
  SquareTerminal,
  type LucideIcon,
} from "lucide-react";
import { Section, Reveal } from "@/components/ui/Section";
import { ButtonLink } from "@/components/ui/Button";
import { Screenshot } from "@/components/ui/Screenshot";
import { responsiveScreenshotSrcSet, screenshots } from "@/data/screenshots";
import { useLocalizedPath, useT } from "@/hooks/useLang";
import { useTheme } from "@/hooks/useTheme";

interface Capability {
  id: string;
  icon: LucideIcon;
  key: string;
}

const capabilities: Capability[] = [
  { id: "catalog", icon: LayoutGrid, key: "apps.cap.catalog" },
  { id: "install", icon: PackagePlus, key: "apps.cap.install" },
  { id: "multi", icon: Layers, key: "apps.cap.multi" },
  { id: "window", icon: SquareTerminal, key: "apps.cap.window" },
  { id: "updates", icon: RefreshCw, key: "apps.cap.updates" },
];

export function AppsSpotlight() {
  const t = useT();
  const path = useLocalizedPath();
  const { theme } = useTheme();
  const shot = screenshots.find((s) => s.id === "apps");
  const shotSrc = shot ? (theme === "dark" ? shot.dark : shot.light) : "";

  return (
    <Section id="apps">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:items-center lg:gap-14">
        <Reveal>
          <span className="inline-flex items-center gap-2 rounded-pill border border-border bg-surface px-3.5 py-1.5 text-xs font-medium text-text-secondary">
            <LayoutGrid size={14} aria-hidden="true" />
            {t("apps.badge")}
          </span>
          <h2 className="mt-5 text-balance text-3xl font-bold tracking-tight text-text-primary sm:text-section-title">
            {t("apps.title")}
          </h2>
          <p className="mt-4 text-balance text-base leading-relaxed text-text-secondary">
            {t("apps.subtitle")}
          </p>

          <ul className="mt-8 space-y-5">
            {capabilities.map((capability) => {
              const Icon = capability.icon;
              return (
                <li key={capability.id} className="flex gap-3.5">
                  <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-primary/12 text-primary">
                    <Icon size={18} aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="text-[15px] font-semibold text-text-primary">
                      {t(`${capability.key}.title`)}
                    </h3>
                    <p className="mt-1 text-sm leading-relaxed text-text-secondary">
                      {t(`${capability.key}.desc`)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>

          <ButtonLink to={path("download")} variant="secondary" size="md" className="mt-8">
            <Download size={16} aria-hidden="true" />
            {t("apps.cta")}
          </ButtonLink>
        </Reveal>

        {shot && (
          <Reveal delay={120}>
            <div className="overflow-hidden rounded-card border border-border bg-surface shadow-raised">
              <Screenshot
                src={shotSrc}
                srcSet={responsiveScreenshotSrcSet(shotSrc)}
                sizes="(min-width: 1024px) 52vw, 100vw"
                alt={t("apps.screenshotAlt")}
                width={shot.width}
                height={shot.height}
              />
            </div>
            <p className="mt-2 text-xs leading-relaxed text-text-secondary">
              {t("apps.screenshotNote")}
            </p>
          </Reveal>
        )}
      </div>
    </Section>
  );
}
