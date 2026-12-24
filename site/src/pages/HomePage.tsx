import { ClientBoard } from "@/components/home/ClientBoard";
import { DataPrivacy } from "@/components/home/DataPrivacy";
import { Downloads } from "@/components/home/Downloads";
import { Faq } from "@/components/home/Faq";
import { Hero } from "@/components/home/Hero";
import { MoreAbilities } from "@/components/home/MoreAbilities";
import { RoutingDemo } from "@/components/home/RoutingDemo";
import { RulesTable } from "@/components/home/RulesTable";
import { Screens } from "@/components/home/Screens";
import { useLang, useT } from "@/hooks/useLang";
import { useSeo } from "@/hooks/useSeo";

export default function HomePage() {
  const t = useT();
  useSeo({ title: t("home.seoTitle"), description: t("home.seoDesc"), lang: useLang() });
  return (
    <>
      <Hero />
      <RoutingDemo />
      <ClientBoard />
      <RulesTable />
      <Screens />
      <MoreAbilities />
      <DataPrivacy />
      <Faq />
      <Downloads />
    </>
  );
}
