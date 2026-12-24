import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { Github, Menu, X } from "lucide-react";
import { smallButton } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";
import { iconButton, ThemeButton } from "@/components/ui/ThemeButton";
import { siteConfig } from "@/config/site";
import { useLocalizedPath, useOtherLanguage, useT } from "@/hooks/useLang";
import { cn, externalLinkProps } from "@/lib/utils";

const NAV = [
  { path: "features", labelKey: "nav.features" },
  { path: "docs/clients", labelKey: "nav.clients" },
  { path: "docs", labelKey: "nav.docs" },
  { path: "changelog", labelKey: "nav.changelog" },
];

const navLink =
  "whitespace-nowrap rounded-full px-3.5 py-1.5 text-[0.9rem] text-text-secondary transition-colors hover:text-text-primary aria-[current=page]:text-text-primary";

/**
 * 顶栏固定在屏幕上方。手机上的菜单在它下面展开，盖在页面上，自己能滚动。
 * 菜单不锁住页面，所以也不用管理焦点：按 Esc、点别处、焦点移到外面或者换页都会收起。
 */
export function Header() {
  const t = useT();
  const path = useLocalizedPath();
  const other = useOtherLanguage();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const header = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => !header.current?.contains(event.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  const links = NAV.map(({ path: to, labelKey }) => (
    <NavLink key={to} to={path(to)} end className={navLink}>
      {t(labelKey)}
    </NavLink>
  ));
  const language = (
    <Link to={other.to} hrefLang={other.lang} lang={other.lang} state={{ keepScroll: true }} className={navLink}>
      {t("common.otherLanguage")}
    </Link>
  );

  return (
    <header
      ref={header}
      className="site-header"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        setOpen(false);
        toggle.current?.focus();
      }}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) setOpen(false);
      }}
    >
      <div className="wrap flex h-[52px] items-center">
        <div className="flex flex-1">
          <Link to={path("")} className="flex rounded-[10px]">
            <Logo size={26} />
          </Link>
        </div>
        <nav aria-label={t("nav.main")} className="hidden items-center gap-1 lg:flex">
          {links}
        </nav>
        <div className="flex flex-1 items-center justify-end gap-1">
          <span className="hidden lg:block">{language}</span>
          <ThemeButton />
          <a
            href={siteConfig.github.url}
            {...externalLinkProps}
            aria-label={t("footer.source")}
            title={t("footer.source")}
            className={cn(iconButton, "hidden sm:inline-flex")}
          >
            <Github size={18} strokeWidth={1.8} aria-hidden="true" />
          </a>
          <Link to={path("download")} className={cn(smallButton, "ml-2 hidden bg-text-primary text-page hover:bg-text-primary/85 sm:inline-flex")}>
            {t("nav.download")}
          </Link>
          <button
            ref={toggle}
            type="button"
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? t("nav.close") : t("nav.menu")}
            onClick={() => setOpen((value) => !value)}
            className={cn(iconButton, "-mr-2.5 text-text-primary lg:hidden")}
          >
            {open ? <X size={22} strokeWidth={1.8} aria-hidden="true" /> : <Menu size={22} strokeWidth={1.8} aria-hidden="true" />}
          </button>
        </div>
      </div>
      <nav
        id="mobile-menu"
        aria-label={t("nav.main")}
        hidden={!open}
        className="mobile-menu absolute inset-x-0 top-full overflow-y-auto overscroll-contain border-b border-border bg-page shadow-raised lg:hidden"
      >
        <div className="wrap flex flex-col pb-6 pt-3 [&>a]:-mx-3.5 [&>a]:py-3 [&>a]:text-[1.35rem] [&>a]:font-semibold [&>a]:leading-snug [&>a]:text-text-primary">
          <NavLink to={path("download")} end className={navLink}>
            {t("nav.download")}
          </NavLink>
          {links}
          <a href={siteConfig.github.url} {...externalLinkProps} className={navLink}>
            GitHub
          </a>
          {language}
        </div>
      </nav>
    </header>
  );
}
