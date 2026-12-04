// @io-wall-ok clock timers
// regression: webview-input-wrapper-noop

import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { runInThisContext } from 'node:vm';
import { GlobalRegistrator } from '@happy-dom/global-registrator';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { BunWebviewDriver } from '@pkgs/ui-testing-bun-webview-shared-ts/bun-webview-driver';
import type { BunWebView } from '@pkgs/ui-testing-bun-webview-shared-ts/bun-webview-host';
import { webViewStub } from './web-view-support';

beforeAll(() => {
  GlobalRegistrator.register();
});

afterAll(async () => {
  await GlobalRegistrator.unregister();
});

function domView(): BunWebView {
  return webViewStub({
    navigate: () => Promise.resolve(),
    click: () => Promise.resolve(),
    press: () => Promise.resolve(),
    evaluate: (script) => Promise.resolve(runInThisContext(script)),
    screenshot: () => Promise.resolve(new Uint8Array()),
    close: () => undefined,
  });
}

describe('BunWebviewDriver text fields', () => {
  test('input / clear / text reach the field inside a TextInput wrapper', async () => {
    document.body.innerHTML =
      '<div data-testid="seed"><label>Seed</label><input value="old-seed" /></div>';
    const field = present(
      document.querySelector<HTMLInputElement>('input'),
      "document.querySelector<HTMLInputElement>('input')"
    );
    const typed: string[] = [];
    field.addEventListener('input', () => typed.push(field.value));
    const driver = new BunWebviewDriver({
      view: domView(),
      timers: createHarnessClock().timers,
    });

    await driver.get('seed').clear();
    await driver.get('seed').input('new-seed');

    expect(field.value).toBe('new-seed');
    expect(typed).toEqual(['', 'new-seed']);
    expect(await driver.get('seed').text()).toBe('new-seed');
  });
});
