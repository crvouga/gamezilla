import { simulationRoomResult } from '@libs/game-session-harness-ts/simulation-room-fixture';
import { defineProperty } from '@pkgs/harness-root-shared-ts/define-property';
import { defineSystem } from '@pkgs/harness-root-shared-ts/define-system';
import { ROOM_VIRTUAL_RUNTIME } from '@pkgs/room-root-harness-ts/boot';
import {
  advanceArena,
  dropConnection,
  forgeCommand,
  holdSnapshots,
  impairLink,
  joinLateSpectator,
  replaceConnection,
  restoreConnection,
  settleArena,
  stallAuthority,
  steerRider,
} from './light-cycles-network-actions';
import {
  absentRiders,
  authoritativeArena,
  devicesStayValid,
  sampleOf,
} from './light-cycles-network-properties';
import {
  createLightCyclesWorld,
  type LightCyclesPeer,
  type LightCyclesWorld,
} from './light-cycles-network-world';
import {
  decodeArena,
  LIGHT_CYCLES_QUAD_CODEC,
  LIGHT_CYCLES_TIMING,
} from './light-cycles-quad';

const SNAPSHOT_TICKS =
  LIGHT_CYCLES_TIMING.tickRate / LIGHT_CYCLES_TIMING.snapshotRate;

function lagOf(world: LightCyclesWorld, peer: LightCyclesPeer): string | null {
  const latest = world.tap.latest();
  const sent = world.tap.lastSentTo(peer.id);
  const processed = peer.processed;
  if (latest === null || sent === null || processed === null)
    return 'has no snapshot';
  if (sent.tick < latest.tick - 2 * SNAPSHOT_TICKS)
    return `was last sent tick ${sent.tick} while the arena is at ${latest.tick}`;
  if (processed.epoch !== sent.epoch || processed.revision !== sent.revision)
    return `processed revision ${processed.revision}, not the current ${sent.revision}`;
  if (processed.state !== sent.state) return 'decoded another arena';
  const decoded = decodeArena(processed.state);
  if (
    decoded === null ||
    LIGHT_CYCLES_QUAD_CODEC.encode(decoded) !== sent.state
  )
    return 'cannot decode the arena exactly';
  return null;
}

function presentationLagOf(
  world: LightCyclesWorld,
  peer: LightCyclesPeer
): string | null {
  const view = peer.view;
  if (view === null || view.position === null) return 'presents nothing';
  if (view.stale || view.paused) return 'presents a stale or paused arena';
  const confirmed = peer.connection?.replica.confirmedPosition() ?? null;
  const recent = new Set(world.tap.emissions.slice(-16).map((e) => e.state));
  return confirmed !== null && recent.has(confirmed)
    ? null
    : 'confirmed an arena the authority did not just publish';
}

type SimulationResult = NonNullable<ReturnType<typeof simulationRoomResult>>;

function sameResult(
  seen: ReturnType<typeof simulationRoomResult>,
  final: SimulationResult
): boolean {
  return (
    seen?.id === final.id &&
    seen.revision === final.revision &&
    seen.position === final.position &&
    seen.outcome === final.outcome &&
    seen.reason === final.reason &&
    seen.tick === final.tick
  );
}

function completedArenaLagOf(position: string): string | null {
  const decoded = decodeArena(position);
  if (
    decoded?.phase !== 'completed' ||
    LIGHT_CYCLES_QUAD_CODEC.encode(decoded) !== position
  )
    return 'cannot decode the completed arena exactly';
  return null;
}

function resultLagOf(
  peer: LightCyclesPeer,
  seen: ReturnType<typeof simulationRoomResult>,
  final: SimulationResult
): string | null {
  if (peer.connection !== null)
    return 'still presents a live arena after the game ended';
  if (!sameResult(seen, final))
    return 'has not received the committed final arena and result';
  if (peer.view?.position !== final.position)
    return 'does not present the committed final arena';
  return completedArenaLagOf(final.position);
}

export function convergenceViolations(world: LightCyclesWorld): string[] {
  const final = simulationRoomResult(world.kit.server.getCommittedState());
  return [...world.peers.values()].flatMap((peer) => {
    const client = world.kit.clients.get(peer.id);
    const room = client?.room();
    if (peer.dropped || !client?.isSynced() || !room)
      return [`${peer.id} is not connected`];
    const lag =
      final !== null
        ? resultLagOf(peer, simulationRoomResult(room.getSnapshot()), final)
        : (lagOf(world, peer) ?? presentationLagOf(world, peer));
    return lag === null ? [] : [`${peer.id} ${lag}`];
  });
}

export const devicesConverge = defineProperty({
  name: 'devices-converge',
  check: (world: LightCyclesWorld, _model: void, action) => {
    if (!settleArena.is(action)) return;
    const problems = convergenceViolations(world);
    if (problems.length > 0) throw new Error(problems.join('\n'));
  },
});

export const LIGHT_CYCLES_NETWORK_ACTIONS = [
  steerRider,
  forgeCommand,
  advanceArena,
  dropConnection,
  restoreConnection,
  replaceConnection,
  impairLink,
  holdSnapshots,
  stallAuthority,
  joinLateSpectator,
  settleArena,
] as const;

export const lightCyclesNetworkSystem = defineSystem({
  name: 'light-cycles-quad-network',
  runtimes: [ROOM_VIRTUAL_RUNTIME],
  create: createLightCyclesWorld,
  actions: LIGHT_CYCLES_NETWORK_ACTIONS,
  properties: [
    authoritativeArena,
    absentRiders,
    devicesStayValid,
    devicesConverge,
  ],
});

export function readLightCyclesTimeline(world: LightCyclesWorld) {
  return {
    publications: world.tap.emissions.map(
      (e) => `${e.epoch}#${e.revision}@${e.tick}:${e.atMs}:${e.state}`
    ),
    inputs: world.tap.inputs.map(
      (item) =>
        `${item.client}:${item.input.playerId}:${item.input.sequence}@${item.atMs}`
    ),
    rejections: world.tap.rejections.map(
      (item) => `${item.client}:${item.reason}`
    ),
  };
}

function retiredCrashKeys(world: LightCyclesWorld): Set<string> {
  const retirements = new Set<string>();
  for (const emission of world.tap.emissions) {
    const state = sampleOf(emission).state;
    for (const crash of state.crashes)
      if (crash.cause === 'retired')
        retirements.add(`${state.round}:${crash.seat}`);
  }
  return retirements;
}

export function readLightCyclesNetwork(world: LightCyclesWorld) {
  const latest = world.tap.latest();
  const final = simulationRoomResult(world.kit.server.getCommittedState());
  const state = decodeArena(final?.position ?? latest?.state ?? '');
  const retirements = retiredCrashKeys(world);
  return {
    publications: world.tap.emissions.length,
    tick: final?.tick ?? latest?.tick ?? 0,
    result: final?.outcome ?? null,
    round: state?.round ?? 0,
    scores: state?.scores ?? [],
    retirements: retirements.size,
    rejections: world.tap.rejections.length,
    forged: world.forged.length,
    absences: world.absences.length,
    convergence: convergenceViolations(world),
    errors: world.errors,
  };
}
