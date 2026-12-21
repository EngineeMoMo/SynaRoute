import { BrainSpotlight } from "@/components/sections/BrainSpotlight";
import { Features } from "@/components/sections/Features";
import { RoutingCapabilities } from "@/components/sections/RoutingCapabilities";
import { AppsSpotlight } from "@/components/sections/AppsSpotlight";
import { Screenshots } from "@/components/sections/Screenshots";
import { Downloads } from "@/components/sections/Downloads";
import { GettingStarted } from "@/components/sections/GettingStarted";
import { Security } from "@/components/sections/Security";
import { FAQ } from "@/components/sections/FAQ";
import { FinalCTA } from "@/components/sections/FinalCTA";

export function HomeContinuation() {
  return (
    <>
      <BrainSpotlight />
      <Features />
      <RoutingCapabilities />
      <AppsSpotlight />
      <Screenshots />
      <Downloads />
      <GettingStarted />
      <Security />
      <FAQ />
      <FinalCTA />
    </>
  );
}
