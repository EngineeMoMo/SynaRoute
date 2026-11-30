import { lazy, Suspense } from "react";
import { Hero } from "@/components/sections/Hero";
import { Benefits } from "@/components/sections/Benefits";
import { useSeo } from "@/hooks/useSeo";
import { useLang, useT } from "@/hooks/useLang";

const HomeContinuation = lazy(() =>
  import("@/components/sections/HomeContinuation").then(({ HomeContinuation: Component }) => ({ default: Component })),
);

export default function HomePage() {
  const t = useT();
  const lang = useLang();

  useSeo({
    title: t("hero.pageTitle"),
    description: t("hero.desc"),
    lang,
  });

  return (
    <>
      <Hero />
      <Benefits />
      <Suspense fallback={<div aria-busy="true" className="min-h-px" />}>
        <HomeContinuation />
      </Suspense>
    </>
  );
}
