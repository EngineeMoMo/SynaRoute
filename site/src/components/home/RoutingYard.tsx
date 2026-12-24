import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Pause, Play } from "lucide-react";
import { useT } from "@/hooks/useLang";
import { cn } from "@/lib/utils";

/** 示例线路：每条 Key 是一个岔口，断开的岔口走不通，请求开到下一个。 */
const KEYS = [
  { name: "relay-a", roleKey: "yard.role1", latency: 620 },
  { name: "relay-b", roleKey: "yard.role2", latency: 1240 },
  { name: "official", roleKey: "yard.role3", latency: 1980 },
];

/** 一套坐标。宽屏和手机各一套，单位是各自 viewBox 里的长度。 */
interface Geometry {
  width: number;
  height: number;
  /** 主线和出口线的高度；岔道以 45° 从主线接到出口线 */
  main: number;
  exit: number;
  keys: number[];
  rail: number;
  node: { radius: number; ring: number };
  /** 停车标：画在岔道上离岔口 distance 处，与岔道垂直 */
  stop: { distance: number; arm: number; width: number };
  train: { length: number; height: number; outline: number };
  /** 列车在断开的岔口前多远停下 */
  brake: number;
  /** 每毫秒走多远 */
  speed: number;
  /** 轨道伸出画面两侧的长度，超宽屏上线路一直通到窗口边缘 */
  overrun: number;
}

const WIDE: Geometry = {
  width: 1440,
  height: 400,
  main: 286,
  exit: 84,
  keys: [470, 780, 1090],
  rail: 14,
  node: { radius: 17, ring: 8 },
  stop: { distance: 50, arm: 19, width: 10 },
  train: { length: 46, height: 22, outline: 4 },
  brake: 44,
  speed: 0.68,
  overrun: 480,
};

const NARROW: Geometry = {
  width: 390,
  height: 210,
  main: 138,
  exit: 72,
  keys: [112, 200, 288],
  rail: 8,
  node: { radius: 10.5, ring: 5 },
  stop: { distance: 26, arm: 10, width: 6 },
  train: { length: 27, height: 14, outline: 3 },
  brake: 31,
  speed: 0.2,
  overrun: 70,
};

const STOP_MS = 380;
const REST_MS = 900;

const percent = (value: number, total: number) => `${((value / total) * 100).toFixed(3)}%`;

/** 从左侧进站，到接通的岔口拐上出口线；一条都不通时停在最后一个岔口前。 */
function routePath(g: Geometry, hit: number | null): string {
  const start = `M${-g.overrun} ${g.main}`;
  if (hit === null) return `${start} H${g.keys[g.keys.length - 1] - g.brake}`;
  const x = g.keys[hit];
  return `${start} H${x} L${x + g.main - g.exit} ${g.exit} H${g.width + g.overrun}`;
}

/** 列车的时刻表：在每个断开的岔口前停一下，再开往下一个。 */
function schedule(g: Geometry, hit: number | null) {
  const depth = g.main - g.exit;
  const stops = g.keys.slice(0, hit ?? g.keys.length).map((x) => x - g.brake + g.overrun);
  const total =
    hit === null
      ? stops[stops.length - 1]
      : g.keys[hit] + g.overrun + depth * Math.SQRT2 + (g.width + g.overrun - g.keys[hit] - depth);

  const points = [0];
  const times = [0];
  let clock = 0;
  let position = 0;
  const travel = (to: number) => {
    clock += (to - position) / g.speed;
    position = to;
    points.push(to / total);
    times.push(clock);
  };
  const wait = (ms: number) => {
    clock += ms;
    points.push(position / total);
    times.push(clock);
  };
  for (const stop of stops) {
    travel(stop);
    wait(STOP_MS);
  }
  if (hit !== null) travel(total);
  wait(REST_MS);

  return {
    dur: `${Math.round(clock)}ms`,
    keyPoints: points.map((value) => value.toFixed(4)).join(";"),
    keyTimes: times.map((value) => (value / clock).toFixed(4)).join(";"),
  };
}

function Track({
  geometry: g,
  cut,
  hit,
  moving,
  className,
}: {
  geometry: Geometry;
  cut: boolean[];
  hit: number | null;
  moving: boolean;
  className: string;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const run = useRef<SVGAnimationElement>(null);
  const depth = g.main - g.exit;
  const path = routePath(g, hit);
  const plan = useMemo(() => schedule(g, hit), [g, hit]);
  const state = cut.join();

  useEffect(() => {
    if (moving) svg.current?.unpauseAnimations();
    else svg.current?.pauseAnimations();
  }, [moving]);

  // 线路变了，列车从头开。第一次加载时动画已经自己开始，不用再启动。
  const first = useRef(state);
  useEffect(() => {
    if (first.current === state) return;
    first.current = "";
    run.current?.beginElement();
  }, [state]);

  const train = (
    <rect
      x={-g.train.length / 2}
      y={-g.train.height / 2}
      width={g.train.length}
      height={g.train.height}
      rx={g.train.outline}
      strokeWidth={g.train.outline}
      className="fill-go"
      stroke="#15131f"
    />
  );
  const resting =
    hit === null
      ? `translate(${g.keys[g.keys.length - 1] - g.brake} ${g.main})`
      : `translate(${g.keys[hit] + depth / 2} ${g.main - depth / 2}) rotate(-45)`;

  return (
    <svg ref={svg} viewBox={`0 0 ${g.width} ${g.height}`} aria-hidden="true" className={className}>
      <g fill="none" strokeLinejoin="round" strokeWidth={g.rail} className="stroke-rail">
        <path d={`M${-g.overrun} ${g.main} H${g.width + g.overrun}`} />
        {g.keys.map((x) => (
          <path key={x} d={`M${x} ${g.main} L${x + depth} ${g.exit} H${g.width + g.overrun}`} />
        ))}
      </g>
      <path
        key={state}
        d={path}
        pathLength={1}
        fill="none"
        strokeLinejoin="round"
        strokeWidth={g.rail}
        className="yard-lit stroke-primary"
      />
      {g.keys.map((x, index) => {
        const [cx, cy, arm] = [x + g.stop.distance, g.main - g.stop.distance, g.stop.arm];
        return (
          <g key={x}>
            {cut[index] && (
              <path
                d={`M${cx - arm} ${cy - arm} L${cx + arm} ${cy + arm}`}
                strokeWidth={g.stop.width}
                className="yard-stop stroke-danger"
              />
            )}
            <circle
              cx={x}
              cy={g.main}
              r={g.node.radius}
              strokeWidth={g.node.ring}
              className={cn(
                "fill-surface",
                cut[index] ? "stroke-danger" : index === hit ? "stroke-primary" : "stroke-rail",
              )}
            />
          </g>
        );
      })}
      <g className="motion-reduce:hidden">
        {train}
        <animateMotion
          ref={run as React.Ref<SVGElement>}
          path={path}
          rotate="auto"
          calcMode="linear"
          repeatCount="indefinite"
          {...plan}
        />
      </g>
      <g className="hidden motion-reduce:block" transform={resting}>
        {train}
      </g>
    </svg>
  );
}

/** 盖在线路图上的一块区域，宽窄两套位置都写进 CSS 变量，由媒体查询选用。 */
function spot(place: (g: Geometry) => [left: number, top: number, width: number, height: number]): CSSProperties {
  const vars = (prefix: string, g: Geometry) => {
    const [left, top, width, height] = place(g);
    return {
      [`--${prefix}l`]: percent(left, g.width),
      [`--${prefix}t`]: percent(top, g.height),
      [`--${prefix}w`]: percent(width, g.width),
      [`--${prefix}h`]: percent(height, g.height),
    };
  };
  return { ...vars("n", NARROW), ...vars("w", WIDE) } as CSSProperties;
}

/**
 * 首屏的线路图。点任意一条 Key 让它断开，列车（请求）会停在那个岔口前，再开往下一条。
 *
 * 一开始就是第一条断开的样子：不用点也能看懂这个程序做什么。
 */
export function RoutingYard() {
  const t = useT();
  const [cut, setCut] = useState([true, false, false]);
  const [playing, setPlaying] = useState(true);
  const [visible, setVisible] = useState(true);
  const root = useRef<HTMLDivElement>(null);

  // 滚出屏幕后停下，回来再接着开
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    if (root.current) observer.observe(root.current);
    return () => observer.disconnect();
  }, []);

  const found = cut.indexOf(false);
  const hit = found < 0 ? null : found;
  const skipped = KEYS.slice(0, hit ?? KEYS.length).map(({ name }) => name);
  const moving = playing && visible;

  let sentence: string;
  if (hit === null) sentence = t("yard.sayNone");
  else if (skipped.length) sentence = t("yard.sayNext", { cut: skipped.join(t("common.listSep")), hit: KEYS[hit].name });
  else if (cut.includes(true)) sentence = t("yard.sayBehind", { hit: KEYS[hit].name });
  else sentence = t("yard.sayAll");

  return (
    <div ref={root}>
      <div className="yard" role="group" aria-label={t("yard.label")}>
        <div className="yard-map">
          <Track geometry={NARROW} cut={cut} hit={hit} moving={moving} className="md:!hidden" />
          <Track geometry={WIDE} cut={cut} hit={hit} moving={moving} className="!hidden md:!block" />

          <div className="yard-spot flex flex-col justify-end" style={spot((g) => [g.width * 0.05, 0, g.width * 0.24, g.main - g.node.radius * 1.5])}>
            <span className="yard-name">Claude Code</span>
          </div>
          <div className="yard-spot" style={spot((g) => [g.width * 0.05, g.main + g.node.radius * 1.5, g.width * 0.24, g.height - g.main])}>
            <span className="yard-note hidden text-text-secondary md:block">{t("yard.sent")}</span>
          </div>
          <div
            className="yard-spot flex flex-col items-end justify-end text-right"
            style={spot((g) => [g.width * 0.45, 0, g.width * 0.5, g.exit - g.node.radius * 1.2])}
          >
            <span className="yard-name">{hit === null ? t("yard.none") : "200"}</span>
            <span className="yard-note text-text-secondary">{hit === null ? t("yard.noneNote") : t("yard.returned")}</span>
          </div>

          {KEYS.map(({ name, roleKey }, index) => (
            <button
              key={name}
              type="button"
              aria-pressed={cut[index]}
              aria-label={t(cut[index] ? "yard.keyCut" : "yard.keyOk", { name })}
              onClick={() => setCut((current) => current.map((value, at) => (at === index ? !value : value)))}
              className="yard-spot group flex flex-col justify-end pb-1 text-left"
              style={spot((g) => {
                const reach = (g.keys[1] - g.keys[0]) / 2;
                return [g.keys[index] - g.node.radius * 1.1, g.main - reach * 0.7, reach * 1.8, g.height - g.main + reach * 0.7];
              })}
            >
              <span className="yard-name underline-offset-4 group-hover:underline">{name}</span>
              <span className={cn("yard-note", cut[index] ? "font-bold text-danger" : "text-text-secondary")}>
                {cut[index] ? (
                  <>
                    503<span className="hidden md:inline">{t("yard.cutNote")}</span>
                  </>
                ) : (
                  t(roleKey)
                )}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="border-t border-border">
        {/* 手机上给两行字留好高度：句子有长有短，点 Key 时下面的内容不会跟着跳 */}
        <div className="wrap flex flex-col gap-x-7 gap-y-1 py-4 min-[1420px]:flex-row min-[1420px]:items-center min-[1420px]:justify-between">
          <div className="flex flex-wrap items-center gap-x-6">
            <p aria-live="polite" className="min-h-[3.2rem] font-bold sm:min-h-0">
              {sentence}
            </p>
            <p className="flex items-center gap-1 text-sm text-text-secondary">
              {t("yard.sample")}
              <button
                type="button"
                onClick={() => setPlaying((value) => !value)}
                aria-label={playing ? t("yard.pause") : t("yard.play")}
                title={playing ? t("yard.pause") : t("yard.play")}
                className="inline-flex h-8 w-8 items-center justify-center hover:text-text-primary motion-reduce:hidden"
              >
                {playing ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
              </button>
            </p>
          </div>
          <code className="min-h-[2.75rem] min-w-0 break-words font-mono text-[0.86rem] sm:min-h-0">
            {hit === null
              ? "HTTP/1.1 529"
              : `X-SynaRoute-Decision: key=${KEYS[hit].name}; model=claude-opus-5-5; attempts=${hit + 1}; latency_ms=${KEYS[hit].latency}`}
          </code>
        </div>
      </div>
    </div>
  );
}
