/**
 * Input to next paint for browsers without Event Timing (Safari, Firefox).
 * Each tap, click and key press is timed from the event's own timestamp to
 * the first task after the next animation frame: the browser paints that
 * frame before it runs any later task, so the task is the earliest moment
 * the app can see that the frame was drawn. Clock and schedulers are
 * injected; `browserPaintSchedulers` in `experience-device` is the wall.
 */

import { inputDelay } from './experience-rules';
import { RECORDED_INTERACTION_TYPES } from './interaction-timing';

/** The browser's next animation frame, and its next task (a message to itself). */
export type PaintSchedulers = {
  readonly frame: (run: () => void) => void;
  readonly task: (run: () => void) => void;
};

type InputListener = (event: { readonly timeStamp: number }) => void;

/** Where inputs are dispatched: the page's window. */
export type InputSource = {
  addEventListener(
    type: string,
    listener: InputListener,
    options: AddEventListenerOptions
  ): void;
  removeEventListener(
    type: string,
    listener: InputListener,
    options: AddEventListenerOptions
  ): void;
};

/** Time every discrete input until the next paint; returns the release. */
export function installInputsToPaint(args: {
  readonly source: InputSource;
  readonly paint: PaintSchedulers;
  /** The clock of `event.timeStamp`: the navigation time origin is `0`. */
  readonly now: () => number;
  readonly record: (ms: number | null) => void;
}): () => void {
  let installed = true;
  const painted = (eventAtMs: number) => (): void => {
    if (installed) args.record(inputDelay(eventAtMs, args.now()));
  };
  const input: InputListener = (event) => {
    const done = painted(event.timeStamp);
    args.paint.frame(() => args.paint.task(done));
  };
  const options = { capture: true, passive: true } as const;
  for (const type of RECORDED_INTERACTION_TYPES)
    args.source.addEventListener(type, input, options);
  return () => {
    installed = false;
    for (const type of RECORDED_INTERACTION_TYPES)
      args.source.removeEventListener(type, input, options);
  };
}
