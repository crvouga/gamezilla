import { type Accessor, createEffect, createSignal } from 'solid-js';
import type { UiCue } from './theme-context/index';
import { useUiCue } from './theme-context/index';

export type PresenceCues = {
  readonly open?: UiCue | undefined;
  readonly close?: UiCue | undefined;
};

export type Presence = {
  readonly mounted: Accessor<boolean>;
  readonly ending: Accessor<boolean>;
  readonly ref: (el: HTMLElement) => void;
};

function finiteAnimations(el: HTMLElement | undefined): Animation[] {
  if (el === undefined || !el.isConnected) return [];
  if (typeof el.getAnimations !== 'function') return [];
  return el.getAnimations({ subtree: true }).filter((animation) => {
    const end = animation.effect?.getComputedTiming().endTime;
    return typeof end === 'number' && Number.isFinite(end) && end > 0;
  });
}

export function createPresence(
  visible: Accessor<boolean>,
  cues?: PresenceCues
): Presence {
  const cue = useUiCue();
  let el: HTMLElement | undefined;
  let generation = 0;
  const [mounted, setMounted] = createSignal<boolean>((prev) =>
    visible() ? true : (prev ?? false)
  );
  const ending = (): boolean => mounted() && !visible();
  createEffect(
    () => ending(),
    (leaving) => {
      generation += 1;
      if (!leaving) return;
      const token = generation;
      const running = finiteAnimations(el);
      if (running.length === 0) {
        setMounted(false);
        return;
      }
      void Promise.allSettled(running.map((a) => a.finished)).then(() => {
        if (token === generation) setMounted(false);
      });
    }
  );
  createEffect(visible, (now, was) => {
    if (now === was) return;
    const named = now
      ? cues?.open
      : was === undefined
        ? undefined
        : cues?.close;
    if (named !== undefined) cue(named);
  });
  return {
    mounted,
    ending,
    ref: (node) => {
      el = node;
    },
  };
}

export function endingStyleAttr(ending: boolean): '' | undefined {
  return ending ? '' : undefined;
}
