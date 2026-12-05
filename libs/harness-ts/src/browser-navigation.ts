import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';

export type BrowserNavigation = {
  currentUrl(): Promise<string>;
  waitForNavigation(
    match: (url: string) => boolean,
    timeoutMs: number
  ): Promise<string>;
};

const POLL_INTERVAL_MS = 250;
const MAX_NAVIGATION_POLLS = 10_000;

function navigationTimeout(
  timeoutMs: number,
  lastUrl: string,
  lastFailure: unknown
): Error {
  return new Error(
    `no matching navigation within ${String(timeoutMs)}ms (current URL: ${lastUrl})`,
    { cause: lastFailure }
  );
}

export function createBrowserNavigation(args: {
  readonly readUrl: () => Promise<string>;
  readonly clock: Clock;
  readonly timers: Timers;
}): BrowserNavigation {
  return {
    currentUrl: args.readUrl,
    waitForNavigation: async (match, timeoutMs) => {
      const deadline = args.clock.now() + timeoutMs;
      let lastUrl = '';
      let lastFailure: unknown;
      for (let poll = 0; poll < MAX_NAVIGATION_POLLS; poll += 1) {
        try {
          lastUrl = await args.readUrl();
          lastFailure = undefined;
          if (match(lastUrl)) return lastUrl;
        } catch (error) {
          lastFailure = error;
        }
        if (args.clock.now() >= deadline) {
          throw navigationTimeout(timeoutMs, lastUrl, lastFailure);
        }
        await new Promise<void>((resolve) =>
          args.timers.setTimeout(resolve, POLL_INTERVAL_MS)
        );
      }
      throw navigationTimeout(timeoutMs, lastUrl, lastFailure);
    },
  };
}
