import { Badge } from "@/components/ui/Badge";
import type { HealthState } from "@/types";
import { remainingText } from "@/lib/routeStops";
import { useNow } from "@/lib/useNow";
import { useT } from "@/lib/useT";
import { cn } from "@/lib/utils";

/**
 * 探测结论的「保鲜期」。超过这个时长的**失败**结论不再当成当下事实。
 *
 * 取 1 小时：比定时探测的最长间隔宽裕（用户可把间隔设到 30 分钟），
 * 正常启用的 Key 不会被误判成过期；而停用 Key 的状态本就不再更新，
 * 一小时后它是什么样谁也说不准，如实标成「已过期」比给个确定结论诚实。
 */
const STALE_MS = 60 * 60 * 1000;

/**
 * 把毫秒时长拆成 {单位, 数值}，交给 i18n 组装文案。
 *
 * 不在这里直接拼中文串：本项目双语（zh/en 各一份文案），组件里硬编码会让英文界面
 * 出现中文单位。故只算数值 + 选一个 key，措辞交给语言包。
 */
function agoParts(ms: number): { key: string; n: number } {
  const min = Math.floor(ms / 60000);
  if (min < 60) return { key: "health.agoMinutes", n: min };
  const h = Math.floor(min / 60);
  if (h < 24) return { key: "health.agoHours", n: h };
  return { key: "health.agoDays", n: Math.floor(h / 24) };
}

/** 状态前的小圆环，颜色跟着文字走。 */
function Ring({ pulse }: { pulse?: boolean }) {
  return <span aria-hidden className={cn("h-2 w-2 shrink-0 rounded-full border-2 border-current", pulse && "status-pulse")} />;
}

/**
 * Key 的状态。暂停（真实请求连续失败）盖过健康检查的结论。
 *
 * `probeOnly`：只说健康检查本身。客户端页用它 —— 那里名字后面已经有一句
 * 「现在会不会选它」（和总览同一个来源，见 lib/routeStops），这里再说一遍就重复了。
 */
export function HealthBadge({ health, probeOnly = false }: { health: HealthState; probeOnly?: boolean }) {
  const t = useT();
  const until = probeOnly ? 0 : health.breakerUntil ?? 0;
  const now = useNow(until > Date.now());
  if (until > now) {
    // 暂停只由实时请求连续失败引起，和健康检查无关；说明里写到几点为止。
    return (
      <Badge variant="danger" className="tabular-nums" title={t("health.breakerFromLive", { time: new Date(until).toLocaleTimeString() })}>
        <Ring />{t("overview.stop.paused", { time: remainingText(until - now, t) })}
      </Badge>
    );
  }

  switch (health.status) {
    case "up":
      return <Badge variant="success"><Ring />{t("health.up")}</Badge>;
    case "down": {
      // 陈旧结论不当成当下事实（2026-08-02 真机发现）：定时检查只扫**启用**的 Key，
      // 一条 Key 停用期间状态会永久冻结在它上次的结论上。实测见过显示
      // 「探测不可达 · 10 天前」，而那家上游早已恢复、真实转发也成功 —— 用户据此
      // 以为「这个 Key 现在是坏的」，方向完全错了。
      //
      // 超过 STALE_MS 就只说「状态已过期」并提示手动检测，不再给出确定性结论。
      // 注意：**只对 down 做这件事**。up 过期不必特别处理（乐观陈旧不会误导用户
      // 去排查一个不存在的故障），而 down 过期会。
      const age = health.lastChecked ? Date.now() - health.lastChecked : 0;
      if (health.lastChecked && age > STALE_MS) {
        const { key, n } = agoParts(age);
        return <Badge title={t("health.staleTitle", { ago: t(key, { n: String(n) }) })}><Ring />{t("health.stale")}</Badge>;
      }
      // 检查连不上不等于不会用它：没被暂停就照样会试。所以是橙色而不是红色，提示里也说明这一点。
      return <Badge variant="warning" title={t("health.downProbeTitle")}><Ring />{t("health.downProbe")}</Badge>;
    }
    case "checking":
      // 只有进行中这一个状态会动，其余一律静止；光晕用 currentColor，跟着文字的颜色走。
      return <Badge variant="info"><Ring pulse />{t("health.checking")}</Badge>;
    default:
      return <Badge><Ring />{t("health.unknown")}</Badge>;
  }
}
