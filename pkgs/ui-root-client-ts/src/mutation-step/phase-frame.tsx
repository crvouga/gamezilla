/** @jsxImportSource @solidjs/web */

import { cssPx } from '@pkgs/ui-root-shared-ts/css-px';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal } from 'solid-js';
import { FadeSwitch } from '../fade-switch/index';
import styles from './mutation-step.module.css';

/** Whether the frame's height change will animate (not under reduced motion). */
function heightAnimates(frame: HTMLElement): boolean {
  const view = frame.ownerDocument.defaultView;
  if (view === null) return false;
  return view
    .getComputedStyle(frame)
    .transitionDuration.split(',')
    .some((duration) => Number.parseFloat(duration) > 0);
}

/** A height transition is still running (one was retargeted, not ended). */
function stillAnimating(frame: HTMLElement): boolean {
  if (typeof frame.getAnimations !== 'function') return false;
  return frame.getAnimations().length > 0;
}

/**
 * Hosts a mutation's phase body. Each swap (confirm -> success / error)
 * fades the new face in and the frame glides from the old height to the
 * new one, so the dialog grows smoothly instead of jumping. The first
 * paint sizes itself at once; without `ResizeObserver` (a test DOM) the
 * frame is plain auto height.
 */
export function MutationPhaseFrame(props: {
  /** What is on screen: `idle`, `loading`, `success` or `error`. */
  face: string;
  children: JSX.Element;
}): JSX.Element {
  const [frame, setFrame] = createSignal<HTMLDivElement | null>(null);
  const [content, setContent] = createSignal<HTMLDivElement | null>(null);
  const [height, setHeight] = createSignal<number | undefined>(undefined);
  const [resizing, setResizing] = createSignal(false);
  createEffect(
    () => [frame(), content()] as const,
    ([outer, inner]) => {
      if (outer === null || inner === null) return undefined;
      if (typeof ResizeObserver === 'undefined') return undefined;
      const observer = new ResizeObserver(() => {
        const next = inner.offsetHeight;
        const previous = height();
        if (previous !== undefined && previous !== next) {
          setResizing(heightAnimates(outer));
        }
        setHeight(next);
      });
      observer.observe(inner);
      return () => observer.disconnect();
    }
  );
  const settle = (event: TransitionEvent): void => {
    const outer = frame();
    if (outer === null || event.target !== outer) return;
    if (!stillAnimating(outer)) setResizing(false);
  };
  const frameHeight = (): string | undefined => {
    const measured = height();
    return measured === undefined ? undefined : cssPx(measured);
  };
  return (
    <div
      ref={setFrame}
      class={['box', styles['frame']]}
      style={{ height: frameHeight() }}
      data-face={props.face}
      data-resizing={resizing() ? '' : undefined}
      onTransitionEnd={settle}
      onTransitionCancel={settle}
    >
      <div ref={setContent} class="box">
        <FadeSwitch stateKey={props.face}>{props.children}</FadeSwitch>
      </div>
    </div>
  );
}
