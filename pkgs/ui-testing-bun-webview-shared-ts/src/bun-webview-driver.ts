// @io-wall-ok clock timers platform
import type { Timers } from '@pkgs/clock-shared-ts/types';
import { readDomInventory } from '@pkgs/ui-testing-root-shared-ts/dom-inventory';
import type {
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
  readonly actorId?: string;
  readonly drawnBoxes?: boolean;
  readonly popupOptions?: PopupViewOptions;
  readonly logger?: PopupLogger;
  readonly timers: Timers;
};

export class BunWebviewDriver implements Driver, BunWebviewHost {
  readonly timers: Timers;
  readonly kind = 'bun-webview';
  readonly drawnBoxes: boolean;
  readonly view: BunWebView;
  readonly nextPressId = createPressIdSequence();
  private readonly baseUrl: string | undefined;
  private readonly actorId: string | undefined;
  private readonly popups: BunWebviewPopups;
  private readonly documentHost: BunWebviewHost;

  constructor(options: BunWebviewDriverOptions) {
    this.timers = options.timers;
    this.view = options.view;
    this.drawnBoxes = options.drawnBoxes === true;
    this.documentHost = {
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
    const inventory = await this.view.evaluate(
      `(${readDomInventory.toString()})(document)`
    );
    if (!isInventory(inventory))
      throw new UiTestError(
        'Bun.WebView: inventory returned an unexpected shape'
      );
    return inventory;
  }
}
