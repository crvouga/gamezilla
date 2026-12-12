import { describe, expect, test } from 'bun:test';
import type { AudioPlayerStatus } from '@pkgs/sounds-shared-ts/ports';
import type {
  AudioBufferLike,
  AudioContextLike,
  AudioSourceNodeLike,
} from '@pkgs/sounds-shared-ts/web-audio-buffer-backend';
import { START_WINDOW_MS } from '@pkgs/sounds-shared-ts/web-audio-buffer-backend';
import { createWebAudioPlaybackPort } from '@pkgs/sounds-shared-ts/web-audio-playback-port';

type FakeSource = AudioSourceNodeLike & {
  readonly url: string;
  readonly offsets: number[];
  stopped: boolean;
};

type FakeState = {
  context: string;
  time: number;
  nowMs: number;
  loadsHeld: boolean;
  undecodable: boolean;
};

function createFakeSource(sources: FakeSource[]): FakeSource {
  const source: FakeSource = {
    buffer: null,
    loop: false,
    onended: null,
    url: '',
    offsets: [],
    stopped: false,
    connect: () => undefined,
    disconnect: () => undefined,
    start(_when, offset) {
      source.offsets.push(offset ?? 0);
      sources.push(source);
    },
    stop() {
      source.stopped = true;
    },
  };
  return source;
}

function createFakeGain() {
  return {
    gain: { value: 1 },
    connect: () => undefined,
    disconnect: () => undefined,
  };
}

function createFakeContext(args: {
  readonly state: FakeState;
  readonly pending: (() => void)[];
  readonly sources: FakeSource[];
  readonly urlOf: WeakMap<AudioBufferLike, string>;
  readonly seconds: number;
}): AudioContextLike {
  const { state, pending, sources, urlOf, seconds } = args;
  return {
    get state() {
      return state.context;
    },
    get currentTime() {
      return state.time;
    },
    destination: {},
    resume: () =>
      new Promise<void>((resolve) => {
        pending.push(() => {
          state.context = 'running';
          resolve();
        });
      }),
    createGain: createFakeGain,
    createBufferSource: () => createFakeSource(sources),
    decodeAudioData(data, onDecoded, onError) {
      if (state.undecodable) {
        const error = new Error('Decoding failed');
        onError(error);
        return Promise.reject(error);
      }
      const buffer = { duration: seconds };
      urlOf.set(buffer, new TextDecoder().decode(data));
      onDecoded(buffer);
      return undefined;
    },
  };
}

function createFakeFetch(
  state: FakeState,
  pending: (() => void)[]
): (url: string) => Promise<Response> {
  return (url) =>
    new Promise<Response>((resolve) => {
      const deliver = () =>
        resolve(new Response(new TextEncoder().encode(url)));
      if (state.loadsHeld) pending.push(deliver);
      else deliver();
    });
}

function bufferUrl(
  urlOf: WeakMap<AudioBufferLike, string>,
  buffer: AudioBufferLike | null
): string {
  return buffer === null ? '' : (urlOf.get(buffer) ?? '');
}

function fakeEngine(seconds = 0.3) {
  const sources: FakeSource[] = [];
  const pending: (() => void)[] = [];
  const state: FakeState = {
    context: 'running',
    time: 0,
    nowMs: 0,
    loadsHeld: false,
    undecodable: false,
  };
  const urlOf = new WeakMap<AudioBufferLike, string>();
  const context = createFakeContext({
    state,
    pending,
    sources,
    urlOf,
    seconds,
  });
  return {
    options: {
      context,
      fetch: createFakeFetch(state, pending),
      now: () => state.nowMs,
    },
    state,
    started: () =>
      sources.map(
        (s) => `${bufferUrl(urlOf, s.buffer)}@${String(s.offsets[0])}`
      ),
    sources,
    release() {
      for (const run of pending.splice(0)) run();
    },
  };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 12; i++) await Promise.resolve();
}

describe('effects play through Web Audio', () => {
  // regression: sounds-overlapping-media-elements-block-page
  test('a new effect interrupts the previous Web Audio source', async () => {
    const fake = fakeEngine();
    const port = createWebAudioPlaybackPort(fake.options);
    const move = port.createPlayer('/sounds/move.mp3');
    const refusal = port.createPlayer({ uri: '/sounds/refusal.mp3' });
    await settle();

    void move.play();
    void refusal.play();

    expect(fake.started()).toEqual([
      '/sounds/move.mp3@0',
      '/sounds/refusal.mp3@0',
    ]);
    expect(fake.sources[0]?.stopped).toBe(true);
    expect(port.getStatus(move).playing).toBe(false);
    expect(port.getStatus(refusal).playing).toBe(true);
  });

  test('pause, seek to the start and play again restarts the effect once', async () => {
    const fake = fakeEngine();
    const port = createWebAudioPlaybackPort(fake.options);
    const player = port.createPlayer('/sounds/move.mp3');
    await settle();
    void player.play();
    fake.state.time = 0.1;

    player.pause();
    expect(port.getStatus(player).currentTime).toBeCloseTo(0.1);
    await player.seekTo(0);
    void player.play();

    expect(fake.started()).toEqual([
      '/sounds/move.mp3@0',
      '/sounds/move.mp3@0',
    ]);
    expect(fake.sources[0]?.stopped).toBe(true);
    expect(fake.sources[1]?.stopped).toBe(false);
  });

  test('an effect that plays to its end says so once, then starts over', async () => {
    const fake = fakeEngine(0.3);
    const port = createWebAudioPlaybackPort(fake.options);
    const player = port.createPlayer('/sounds/move.mp3');
    const seen: AudioPlayerStatus[] = [];
    port.subscribeStatus(player, (status) => seen.push(status));
    await settle();
    void player.play();

    fake.state.time = 0.3;
    fake.sources[0]?.onended?.();

    expect(seen.at(-1)).toMatchObject({ playing: false, didJustFinish: true });
    expect(port.getStatus(player)).toMatchObject({
      didJustFinish: false,
      isLoaded: true,
      duration: 0.3,
    });
    void player.play();
    expect(fake.started().at(-1)).toBe('/sounds/move.mp3@0');
  });
});

describe('a hidden page stays silent', () => {
  // regression: hidden-tab-plays-shared-effects
  test('an effect stays silent while its page is hidden and sounds once it is shown again', async () => {
    const fake = fakeEngine();
    let shown = false;
    const port = createWebAudioPlaybackPort({
      ...fake.options,
      shown: () => shown,
    });
    const move = port.createPlayer('/sounds/move.mp3');
    await settle();

    void move.play();
    expect(fake.started()).toEqual([]);

    shown = true;
    void move.play();
    expect(fake.started()).toEqual(['/sounds/move.mp3@0']);
  });

  test('music keeps playing while its page is hidden', async () => {
    const fake = fakeEngine();
    const port = createWebAudioPlaybackPort({
      ...fake.options,
      shown: () => false,
    });
    const theme = port.createPlayer('/sounds/theme.mp3', 'music');
    await settle();

    void theme.play();

    expect(fake.started()).toEqual(['/sounds/theme.mp3@0']);
  });
});

describe('an effect starts promptly or not at all', () => {
  test('asked for while still loading, it starts as soon as it has loaded', async () => {
    const fake = fakeEngine();
    fake.state.loadsHeld = true;
    const port = createWebAudioPlaybackPort(fake.options);
    const player = port.createPlayer('/sounds/move.mp3');
    expect(port.getStatus(player).isLoaded).toBe(false);

    void player.play();
    expect(fake.started()).toEqual([]);
    fake.state.nowMs = START_WINDOW_MS;
    fake.release();
    await settle();

    expect(fake.started()).toEqual(['/sounds/move.mp3@0']);
  });

  test('one that loads too late stays silent', async () => {
    const fake = fakeEngine();
    fake.state.loadsHeld = true;
    const port = createWebAudioPlaybackPort(fake.options);
    const player = port.createPlayer('/sounds/move.mp3');

    void player.play();
    fake.state.nowMs = START_WINDOW_MS + 1;
    fake.release();
    await settle();

    expect(fake.started()).toEqual([]);
    expect(port.getStatus(player)).toMatchObject({
      isLoaded: true,
      playing: false,
    });
  });

  test('before the first gesture it resumes the context, and plays only if that is quick', async () => {
    const fake = fakeEngine();
    fake.state.context = 'suspended';
    const port = createWebAudioPlaybackPort(fake.options);
    const quick = port.createPlayer('/sounds/quick.mp3');
    const late = port.createPlayer('/sounds/late.mp3');
    await settle();

    void late.play();
    fake.state.nowMs = START_WINDOW_MS + 1;
    void quick.play();
    expect(fake.started()).toEqual([]);
    fake.release();
    await settle();

    expect(fake.started()).toEqual(['/sounds/quick.mp3@0']);
  });

  test('a paused request and a removed player never start', async () => {
    const fake = fakeEngine();
    fake.state.loadsHeld = true;
    const port = createWebAudioPlaybackPort(fake.options);
    const paused = port.createPlayer('/sounds/paused.mp3');
    const removed = port.createPlayer('/sounds/removed.mp3');

    void paused.play();
    paused.pause();
    void removed.play();
    removed.remove();
    fake.release();
    await settle();

    expect(fake.started()).toEqual([]);
  });
});

// regression: sound-effects-overlap
test('a delayed effect never starts after another effect replaces it', async () => {
  const fake = fakeEngine();
  const port = createWebAudioPlaybackPort(fake.options);
  const alert = port.createPlayer('/sounds/alert.mp3');
  await settle();
  fake.state.loadsHeld = true;
  const click = port.createPlayer('/sounds/click.mp3');
  void click.play();
  void alert.play();
  fake.release();
  await settle();

  expect(fake.started()).toEqual(['/sounds/alert.mp3@0']);
  expect(port.getStatus(alert).playing).toBe(true);
});

test('a sound effect can play while a spoken clip continues', async () => {
  const fake = fakeEngine();
  const port = createWebAudioPlaybackPort(fake.options);
  const speech = port.createPlayer('/speech.mp3', 'speech');
  const click = port.createPlayer('/sounds/click.mp3');
  await settle();
  void speech.play();
  void click.play();

  expect(port.getStatus(speech).playing).toBe(true);
  expect(port.getStatus(click).playing).toBe(true);
});

test('a music track loops continuously and stays playing when sound effects fire', async () => {
  const fake = fakeEngine(16);
  const port = createWebAudioPlaybackPort(fake.options);
  const music = port.createPlayer('/sounds/game/ocean-ambience.mp3', 'music');
  const cannon = port.createPlayer('/sounds/game/cannon.mp3', 'effect');
  await settle();

  void music.play();
  void cannon.play();

  expect(fake.sources[0]?.loop).toBe(true);
  expect(fake.sources[1]?.loop).toBe(false);
  expect(fake.sources[0]?.stopped).toBe(false);
  expect(port.getStatus(music).playing).toBe(true);
  expect(port.getStatus(cannon).playing).toBe(true);

  music.pause();
  expect(fake.sources[0]?.stopped).toBe(true);
  expect(port.getStatus(music).playing).toBe(false);
});

test('replacing an effect loads the new sound and stops the old one', async () => {
  const fake = fakeEngine();
  const port = createWebAudioPlaybackPort(fake.options);
  const player = port.createPlayer('/sounds/one.mp3');
  await settle();
  void player.play();

  player.replace('/sounds/two.mp3');
  await settle();
  void player.play();

  expect(fake.sources[0]?.stopped).toBe(true);
  expect(fake.started()).toEqual(['/sounds/one.mp3@0', '/sounds/two.mp3@0']);
});

// regression: sounds-undecodable-effect-unhandled-rejection
test('an effect whose bytes are not audio stays silent without an unhandled rejection', async () => {
  const fake = fakeEngine();
  fake.state.undecodable = true;
  const port = createWebAudioPlaybackPort(fake.options);
  const player = port.createPlayer('/sounds/not-audio.mp3');
  const rejections: unknown[] = [];
  const onRejection = (reason: unknown): void => {
    rejections.push(reason);
  };
  process.on('unhandledRejection', onRejection);
  try {
    void player.play();
    await settle();
    await settle();
  } finally {
    process.off('unhandledRejection', onRejection);
  }

  expect(rejections).toEqual([]);
  expect(fake.started()).toEqual([]);
  expect(port.getStatus(player)).toMatchObject({
    isLoaded: false,
    playing: false,
  });
});
