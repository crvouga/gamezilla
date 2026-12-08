// @io-wall-ok storage
import type { GameRegistration } from '@libs/game-session-shared-ts/game-definition';
import { RecoverSimulation } from '@libs/game-session-shared-ts/simulation-recovery';
import { FixedStepSimulation } from '@libs/game-simulation-shared-ts/simulation-engine';
import {
  ensureActor,
  pollUntil,
  scenarioAction,
} from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { productExtra } from '@libs/harness-ts/harness';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { hostLimit } from '@pkgs/gherkin-shared-ts/registry';
import type { RegisteredSimulation } from '@pkgs/turn-game-shared-ts/game-simulation';
import type { SimulationInput } from '@pkgs/turn-game-shared-ts/simulation';
import { showGameSessions } from './game-navigation';

export type SimulationHarnessFixtures = {
  readonly refusedInputs: readonly unknown[];
  readonly examples: readonly {
    readonly seed: string;
    readonly initialPosition: string;
    readonly inputs: readonly SimulationInput<unknown>[];
    readonly ticks: number;
    readonly expectedPosition: string;
  }[];
};

export function initialHarnessPosition(
  game: GameRegistration,
  seed: string
): string {
  const simulation = game.registration.simulation;
  return simulation === undefined
    ? game.registration.rules.initial()
    : simulation.codec.encode(simulation.initialize(seed));
}

export function assertSimulationFixtures(
  simulation: RegisteredSimulation,
  fixtures: SimulationHarnessFixtures,
  fail: (problem: string) => never
): void {
  if (fixtures.refusedInputs.length === 0)
    fail('name at least one refused simulation input');
  for (const value of fixtures.refusedInputs)
    if (simulation.parseInput(value) !== null)
      fail('a refused simulation input is accepted');
  if (fixtures.examples.length === 0)
    fail('name independent simulation examples');
  const terminal = fixtures.examples.map((example) =>
    checkExample(simulation, example, fail)
  );
  if (!terminal.includes(true))
    fail('name an unfinished simulation example that reaches its result');
}

function checkExample(
  simulation: RegisteredSimulation,
  example: SimulationHarnessFixtures['examples'][number],
  fail: (problem: string) => never
): boolean {
  const initial = simulation.codec.decode(example.initialPosition);
  const expected = simulation.codec.decode(example.expectedPosition);
  if (initial === null || expected === null)
    return fail('a simulation example has an invalid position');
  if (!Number.isSafeInteger(example.ticks) || example.ticks < 1)
    return fail('a simulation example must advance positive whole ticks');
  const engine = new FixedStepSimulation(initial, simulation.step, {
    ...simulation.timing,
    seed: example.seed,
  });
  for (const input of example.inputs) {
    const value = simulation.parseInput(input.value);
    if (value === null || !engine.enqueue({ ...input, value }).accepted)
      fail('a simulation example queues an invalid input');
  }
  engine.advanceTicks(example.ticks);
  if (
    simulation.codec.encode(engine.snapshot().state) !==
    simulation.codec.encode(expected)
  )
    fail(
      'a simulation example disagrees with its independent expected position'
    );
  return (
    simulation.result(initial) === null && simulation.result(expected) !== null
  );
}

type Recovery = Parameters<typeof RecoverSimulation.is>[0];

function isRecoveryEnvelope(value: unknown): value is Recovery {
  return (
    typeof value === 'object' &&
    value !== null &&
    'type' in value &&
    'payload' in value
  );
}

function jsonObject(value: unknown): object | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value
    : null;
}

function rearranged(
  payload: unknown,
  arrange: (position: string) => string | null,
  closedDevice = false
): Recovery | null {
  if (!isRecoveryEnvelope(payload) || !RecoverSimulation.is(payload))
    return null;
  const recovery = payload.payload;
  const position = arrange(recovery.checkpoint.position);
  if (position === null) return null;
  const anchor = parsed(recovery.source);
  if (anchor === null || typeof anchor !== 'object') return null;
  const source = closedDevice
    ? JSON.stringify({
        ...anchor,
        position: recovery.checkpoint.position,
        execution: recovery.checkpoint.execution,
      })
    : recovery.source;
  return RecoverSimulation({
    ...recovery,
    source,
    checkpoint: { ...recovery.checkpoint, position },
  });
}

function parsed(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function rewriteDeviceRecord(
  raw: string,
  arrange: (position: string) => string | null
): string | null {
  const record = parsed(raw);
  if (record === null || typeof record !== 'object') return null;
  for (const [field, value] of Object.entries(record)) {
    const checkpoint = jsonObject(parsed(value));
    if (checkpoint === null || !('payload' in checkpoint)) continue;
    const payload = rearranged(checkpoint.payload, arrange, true);
    if (payload === null) continue;
    const next = { ...checkpoint, payload };
    return JSON.stringify({
      ...record,
      [field]: typeof value === 'string' ? JSON.stringify(next) : next,
    });
  }
  return null;
}

export async function restoreSharedSimulation(
  s: ProductHarness,
  arrange: (position: string) => string | null
): Promise<void> {
  if (productExtra(s).http.kind === 'stack')
    throw hostLimit("this host cannot rewrite the stack room's saved game");
  await s.session.waitForIdle();
  const node = s.harness.roomNode;
  for (const topic of node.listTopics()) {
    const room = node.exportTopic(topic);
    const saved = room?.liveCheckpoint;
    if (room == null || saved == null) continue;
    const payload = rearranged(saved.payload, arrange);
    if (payload === null) continue;
    await node.replaceTopic(topic, {
      entries: room.entries,
      dedup: room.dedup ?? {},
      liveCheckpoint: { atSeq: saved.atSeq, payload },
    });
    await s.session.waitForIdle();
    return;
  }
  throw new Error('No real-time game is saved in a room');
}

export const restoreSharedSimulationAt = scenarioAction({
  name: 'restoreSharedSimulationAt',
  act: (s, position: string) => restoreSharedSimulation(s, () => position),
});

const deviceArrangements = new WeakMap<ProductHarness, Map<string, string>>();

async function waitForArrangedCheckpoints(
  s: ProductHarness,
  arranged: ReadonlyMap<string, string>,
  prefix: string
): Promise<void> {
  const storage = globalThis.localStorage;
  for (const [key, value] of arranged) {
    if (!key.startsWith(prefix)) continue;
    await pollUntil(
      s,
      async () => (storage.getItem(key) !== value ? true : null),
      {
        maxMs: 2000,
        stepMs: 10,
        description: 'a fresh device checkpoint after recovery',
      }
    );
  }
}

function rewriteLiveRecords(
  storage: Storage,
  prefix: string,
  arrange: (position: string) => string | null,
  arranged: Map<string, string>
): boolean {
  let rewritten = false;
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (key === null || !key.startsWith(prefix) || !key.endsWith('-live'))
      continue;
    const next = rewriteDeviceRecord(storage.getItem(key) ?? '', arrange);
    if (next === null) continue;
    storage.setItem(key, next);
    arranged.set(key, next);
    rewritten = true;
  }
  return rewritten;
}

export async function restoreDeviceSimulation(
  s: ProductHarness,
  device: { readonly actor: string; readonly gameId: string },
  arrange: (position: string) => string | null
): Promise<void> {
  if (productExtra(s).ui.kind !== 'solid-dom')
    throw hostLimit("this host cannot rewrite a real browser's saved game");
  const prefix = `${s.harness.clientNamespace(device.actor)}.`;
  const arranged = deviceArrangements.get(s) ?? new Map<string, string>();
  deviceArrangements.set(s, arranged);
  await waitForArrangedCheckpoints(s, arranged, prefix);
  await s.session.waitForIdle();
  await s.runtime.restartActor(device.actor);
  if (!rewriteLiveRecords(globalThis.localStorage, prefix, arrange, arranged))
    throw new Error(`${device.actor}'s device saved no real-time game`);
  await ensureActor(s, device.actor);
  await showGameSessions(s, device.actor, device.gameId);
  await s.session.waitForIdle();
}

export function finishingSimulationExample(game: {
  readonly label: string;
  readonly shared: GameRegistration;
  readonly simulationFixtures: SimulationHarnessFixtures;
}) {
  const simulation = present(
    game.shared.registration.simulation,
    'game.shared.registration.simulation'
  );
  const example = game.simulationFixtures.examples.find((item) => {
    const initial = simulation.codec.decode(item.initialPosition);
    const expected = simulation.codec.decode(item.expectedPosition);
    return (
      initial !== null &&
      expected !== null &&
      simulation.result(initial) === null &&
      simulation.result(expected) !== null
    );
  });
  if (example === undefined)
    throw new Error(`${game.label} names no example that reaches a result`);
  return example;
}
