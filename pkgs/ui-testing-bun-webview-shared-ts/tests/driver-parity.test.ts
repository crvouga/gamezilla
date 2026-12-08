// @io-wall-ok clock timers
import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { BunWebviewDriver } from '@pkgs/ui-testing-bun-webview-shared-ts/bun-webview-driver';
import type { BunWebView } from '@pkgs/ui-testing-bun-webview-shared-ts/bun-webview-host';
import { ElementNotFoundError } from '@pkgs/ui-testing-root-shared-ts/element-not-found-error';
import { Window } from 'happy-dom';

function createWindowDriver(options?: {
  onPress?: (key: string) => void;
  onActivate?: () => void;
}) {
  const window = new Window({ settings: { enableJavaScriptEvaluation: true } });
  const view: BunWebView = {
    navigate: () => Promise.resolve(),
    click: () => Promise.resolve(),
    press: (key) => {
      options?.onPress?.(key);
      return Promise.resolve();
    },
    evaluate: (script) => Promise.resolve(window.eval(script)),
    screenshot: () => Promise.resolve(new Uint8Array()),
    close: () => undefined,
  };
  const driver = new BunWebviewDriver({
    view,
    timers: createHarnessClock().timers,
    ...(options?.onActivate
      ? {
          activateView: () => {
            options.onActivate?.();
            return Promise.resolve();
          },
        }
      : {}),
  });
  return { window, driver };
}

test('BunWebviewDriver parity: text, attribute, and input target the first visible copy when a hidden screen retains the same testId', async () => {
  const { window, driver } = createWindowDriver();
  try {
    window.document.body.innerHTML = `
      <section hidden>
        <div data-testid="label" data-state="stale">Old text</div>
        <input data-testid="field" value="stale" />
      </section>
      <section>
        <div data-testid="label" data-state="fresh">Fresh text</div>
        <input data-testid="field" value="" />
      </section>`;
    expect(await driver.get('label').text()).toBe('Fresh text');
    expect(await driver.get('label').attribute('data-state')).toBe('fresh');
    await driver.get('field').input('hello');
    expect(await driver.get('field').text()).toBe('hello');
  } finally {
    await driver.close();
    await window.happyDOM.close();
  }
});

test('BunWebviewDriver parity: empty non-field text returns null and missing element throws ElementNotFoundError', async () => {
  const { window, driver } = createWindowDriver();
  try {
    window.document.body.innerHTML = `<div data-testid="empty"><span></span></div>`;
    expect(await driver.get('empty').text()).toBeNull();
    await expect(driver.get('does-not-exist').text()).rejects.toThrow(
      ElementNotFoundError
    );
  } finally {
    await driver.close();
    await window.happyDOM.close();
  }
});

test('BunWebviewDriver parity: Tab delegates cleanly to native view.press without synthetic duplicate keydown/keyup', async () => {
  const pressed: string[] = [];
  const { window, driver } = createWindowDriver({
    onPress: (key) => pressed.push(key),
  });
  try {
    window.document.body.innerHTML = `<button data-testid="start">Start</button>`;
    const button = window.document.querySelector('button');
    const syntheticEvents: string[] = [];
    button?.addEventListener('keydown', (e) => {
      if (e instanceof window.KeyboardEvent)
        syntheticEvents.push(`down:${e.key}`);
    });
    button?.addEventListener('keyup', (e) => {
      if (e instanceof window.KeyboardEvent)
        syntheticEvents.push(`up:${e.key}`);
    });
    await driver.get('start').key('tab');
    expect(syntheticEvents).toEqual([]);
    expect(pressed).toEqual(['Tab']);
  } finally {
    await driver.close();
    await window.happyDOM.close();
  }
});

test('BunWebviewDriver parity: inventory reports topmost visible screen, alerts, and pressables', async () => {
  const { window, driver } = createWindowDriver();
  try {
    window.document.body.innerHTML = `
      <div data-screen="spaces">
        <button data-testid="space-create">New space</button>
      </div>
      <div data-screen="more">
        <button data-testid="nav-back" aria-label="Back">Back</button>
        <div role="alert">Something went wrong</div>
      </div>`;
    const inv = await driver.inventory();
    expect(inv.screen).toBe('more');
    expect(inv.canGoBack).toBe(true);
    expect(inv.errors).toEqual(['Something went wrong']);
    expect(inv.pressables.map((item) => item.testId)).toContain('nav-back');
  } finally {
    await driver.close();
    await window.happyDOM.close();
  }
});

test('BunWebviewDriver parity: activate invokes activateView and activeFocus describes the focused element', async () => {
  let activated = 0;
  const { window, driver } = createWindowDriver({
    onActivate: () => {
      activated += 1;
    },
  });
  try {
    window.document.body.innerHTML = `
      <div data-screen="settings">
        <button data-testid="save-btn" role="button">Save</button>
      </div>`;
    await driver.activate();
    expect(activated).toBe(1);
    const button = window.document.querySelector('[data-testid="save-btn"]');
    if (button instanceof window.HTMLElement) button.focus();
    expect(await driver.activeFocus()).toEqual({
      testId: 'save-btn',
      screen: 'settings',
      tagName: 'button',
      role: 'button',
    });
  } finally {
    await driver.close();
    await window.happyDOM.close();
  }
});

test('BunWebviewDriver parity: clear focuses field, scroll walks to enclosing scroller, and key unwraps single input wrapper', async () => {
  const { window, driver } = createWindowDriver();
  try {
    const scrolledBy: Array<[number, number]> = [];
    const submitted: string[] = [];
    window.document.body.innerHTML = `
      <div data-component="ScreenBodyScrollView" data-testid="scroller">
        <div data-testid="inner-row">Row</div>
      </div>
      <div data-testid="field-wrapper">
        <input data-testid="raw-input" value="initial" />
      </div>`;
    const scroller = window.document.querySelector('[data-testid="scroller"]');
    if (scroller instanceof window.HTMLElement) {
      Object.defineProperty(scroller, 'scrollBy', {
        configurable: true,
        value: (x: number, y: number) => {
          scrolledBy.push([x, y]);
        },
      });
    }
    const input = window.document.querySelector('[data-testid="raw-input"]');
    if (!(input instanceof window.HTMLInputElement)) {
      throw new Error('raw-input not mounted');
    }
    input.addEventListener('keydown', (e) => {
      if (e instanceof window.KeyboardEvent) submitted.push(e.key);
    });

    await driver.get('inner-row').scroll('down', 140);
    expect(scrolledBy).toEqual([[0, 140]]);

    await driver.get('field-wrapper').clear();
    expect(window.document.activeElement === input).toBe(true);
    expect(await driver.get('field-wrapper').text()).toBe('');

    window.document.body.focus();
    await driver.get('field-wrapper').key('enter');
    expect(window.document.activeElement === input).toBe(true);
    expect(submitted).toContain('Enter');
  } finally {
    await driver.close();
    await window.happyDOM.close();
  }
});
