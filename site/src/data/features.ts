import type { LucideIcon } from "lucide-react";
import {
  Shuffle,
  Layers,
  ShieldCheck,
  ArrowLeftRight,
  Replace,
  KeyRound,
  PlugZap,
  ScrollText,
  PackageOpen,
  PanelBottom,
  Stethoscope,
  ShieldOff,
  TrendingUp,
  Wallet,
  Network,
  SlidersHorizontal,
  Waypoints,
  Sliders,
  History,
  Ban,
  Activity,
  Gauge,
} from "lucide-react";

/**
 * 首页的优势与功能数据。
 *
 * 只存 i18n key，不存文案 —— 保证中英两版结构完全一致，也避免文案散落在组件里。
 */

export interface Benefit {
  id: string;
  icon: LucideIcon;
  /** 取词前缀，实际 key 为 `${i18nPrefix}.name` / `.desc` / `.more` */
  i18nPrefix: string;
}

export const benefits: Benefit[] = [
  { id: "failover", icon: Shuffle, i18nPrefix: "benefits.failover" },
  { id: "threeClients", icon: Layers, i18nPrefix: "benefits.threeClients" },
  { id: "local", icon: ShieldCheck, i18nPrefix: "benefits.local" },
  { id: "protocol", icon: ArrowLeftRight, i18nPrefix: "benefits.protocol" },
];

export interface Feature {
  id: string;
  icon: LucideIcon;
  /** 取词前缀，实际 key 为 `${i18nPrefix}.name` / `.short` / `.desc` */
  i18nPrefix: string;
  /**
   * 在 Bento 网格里占据的宽度。
   *
   * 🔴 **`third` 的数量必须是 6 的倍数**，`half` 必须是偶数。
   *
   * 为什么是 6 而不是 3：small 网格是 `sm:grid-cols-2 lg:grid-cols-3`，
   * 两档都要排满，所以数量得同时被 2 和 3 整除。
   *
   * 这条约束原先写的是「六个 third」并只说了三列那一档 —— 0.1.30~0.1.33 加了
   * 四条 third（变成 10 条）之后它就破了，而**注释不是判据**，没有任何东西报错：
   * 桌面端最后一行只剩「余额查询」一张孤卡、右侧空掉约 770×255px，
   * 看起来像是漏排了。现在保持为 18 条，让旧能力与近期路由、会话能力各自排满。
   *
   * ⚠️ 只在 `lg` 那一档才看得出来（<640px 单列、640~1023px 两列都排得满），
   * 所以自测时窗口不拉到 1024 以上是发现不了的。
   *
   * 大脑聚合不在这个列表里 —— 它有独立的 `BrainSpotlight` 区块，别再往这儿加一份。
   */
  span: "half" | "third";
}

// 🔴 **`half` 今天是空的，这是刻意的，别顺手加回来。**
//
// 原先这里有两条 half 大卡：`features.failover` 与 `features.protocol` —— 而它们与
// `benefits` 里的 `failover` / `protocol` 是同一件事讲两遍（两处 id 逐字同名，
// 文案也只是换了说法）。读者在两屏之内被同一件事说服两次，第二次不增加信息只增加
// 长度，还会让人怀疑功能被拆开凑数了；那两张卡占的约 600px 又正好在页面最靠前的
// 黄金位置。已把它们的机制长文并进 `benefits.*.more`（那个承载位本来就有）。
//
// 也就是说这一屏现在只讲**只讲一次**的能力，标题「完整能力」才名副其实。
// 要新增能力一律进 `third`（并保持 6 的倍数）；真要恢复 half 形态，先确认它讲的
// 事情在 Benefits 里没有对应条目。`Features.tsx` 对空 `half` 是安全的
// （`wide.map` 直接渲染出零个节点，那个网格容器本身不产生高度）。
export const features: Feature[] = [
  { id: "mapping", icon: Replace, i18nPrefix: "features.mapping", span: "third" },
  { id: "secret", icon: KeyRound, i18nPrefix: "features.secret", span: "third" },
  { id: "apply", icon: PlugZap, i18nPrefix: "features.apply", span: "third" },
  { id: "logs", icon: ScrollText, i18nPrefix: "features.logs", span: "third" },
  { id: "portable", icon: PackageOpen, i18nPrefix: "features.portable", span: "third" },
  { id: "tray", icon: PanelBottom, i18nPrefix: "features.tray", span: "third" },
  // 0.1.30~0.1.33 新增的四条。放在末尾而不是插到前面：前几条回答「为什么要装它」，
  // 这四条回答「装了之后还有这些」——顺序本身就是一层信息。
  { id: "diag", icon: Stethoscope, i18nPrefix: "features.diag", span: "third" },
  { id: "resilience", icon: ShieldOff, i18nPrefix: "features.resilience", span: "third" },
  { id: "usage", icon: TrendingUp, i18nPrefix: "features.usage", span: "third" },
  { id: "balance", icon: Wallet, i18nPrefix: "features.balance", span: "third" },
  // 0.1.41~0.1.42 的两条，官网此前一个字都没提。补上它们同时把 third 凑回 18
  //（6 的倍数，见上面 span 的说明）。
  { id: "lan", icon: Network, i18nPrefix: "features.lan", span: "third" },
  { id: "codexModels", icon: SlidersHorizontal, i18nPrefix: "features.codexModels", span: "third" },
  // v0.1.94 之后的路由与会话能力，按产品里的入口顺序放在最后一组。
  { id: "overview", icon: Waypoints, i18nPrefix: "features.overview", span: "third" },
  { id: "policies", icon: Sliders, i18nPrefix: "features.policies", span: "third" },
  { id: "sessions", icon: History, i18nPrefix: "features.sessions", span: "third" },
  { id: "activeRequests", icon: Ban, i18nPrefix: "features.activeRequests", span: "third" },
  { id: "traffic", icon: Activity, i18nPrefix: "features.traffic", span: "third" },
  { id: "reliability", icon: Gauge, i18nPrefix: "features.reliability", span: "third" },
];

export interface Step {
  id: string;
  i18nPrefix: string;
}

export const steps: Step[] = [
  { id: "s1", i18nPrefix: "steps.s1" },
  { id: "s2", i18nPrefix: "steps.s2" },
  { id: "s3", i18nPrefix: "steps.s3" },
];
