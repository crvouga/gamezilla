import type { ServerHttp } from '@libs/sub-shared-ts/sync';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';

const BREATH_EVERY_MS = 8;

export type Breathe = () => Promise<void>;

export type HandBack = () => Promise<void>;

export function createHandBack(timers: Timers): HandBack {
  if (typeof MessageChannel === 'undefined')
    return () =>
      new Promise<void>((resolve) => {
        timers.setTimeout(resolve, 0);
      });
  const channel = new MessageChannel();
  const waiting: (() => void)[] = [];
  channel.port1.onmessage = () => waiting.shift()?.();
  return () =>
    new Promise<void>((resolve) => {
      waiting.push(resolve);
      channel.port2.postMessage(null);
    });
}

export function createBreathe(clock: Clock, handBack: HandBack): Breathe {
  let last = clock.now();
  return async () => {
    if (clock.now() - last < BREATH_EVERY_MS) return;
    await handBack();
    last = clock.now();
  };
}

export function breathingFetch(
  fetchFn: ServerHttp,
  breathe: Breathe
): ServerHttp {
  return async (input, init) => {
    await breathe();
    const response = await fetchFn(input, init);
    await breathe();
    return response;
  };
}
