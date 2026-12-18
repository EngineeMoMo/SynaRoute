import { useEffect, useRef } from "react";

/**
 * 周期轮询，**窗口不可见时自动暂停**（UX#9）。
 *
 * 语义：
 * - 挂载时若窗口可见 → 立即执行一次，然后按 `intervalMs` 周期执行；
 * - 窗口转为不可见 → 停表（**不是跳过一次**，而是彻底不再触发）；
 * - 窗口重新可见 → **立即补一次**再继续周期。这一点很重要：用户切回来最想看到的是当下状态，
 *   若只是恢复计时器，最坏要等一个完整周期才刷新，界面会显示成陈旧数据。
 * - 只改 `intervalMs`（仍处于启用状态）→ 仅重排计时器，**不**额外立即刷新一次：间隔切换不是刷新信号；
 * - `enabled` 或 `refreshKey` 变化 → 重新走「立即执行一次 + 起表」的生命周期。
 *
 * @param fn 每次触发要做的事。用 ref 存住，故传入内联箭头函数不会导致重设定时器。
 * @param intervalMs 周期。传 0 或负数 = 停用（用于「用户把某项设成关」的场景）。
 * @param enabled 额外开关，false 时不轮询（如页面内某个折叠区未展开）。
 * @param refreshKey 变化时立即刷新一次（如代理状态变化）；只作刷新信号，不参与定时。
 */
export function usePolling(fn: () => void, intervalMs: number, enabled = true, refreshKey?: string) {
  // 用 ref 持有回调：调用方几乎都会传内联闭包，若直接进依赖数组会每次渲染都重建定时器。
  const fnRef = useRef(fn);
  fnRef.current = fn;

  // 间隔单独存 ref：计时器回调读它；改间隔时只重排计时器，不必重走立即刷新的生命周期。
  const intervalRef = useRef(intervalMs);
  intervalRef.current = intervalMs;
  const timerRef = useRef<number | undefined>(undefined);
  const active = enabled && intervalMs > 0;

  // 生命周期：启用/停用、refreshKey 变化 → 立即执行一次并起表/停表。
  useEffect(() => {
    if (!active) return;

    const stop = () => {
      if (timerRef.current !== undefined) {
        clearInterval(timerRef.current);
        timerRef.current = undefined;
      }
    };

    const start = () => {
      if (timerRef.current !== undefined) return; // 已在跑，避免重复计时器
      fnRef.current(); // 立即补一次：切回前台时不让用户对着陈旧数据等一个周期
      timerRef.current = window.setInterval(() => fnRef.current(), intervalRef.current);
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") start();
      else stop();
    };

    // 初始：可见才起表
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      stop();
    };
  }, [active, refreshKey]);

  // 仅间隔变化：计时器在跑时就地换频，不调用 fn。
  // 此前 intervalMs 在生命周期 effect 的依赖里，1000↔5000 的切换会重建计时器并多打一次 IPC。
  useEffect(() => {
    if (timerRef.current === undefined) return;
    clearInterval(timerRef.current);
    timerRef.current = window.setInterval(() => fnRef.current(), intervalMs);
  }, [intervalMs]);
}
