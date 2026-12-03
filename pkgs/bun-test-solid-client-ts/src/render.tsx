import { setupI18n } from '@lingui/core';
import { I18nProvider } from '@pkgs/lingui-solid-client-ts/runtime';
import { render } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';

export type RenderResult = ReturnType<typeof render>;

export function renderWithI18n(ui: () => JSX.Element): RenderResult {
  const i18n = setupI18n({ locale: 'en', messages: { en: {} } });
  return render(() => <I18nProvider i18n={i18n}>{ui()}</I18nProvider>);
}
