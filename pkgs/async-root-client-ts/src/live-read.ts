import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
} from 'solid-js';

export type LiveRead<T> = {
  readonly shown: Accessor<T | undefined>;
  readonly loading: Accessor<boolean>;
  readonly failed: Accessor<boolean>;
  readonly reread: () => Promise<void>;
};

export function createLiveRead<S, T>(
  source: Accessor<S | undefined>,
  read: (source: S) => Promise<T>
): LiveRead<T> {
  const [turn, setTurn] = createSignal(0);
  const asked = createMemo(() => ({ source: source(), turn: turn() }));
  const [answered, setAnswered] = createSignal<object>();
  const [shown, setShown] = createSignal<{ readonly value: T }>();
  const [failed, setFailed] = createSignal(false);
  let waiting: (() => void)[] = [];
  const release = () => {
    const ended = waiting;
    waiting = [];
    for (const resolve of ended) resolve();
  };
  createEffect(asked, (request) => {
    const from = request.source;
    if (from === undefined) {
      release();
      return;
    }
    let newest = true;
    const land = (value: { readonly value: T } | null) => {
      if (!newest) return;
      if (value !== null) setShown(value);
      setFailed(value === null);
      setAnswered(request);
      release();
    };
    void (async () => read(from))().then(
      (value) => land({ value }),
      () => land(null)
    );
    return () => {
      newest = false;
    };
  });
  onCleanup(release);
  return {
    shown: () => shown()?.value,
    loading: () => asked().source !== undefined && answered() !== asked(),
    failed,
    reread: () => {
      const ended = new Promise<void>((resolve) => waiting.push(resolve));
      setTurn((count) => count + 1);
      return ended;
    },
  };
}
