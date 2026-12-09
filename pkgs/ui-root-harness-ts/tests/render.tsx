import { setupI18n } from '@lingui/core';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { I18nProvider } from '@pkgs/lingui-solid-client-ts/runtime';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { ToastProvider } from '@pkgs/ui-root-client-ts/toaster';
import type { ColorScheme } from '@pkgs/ui-root-shared-ts/colors-types';
import { render } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';

type RenderOptions = {
  width?: number;
  height?: number;
  colorScheme?: ColorScheme;
};

export function renderUi(ui: () => JSX.Element, options: RenderOptions = {}) {
  const harness = createHarnessClock();
  const i18n = setupI18n({ locale: 'en', messages: { en: {} } });
  const result = render(() => (
    <I18nProvider i18n={i18n}>
      <ClockProvider clock={harness.clock} timers={harness.timers}>
        <ThemeProvider
          colorScheme={options.colorScheme ?? 'dark'}
          fixedLayout={{
            width: options.width ?? 1024,
            height: options.height ?? 768,
          }}
        >
          <ToastProvider>{ui()}</ToastProvider>
        </ThemeProvider>
      </ClockProvider>
    </I18nProvider>
  ));
  return { ...result, clock: harness.clock, timers: harness.timers };
}

export function cssOf(el: Element): string {
  return (el.getAttribute('style') ?? '').replace(/\s+/g, '');
}

export function mustQuery(selector: string): Element {
  const el = document.querySelector(selector);
  if (el === null) throw new Error(`No element matches ${selector}`);
  return el;
}
