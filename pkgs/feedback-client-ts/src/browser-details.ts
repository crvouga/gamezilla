import type { DiagnosticProvider } from '@pkgs/feedback-shared-ts/types';
import { dateTimeFormat } from '@pkgs/intl-format-client-ts/intl-format';

export function browserDetails(
  window: Window,
  build: string
): DiagnosticProvider[] {
  return [
    {
      name: 'device',
      collect: () => ({
        agent: window.navigator.userAgent,
        width: window.innerWidth,
        height: window.innerHeight,
        pixelRatio: window.devicePixelRatio,
        language: window.navigator.language,
        languages: window.navigator.languages,
        timeZone: dateTimeFormat(undefined).resolvedOptions().timeZone,
        touch: window.navigator.maxTouchPoints > 0,
        online: window.navigator.onLine,
        installed: window.matchMedia('(display-mode: standalone)').matches,
      }),
    },
    {
      name: 'app',
      collect: () => ({
        version: build,
        origin: window.location.origin,
        path: window.location.pathname,
      }),
    },
  ];
}
