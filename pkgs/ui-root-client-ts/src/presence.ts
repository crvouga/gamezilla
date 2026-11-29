import { type Accessor, createEffect, createSignal } from 'solid-js';

export type Presence = {
  /** True while shown and while the exit animation plays. */
  readonly mounted: Accessor<boolean>;
  /** True only while the exit animation plays (`data-ending-style`). */
  readonly ending: Accessor<boolean>;
  /** The element whose subtree carries the exit animations. */
  readonly ref: (el: HTMLElement) => void;
};

/** Animations that end: a spinner or skeleton inside never holds the exit. */
function finiteAnimations(el: HTMLElement | undefined): Animation[] {
  if (el === undefined || !el.isConnected) return [];
  if (typeof el.getAnimations !== 'function') return [];
  return el.getAnimations({ subtree: true }).filter((animation) => {
    const end = animation.effect?.getComputedTiming().endTime;
    return typeof end === 'number' && Number.isFinite(end) && end > 0;
  });
}

/**
 * Keeps a surface mounted after `visible()` turns false until the exit
 * animations its subtree starts under `data-ending-style` finish. With no
 * running animation (reduced motion, a test DOM) it unmounts at once.
 * Opening again while it leaves cancels the exit.
 */
export function createPresence(visible: Accessor<boolean>): Presence {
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
  return {
    mounted,
    ending,
    ref: (node) => {
      el = node;
    },
  };
}

/** `data-ending-style` while a surface leaves; absent otherwise. */
export function endingStyleAttr(ending: boolean): '' | undefined {
  return ending ? '' : undefined;
}
