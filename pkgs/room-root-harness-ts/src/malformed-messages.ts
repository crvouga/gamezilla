import { ROOM_ERROR_TYPE } from '@pkgs/room-root-shared-ts/types';
import { ROOM_WIRE_KIND, WIRE_VERSION } from '@pkgs/room-root-shared-ts/wire';
export type MalformedMessageInjectKind =
  | 'malformed'
  | 'unknownKind'
  | 'staleSync'
  | 'ping'
  | 'forgedCommitted'
  | 'staleWelcome'
  | 'forgedRejected'
  | 'forgedRoster'
  | 'garbagePong';

export const MALFORMED_MESSAGE_INJECT_KINDS: readonly MalformedMessageInjectKind[] =
  [
    'malformed',
    'unknownKind',
    'staleSync',
    'ping',
    'forgedCommitted',
    'staleWelcome',
    'forgedRejected',
    'forgedRoster',
    'garbagePong',
  ] as const;

type MalformedRaw = {
  readonly direction: 'toServer' | 'toClient';
  readonly raw: unknown;
};

const FORGED_COMMITTED_RAW = (now: number): MalformedRaw => ({
  direction: 'toClient',
  raw: {
    v: WIRE_VERSION,
    kind: ROOM_WIRE_KIND.committed,
    commandId: 'forged',
    entries: [
      {
        seq: 99,
        event: {
          type: 'game-room-evt/tally-changed',
          payload: { by: 1 },
        },
        actor: { id: 'eve', clientId: 'eve' },
        ts: now,
      },
    ],
  },
});

const MALFORMED_BUILDERS: Readonly<
  Record<MalformedMessageInjectKind, (now: number) => MalformedRaw>
> = {
  malformed: () => ({ direction: 'toServer', raw: 'not-json-object' }),
  unknownKind: () => ({
    direction: 'toServer',
    raw: { v: WIRE_VERSION, kind: 'nope' },
  }),
  staleSync: () => ({
    direction: 'toServer',
    raw: { v: WIRE_VERSION, kind: ROOM_WIRE_KIND.sync, fromSeq: 999 },
  }),
  ping: () => ({
    direction: 'toServer',
    raw: { v: WIRE_VERSION, kind: ROOM_WIRE_KIND.ping },
  }),
  forgedCommitted: FORGED_COMMITTED_RAW,
  staleWelcome: () => ({
    direction: 'toClient',
    raw: {
      v: WIRE_VERSION,
      kind: ROOM_WIRE_KIND.welcome,
      fromSeq: 0,
      lastSeq: 0,
      entries: [],
    },
  }),
  forgedRejected: () => ({
    direction: 'toClient',
    raw: {
      v: WIRE_VERSION,
      kind: ROOM_WIRE_KIND.rejected,
      commandId: 'ghost',
      error: {
        type: ROOM_ERROR_TYPE.invalidCommand,
        reason: 'forged',
      },
    },
  }),
  forgedRoster: () => ({
    direction: 'toClient',
    raw: {
      v: WIRE_VERSION,
      kind: ROOM_WIRE_KIND.roster,
      clients: [{ id: 'ghost', clientId: 'ghost' }],
    },
  }),
  garbagePong: () => ({
    direction: 'toClient',
    raw: { v: WIRE_VERSION, kind: ROOM_WIRE_KIND.pong },
  }),
};

export function buildMalformedMessageRaw(
  kind: MalformedMessageInjectKind,
  now: number
): { readonly direction: 'toServer' | 'toClient'; readonly raw: unknown } {
  return MALFORMED_BUILDERS[kind](now);
}
