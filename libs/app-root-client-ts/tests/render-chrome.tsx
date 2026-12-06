import { setupI18n } from '@lingui/core';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { I18nProvider } from '@pkgs/lingui-solid-client-ts/runtime';
import { DesignSystemProvider } from '@pkgs/design-system-client-ts/design-system-provider';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { render } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';

const COMPACT = { width: 390, height: 844 };

export function renderChrome(
  ui: () => JSX.Element,
  layout: { readonly width: number; readonly height: number } = COMPACT
): void {
  const harness = createHarnessClock();
  const i18n = setupI18n({ locale: 'en', messages: { en: {} } });
  render(() => (
    <I18nProvider i18n={i18n}>
      <ClockProvider clock={harness.clock} timers={harness.timers}>
        <DesignSystemProvider fixedLayout={layout}>
          <SurfaceStackProvider>{ui()}</SurfaceStackProvider>
        </DesignSystemProvider>
      </ClockProvider>
    </I18nProvider>
  ));
}
