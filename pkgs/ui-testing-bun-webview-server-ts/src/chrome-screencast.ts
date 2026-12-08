export type ScreencastFrame = {
  readonly timestamp: number;
  readonly jpeg: string;
};

export type Screencast = {
  start(): Promise<void>;
  stop(): Promise<readonly ScreencastFrame[]>;
};

export type CdpCommands = {
  cdp(method: string, params?: Record<string, unknown>): Promise<unknown>;
};

export function createCdpQueue() {
  let pending: Promise<unknown> = Promise.resolve();
  return <T>(run: () => Promise<T>): Promise<T> => {
    const result = pending.then(run);
    pending = result.catch(() => undefined);
    return result;
  };
}

type FrameEvent = {
  readonly sessionId: number;
  readonly metadata: { readonly timestamp: number };
  readonly data: string;
};

const MAX_RECORDING_BYTES = 16 * 1024 * 1024;

function parseFrameEvent(data: unknown): FrameEvent | undefined {
  if (typeof data !== 'object' || data === null) return undefined;
  const sessionId: unknown = Reflect.get(data, 'sessionId');
  const metadata: unknown = Reflect.get(data, 'metadata');
  const jpeg: unknown = Reflect.get(data, 'data');
  const timestamp: unknown =
    typeof metadata === 'object' && metadata !== null
      ? Reflect.get(metadata, 'timestamp')
      : undefined;
  if (
    typeof sessionId !== 'number' ||
    typeof timestamp !== 'number' ||
    typeof jpeg !== 'string'
  )
    return undefined;
  return { sessionId, metadata: { timestamp }, data: jpeg };
}

function serializeCommands(view: CdpCommands): CdpCommands['cdp'] {
  const enqueue = createCdpQueue();
  return (method, params) => enqueue(() => view.cdp(method, params));
}

function createRecording(cdp: CdpCommands['cdp']) {
  let frames: ScreencastFrame[] = [];
  let bytes = 0;
  let error: Error | null = null;

  const acknowledge = (sessionId: number): void => {
    void cdp('Page.screencastFrameAck', { sessionId }).catch(
      (cause: unknown) => {
        error ??= new Error('Chrome did not acknowledge the captured frame', {
          cause,
        });
      }
    );
  };

  const keep = (frame: FrameEvent): void => {
    bytes += frame.data.length;
    if (bytes > MAX_RECORDING_BYTES)
      error ??= new Error('Browser recording exceeded 16 MiB');
    if (error === null)
      frames.push({ timestamp: frame.metadata.timestamp, jpeg: frame.data });
  };

  return {
    reset(): void {
      frames = [];
      bytes = 0;
      error = null;
    },
    receive(data: unknown): void {
      const frame = parseFrameEvent(data);
      if (frame === undefined) {
        error ??= new Error('Chrome sent an unreadable browser frame');
        return;
      }
      keep(frame);
      acknowledge(frame.sessionId);
    },
    finish(): readonly ScreencastFrame[] {
      if (error !== null) throw error;
      if (!frames.length) throw new Error('Chrome captured no browser frames');
      return frames;
    },
    discard(): void {
      frames = [];
    },
  };
}

export function chromeScreencast(
  view: EventTarget & CdpCommands
): Screencast & CdpCommands {
  const cdp = serializeCommands(view);
  const recording = createRecording(cdp);
  let subscription: AbortController | undefined;
  return {
    cdp,
    async start() {
      recording.reset();
      subscription = new AbortController();
      view.addEventListener(
        'Page.screencastFrame',
        (event) => {
          if (event instanceof MessageEvent) recording.receive(event.data);
        },
        { signal: subscription.signal }
      );
      try {
        await cdp('Page.startScreencast', {
          format: 'jpeg',
          quality: 90,
          everyNthFrame: 1,
        });
      } catch (cause) {
        subscription?.abort();
        throw cause;
      }
    },
    async stop() {
      try {
        await cdp('Page.stopScreencast');
        return recording.finish();
      } finally {
        subscription?.abort();
        recording.discard();
      }
    },
  };
}
