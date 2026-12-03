import { inputDelay } from './experience-rules';
import { RECORDED_INTERACTION_TYPES } from './interaction-timing';

export type PaintSchedulers = {
  readonly frame: (run: () => void) => void;
  readonly task: (run: () => void) => void;
};

type InputListener = (event: { readonly timeStamp: number }) => void;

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

export function installInputsToPaint(args: {
  readonly source: InputSource;
  readonly paint: PaintSchedulers;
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
