/**
 * The judgement calls behind the device experience measurements, kept free of
 * the browser so each one is a plain function of what the browser reported.
 * The wall adapters (`experience-device`, `experience-launch`) feed them.
 */

import type {
  ExperienceOsFamily,
  ExperienceStage,
} from '@pkgs/observability-root-shared-ts/experience-metrics';

/** What became of one request to the app's own API. */
export type RequestResult =
  | { readonly kind: 'response'; readonly status: number }
  | { readonly kind: 'failed'; readonly aborted: boolean };

/**
 * `true` when the app answered (anything below 500: a refusal is an answer),
 * `false` for a server failure or a request that never got an answer while
 * the device was online, `null` (not counted) when the device was offline or
 * the caller gave the request up itself.
 */
export function requestOutcome(
  result: RequestResult,
  online: boolean
): boolean | null {
  if (result.kind === 'response') return result.status < 500;
  if (result.aborted || !online) return null;
  return false;
}

/**
 * Opening a screen this page has not shown yet, or going back to one it has.
 * The first screen of a page belongs to the launch, not to a screen change.
 */
export function createScreenTiming(now: () => number) {
  const visited = new Set<string>();
  let leftAt: number | null = null;
  let shown: string | null = null;
  return {
    /** The app started moving away from the current screen. */
    leaving(): void {
      leftAt = now();
    },
    /** The screen at `key` has rendered; `null` when nothing was timed. */
    arrived(
      key: string
    ): { readonly stage: ExperienceStage; readonly ms: number } | null {
      const started = leftAt;
      leftAt = null;
      const previous = shown;
      shown = key;
      const returning = visited.has(key);
      visited.add(key);
      if (previous === null || previous === key || started === null)
        return null;
      return {
        stage: returning ? 'screen-return' : 'screen-open',
        ms: Math.max(0, now() - started),
      };
    },
  };
}

export type LoadedResource = {
  readonly name: string;
  readonly initiatorType: string;
  readonly startTime: number;
  readonly decodedBodySize: number;
};

const CODE_EXTENSION = /\.(m?js|css)(?:$|\?)/;
const DATA_INITIATORS = new Set(['fetch', 'xmlhttprequest', 'beacon']);

/**
 * The bytes of the app's own scripts and styles fetched before it was
 * usable. Decoded size is what the device parses and runs, whatever the
 * compression or cache served it (a cached load transfers nothing but still
 * runs all of it), so it is the budget's measure. Cross-origin resources
 * report zero, which is why only the app's own origin counts. `null` when
 * the browser reported no resource timing at all.
 */
export function startupCodeBytes(
  entries: readonly LoadedResource[] | null,
  origin: string,
  usableAtMs: number
): number | null {
  if (entries === null || entries.length === 0) return null;
  let total = 0;
  for (const entry of entries) {
    if (entry.startTime > usableAtMs) continue;
    if (!entry.name.startsWith(`${origin}/`)) continue;
    const path = entry.name.slice(origin.length).split('#')[0] ?? '';
    // Scripts, preloads, stylesheets and dynamic imports (reported as
    // `other` by some browsers); never data the app fetched itself.
    if (DATA_INITIATORS.has(entry.initiatorType)) continue;
    if (!CODE_EXTENSION.test(path)) continue;
    if (Number.isFinite(entry.decodedBodySize))
      total += Math.max(0, entry.decodedBodySize);
  }
  return total;
}

/**
 * A device that has already opened the app comes back to its things on
 * the device (`relaunch`), as does a page restored from the back-forward
 * cache. Only a device opening
 * the app for the first time launches cold.
 */
export function launchStage(args: {
  readonly restored: boolean;
  readonly openedBefore: boolean;
}): 'cold-launch' | 'relaunch' {
  return args.restored || args.openedBefore ? 'relaunch' : 'cold-launch';
}

/** What the browser says about the device it runs on. */
export type DeviceIdentity = {
  /** `navigator.userAgentData.platform`, where the browser offers it. */
  readonly platform?: string | undefined;
  readonly userAgent: string;
  /** `navigator.maxTouchPoints`. */
  readonly maxTouchPoints: number;
};

/**
 * The device's operating system family. iPhones and iPads are `ios`,
 * including an iPad whose Safari asks for desktop sites: it then names
 * itself a Mac, and only its touch screen gives it away (no Mac has one).
 * Android phones and tablets are `android`; everything else is `desktop`.
 * The browser's client hint names the platform where it has one; the user
 * agent string stands in elsewhere.
 */
export function osFamilyOf(device: DeviceIdentity): ExperienceOsFamily {
  const named =
    device.platform !== undefined && device.platform.length > 0
      ? device.platform
      : device.userAgent;
  if (/android/i.test(named)) return 'android';
  if (/iphone|ipad|ipod|^ios$/i.test(named)) return 'ios';
  if (/mac/i.test(named) && device.maxTouchPoints > 1) return 'ios';
  return 'desktop';
}

/** The share of `[startMs, endMs)` that the busy spans covered, overlaps counted once. */
export function busyShare(
  spans: readonly { readonly startTime: number; readonly duration: number }[],
  startMs: number,
  endMs: number
): number {
  const length = endMs - startMs;
  if (!(length > 0)) return 0;
  const clipped = spans
    .map((span) => [
      Math.max(startMs, span.startTime),
      Math.min(endMs, span.startTime + span.duration),
    ])
    .filter(([from = 0, to = 0]) => to > from)
    .sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0));
  let busy = 0;
  let reached = startMs;
  for (const [from = 0, to = 0] of clipped) {
    const begin = Math.max(from, reached);
    if (to > begin) busy += to - begin;
    reached = Math.max(reached, to);
  }
  return Math.min(1, busy / length);
}

/**
 * The frames that follow a resize or turn of the device, for one second
 * after the latest one. Each frame's spacing from the previous frame is a
 * measurement; the first frame after a quiet spell has nothing to measure
 * against.
 */
export function createResizeFrames(windowMs = 1_000) {
  let until = Number.NEGATIVE_INFINITY;
  let previous: number | null = null;
  return {
    resized(atMs: number): void {
      if (atMs > until) previous = null;
      until = atMs + windowMs;
    },
    /** Whether frames are still wanted at `atMs`. */
    active(atMs: number): boolean {
      return atMs <= until;
    },
    /** A frame drawn at `atMs`; its spacing, or `null` when none counts. */
    frame(atMs: number): number | null {
      if (atMs > until) {
        previous = null;
        return null;
      }
      const last = previous;
      previous = atMs;
      return last === null ? null : Math.max(0, atMs - last);
    },
  };
}

/** Event Timing reports a duration only at or above this, in 8 ms steps. */
export const INPUT_DURATION_THRESHOLD_MS = 16;

/**
 * Inputs the browser dispatched but did not report because they took less
 * than the reporting threshold: per event type, the dispatched count since
 * the last tally minus those it reported.
 */
export function unreportedInputs(
  dispatched: ReadonlyMap<string, number>,
  baseline: ReadonlyMap<string, number>,
  reported: ReadonlyMap<string, number>
): number {
  let missing = 0;
  for (const [type, count] of dispatched) {
    const since = count - (baseline.get(type) ?? 0);
    missing += Math.max(0, since - (reported.get(type) ?? 0));
  }
  return missing;
}

/**
 * Where a browser reports no long frames or long tasks, a heartbeat stands
 * in: a timer due every `periodMs` fires late when the main thread was
 * busy, and each beat's lateness beyond its period is busy time, taken as
 * the span just before the beat. The spans feed {@link busyShare} over the
 * same idle minutes as long frames do.
 */
/** A long task, as the browsers that report them define one. */
const LONG_TASK_MS = 50;

export function createHeartbeat(periodMs = 50) {
  let previous: number | null = null;
  return {
    /** The beat stopped (the app left the screen): the next beat starts afresh. */
    stop(): void {
      previous = null;
    },
    /** A beat at `atMs`; the busy span its lateness shows, or `null`. */
    beat(
      atMs: number
    ): { readonly startTime: number; readonly duration: number } | null {
      const last = previous;
      previous = atMs;
      if (last === null) return null;
      const late = atMs - last - periodMs;
      // Timers run a little late as a matter of course; across 1,200 beats a
      // minute, half a millisecond each would already spend the 1% budget.
      // Only a beat held back as long as a long task (50 ms) was busy work,
      // the same bar the long-frame path uses.
      return late >= LONG_TASK_MS
        ? { startTime: last + periodMs, duration: late }
        : null;
    },
  };
}

/**
 * Input to next paint where the browser has no Event Timing: from the
 * event's own timestamp to `paintedAtMs`. `null` when the two do not share
 * a clock (a timestamp after the paint).
 */
export function inputDelay(
  eventAtMs: number,
  paintedAtMs: number
): number | null {
  if (!Number.isFinite(eventAtMs) || !Number.isFinite(paintedAtMs)) return null;
  if (eventAtMs > paintedAtMs) return null;
  return paintedAtMs - eventAtMs;
}

/**
 * Idle is visible with no input. Each whole idle minute is reported once,
 * and the memory reading is due once per idle spell, after five minutes.
 */
export function createIdleWatch(options?: {
  readonly memoryAfterMs?: number;
  readonly minuteMs?: number;
}) {
  const memoryAfterMs = options?.memoryAfterMs ?? 300_000;
  const minuteMs = options?.minuteMs ?? 60_000;
  let spellStart: number | null = null;
  let minuteStart = 0;
  let memoryTaken = false;
  const begin = (atMs: number): void => {
    spellStart = atMs;
    minuteStart = atMs;
    memoryTaken = false;
  };
  return {
    /** A person touched, clicked or typed, or the app came into view. */
    active: begin,
    /** The app left the screen: no spell runs while it is hidden. */
    hidden(): void {
      spellStart = null;
    },
    /** What fell due by `atMs`: idle minutes as `[start, end)`, and the memory reading. */
    due(atMs: number): {
      readonly minutes: readonly (readonly [number, number])[];
      readonly memory: boolean;
    } {
      if (spellStart === null) return { minutes: [], memory: false };
      const minutes: (readonly [number, number])[] = [];
      while (atMs - minuteStart >= minuteMs) {
        minutes.push([minuteStart, minuteStart + minuteMs]);
        minuteStart += minuteMs;
      }
      const memory = !memoryTaken && atMs - spellStart >= memoryAfterMs;
      if (memory) memoryTaken = true;
      return { minutes, memory };
    },
  };
}
