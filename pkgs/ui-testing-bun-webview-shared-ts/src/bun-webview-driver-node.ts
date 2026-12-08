// @io-wall-ok clock timers platform

import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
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
import { TimeoutError } from '@pkgs/ui-testing-root-shared-ts/timeout-error';
import { UiTestError } from '@pkgs/ui-testing-root-shared-ts/ui-test-error';
import { waitUntil } from '@pkgs/ui-testing-root-shared-ts/wait';
import { pressBrowserKey } from './browser-key';
import type { BunWebviewHost } from './bun-webview-host';
import { nativeClick } from './native-click';
import { diagnosePress } from './press-diagnosis';
import { pressableTargetScript } from './pressable-target';
import { firstVisibleExpr, visibilityScript } from './visibility-script';

const ELEMENT_NOT_FOUND_SENTINEL = '__uiTestingElementNotFound';

const IS_TEXT_FIELD = `(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)`;

const VISIBLE_TEXT = `function visibleText(node) {
  let out = '';
  for (const child of node.childNodes) {
    if (child.nodeType === 3) { out += child.nodeValue; continue; }
    if (child.nodeType !== 1) continue;
    if (child.hasAttribute('hidden') || child.hasAttribute('inert') || child.getAttribute('aria-hidden') === 'true') continue;
    if (child.tagName === 'BR') { out += ' '; continue; }
    const style = getComputedStyle(child);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    const inline = style.display.startsWith('inline') || style.display === 'contents';
    out += inline ? visibleText(child) : ' ' + visibleText(child) + ' ';
  }
  return out;
}`;

const FIND_SCROLLER = `function findScroller(el) {
  function isScroller(node) {
    const comp = node.getAttribute('data-component');
    if (comp !== null && /(Scroll|ScrollView|VirtualList)$/.test(comp)) return true;
    const style = getComputedStyle(node);
    return ['overflow', 'overflowX', 'overflowY'].some(function(k) {
      return style[k] === 'auto' || style[k] === 'scroll';
    });
  }
  if (isScroller(el)) return el;
  const all = el.querySelectorAll('*');
  for (let i = 0; i < all.length; i++) {
    if (isScroller(all[i])) return all[i];
  }
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (isScroller(p)) return p;
  }
  return el;
}`;

function textFieldExpr(sel: string): string {
  return `(function(){ const el = ${firstVisibleExpr(sel)}; if (!el) return null; return ${IS_TEXT_FIELD} ? el : el.querySelector('input, textarea'); })()`;
}

const DISPATCH_DRAG = `function (pts) {
  var target = document.elementFromPoint(pts.start.x, pts.start.y);
  if (!target) return;
  var pressed = pts.secondary ? 2 : 0;
  var held = pts.secondary ? 2 : 1;
  function fire(type, mouseType, p, button, buttons) {
    var init = {
      bubbles: true, cancelable: true, composed: true,
      pointerId: 1, pointerType: 'mouse', isPrimary: true,
      button: button, buttons: buttons,
      clientX: p.x, clientY: p.y, screenX: p.x, screenY: p.y
    };
    target.dispatchEvent(new PointerEvent(type, init));
    target.dispatchEvent(new MouseEvent(mouseType, init));
  }
  fire('pointerdown', 'mousedown', pts.start, pressed, held);
  if (pts.secondary) {
    target.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true, cancelable: true, button: 2, buttons: 2,
      clientX: pts.start.x, clientY: pts.start.y
    }));
  }
  fire('pointermove', 'mousemove', pts.mid, -1, held);
  fire('pointermove', 'mousemove', pts.end, -1, held);
  fire('pointerup', 'mouseup', pts.end, pressed, 0);
}`;

function cssPath(path: readonly string[]): string {
  return path.map((id) => `[data-testid=${JSON.stringify(id)}]`).join(' ');
}

export function createPressIdSequence(): () => number {
  let last = 0;
  return () => {
    last += 1;
    return last;
  };
}

function isElementLayout(value: object): value is ElementLayout {
  return ['x', 'y', 'width', 'height'].every(
    (field) => typeof Reflect.get(value, field) === 'number'
  );
}

export class BunWebviewDriverNode implements DriverNode {
  readonly expect: DriverNode['expect'] = {
    visible: (options) => runExpectVisible(this, options),
    hidden: (options) => runExpectHidden(this, options),
    text: (expected, options) => runExpectText(this, expected, options),
  };

  constructor(
    private readonly host: BunWebviewHost,
    private readonly path: readonly string[]
  ) {}

  get(testId: string): DriverNode {
    return new BunWebviewDriverNode(this.host, [...this.path, testId]);
  }

  async tap(options?: UiWaitOptions): Promise<void> {
    await this.waitVisible(options);
    const view = await this.view();
    const pressId = this.host.nextPressId();
    const target = await view.evaluate(
      pressableTargetScript(cssPath(this.path), pressId)
    );
    if (typeof target === 'string') {
      try {
        await nativeClick(view, target, 'primary', 'click');
      } catch (error) {
        throw new UiTestError(
          `${String(error)}; ${await diagnosePress(view, target, this.host.timers, pressId)}`,
          { cause: error }
        );
      }
      return;
    }
    const selector = cssPath(this.path);
    try {
      await view.click(selector);
    } catch (error) {
      throw new UiTestError(
        `${String(error)}; ${await diagnosePress(view, selector, this.host.timers)}`,
        { cause: error }
      );
    }
  }

  async tapAt(position: TapPosition, options?: GestureOptions): Promise<void> {
    await this.waitVisible();
    await this.scrollIntoView();
    const box = await this.requireBox();
    const x = box.x + box.width * position.xRatio;
    const y = box.y + box.height * position.yRatio;
    await nativeClick(await this.view(), { x, y }, options?.button);
  }

  async drag(
    from: TapPosition,
    to: TapPosition,
    options?: GestureOptions
  ): Promise<void> {
    await this.waitVisible();
    await this.scrollIntoView();
    const box = await this.requireBox();
    const point = (p: TapPosition) => ({
      x: box.x + box.width * p.xRatio,
      y: box.y + box.height * p.yRatio,
    });
    const start = point(from);
    const end = point(to);
    const mid = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
    const secondary = options?.button === 'secondary';
    await (await this.view()).evaluate(
      `(${DISPATCH_DRAG})(${JSON.stringify({ start, mid, end, secondary })})`
    );
  }

  async layout(): Promise<ElementLayout | null> {
    const sel = JSON.stringify(cssPath(this.path));
    const box = await (await this.view()).evaluate(
      `(function(){ const el = ${firstVisibleExpr(sel)}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`
    );
    if (box === null || typeof box !== 'object') return null;
    if (!isElementLayout(box))
      throw new UiTestError(
        'Bun.WebView: element layout has an unexpected shape'
      );
    return box;
  }

  async input(text: string, options?: UiWaitOptions): Promise<void> {
    await this.waitVisible(options);
    const sel = JSON.stringify(cssPath(this.path));
    const value = JSON.stringify(text);
    await (await this.view()).evaluate(
      `(function(){ const el = ${textFieldExpr(sel)}; if (!el) return; el.focus(); el.value = el.type === 'range' ? ${value} : el.value + ${value}; el.dispatchEvent(new Event('input', { bubbles: true })); })()`
    );
  }

  async clear(): Promise<void> {
    const sel = JSON.stringify(cssPath(this.path));
    await (await this.view()).evaluate(
      `(function(){ const el = ${textFieldExpr(sel)}; if (!el) return; el.focus(); el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); })()`
    );
  }

  async selectFile(file: {
    readonly name: string;
    readonly bytes: readonly number[];
  }): Promise<void> {
    await this.waitVisible();
    const sel = JSON.stringify(cssPath(this.path));
    await (await this.view()).evaluate(
      `(function(){ const root = ${firstVisibleExpr(sel)}; const input = root?.matches('input[type="file"]') ? root : root?.querySelector('input[type="file"]'); if (!input) throw new Error('File input not found'); const file = ${JSON.stringify(file)}; const data = new DataTransfer(); data.items.add(new File([new Uint8Array(file.bytes)], file.name)); input.files = data.files; input.dispatchEvent(new Event('change', { bubbles: true })); })()`
    );
  }

  async key(key: DriverKey, phase?: KeyPhase): Promise<void> {
    await pressBrowserKey(
      await this.view(),
      DRIVER_KEY_TO_DOM[key],
      cssPath(this.path),
      phase
    );
  }

  async scroll(direction: ScrollDirection, amount = 100): Promise<void> {
    const delta = scrollDelta(direction, amount);
    const sel = JSON.stringify(cssPath(this.path));
    await (await this.view()).evaluate(
      `(function(){ ${FIND_SCROLLER} const el = ${firstVisibleExpr(sel)}; if (!el) return; const target = findScroller(el); target.scrollBy(${delta.x}, ${delta.y}); })()`
    );
  }

  private async checkWaitCondition(
    state: WaitState | WaitTextCondition,
    options?: DriverWaitOptions
  ): Promise<boolean> {
    if (
      (state === 'visible' || state === 'hidden') &&
      options?.visibleOr !== undefined
    ) {
      const parent = this.path.slice(0, -1);
      const selectors = [
        this.path,
        ...options.visibleOr.map((id) => [...parent, id]),
      ].map(cssPath);
      const view = await this.host.resolveView(selectors.join(', '));
      return (
        (await view.evaluate(
          visibilityScript(selectors, state, this.host.drawnBoxes === true)
        )) === true
      );
    }
    if (isWaitTextCondition(state)) {
      const text = await this.text().catch(() => null);
      return waitTextMatches(
        state.exact === false ? text : (text?.trim() ?? null),
        state
      );
    }
    const visible = await this.isVisible();
    if (state !== 'enabled') return state === 'visible' ? visible : !visible;
    if (!visible) return false;
    const sel = JSON.stringify(cssPath(this.path));
    const enabled = await (await this.view()).evaluate(
      `(function(){ const el = ${firstVisibleExpr(sel)}; return el !== null && (${controlIsEnabled.toString()})(el.getAttribute('disabled'), el.getAttribute('aria-disabled')); })()`
    );
    return enabled === true;
  }

  async wait(
    state: WaitState | WaitTextCondition,
    options?: DriverWaitOptions
  ): Promise<void> {
    const timeoutMs = options?.timeoutMs ?? 5_000;
    const description =
      options?.description ??
      `${formatTestIdPath(this.path)} wait ${JSON.stringify(state)}`;
    try {
      await waitUntil(() => this.checkWaitCondition(state, options), {
        timeoutMs,
        description,
        now: this.host.clock ? this.host.clock.now : wallClock.now,
        timers: this.host.clock ? this.host.timers : wallTimers,
      });
    } catch (err) {
      if (err instanceof TimeoutError) throw err;
      throw new TimeoutError(description, timeoutMs, { cause: err });
    }
  }

  async isVisible(): Promise<boolean> {
    const expression = visibilityScript(
      [cssPath(this.path)],
      'visible',
      this.host.drawnBoxes === true
    );
    if (this.host.readVisibility) return this.host.readVisibility(expression);
    return (await (await this.view()).evaluate(expression)) === true;
  }

  async text(): Promise<string | null> {
    const sel = JSON.stringify(cssPath(this.path));
    const result = await (await this.view()).evaluate(
      `(function(){ const el = ${firstVisibleExpr(sel)}; if (!el) return ${JSON.stringify(ELEMENT_NOT_FOUND_SENTINEL)}; if (${IS_TEXT_FIELD}) return el.value; const fields = el.querySelectorAll('input, textarea'); if (fields.length === 1) return fields[0].value; const shown = (${VISIBLE_TEXT})(el).replace(/\\s+/g, ' ').trim(); if (shown.length > 0) return shown; const label = el.getAttribute('aria-label'); return label !== null && label.length > 0 ? label : null; })()`
    );
    if (result === ELEMENT_NOT_FOUND_SENTINEL) {
      throw new ElementNotFoundError(formatTestIdPath(this.path));
    }
    if (result === null) return null;
    return typeof result === 'string' ? result : String(result);
  }

  async attribute(name: string): Promise<string | null> {
    const sel = JSON.stringify(cssPath(this.path));
    const result = await (await this.view()).evaluate(
      `(function(){ const el = ${firstVisibleExpr(sel)}; return el?.getAttribute(${JSON.stringify(name)}) ?? null; })()`
    );
    return typeof result === 'string' ? result : null;
  }

  private async view() {
    return await this.host.resolveView(cssPath(this.path));
  }

  private async scrollIntoView(): Promise<void> {
    const selector = JSON.stringify(cssPath(this.path));
    await (await this.view()).evaluate(
      `(function(){ const el = ${firstVisibleExpr(selector)}; el?.scrollIntoView({ block: 'center', inline: 'center' }); })()`
    );
  }

  private async waitVisible(options?: UiWaitOptions): Promise<void> {
    await this.wait(
      'visible',
      options?.timeoutMs !== undefined
        ? { timeoutMs: options.timeoutMs }
        : undefined
    );
  }

  private async requireBox(): Promise<ElementLayout> {
    const box = await this.layout();
    if (box === null) {
      throw new ElementNotFoundError(
        formatTestIdPath(this.path),
        'no bounding box'
      );
    }
    return box;
  }
}

function scrollDelta(
  direction: ScrollDirection,
  amount: number
): { x: number; y: number } {
  switch (direction) {
    case 'down':
      return { x: 0, y: amount };
    case 'up':
      return { x: 0, y: -amount };
    case 'right':
      return { x: amount, y: 0 };
    case 'left':
      return { x: -amount, y: 0 };
  }
}
