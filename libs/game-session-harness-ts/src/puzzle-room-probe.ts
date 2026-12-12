import {
  DEVICE_ID_KEY,
  SESSION_TOKEN_KEY,
} from '@libs/auth-shared-ts/auth-storage-keys';
import { pollUntil, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { productExtra } from '@libs/harness-ts/harness';
import { accountIdOf } from '@libs/harness-ts/identity';
import { readSpaceLink } from '@libs/spaces-harness-ts/spaces-ui-reads';
import { hostLimit } from '@pkgs/gherkin-shared-ts/registry';
import { newCommandId } from '@pkgs/room-root-shared-ts/ids';
import type {
  RoomCommandPayload,
  RoomError,
} from '@pkgs/room-root-shared-ts/types';
import {
  parseServerToClientWire,
  ROOM_WIRE_KIND,
  WIRE_VERSION,
} from '@pkgs/room-root-shared-ts/wire';
import { readPuzzleProbe } from './puzzle-probe';
import {
  puzzleSessionCommand,
  readPuzzleSession,
} from './puzzle-session-probe';

const WAIT_MS = 15_000;
const POLL_MS = 100;

export type HostPuzzleCommand =
  | 'move'
  | 'skip'
  | 'hint'
  | 'show-line'
  | 'solution'
  | 'step'
  | 'illegal';

type PuzzleCommandOutcome =
  | { readonly kind: 'refused'; readonly error: RoomError }
  | { readonly kind: 'applied' };

const replies = new WeakMap<ProductHarness, PuzzleCommandOutcome>();
export function readLastPuzzleCommandOutcome(s: ProductHarness) {
  const reply = replies.get(s);
  if (reply === undefined) throw new Error('No puzzle command answer');
  return reply;
}

export function readLastPuzzleRefusal(s: ProductHarness): string | null {
  const reply = readLastPuzzleCommandOutcome(s);
  if (reply.kind !== 'refused') return null;
  if (!('reason' in reply.error)) return String(reply.error.type);
  const reason = reply.error.reason;
  if (reason === 'cannot step while status is skipped')
    return 'the puzzle was skipped';
  if (/status is (solved|revealed|skipped)/.test(reason))
    return 'the puzzle is over';
  if (reason.includes('current position'))
    return 'they are reviewing an earlier position';
  if (reason.includes('status is wrong')) return 'a retry is needed';
  if (reason.includes('first hint is already'))
    return 'the first hint is already taken';
  if (reason.includes('first hint before')) return 'the first hint is needed';
  return reason;
}

const NO_MOVE = 'no-such-move';

async function commandPayload(
  s: ProductHarness,
  hostId: string,
  command: HostPuzzleCommand
): Promise<RoomCommandPayload> {
  if (command === 'illegal')
    return puzzleSessionCommand({ kind: 'move', action: NO_MOVE });
  if (command !== 'move') return puzzleSessionCommand({ kind: command });
  const next = (await readPuzzleProbe(s, hostId))?.next ?? '';
  return puzzleSessionCommand({
    kind: 'move',
    action: next.length > 0 ? next : NO_MOVE,
  });
}

function spaceIdOfLink(link: string | null, hostId: string): string {
  const id = link?.slice('/space/'.length) ?? '';
  if (id.length === 0) throw new Error(`${hostId} is not in a space`);
  return id;
}

async function openProbeTransport(args: {
  readonly s: ProductHarness;
  readonly actorId: string;
  readonly spaceId: string;
  readonly identity: string;
  readonly commandId: string;
}) {
  const { s, actorId, spaceId, identity, commandId } = args;
  const env = await s.harness.client(actorId);
  const device = s.actors.get(actorId);
  const sessionToken =
    (device !== undefined ? await device.sessionToken() : null) ??
    env.secureStorage.getValue(SESSION_TOKEN_KEY);
  const installId =
    (device !== undefined ? await device.deviceId() : null) ??
    env.secureStorage.getValue(DEVICE_ID_KEY) ??
    `${actorId}-room-probe`;
  return s.harness.roomNode.createTransport({
    topic: `space:${spaceId}`,
    module: 'space',
    apiUrl: '',
    identity,
    installId,
    clientId: `${actorId}-room-probe-${commandId}`,
    getSessionToken: () => sessionToken,
    clock: env.clock,
    timers: env.timers,
    random: env.random,
  });
}

export const attemptHostPuzzleCommand = scenarioAction({
  name: 'attemptHostPuzzleCommand',
  act: async (
    s,
    actorId: string,
    hostId: string,
    command: HostPuzzleCommand
  ) => {
    if (productExtra(s).http.kind === 'stack')
      throw hostLimit("this host cannot send a command to the stack's room");
    const spaceId = spaceIdOfLink(await readSpaceLink(s, hostId), hostId);
    const state = s.harness.roomNode.inspect(
      `space:${spaceId}`
    )?.committedState;
    const identity =
      actorId === hostId && state !== undefined
        ? readPuzzleSession(state).driverIdentity
        : await accountIdOf(s, actorId);
    if (identity === null) throw new Error(`${actorId} has no account`);
    const payload = await commandPayload(s, hostId, command);
    const commandId = newCommandId(s.harness.server.createId);
    const frames: unknown[] = [];
    const transport = await openProbeTransport({
      s,
      actorId,
      spaceId,
      identity,
      commandId,
    });
    const unsubscribe = transport.subscribe((raw) => {
      frames.push(typeof raw === 'string' ? JSON.parse(raw) : raw);
    });
    try {
      await transport.connect();
      transport.sendJson({
        v: WIRE_VERSION,
        kind: ROOM_WIRE_KIND.command,
        id: commandId,
        ts: s.harness.clock.now(),
        payload,
      });
      const reply = await pollUntil(
        s,
        () => Promise.resolve(answerTo(frames, commandId)),
        {
          maxMs: WAIT_MS,
          stepMs: POLL_MS,
          description: `room answer to ${actorId}'s ${command}`,
        }
      );
      replies.set(s, reply);
    } finally {
      unsubscribe();
      transport.destroy();
    }
  },
});

function answerTo(
  frames: readonly unknown[],
  commandId: string
): PuzzleCommandOutcome | null {
  for (const raw of frames) {
    const frame = parseServerToClientWire(raw);
    if (frame === null) continue;
    if (
      frame.kind === ROOM_WIRE_KIND.rejected &&
      frame.commandId === commandId
    ) {
      return { kind: 'refused', error: frame.error };
    }
    if (
      frame.kind === ROOM_WIRE_KIND.committed &&
      frame.commandId === commandId
    ) {
      return { kind: 'applied' };
    }
  }
  return null;
}

export const PUZZLE_ROOM_PROBE_ACTIONS = [attemptHostPuzzleCommand];
