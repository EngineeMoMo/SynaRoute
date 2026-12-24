import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { Logo } from "@/components/ui/Logo";
import { ThemeButton } from "@/components/ui/ThemeButton";
import { siteConfig } from "@/config/site";
import { useLocalizedPath, useOtherLanguage, useT } from "@/hooks/useLang";
import { cn, externalLinkProps } from "@/lib/utils";

const NAV = [
  { path: "features", labelKey: "nav.features" },
  { path: "docs/clients", labelKey: "nav.clients" },
  { path: "docs", labelKey: "nav.docs" },
  { path: "changelog", labelKey: "nav.changelog" },
];

const navLink = "underline-offset-8 hover:underline aria-[current=page]:font-bold";

/**
 * 顶栏不固定在屏幕上，手机上的菜单直接在它下面展开、把内容往下推，
 * 不盖住页面，也就不需要锁滚动和管理焦点。
 */
export function Header() {
  const t = useT();
  const path = useLocalizedPath();
  const other = useOtherLanguage();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => setOpen(false), [pathname]);

  const links = (
    <>
      {NAV.map(({ path: to, labelKey }) => (
        <NavLink key={to} to={path(to)} end className={navLink}>
          {t(labelKey)}
        </NavLink>
      ))}
      <a href={siteConfig.github.url} {...externalLinkProps} className={navLink}>
        GitHub
      </a>
      <Link to={other.to} hrefLang={other.lang} lang={other.lang} state={{ keepScroll: true }} className={navLink}>
        {t("common.otherLanguage")}
      </Link>
    </>
  );

  return (
    <header
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        setOpen(false);
        toggle.current?.focus();
      }}
    >
      <div className="wrap flex h-16 items-center gap-7 lg:h-20">
        <Link to={path("")} className="mr-auto flex">
          <Logo />
        </Link>
        <nav aria-label={t("nav.main")} className="hidden items-center gap-7 text-[0.96rem] lg:flex">
          {links}
        </nav>
        <ThemeButton className="-mx-3 hidden lg:inline-flex" />
        <Link
          to={path("download")}
          className="hidden bg-primary-solid px-4 py-2 text-[0.96rem] font-bold leading-snug text-primary-foreground transition-colors hover:bg-primary-deep sm:block"
        >
          {t("nav.download")}
        </Link>
        <button
          ref={toggle}
          type="button"
          aria-expanded={open}
          aria-controls="mobile-menu"
          onClick={() => setOpen((value) => !value)}
          className="-mr-2 -ml-3 min-h-11 px-2 font-bold lg:hidden"
        >
          {open ? t("nav.close") : t("nav.menu")}
        </button>
      </div>
      <nav
        id="mobile-menu"
        aria-label={t("nav.main")}
        hidden={!open}
        className="border-y border-border bg-surface lg:hidden"
      >
        <div className="wrap flex flex-col py-3 [&>a]:py-2.5">
          {/* 手机上顶栏放不下下载按钮，收进菜单 */}
          <NavLink to={path("download")} end className={cn(navLink, "sm:hidden")}>
            {t("nav.download")}
          </NavLink>
          {links}
          <ThemeButton className="-ml-2.5" />
        </div>
      </nav>
    </header>
  );
}
