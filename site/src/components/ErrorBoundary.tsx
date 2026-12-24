import { Component, type ErrorInfo, type ReactNode } from "react";
import { solidButton } from "@/components/ui/Button";

/**
 * 让一次渲染异常只毁掉正文，不毁掉整个网站。
 *
 * React 18 遇到没人接的渲染异常会卸载整个页面。iOS 15.0~15.3 上就发生过：某个依赖用了
 * 浏览器还不支持的 API，打开文档页后全站变白，连首页也回不去。那个病因由
 * lib/legacyPolyfills.ts 修掉了，这里挡的是下一个。
 */
interface Props {
  children: ReactNode;
  /** 出现在控制台的错误里，方便知道是哪一页 */
  label: string;
}

export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[SynaRoute site] ${this.props.label} 渲染失败`, error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    // 这一屏不能依赖可能已经出错的东西：文案不走词条，「返回首页」用普通链接而不是路由
    return (
      <div className="wrap page">
        <h1 className="title-page">
          这一页没能显示出来
          <br />
          This page failed to load
        </h1>
        <p className="mt-6 max-w-[40em] text-text-secondary">
          可以刷新试试；如果还是这样，请换用较新的浏览器。
          <br />
          Try refreshing. If it still fails, use a newer browser.
        </p>
        <p className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-4">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className={solidButton}
          >
            刷新 / Refresh
          </button>
          <a href="/" className="link">
            首页 / Home
          </a>
        </p>
      </div>
    );
  }
}
