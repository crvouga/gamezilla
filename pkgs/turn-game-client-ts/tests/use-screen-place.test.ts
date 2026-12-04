import { expect, test } from 'bun:test';
import { defineScreenPlaces } from '@pkgs/turn-game-client-ts/screen-places';
import { useScreenPlace } from '@pkgs/turn-game-client-ts/use-screen-place';
import { type Accessor, createRoot, createSignal, flush } from 'solid-js';

type Stage = 'play' | 'over';
type Place = { readonly screen: 'board' | 'menu' | 'result' };

const SCREEN_NAMES: readonly string[] = ['board', 'menu', 'result'];

function isPlace(value: unknown): value is Place {
  if (typeof value !== 'object' || value === null || !('screen' in value))
    return false;
  const screen: unknown = value.screen;
  return typeof screen === 'string' && SCREEN_NAMES.includes(screen);
}

const PLACES = defineScreenPlaces<Stage, Place>({
  home: { play: { screen: 'board' }, over: { screen: 'result' } },
  screens: { play: ['board', 'menu'], over: ['result'] },
  parent: () => null,
  isPlace,
});

function mounted(stage: Accessor<Stage>) {
  return createRoot((dispose) => ({
    navigation: useScreenPlace(PLACES, stage),
    dispose,
  }));
}

test('a place opened in a stage is forgotten once the stage changes, even when the stage comes back', () => {
  const [stage, setStage] = createSignal<Stage>('play');
  const { navigation, dispose } = mounted(stage);
  navigation.open({ screen: 'menu' });
  flush();
  expect(navigation.place()).toEqual({ screen: 'menu' });
  setStage('over');
  flush();
  expect(navigation.place()).toEqual({ screen: 'result' });
  setStage('play');
  flush();
  expect(navigation.place()).toEqual({ screen: 'board' });
  dispose();
});

test('Back steps to the home, then reports there is nowhere further', () => {
  const [stage] = createSignal<Stage>('play');
  const { navigation, dispose } = mounted(stage);
  navigation.open({ screen: 'menu' });
  flush();
  expect(navigation.back()).toBe(true);
  flush();
  expect(navigation.place()).toEqual({ screen: 'board' });
  expect(navigation.back()).toBe(false);
  dispose();
});

// regression: screen-place-reset-by-unchanged-stage
test('the data behind the stage changing leaves the opened place when the stage is the same', () => {
  const initial: Stage = 'play';
  const [game, setGame] = createSignal<{ stage: Stage; moves: number }>({
    stage: initial,
    moves: 0,
  });
  const { navigation, dispose } = mounted(() => game().stage);
  navigation.open({ screen: 'menu' });
  flush();
  setGame({ stage: 'play', moves: 1 });
  flush();
  expect(navigation.place()).toEqual({ screen: 'menu' });
  setGame({ stage: 'over', moves: 1 });
  flush();
  expect(navigation.place()).toEqual({ screen: 'result' });
  dispose();
});

// regression: screen-place-move-returned-as-effect-cleanup
test('a move made from an effect leaves the effect nothing to clean up with', () => {
  const [stage] = createSignal<Stage>('play');
  const { navigation, dispose } = mounted(stage);
  expect(navigation.open({ screen: 'menu' }) as unknown).toBeUndefined();
  expect(navigation.home() as unknown).toBeUndefined();
  dispose();
});

function addressStore() {
  const [text, setText] = createSignal<string | undefined>(undefined);
  return { value: text, set: setText };
}

test('a place opened with a store is still shown by a screen mounted later from the same store', () => {
  const store = addressStore();
  const [stage] = createSignal<Stage>('play');
  const first = createRoot((dispose) => ({
    navigation: useScreenPlace(PLACES, stage, store),
    dispose,
  }));
  first.navigation.open({ screen: 'menu' });
  flush();
  first.dispose();
  const second = createRoot((dispose) => ({
    navigation: useScreenPlace(PLACES, stage, store),
    dispose,
  }));
  expect(second.navigation.place()).toEqual({ screen: 'menu' });
  expect(second.navigation.back()).toBe(true);
  flush();
  expect(second.navigation.place()).toEqual({ screen: 'board' });
  second.dispose();
});

test('a stored place from a screen that no longer exists shows the stage home', () => {
  const store = addressStore();
  store.set('{"stage":"play","place":{"screen":"gone"}}');
  const [stage] = createSignal<Stage>('play');
  const stored = createRoot((release) => ({
    navigation: useScreenPlace(PLACES, stage, store),
    release,
  }));
  expect(stored.navigation.place()).toEqual({ screen: 'board' });
  store.set('not json');
  flush();
  expect(stored.navigation.place()).toEqual({ screen: 'board' });
  stored.release();
});

test('a stored place is dropped when its stage is left, and a place stored for the next stage is kept', () => {
  const store = addressStore();
  const [stage, setStage] = createSignal<Stage>('play');
  const { navigation, dispose } = createRoot((release) => ({
    navigation: useScreenPlace(PLACES, stage, store),
    dispose: release,
  }));
  navigation.open({ screen: 'menu' });
  flush();
  setStage('over');
  flush();
  expect(store.value()).toBeUndefined();
  setStage('play');
  flush();
  expect(navigation.place()).toEqual({ screen: 'board' });
  dispose();

  store.set('{"stage":"over","place":{"screen":"result"}}');
  const [loading, setLoading] = createSignal<Stage>('play');
  const reloaded = createRoot((release) => ({
    navigation: useScreenPlace(PLACES, loading, store),
    release,
  }));
  setLoading('over');
  flush();
  expect(store.value()).toBe('{"stage":"over","place":{"screen":"result"}}');
  expect(reloaded.navigation.place()).toEqual({ screen: 'result' });
  reloaded.release();
});
