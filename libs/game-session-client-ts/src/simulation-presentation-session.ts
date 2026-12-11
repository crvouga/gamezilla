import { RequestSimulationSnapshot } from '@libs/game-simulation-shared-ts/simulation-messages';
import { SimulationReplica } from '@libs/game-simulation-shared-ts/simulation-replica';
import type { SimulationOrigin } from '@libs/game-simulation-shared-ts/simulation-replica-origin';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { RegisteredSimulation } from '@pkgs/turn-game-shared-ts/game-simulation';

type Signal = Parameters<SimulationReplica['receive']>[0];
export type SimulationPresentation = {
  readonly position: string | null;
  readonly paused: boolean;
  readonly stale: boolean;
};

type Synced = { generation: string | undefined; ready: boolean };

export type FrameScheduler = {
  readonly requestAnimationFrame: (callback: (at: number) => void) => number;
  readonly cancelAnimationFrame: (handle: number) => void;
};

export type PresentationVisibility = {
  readonly isVisible: () => boolean;
  readonly subscribe: (onChange: () => void) => () => void;
};

type PresentationOptions = {
  readonly simulation: RegisteredSimulation;
  readonly clock: Clock;
  readonly frames?: FrameScheduler;
  readonly visibility?: PresentationVisibility;
  readonly framed?: (intervalMs: number) => void;
  readonly generation: () => string | undefined;
  readonly origin?: () => SimulationOrigin;
  readonly isReady: () => boolean;
  readonly send: (message: Signal) => string | null;
  readonly subscribeSignal: (receive: (message: Signal) => void) => () => void;
  readonly accepted?: ((message: Signal) => void) | undefined;
  readonly subscribeRoom: (changed: () => void) => () => void;
  readonly measure: ConstructorParameters<
    typeof SimulationReplica
  >[0]['measure'];
  readonly changed: (view: SimulationPresentation) => void;
};

function startPresentationLoop(
  options: PresentationOptions,
  replica: SimulationReplica,
  refresh: () => void
): () => void {
  let position: string | null = null;
  let encoded: unknown = null;
  return presentationFrames({
    frames: options.frames ?? documentFrames(document),
    ...(options.visibility !== undefined && { visibility: options.visibility }),
    ...(options.framed !== undefined && { framed: options.framed }),
    refresh,
    release: () => replica.release(),
    frame: () => {
      const stale = !options.isReady() || replica.isStale();
      if (!stale) {
        replica.pump();
        const state = replica.sample();
        if (state !== null && state !== encoded) {
          encoded = state;
          position = options.simulation.codec.encode(state);
        }
      }
      options.changed({
        position,
        paused: stale || replica.isPaused(),
        stale,
      });
    },
  });
}

export function samePresentation(
  a: SimulationPresentation,
  b: SimulationPresentation
): boolean {
  return (
    a.position === b.position && a.paused === b.paused && a.stale === b.stale
  );
}

export function connectSimulationPresentation(options: PresentationOptions) {
  const replica = new SimulationReplica({
    simulation: options.simulation,
    clock: options.clock,
    send: options.send,
    measure: options.measure,
    ...(options.origin === undefined ? {} : { origin: options.origin }),
  });
  const unsubscribe = options.subscribeSignal((message) => {
    const generation = options.generation();
    if (
      options.isReady() &&
      generation !== undefined &&
      replica.receive(message, generation)
    )
      options.accepted?.(message);
  });
  const synced: Synced = {
    generation: options.generation(),
    ready: options.isReady(),
  };
  const refresh = () => {
    const generation = options.generation();
    if (generation === undefined || !options.isReady()) return;
    synced.generation = generation;
    synced.ready = true;
    replica.resynchronize();
    options.send(RequestSimulationSnapshot({ version: 1 }));
  };
  const unsubscribeRoom = subscribeSimulationRoom(
    options,
    { replica, synced },
    refresh
  );
  const stopFrames = startPresentationLoop(options, replica, refresh);
  return {
    replica,
    refresh,
    dispose: () => {
      stopFrames();
      unsubscribe();
      unsubscribeRoom();
      replica.reset();
    },
  };
}

function subscribeSimulationRoom(
  options: PresentationOptions,
  view: { readonly replica: SimulationReplica; readonly synced: Synced },
  refresh: () => void
): () => void {
  const { replica, synced } = view;
  return options.subscribeRoom(() => {
    const generation = options.generation();
    const ready = options.isReady();
    const invalidated =
      synced.generation !== generation || synced.ready !== ready;
    synced.generation = generation;
    synced.ready = ready;
    if (!ready || generation === undefined) replica.reset();
    else if (invalidated || replica.isStale()) refresh();
  });
}

function documentFrames(ownerDocument: Document): FrameScheduler {
  const view = ownerDocument.defaultView;
  if (view === null)
    throw new Error('A live game needs a document shown in a window');
  return {
    requestAnimationFrame: (callback) => view.requestAnimationFrame(callback),
    cancelAnimationFrame: (handle) => view.cancelAnimationFrame(handle),
  };
}

function documentVisibility(): PresentationVisibility {
  const ownerDocument = document;
  return {
    isVisible: () => ownerDocument.visibilityState !== 'hidden',
    subscribe: (onChange) => {
      ownerDocument.addEventListener('visibilitychange', onChange);
      return () => {
        ownerDocument.removeEventListener('visibilitychange', onChange);
      };
    },
  };
}

function presentationFrames(options: {
  frames: FrameScheduler;
  visibility?: PresentationVisibility;
  framed?: (intervalMs: number) => void;
  frame: () => void;
  refresh: () => void;
  release: () => void;
}): () => void {
  let handle: number | null = null;
  let stopped = false;
  let previous = Number.NaN;
  const visibility = options.visibility ?? documentVisibility();
  const visible = visibility.isVisible;
  const nextFrame: { callback: (at: number) => void } = {
    callback: () => undefined,
  };
  const cancel = () => {
    if (handle !== null) options.frames.cancelAnimationFrame(handle);
    handle = null;
  };
  const scheduleFrame = () => {
    handle = options.frames.requestAnimationFrame(nextFrame.callback);
  };
  const frame = (at: number) => {
    handle = null;
    if (stopped || !visible()) return;
    if (!Number.isNaN(previous)) options.framed?.(at - previous);
    previous = at;
    options.frame();
    scheduleFrame();
  };
  nextFrame.callback = frame;
  const change = () => {
    cancel();
    previous = Number.NaN;
    options.release();
    if (visible()) {
      options.refresh();
      options.frame();
      scheduleFrame();
    }
  };
  const unsubscribeVisibility = visibility.subscribe(change);
  if (visible()) {
    options.frame();
    scheduleFrame();
  }
  return () => {
    stopped = true;
    cancel();
    unsubscribeVisibility();
  };
}
