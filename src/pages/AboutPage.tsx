import { useState } from "react";
import { Section } from "@/components/ui/Section";
import { Button, IconButton } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { useT } from "@/lib/useT";
import { openExternalUrl } from "@/lib/openExternal";
import { useStore } from "@/store";
import { Check, Copy, ExternalLink, Github, Globe, Mail, Star, type LucideIcon } from "lucide-react";

/** 作者的 GitHub 用户名 —— 头像、主页都由它派生，改人只需改这一处。 */
const GH_USER = "EngineeMoMo";
/** 项目仓库（Release / Issue 都在这里）。 */
const REPO_URL = `https://github.com/${GH_USER}/SynaRoute`;
const AUTHOR_URL = `https://github.com/${GH_USER}`;
/**
 * 头像走 GitHub 的 `.png` 短链而非 API 返回的 avatars.githubusercontent.com 直链：
 * 前者是稳定的永久地址（换头像自动跟随），后者带 `?v=` 版本参数、换头像后旧链可能失效。
 */
const AVATAR_URL = `https://github.com/${GH_USER}.png?size=160`;

/**
 * 联系方式。空串 = 未提供，`ContactRow` 会渲染成灰色「待补充」而不是一个点了没反应的链接。
 * 换人/换域名只改这两行。
 */
const AUTHOR_EMAIL = "mhm292117@163.com";
const SITE_URL = "https://synaroute.mofamilys.com";

/**
 * 在系统默认浏览器/邮件客户端里打开外部链接。
 *
 * **必须走 shell 插件**，不能用 `window.open` 或 `<a target="_blank">`：WebView 里那些会
 * 试图在应用自己的窗口内导航（或被拦掉），用户会看到主界面被一个网页顶替、且回不去。
 * 失败时弹 toast —— 静默失败会让用户以为链接是坏的。
 */
async function openExternal(url: string, onError: (msg: string) => void) {
  try {
    // 走共用 helper：它统一挡掉非 http(s) scheme，并把「为何外链能前端开、
    // 本地目录必须后端开」的判据集中在一处（见 lib/openExternal.ts）。
    await openExternalUrl(url);
  } catch (e) {
    onError(String((e as Error)?.message ?? e));
  }
}

/** 一行「可复制 + 可打开」的联系信息。值为空时渲染成「待补充」灰字，不给可点的假链接。 */
function ContactRow({
  icon: Icon,
  label,
  value,
  href,
  t,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  href?: string;
  t: (k: string, vars?: Record<string, string | number>) => string;
}) {
  const showToast = useStore((s) => s.showToast);
  const [copied, setCopied] = useState(false);

  if (!value) {
    return (
      <div className="flex items-center gap-2.5 py-2">
        <Icon size={16} aria-hidden className="shrink-0 text-text-secondary" />
        <span className="w-24 shrink-0">{label}</span>
        <span className="text-xs text-text-secondary">{t("about.tbd")}</span>
      </div>
    );
  }

  const copy = () => {
    void navigator.clipboard?.writeText(value).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    });
  };

  return (
    <div className="flex items-center gap-1 py-1">
      <Icon size={16} aria-hidden className="mr-1.5 shrink-0 text-text-secondary" />
      <span className="mr-1.5 w-24 shrink-0">{label}</span>
      <span className="min-w-0 flex-1 truncate text-xs text-text-secondary" title={value}>{value}</span>
      <IconButton
        variant="ghost"
        label={t("about.copy")}
        onClick={copy}
        icon={copied ? <Check size={13} className="text-success" /> : <Copy size={13} />}
      />
      {href && (
        <IconButton
          variant="ghost"
          label={t("about.openInBrowser")}
          onClick={() => void openExternal(href, (m) => showToast("error", m))}
          icon={<ExternalLink size={13} />}
        />
      )}
    </div>
  );
}

/** 关于作者页：头像 + 联系方式 + 项目/主页链接。 */
export function AboutPage() {
  const t = useT();
  const showToast = useStore((s) => s.showToast);
  const [avatarFailed, setAvatarFailed] = useState(false);

  return (
    <div className="sr-scroll h-full">
      <PageHeader title={t("about.title")} description={t("about.subtitle")} />

      <div className="sr-page-body">
        <div className="sr-section flex items-start gap-5">
          {/* 首字母垫在头像下面：离线、公司网络屏蔽 github.com 或还没加载完时，这里不会空着。 */}
          <div className="relative flex h-[76px] w-[76px] shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/12 text-3xl font-semibold text-primary">
            <span aria-hidden>{GH_USER.slice(0, 1).toUpperCase()}</span>
            {!avatarFailed && (
              <img
                src={AVATAR_URL}
                alt={t("about.avatarAlt", { user: GH_USER })}
                className="absolute inset-0 h-full w-full object-cover"
                onError={() => setAvatarFailed(true)}
              />
            )}
          </div>
          <div className="min-w-0 max-w-[46rem]">
            <div className="flex flex-wrap items-baseline gap-x-3">
              <h2 className="text-lg font-semibold leading-tight">MoMo</h2>
              <span className="text-xs text-text-secondary">@{GH_USER}</span>
            </div>
            <p className="mt-1.5 leading-relaxed text-text-secondary">{t("about.authorBlurb")}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => void openExternal(AUTHOR_URL, (m) => showToast("error", m))}
              >
                <Github size={14} aria-hidden />{t("about.viewProfile")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void openExternal(REPO_URL, (m) => showToast("error", m))}
              >
                <Star size={14} aria-hidden />{t("about.starRepo")}
              </Button>
            </div>
          </div>
        </div>

        <Section title={t("about.contactTitle")}>
          <div className="sr-rows -my-1.5">
            <ContactRow icon={Github} label={t("about.github")} value={AUTHOR_URL} href={AUTHOR_URL} t={t} />
            <ContactRow icon={Github} label={t("about.repo")} value={REPO_URL} href={REPO_URL} t={t} />
            <ContactRow
              icon={Globe}
              label={t("about.site")}
              value={SITE_URL}
              href={SITE_URL || undefined}
              t={t}
            />
            <ContactRow
              icon={Mail}
              label={t("about.email")}
              value={AUTHOR_EMAIL}
              href={AUTHOR_EMAIL ? `mailto:${AUTHOR_EMAIL}` : undefined}
              t={t}
            />
          </div>
          <p className="max-w-[46rem] text-xs leading-relaxed text-text-secondary">{t("about.issueHint")}</p>
        </Section>

        <Section title={t("about.thanksTitle")}>
          <p className="max-w-[46rem] text-xs leading-relaxed text-text-secondary">{t("about.thanksBody")}</p>
        </Section>
      </div>
    </div>
  );
}
