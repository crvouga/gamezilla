import type { Timers } from '@pkgs/clock-shared-ts/types';

import type { BunWebView } from './bun-webview-host';

const POPUP_SIZE = { width: 520, height: 680 } as const;

const POPUP_CALL_MS = 10_000;

async function answerOf<T>(
  timers: Timers,
  work: Promise<T>
): Promise<{ readonly value: T } | null> {
  let timer: ReturnType<Timers['setTimeout']> | undefined;
  const silent = new Promise<null>((resolve) => {
    timer = timers.setTimeout(() => resolve(null), POPUP_CALL_MS);
  });
  try {
    return await Promise.race([work.then((value) => ({ value })), silent]);
  } finally {
    if (timer !== undefined) timers.clearTimeout(timer);
  }
}

async function within<T>(
  timers: Timers,
  work: Promise<T>,
  what: string
): Promise<T> {
  const answer = await answerOf(timers, work);
  if (answer === null) throw new Error(`popup: ${what} did not answer`);
  return answer.value;
}

export type PopupLogger = {
  warn(message: string, context?: Record<string, unknown>): void;
};

export const CONSOLE_POPUP_LOGGER: PopupLogger = {
  warn: (message, context) => console.warn(message, context),
};

export type PopupPorts = {
  readonly timers: Timers;
  readonly logger: PopupLogger;
};

export type PopupViewOptions = {
  readonly dataStore?: 'ephemeral' | { readonly directory: string };
  readonly backend?: Bun.WebView.Backend;
  readonly createView?: (options: Bun.WebView.ConstructorOptions) => PopupView;
};

const OPENER_SHIM = `(function(){
  if (window.__bunWebviewPopups) return true;
  var popups = { next: 1, open: [] };
  window.__bunWebviewPopups = popups;
  window.open = function(url, name) {
    var entry = {
      id: popups.next++,
      url: new URL(String(url || 'about:blank'), location.href).href,
      name: typeof name === 'string' ? name : '',
      href: null,
      closed: false,
      taken: false
    };
    popups.open.push(entry);
    return {
      get closed() { return entry.closed; },
      get location() {
        if (entry.href === null || new URL(entry.href).origin !== location.origin) {
          throw new DOMException('Blocked a frame from accessing a cross-origin frame.', 'SecurityError');
        }
        return { href: entry.href };
      },
      close: function() { entry.closed = true; },
      focus: function() {},
      postMessage: function() {}
    };
  };
  return false;
})()`;

type PopupEntry = {
  readonly id: number;
  readonly url: string;
  readonly name: string;
  readonly closed: boolean;
  readonly taken: boolean;
};

type PopupView = BunWebView & {
  readonly url?: string;
  readonly loading?: boolean;
};

type OpenPopup = {
  readonly id: number;
  readonly name: string;
  readonly view: PopupView;
  named: boolean;
};

function isEntries(value: unknown): value is readonly PopupEntry[] {
  return Array.isArray(value);
}

export class BunWebviewPopups {
  private readonly open = new Map<number, OpenPopup>();

  constructor(
    private readonly ports: PopupPorts,
    private readonly opener: BunWebView,
    private readonly onFreshDocument: () => Promise<void>,
    private readonly viewOptions: PopupViewOptions = {}
  ) {}

  async sync(): Promise<void> {
    const alreadyInstalled = await this.opener.evaluate(OPENER_SHIM);
    if (alreadyInstalled !== true) await this.onFreshDocument();
    const raw = await this.opener.evaluate(
      `JSON.stringify((window.__bunWebviewPopups || { open: [] }).open.map(function(e){ var taken = e.taken; e.taken = true; return { id: e.id, url: e.url, name: e.name, closed: e.closed, taken: taken }; }))`
    );
    const entries = typeof raw === 'string' ? (JSON.parse(raw) as unknown) : [];
    if (!isEntries(entries)) return;
    for (const entry of entries) await this.reconcile(entry);
  }

  async showing(selector: string): Promise<BunWebView | null> {
    let latest: OpenPopup | null = null;
    for (const popup of this.open.values())
      if (latest === null || popup.id > latest.id) latest = popup;
    if (latest === null) return null;
    const popup = latest;
    const answer = await answerOf(
      this.ports.timers,
      popup.view.evaluate(
        `document.querySelector(${JSON.stringify(selector)}) !== null`
      )
    );
    if (answer === null) this.drop(popup.id);
    return answer?.value === true ? popup.view : null;
  }

  async closeAll(): Promise<void> {
    for (const popup of this.open.values()) popup.view.close();
    this.open.clear();
  }

  private async reconcile(entry: PopupEntry): Promise<void> {
    const popup = this.open.get(entry.id);
    if (entry.closed) {
      popup?.view.close();
      this.open.delete(entry.id);
      return;
    }
    if (popup === undefined) {
      if (!entry.taken) await this.launch(entry);
      return;
    }
    const href = popup.view.url;
    if (typeof href !== 'string' || !href.startsWith('http')) return;
    if (!popup.named && popup.view.loading !== true) {
      const named = await within(
        this.ports.timers,
        popup.view.evaluate(`window.name = ${JSON.stringify(popup.name)}`),
        'naming'
      ).then(
        () => true,
        () => false
      );
      if (!named) {
        this.drop(entry.id);
        return;
      }
      popup.named = true;
    }
    await this.opener.evaluate(
      `(function(){ var p = window.__bunWebviewPopups; if (!p) return; p.open.forEach(function(e){ if (e.id === ${String(entry.id)}) e.href = ${JSON.stringify(href)}; }); })()`
    );
  }

  private drop(id: number): void {
    const popup = this.open.get(id);
    this.open.delete(id);
    try {
      popup?.view.close();
    } catch (error) {
      this.ports.logger.warn('popup view failed to close', {
        popupId: id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private async launch(entry: PopupEntry): Promise<void> {
    const { createView = (options) => new Bun.WebView(options), ...options } =
      this.viewOptions;
    const view = createView({ ...POPUP_SIZE, ...options });
    this.open.set(entry.id, {
      id: entry.id,
      name: entry.name,
      view,
      named: false,
    });
    await within(this.ports.timers, view.navigate(entry.url), 'loading').catch(
      () => this.drop(entry.id)
    );
  }
}
