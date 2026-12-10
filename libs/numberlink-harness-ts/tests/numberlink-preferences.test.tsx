import { expect, test } from 'bun:test';
import {
  type GamePreference,
  usePreferenceState,
} from '@libs/game-menu-client-ts/game-preferences';
import { numberlinkGameClient } from '@libs/numberlink-client-ts/numberlink-game-client';
import {
  finishAtEndPreference,
  flashBlockedPreference,
  numberlinkSettings,
  showCutPathsPreference,
} from '@libs/numberlink-client-ts/numberlink-preferences';
import type { JSX } from '@solidjs/web';
import { flush, onSettled } from 'solid-js';
import {
  type Kv,
  playerFixture,
  renderNumberlink,
} from './numberlink-client-fixture';

type Key = Parameters<Kv['get']>[0];
type Record = NonNullable<Awaited<ReturnType<Kv['get']>>>;
type Seeded = readonly (readonly [GamePreference, boolean])[];

function Seeder(props: { readonly saved: Seeded }): JSX.Element {
  const writes = props.saved.map(([preference, value]) => {
    const [, save] = usePreferenceState(preference);
    return () => {
      save(value);
    };
  });
  onSettled(() => {
    for (const write of writes) write();
  });
  return null;
}

function memoryKv(saved: Seeded): Kv {
  const records = new Map<Key, Record>();
  const kv: Kv = {
    get: (key) => Promise.resolve(records.get(key) ?? null),
    put: (key, value) => {
      records.set(key, value);
      return Promise.resolve();
    },
    zap: (key) => {
      records.delete(key);
      return Promise.resolve();
    },
    tx: (fn) => fn(kv),
  };
  const seeding = renderNumberlink(() => <Seeder saved={saved} />, kv);
  flush();
  seeding.unmount();
  return kv;
}

async function hydrated(): Promise<void> {
  for (let turn = 0; turn < 4; turn += 1) await Promise.resolve();
  flush();
}

function drawCutStroke(f: ReturnType<typeof playerFixture>): void {
  f.pointer('pointerdown', 0);
  f.pointer('pointerup', 2);
  f.pointer('pointerdown', 3);
  f.pointer('pointermove', 4);
  f.pointer('pointermove', 1);
}

test('numberlink defines a game client whose settings pass the platform contract', () => {
  expect(numberlinkGameClient.id).toBe('numberlink');
  expect(numberlinkSettings.rows.map((row) => row.key)).toEqual([
    'drawing',
    'feedback',
  ]);
});

test('every preference keeps today’s behaviour until the player changes it', () => {
  expect(finishAtEndPreference.default).toBe(false);
  expect(showCutPathsPreference.default).toBe(true);
  expect(flashBlockedPreference.default).toBe(true);
});

test('finishing a path at its end saves the stroke on reaching the matching number, before release', async () => {
  const f = playerFixture(memoryKv([[finishAtEndPreference, true]]));
  try {
    await hydrated();
    f.pointer('pointerdown', 0);
    f.pointer('pointermove', 1);
    expect(f.actions).toEqual([]);
    f.pointer('pointermove', 2);
    expect(f.actions).toHaveLength(1);
    expect(f.board.querySelector('[data-provisional="true"]')).toBeNull();
    f.pointer('pointerup', 2);
    expect(f.actions).toHaveLength(1);
  } finally {
    f.view.unmount();
  }
});

test('without that preference a stroke waits for release', async () => {
  const f = playerFixture(memoryKv([]));
  try {
    await hydrated();
    f.pointer('pointerdown', 0);
    f.pointer('pointermove', 2);
    expect(f.actions).toEqual([]);
    expect(f.board.querySelector('[data-provisional="true"]')).not.toBeNull();
    f.pointer('pointerup', 2);
    expect(f.actions).toHaveLength(1);
  } finally {
    f.view.unmount();
  }
});

test('the ghost of a cut path shows by default and hides when switched off', async () => {
  const shown = playerFixture(memoryKv([]));
  try {
    await hydrated();
    drawCutStroke(shown);
    expect(
      shown.board.querySelector('[data-ghost="pair-1-severed"]')
    ).not.toBeNull();
  } finally {
    shown.view.unmount();
  }
  const hidden = playerFixture(memoryKv([[showCutPathsPreference, false]]));
  try {
    await hydrated();
    drawCutStroke(hidden);
    expect(
      hidden.board.querySelector('[data-ghost="pair-1-severed"]')
    ).toBeNull();
    hidden.pointer('pointerup', 1);
    expect(hidden.actions).toHaveLength(2);
  } finally {
    hidden.view.unmount();
  }
});

function pressAgainstAnotherEndpoint(f: ReturnType<typeof playerFixture>) {
  f.pointer('pointerdown', 3);
  f.pointer('pointermove', 0);
  return f.view.getByTestId('numberlink-board-cell-0');
}

test('a blocked cell flashes by default and stays still when switched off', async () => {
  const flashing = playerFixture(memoryKv([]));
  try {
    await hydrated();
    expect(
      pressAgainstAnotherEndpoint(flashing).getAttribute('data-rejected')
    ).not.toBeNull();
  } finally {
    flashing.view.unmount();
  }
  const still = playerFixture(memoryKv([[flashBlockedPreference, false]]));
  try {
    await hydrated();
    expect(
      pressAgainstAnotherEndpoint(still).getAttribute('data-rejected')
    ).toBeNull();
    still.pointer('pointermove', 4);
    still.pointer('pointermove', 5);
    still.pointer('pointerup', 5);
    expect(still.actions).toHaveLength(1);
  } finally {
    still.view.unmount();
  }
});
