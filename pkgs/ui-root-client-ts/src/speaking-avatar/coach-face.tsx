import { useOptionalTimers } from '@pkgs/clock-client-ts/solid';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal, onSettled } from 'solid-js';
import robotImage from '../../assets/fluent-emoji/robot.webp?inline';
import { iconPixels } from '../create-icon/index';
import { AutomationArt } from '../illustration/index';
import styles from './coach-face.module.css';

export type CoachMood = 'calm' | 'pleased' | 'concerned' | 'thinking';

export type CoachFaceProps = {
  readonly size: number;
  readonly mood: CoachMood;
  readonly speaking: boolean;
  /** Each new value is a small nod: the coach has something new to say. */
  readonly saying: string;
};

const BLINK_EVERY_MS = 5200;

function createBlink(): () => number {
  const timers = useOptionalTimers();
  const [blinks, setBlinks] = createSignal(0);
  onSettled(() => {
    if (timers === undefined) return undefined;
    const blink = timers.setInterval(
      () => setBlinks((count) => count + 1),
      BLINK_EVERY_MS
    );
    return () => timers.clearInterval(blink);
  });
  return blinks;
}

function createNods(saying: () => string): () => number {
  const [nods, setNods] = createSignal(0);
  createEffect(saying, (_words, before) => {
    if (before !== undefined) setNods((count) => count + 1);
  });
  return nods;
}

function turn(count: number): 'first' | 'even' | 'odd' {
  if (count === 0) return 'first';
  return count % 2 === 0 ? 'even' : 'odd';
}

/**
 * The coach's robot, alive in small ways: it blinks, nods at each new line
 * and narrows its eyes with its mood. Every motion is one short transform,
 * so nothing is painted or running between them.
 */
export function CoachFace(props: CoachFaceProps): JSX.Element {
  const blinks = createBlink();
  const nods = createNods(() => props.saying);
  return (
    <span
      class={styles['face']}
      style={{ '--coach-art': `url("${robotImage}")` }}
      data-mood={props.mood}
      data-speaking={String(props.speaking)}
      data-nod={turn(nods())}
      data-blink={turn(blinks())}
      data-component="CoachFace"
    >
      <AutomationArt size={iconPixels(props.size)} />
      <span class={styles['lid']} data-eye="left" aria-hidden="true" />
      <span class={styles['lid']} data-eye="right" aria-hidden="true" />
    </span>
  );
}
