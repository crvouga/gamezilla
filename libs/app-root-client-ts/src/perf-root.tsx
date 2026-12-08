import {
  EMPTY_PERF_SNAPSHOT,
  type PerfListener,
  type PerfSampler,
} from '@libs/app-root-shared-ts/types';
import { deferredModule } from '@pkgs/async-root-shared-ts/deferred';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { JSX } from '@solidjs/web';
import { untrack } from 'solid-js';
import {
  PerfHudPreferenceProvider,
  usePerfHudPreference,
} from './perf-hud-preference';
import { PerfSamplerProvider } from './perf-sampler-context';

const WALL_PERF = deferredModule(() => import('./wall'));

function createDeferredWallPerfSampler(timers: Timers): PerfSampler {
  const listeners = new Set<PerfListener>();
  let inner: PerfSampler | null = null;
  let innerUnsubs: (() => void)[] = [];
  let running = false;
  let loading = false;
  const attachInner = (sampler: PerfSampler): void => {
    inner = sampler;
    for (const listener of listeners)
      innerUnsubs.push(sampler.subscribe(listener));
    if (running) sampler.start();
  };
  return {
    start: () => {
      running = true;
      if (inner !== null) {
        inner.start();
        return;
      }
      if (loading) return;
      loading = true;
      void WALL_PERF.load().then(
        ({ createWallPerfSampler }) => {
          attachInner(createWallPerfSampler({ timers }));
        },
        () => {
          loading = false;
        }
      );
    },
    stop: () => {
      running = false;
      inner?.stop();
    },
    getSnapshot: () => inner?.getSnapshot() ?? { ...EMPTY_PERF_SNAPSHOT },
    subscribe: (listener) => {
      listeners.add(listener);
      if (inner !== null) {
        const unsub = inner.subscribe(listener);
        return () => {
          listeners.delete(listener);
          unsub();
        };
      }
      listener({ ...EMPTY_PERF_SNAPSHOT });
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          for (const unsub of innerUnsubs) unsub();
          innerUnsubs = [];
        }
      };
    },
  };
}

function PerfHudGate(props: {
  readonly sampler: PerfSampler;
  readonly children: JSX.Element;
}): JSX.Element {
  const { enabled } = usePerfHudPreference();
  return (
    <PerfSamplerProvider sampler={props.sampler} active={enabled}>
      {props.children}
    </PerfSamplerProvider>
  );
}

export function PerfRoot(props: {
  readonly children: JSX.Element;
  /** Override for tests / harnesses; defaults to the wall sampler. */
  readonly sampler?: PerfSampler | undefined;
}): JSX.Element {
  const timers = useTimers();
  const sampler =
    untrack(() => props.sampler) ?? createDeferredWallPerfSampler(timers);
  return (
    <PerfHudPreferenceProvider>
      <PerfHudGate sampler={sampler}>{props.children}</PerfHudGate>
    </PerfHudPreferenceProvider>
  );
}
