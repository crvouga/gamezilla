// @io-wall-ok clock timers platform
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import { readDomInventoryScript } from '@pkgs/ui-testing-root-shared-ts/dom-inventory';
import type {
  ActiveFocus,
  Driver,
  DriverNode,
} from '@pkgs/ui-testing-root-shared-ts/driver';
import type { Inventory } from '@pkgs/ui-testing-root-shared-ts/inventory';
import type { DriverKey } from '@pkgs/ui-testing-root-shared-ts/keys';
import { DRIVER_KEY_TO_DOM } from '@pkgs/ui-testing-root-shared-ts/keys';
import { UiTestError } from '@pkgs/ui-testing-root-shared-ts/ui-test-error';
import { pressBrowserKey } from './browser-key';
import {
  BunWebviewDriverNode,
  createPressIdSequence,
} from './bun-webview-driver-node';
import type { BunWebView, BunWebviewHost } from './bun-webview-host';
import type { PopupLogger, PopupViewOptions } from './bun-webview-popups';
import { BunWebviewPopups, CONSOLE_POPUP_LOGGER } from './bun-webview-popups';
import { isInventory } from './inventory-guard';

export type BunWebviewDriverOptions = {
  readonly view: BunWebView;
  readonly baseUrl?: string;
  readonly readDocumentVisibility?: (expression: string) => Promise<boolean>;
  readonly activateView?: () => Promise<void>;
  readonly actorId?: string;
  readonly drawnBoxes?: boolean;
  readonly popupOptions?: PopupViewOptions;
  readonly logger?: PopupLogger;
  readonly clock?: Clock;
  readonly timers: Timers;
};

function isActiveFocus(value: unknown): value is ActiveFocus {
  if (typeof value !== 'object' || value === null) return false;
  const testId: unknown = Reflect.get(value, 'testId');
  const screen: unknown = Reflect.get(value, 'screen');
  const tagName: unknown = Reflect.get(value, 'tagName');
  const role: unknown = Reflect.get(value, 'role');
  return (
    (testId === null || typeof testId === 'string') &&
    (screen === null || typeof screen === 'string') &&
    typeof tagName === 'string' &&
    (role === null || typeof role === 'string')
  );
}

export class BunWebviewDriver implements Driver, BunWebviewHost {
  readonly clock?: Clock;
  readonly timers: Timers;
  readonly kind = 'bun-webview';
  readonly drawnBoxes: boolean;
  readonly view: BunWebView;
  readonly nextPressId = createPressIdSequence();
  private readonly baseUrl: string | undefined;
  private readonly actorId: string | undefined;
  private readonly activateView: (() => Promise<void>) | undefined;
  private readonly popups: BunWebviewPopups;
  private readonly documentHost: BunWebviewHost;

  constructor(options: BunWebviewDriverOptions) {
    if (options.clock !== undefined) this.clock = options.clock;
    this.timers = options.timers;
    this.view = options.view;
    this.drawnBoxes = options.drawnBoxes === true;
    this.activateView = options.activateView;
    this.documentHost = {
      ...(options.clock !== undefined ? { clock: options.clock } : {}),
      timers: options.timers,
      drawnBoxes: this.drawnBoxes,
      nextPressId: this.nextPressId,
      resolveView: () => Promise.resolve(this.view),
      ...(options.readDocumentVisibility && {
        readVisibility: options.readDocumentVisibility,
      }),
    };
    this.baseUrl = options.baseUrl;
    this.actorId = options.actorId;
    this.popups = new BunWebviewPopups(
      {
        timers: options.timers,
        logger: options.logger ?? CONSOLE_POPUP_LOGGER,
      },
      this.view,
      () => this.prepareDocument(),
      options.popupOptions
    );
  }

  async launch(): Promise<void> {
    if (this.baseUrl !== undefined) {
      await this.view.navigate(this.baseUrl);
    }
    await this.popups.sync();
  }

  async resolveView(selector: string): Promise<BunWebView> {
    await this.popups.sync();
    return (await this.popups.showing(selector)) ?? this.view;
  }

  private async prepareDocument(): Promise<void> {
    const actorId = this.actorId;
    if (actorId === undefined) return;
    await this.view.evaluate(
      `(function(){
        var id = ${JSON.stringify(actorId)};
        var orig = window.fetch.bind(window);
        window.fetch = function(input, init) {
          var headers = new Headers(init && init.headers ? init.headers : undefined);
          headers.set('x-harness-actor', id);
          return orig(input, Object.assign({}, init || {}, { headers: headers }));
        };
      })()`
    );
  }

  async close(): Promise<void> {
    await this.popups.closeAll();
    this.view.close();
  }

  get(testId: string, scope?: 'document'): DriverNode {
    const host = scope === 'document' ? this.documentHost : this;
    return new BunWebviewDriverNode(host, [testId]);
  }

  async key(key: DriverKey): Promise<void> {
    await pressBrowserKey(this.view, DRIVER_KEY_TO_DOM[key]);
  }

  async snapshotHtml(): Promise<string | null> {
    const html = await this.view.evaluate(
      'document.documentElement?.outerHTML ?? null'
    );
    return typeof html === 'string' ? html : null;
  }
  async inventory(): Promise<Inventory> {
    const inventory = await this.view.evaluate(readDomInventoryScript());
    if (!isInventory(inventory))
      throw new UiTestError(
        'Bun.WebView: inventory returned an unexpected shape'
      );
    return inventory;
  }

  async activate(): Promise<void> {
    await this.activateView?.();
  }

  async activeFocus(): Promise<ActiveFocus | null> {
    const focus = await this.view.evaluate(
      `(function(){ const active = document.activeElement; if (!active || active === document.body || active === document.documentElement) return null; return { testId: active.getAttribute('data-testid'), screen: active.closest('[data-screen]')?.getAttribute('data-screen') ?? null, tagName: active.tagName.toLowerCase(), role: active.getAttribute('role') }; })()`
    );
    if (focus === null || focus === undefined) return null;
    if (!isActiveFocus(focus))
      throw new UiTestError(
        'Bun.WebView: activeFocus returned an unexpected shape'
      );
    return focus;
  }
}
