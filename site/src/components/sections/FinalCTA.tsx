import { Github } from "lucide-react";
import { Container } from "@/components/ui/Section";
import { ButtonExternal } from "@/components/ui/Button";
import { HeroDownloadButton, HeroPlatformLink } from "@/components/DownloadUI";
import { LogoMark } from "@/components/ui/Logo";
import { siteConfig } from "@/config/site";
import { useLang, useT } from "@/hooks/useLang";

export function FinalCTA() {
  const t = useT();
  const lang = useLang();
  // 只有中文需要锁住换行点，理由同 Hero 的 h1
  const lockWrap = lang === "zh" ? "whitespace-nowrap" : undefined;

  return (
    <section className="py-16 sm:py-20 lg:py-24">
      <Container>
        <div className="relative overflow-hidden rounded-card border border-border bg-surface px-6 py-14 text-center shadow-raised sm:px-10">

          <LogoMark size={44} className="mx-auto" />
          {/* 标题拆两段并对中文锁 nowrap：不锁的话 390px 下会断成
              「让多／个模型一起想」这种半个词（同 Hero 的 h1）。 */}
          <h2 className="mt-6 text-balance text-2xl font-bold tracking-tight text-text-primary sm:text-3xl">
            <span className={lockWrap}>{t("cta.titleLead")}</span>
            <span className={lockWrap}>{t("cta.titleTail")}</span>
          </h2>
          <p className="mt-3 text-base text-text-secondary">{t("cta.desc")}</p>

          {/* 与 Hero 同构，故同样只放两个按钮 —— 那处 16px 垂直错位在这里也存在过。
              「其它平台」链接必须一并保留：这是最后一个转化点，
              认错平台而没有出路 = 用户下到装不上的包。 */}
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <HeroDownloadButton />
            <ButtonExternal href={siteConfig.github.url} variant="outline" size="xl" className="w-full sm:w-auto">
              <Github size={19} aria-hidden="true" />
              {t("common.viewGithub")}
            </ButtonExternal>
          </div>

          {/* 平台徽标与版本号**刻意不再重复一遍**：它们在 Hero 里已经出现过，
              而这里连着「其它平台」链接一共三层小字，把这一块从「最后一推」
              读成了首屏的复印件。真正不能省的是那条出路链接（见上面的理由）。 */}
          <div className="mt-4 flex justify-center">
            <HeroPlatformLink />
          </div>
        </div>
      </Container>
    </section>
  );
}
