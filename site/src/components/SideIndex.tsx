import { useT } from "@/hooks/useLang";
import { cn } from "@/lib/utils";

/** 长页面的目录：宽屏固定在一侧，窄屏不显示（手机上的目录由各页自己决定放哪）。 */
export function SideIndex({ items, className }: { items: { id: string; text: string; level?: 2 | 3 }[]; className?: string }) {
  const t = useT();
  if (items.length < 2) return null;
  return (
    <nav
      aria-label={t("common.onThisPage")}
      className={cn("sticky top-24 hidden max-h-[calc(100vh-8rem)] self-start overflow-y-auto text-[0.94rem]", className)}
    >
      <p className="font-semibold">{t("common.onThisPage")}</p>
      <ul className="mt-3 space-y-2.5">
        {items.map(({ id, text, level }) => (
          <li key={id}>
            <a
              href={`#${id}`}
              className={cn("block leading-snug text-text-secondary transition-colors hover:text-primary", level === 3 && "pl-4")}
            >
              {text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
