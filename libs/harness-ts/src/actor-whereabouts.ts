import { Handles } from '@libs/test-ids-shared-ts/handles';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { BrowserNavigation } from './browser-navigation';

const SCREEN_MARKER = /data-screen="([^"]+)"/g;

export function innermostScreen(html: string | null): string | null {
  let screen: string | null = null;
  for (const match of (html ?? '').matchAll(SCREEN_MARKER)) {
    screen = match[1] ?? screen;
  }
  return screen;
}

function pageState(html: string | null): string {
  const screen = innermostScreen(html);
  const startup = html?.match(/<div\b[^>]*\sdata-startup-shell\b[^>]*>/i)?.[0];
  if (startup)
    return startup.includes('startup-shell-failed')
      ? 'startup shell failed'
      : 'startup shell loading';
  if (html?.includes('data-component="LocalDatabaseBootErrorScreen"'))
    return 'local database boot error';
  if (html?.includes(`data-testid="${Handles.bootLoading}"`))
    return 'app boot loading';
  if (screen === null && html?.includes('data-component="ErrorState"'))
    return 'error screen';
  return `screen: ${screen ?? 'none'}`;
}

const UNREADABLE_PLACE = 'an unreadable page';
const UNKNOWN_STATE = 'screen: none';

function placeOf(href: string, appOrigin: string | null): string {
  if (!URL.canParse(href)) return UNREADABLE_PLACE;
  const url = new URL(href);
  if (url.protocol !== 'http:' && url.protocol !== 'https:')
    return url.href === 'about:blank' ? 'about:blank' : url.protocol;
  return url.origin === appOrigin
    ? url.pathname
    : `${url.origin}${url.pathname}`;
}

export async function describeWhereabouts(args: {
  readonly browser: BrowserNavigation | undefined;
  readonly appOrigin: string | null;
  readonly html: () => Promise<string | null>;
  readonly timers?: Timers;
}): Promise<string> {
  let place = UNREADABLE_PLACE;
  const read = async () => {
    if (args.browser !== undefined) {
      try {
        place = placeOf(await args.browser.currentUrl(), args.appOrigin);
      } catch {
        place = UNREADABLE_PLACE;
      }
    }
    let state = UNKNOWN_STATE;
    try {
      state = pageState(await args.html());
    } catch {
      state = UNKNOWN_STATE;
    }
    return `${place} (${state})`;
  };
  const timers = args.timers;
  if (!timers) return read();
  let timer: unknown;
  try {
    return await Promise.race([
      read(),
      new Promise<string>((resolve) => {
        timer = timers.setTimeout(
          () => resolve(`${place} (diagnosis timed out)`),
          1000
        );
      }),
    ]);
  } finally {
    timers.clearTimeout(timer);
  }
}
