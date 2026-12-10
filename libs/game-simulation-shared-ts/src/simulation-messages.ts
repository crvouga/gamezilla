import { createMessageNamespace } from '@pkgs/message-shared-ts/message';

const ns = createMessageNamespace('game-simulation');

const NAME_MAX = 256;
const STATE_MAX = 65_536;
const INPUT_KEYS = [
  'version',
  'epoch',
  'playerId',
  'sequence',
  'tick',
  'value',
];
const REQUEST_KEYS = ['version'];
const RELAYED_KEYS = [...INPUT_KEYS, 'at'];
const SNAPSHOT_KEYS = [
  'version',
  'epoch',
  'revision',
  'tick',
  'paused',
  'state',
  'acknowledged',
];

export type SimulationInputPayload = {
  version: 1;
  epoch: string;
  playerId: string;
  sequence: number;
  tick: number;
  value: unknown;
};
export type SimulationSnapshotPayload = {
  version: 1;
  epoch: string;
  revision: number;
  tick: number;
  paused: boolean;
  state: string;
  acknowledged: Record<string, number>;
};
export type SimulationRelayedInputPayload = SimulationInputPayload & {
  at: number;
};
type SimulationRequestPayload = { version: 1 };
type Fields = Readonly<Record<string, unknown>>;

function hasExactly(value: unknown, keys: readonly string[]): value is Fields {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    return false;
  const own = Object.keys(value);
  if (own.length !== keys.length) return false;
  for (const key of own) if (!keys.includes(key)) return false;
  return true;
}

function isCount(value: unknown, min = 0): boolean {
  return Number.isSafeInteger(value) && Number(value) >= min;
}

function isName(value: unknown, max = NAME_MAX): boolean {
  return typeof value === 'string' && value.length >= 1 && value.length <= max;
}

function isAcknowledged(value: unknown): boolean {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    return false;
  for (const [player, sequence] of Object.entries(value))
    if (!isName(player) || !isCount(sequence)) return false;
  return true;
}

function hasInputFields(value: Fields): boolean {
  return (
    value['version'] === 1 &&
    isName(value['epoch']) &&
    isName(value['playerId']) &&
    isCount(value['sequence'], 1) &&
    isCount(value['tick'])
  );
}

function isInputPayload(value: unknown): value is SimulationInputPayload {
  return hasExactly(value, INPUT_KEYS) && hasInputFields(value);
}

function isRelayedInputPayload(
  value: unknown
): value is SimulationRelayedInputPayload {
  return (
    hasExactly(value, RELAYED_KEYS) &&
    hasInputFields(value) &&
    isCount(value['at'])
  );
}

function isSnapshotPayload(value: unknown): value is SimulationSnapshotPayload {
  return (
    hasExactly(value, SNAPSHOT_KEYS) &&
    value['version'] === 1 &&
    isName(value['epoch']) &&
    isCount(value['revision'], 1) &&
    isCount(value['tick']) &&
    typeof value['paused'] === 'boolean' &&
    typeof value['state'] === 'string' &&
    value['state'].length <= STATE_MAX &&
    isAcknowledged(value['acknowledged'])
  );
}

function isRequestPayload(value: unknown): value is SimulationRequestPayload {
  return hasExactly(value, REQUEST_KEYS) && value['version'] === 1;
}

export const SubmitSimulationInput = ns<SimulationInputPayload>(
  'input',
  isInputPayload
);
export const RequestSimulationSnapshot = ns<SimulationRequestPayload>(
  'request',
  isRequestPayload
);
export const SimulationStateChanged = ns<SimulationSnapshotPayload>(
  'snapshot',
  isSnapshotPayload
);
export const SimulationInputRelayed = ns<SimulationRelayedInputPayload>(
  'relayed-input',
  isRelayedInputPayload
);
