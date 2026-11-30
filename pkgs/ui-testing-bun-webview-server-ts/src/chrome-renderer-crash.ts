import type { BunWebView } from '@pkgs/ui-testing-bun-webview-shared-ts/bun-webview-host';

type ChromeView = BunWebView &
  Pick<Bun.WebView, 'url' | 'title' | 'loading' | 'cdp'>;

/**
 * Chrome keeps a page whose renderer died attached and answers none of its
 * commands, and Bun.WebView settles its pending calls only when the target
 * detaches. A crash would otherwise look like a page that stopped answering.
 */
export function chromeRendererCrash(view: EventTarget) {
  let crash: Error | null = null;
  const waiting = new Set<(error: Error) => void>();
  view.addEventListener('Inspector.targetCrashed', () => {
    crash ??= new Error(
      "The page's renderer crashed (Chrome Inspector.targetCrashed)"
    );
    for (const reject of waiting) reject(crash);
    waiting.clear();
  });
  return <T>(call: () => Promise<T>): Promise<T> => {
    if (crash !== null) return Promise.reject(crash);
    return new Promise<T>((resolve, reject) => {
      waiting.add(reject);
      const settle = () => waiting.delete(reject);
      try {
        call().then(resolve, reject).finally(settle);
      } catch (error) {
        settle();
        reject(error);
      }
    });
  };
}

/** The view whose page calls fail as soon as its renderer crashes. */
export function crashAwareView(view: EventTarget & ChromeView): ChromeView {
  const settle = chromeRendererCrash(view);
  return {
    get url() {
      return view.url;
    },
    get title() {
      return view.title;
    },
    get loading() {
      return view.loading;
    },
    navigate: (url) => settle(() => view.navigate(url)),
    evaluate: (script) => settle(() => view.evaluate(script)),
    click: (...args: [string] | Parameters<BunWebView['click']>) =>
      settle(() =>
        args.length === 1 ? view.click(args[0]) : view.click(...args)
      ),
    press: (key) => settle(() => view.press(key)),
    screenshot: () => settle(() => view.screenshot()),
    cdp: <T>(method: string, params?: Record<string, unknown>) =>
      settle(() => view.cdp<T>(method, params)),
    close: () => view.close(),
  };
}
