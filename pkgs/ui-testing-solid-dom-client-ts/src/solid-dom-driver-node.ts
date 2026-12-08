import type { Clock } from '@pkgs/clock-shared-ts/types';
import { controlIsEnabled } from '@pkgs/ui-testing-root-shared-ts/control-is-enabled';
import type {
  DriverNode,
  DriverWaitOptions,
  ElementLayout,
  GestureOptions,
  ScrollDirection,
  TapPosition,
  UiWaitOptions,
  WaitState,
  WaitTextCondition,
} from '@pkgs/ui-testing-root-shared-ts/driver';
import {
  isWaitTextCondition,
  waitTextMatches,
} from '@pkgs/ui-testing-root-shared-ts/driver';
import {
  runExpectHidden,
  runExpectText,
  runExpectVisible,
} from '@pkgs/ui-testing-root-shared-ts/driver-expect';
import { ElementNotFoundError } from '@pkgs/ui-testing-root-shared-ts/element-not-found-error';
import { formatTestIdPath } from '@pkgs/ui-testing-root-shared-ts/format';
import type { DriverKey, KeyPhase } from '@pkgs/ui-testing-root-shared-ts/keys';
import { DRIVER_KEY_TO_DOM } from '@pkgs/ui-testing-root-shared-ts/keys';
import type {
  HostNode,
  RenderedApp,
} from '@pkgs/ui-testing-root-shared-ts/render-adapter';
import { UiTestError } from '@pkgs/ui-testing-root-shared-ts/ui-test-error';
import { asElement } from './dom-query';
import type { WaitPump } from './dom-wait';
import { waitForDom } from './dom-wait';
import { dispatchSettled } from './settle';

export type SolidDomNodeHost = {
  readonly clock: Clock;
  readonly pump: WaitPump;
  readonly defaultTimeoutMs: number;
  readonly document: Document;
  requireApp(): RenderedApp;
  activate(): Promise<void>;
};

const DEFAULT_SCROLL_AMOUNT = 100;

function fileListOf(
  document: Document,
  file: { readonly name: string; readonly bytes: readonly number[] }
): FileList {
  const view = document.defaultView;
  const FileCtor = view?.File ?? File;
  const selected = new FileCtor([new Uint8Array(file.bytes)], file.name);
  const DataTransferCtor = view?.DataTransfer;
  if (typeof DataTransferCtor === 'function') {
    try {
      const data = new DataTransferCtor();
      data.items.add(selected);
      return data.files;
    } catch {
      return fallbackFileList(selected);
    }
  }
  return fallbackFileList(selected);
}

function fallbackFileList(selected: File): FileList {
  return {
    0: selected,
    length: 1,
    item: (index: number) => (index === 0 ? selected : null),
    [Symbol.iterator]: () => [selected].values(),
  };
}

export class SolidDomDriverNode implements DriverNode {
  readonly expect: DriverNode['expect'] = {
    visible: (options) => runExpectVisible(this, options),
    hidden: (options) => runExpectHidden(this, options),
    text: (expected, options) => runExpectText(this, expected, options),
  };

  constructor(
    private readonly host: SolidDomNodeHost,
    private readonly path: readonly string[]
  ) {}

  get(testId: string): DriverNode {
    return new SolidDomDriverNode(this.host, [...this.path, testId]);
  }

  async tap(options?: UiWaitOptions): Promise<void> {
    await this.waitVisible(options);
    await this.host.requireApp().tap(this.requireElement());
  }

  async tapAt(position: TapPosition, options?: GestureOptions): Promise<void> {
    await this.waitVisible();
    await this.host
      .requireApp()
      .tapAt(this.requireElement(), position, options);
  }

  async drag(
    from: TapPosition,
    to: TapPosition,
    options?: GestureOptions
  ): Promise<void> {
    await this.waitVisible();
    await this.host.requireApp().drag(this.requireElement(), from, to, options);
  }

  async layout(): Promise<ElementLayout | null> {
    await this.host.activate();
    return this.host.requireApp().layout(this.requireElement());
  }

  async input(text: string, options?: UiWaitOptions): Promise<void> {
    await this.waitVisible(options);
    await this.host.requireApp().typeText(this.requireElement(), text);
  }

  async clear(): Promise<void> {
    await this.host.activate();
    await this.host.requireApp().clearText(this.requireElement());
  }

  async selectFile(file: {
    readonly name: string;
    readonly bytes: readonly number[];
  }): Promise<void> {
    await this.waitVisible();
    const root = asElement(this.requireElement());
    const input = root.matches('input[type="file"]')
      ? root
      : root.querySelector('input[type="file"]');
    if (!input) throw new Error('File input not found');
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: fileListOf(input.ownerDocument, file),
    });
    dispatchSettled(input, new Event('change', { bubbles: true }));
  }

  async key(key: DriverKey, phase?: KeyPhase): Promise<void> {
    await this.host.activate();
    await this.host
      .requireApp()
      .pressKey(DRIVER_KEY_TO_DOM[key], this.requireElement(), phase);
  }

  async scroll(
    direction: ScrollDirection,
    amount = DEFAULT_SCROLL_AMOUNT
  ): Promise<void> {
    await this.host.activate();
    await this.host
      .requireApp()
      .scroll(this.requireElement(), direction, amount);
  }

  async wait(
    state: WaitState | WaitTextCondition,
    options?: DriverWaitOptions
  ): Promise<void> {
    await this.host.activate();
    if (isWaitTextCondition(state)) {
      await this.waitText(state, options);
      return;
    }
    const description =
      options?.description ?? `${state} ${formatTestIdPath(this.path)}`;
    await this.waitUntil(
      () =>
        this.matchesState(state) ||
        (state !== 'enabled' &&
          (options?.visibleOr ?? []).some((id) =>
            new SolidDomDriverNode(this.host, [
              ...this.path.slice(0, -1),
              id,
            ]).visibleNow()
          )),
      description,
      options?.timeoutMs
    );
  }

  async isVisible(): Promise<boolean> {
    await this.host.activate();
    return this.visibleNow();
  }

  async text(): Promise<string | null> {
    await this.host.activate();
    return this.host.requireApp().getText(this.requireElement());
  }

  async attribute(name: string): Promise<string | null> {
    await this.host.activate();
    return this.host.requireApp().getAttribute(this.requireElement(), name);
  }

  private matchesState(state: WaitState): boolean {
    const app = this.host.requireApp();
    const element = this.queryElement();
    if (element === null || !app.isVisible(element)) {
      return state === 'hidden';
    }
    if (state !== 'enabled') return state === 'visible';
    return controlIsEnabled(
      app.getAttribute(element, 'disabled'),
      app.getAttribute(element, 'aria-disabled')
    );
  }

  private visibleNow(): boolean {
    const element = this.queryElement();
    if (element === null) return false;
    return this.host.requireApp().isVisible(element);
  }

  private queryElement(): HostNode {
    const app = this.host.requireApp();
    const [first, ...rest] = this.path;
    if (first === undefined) return null;
    let element = app.query(first);
    for (const testId of rest) {
      if (element === null) return null;
      element = app.queryWithin(element, testId);
    }
    return element;
  }

  private requireElement(): HostNode {
    const element = this.queryElement();
    if (element === null) {
      throw new ElementNotFoundError(formatTestIdPath(this.path));
    }
    return element;
  }

  private waitUntil(
    check: () => boolean,
    description: string,
    timeoutMs: number | undefined
  ): Promise<void> {
    return waitForDom(check, {
      target: this.host.document.body,
      clock: this.host.clock,
      pump: this.host.pump,
      timeoutMs: timeoutMs ?? this.host.defaultTimeoutMs,
      description,
    });
  }

  private async waitText(
    state: WaitTextCondition,
    options?: DriverWaitOptions
  ): Promise<void> {
    const exact = state.exact !== false;
    const verb = exact ? 'equals' : 'contains';
    const where = formatTestIdPath(this.path);
    const description =
      options?.description ??
      `text ${verb} ${JSON.stringify(state.text)} on ${where}`;
    let lastActual: string | null = null;
    const readText = (): string | null => {
      const element = this.queryElement();
      return element === null ? null : this.host.requireApp().getText(element);
    };
    try {
      await this.waitUntil(
        () => {
          lastActual = readText();
          return waitTextMatches(
            state.exact === false ? lastActual : (lastActual?.trim() ?? null),
            state
          );
        },
        description,
        options?.timeoutMs
      );
    } catch (error) {
      throw new UiTestError(
        `Expected text ${verb} ${JSON.stringify(state.text)} on ${where}, got ${JSON.stringify(lastActual)}`,
        { cause: error }
      );
    }
  }

  private async waitVisible(options?: UiWaitOptions): Promise<void> {
    await this.wait(
      'visible',
      options?.timeoutMs !== undefined
        ? { timeoutMs: options.timeoutMs }
        : undefined
    );
  }
}
