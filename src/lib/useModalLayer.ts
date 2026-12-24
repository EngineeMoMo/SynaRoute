import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

/**
 * 弹窗、抽屉、命令面板共用的键盘规则。
 *
 * - Tab 只在最上面一层里循环；
 * - Esc 只关最上面一层。监听挂在 window 的**冒泡**阶段，内部控件（下拉列表、数字框）
 *   先处理 Esc 并 `preventDefault` 后，这里就不再关弹窗；
 * - 关闭后焦点回到打开它的控件；那个控件已经不在时，退到外一层弹窗，再退到主区。
 *
 * 各弹窗不要再自己监听 Esc / Tab：两份监听同时在，按一次 Esc 会关掉两层。
 */

interface Layer {
  panel: RefObject<HTMLElement>;
  /** 关闭后依次尝试交还焦点的控件，越靠前越优先。 */
  openers: HTMLElement[];
  escape: () => void;
}

const layers: Layer[] = [];

/** 最近一次拿到焦点的控件。按钮点下后变成禁用时浏览器会清掉焦点，靠它找回来。 */
let lastFocused: HTMLElement | null = null;
if (typeof document !== "undefined") {
  document.addEventListener("focusin", (event) => {
    if (event.target instanceof HTMLElement) lastFocused = event.target;
  });
}

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** 有弹窗或抽屉开着时，页面级快捷键不该作用到它背后的内容。 */
export function hasModalLayer(): boolean {
  return layers.length > 0;
}

export function useModalLayer(panel: RefObject<HTMLElement>, onEscape?: () => void) {
  const latestEscape = useRef(onEscape);
  latestEscape.current = onEscape;

  // 必须在首次渲染时记下打开者：`autoFocus` 在提交阶段就会把焦点移走，effect 里再读已经晚了。
  const openers = useRef<HTMLElement[] | null>(null);
  if (openers.current === null) openers.current = findOpeners();

  useIsomorphicLayoutEffect(() => {
    const layer: Layer = {
      panel,
      openers: openers.current ?? [],
      escape: () => latestEscape.current?.(),
    };
    layers.push(layer);
    if (layers.length === 1) window.addEventListener("keydown", handleKeyDown);
    const root = panel.current;
    if (root && !root.contains(document.activeElement)) focusInside(root);
    return () => {
      layers.splice(layers.indexOf(layer), 1);
      if (layers.length === 0) window.removeEventListener("keydown", handleKeyDown);
      // 等这次提交里的 DOM 增删都做完再判断：同一次提交可能还打开了下一个弹窗。
      queueMicrotask(() => returnFocus(layer));
    };
  }, [panel]);
}

function findOpeners(): HTMLElement[] {
  if (typeof document === "undefined") return [];
  const active = document.activeElement;
  const from = active instanceof HTMLElement && active !== document.body ? active : lastFocused;
  if (!from) return [];
  // 从另一个弹窗里打开的：那个弹窗若同时关掉，就沿用它自己的打开者。
  const outer = layers.find((layer) => layer.panel.current?.contains(from));
  return [from, ...(outer?.openers ?? [])];
}

function returnFocus(closed: Layer) {
  const top = layers[layers.length - 1]?.panel.current ?? null;
  const active = document.activeElement;
  if (active && active !== document.body && (!top || top.contains(active))) return;
  const target = closed.openers.find(
    (element) => element.isConnected && (!top || top.contains(element)) && !element.matches(":disabled") && isVisible(element),
  );
  if (target) target.focus({ preventScroll: true });
  else if (top) focusInside(top);
  else focusMain();
}

/** 焦点没有更合适的去处时落到主区，下一次 Tab 从页面内容开始，而不是从侧栏第一项重来。 */
function focusMain() {
  const main = document.querySelector<HTMLElement>("main");
  if (main) focusContainer(main);
}

/**
 * 切页后调用：拿着焦点的控件若随旧页面一起没了，把焦点接到新页面上。
 *
 * 不能只看焦点是不是落在 body 上：新页面第一次加载时，旧页面只是先被隐藏，
 * 那一刻焦点还留在看不见的控件上，稍后才被浏览器清掉。
 */
export function recoverFocus() {
  const active = document.activeElement;
  if (active instanceof HTMLElement && active !== document.body && isVisible(active)) return;
  focusMain();
}

function focusInside(root: HTMLElement) {
  const preferred = root.querySelector<HTMLElement>("[data-autofocus]:not(:disabled)");
  const target = preferred ?? tabStops(root)[0];
  if (target) target.focus();
  else focusContainer(root);
}

/**
 * 容器只在程序主动聚焦时临时可聚焦。常驻 `tabindex` 会让点击空白处也把焦点落到容器上，
 * 而它自己不滚动，之后按方向键和空格就滚不动里面的内容了。
 */
function focusContainer(element: HTMLElement) {
  const permanent = element.hasAttribute("tabindex");
  if (!permanent) {
    element.tabIndex = -1;
    element.addEventListener("blur", () => element.removeAttribute("tabindex"), { once: true });
  }
  element.focus({ preventScroll: true });
}

const FOCUSABLE = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [tabindex]';

function tabStops(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) => element.tabIndex >= 0 && !element.matches(":disabled") && isVisible(element) && !isUncheckedInGroup(element),
  );
}

/** `checkVisibility` 能认出收起的 `<details>`；旧版 WebKit 没有它，退回按尺寸判断。 */
function isVisible(element: HTMLElement): boolean {
  return typeof element.checkVisibility === "function"
    ? element.checkVisibility({ checkVisibilityCSS: true })
    : element.getClientRects().length > 0;
}

/** 一组单选框对 Tab 来说只算一站（已选中的那个）。 */
function isUncheckedInGroup(element: HTMLElement): boolean {
  if (!(element instanceof HTMLInputElement) || element.type !== "radio" || element.checked || !element.name) return false;
  return !!element.ownerDocument.querySelector(`input[type="radio"][name="${CSS.escape(element.name)}"]:checked`);
}

function handleKeyDown(event: KeyboardEvent) {
  const layer = layers[layers.length - 1];
  const root = layer?.panel.current;
  // 输入法组字期间的按键属于输入法：此时的 Esc 是取消组字，不是关弹窗。
  if (!root || event.defaultPrevented || event.isComposing) return;
  if (event.key === "Escape") {
    event.preventDefault();
    if (!event.repeat) layer.escape();
    return;
  }
  if (event.key !== "Tab") return;
  const stops = tabStops(root);
  const active = document.activeElement;
  if (active && active !== root && root.contains(active)) {
    const direction = event.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
    // 这个方向上还有控件：交给浏览器按正常顺序走。
    if (stops.some((stop) => active.compareDocumentPosition(stop) & direction)) return;
  }
  event.preventDefault();
  const target = event.shiftKey ? stops[stops.length - 1] : stops[0];
  if (target) target.focus();
  else focusContainer(root);
}
