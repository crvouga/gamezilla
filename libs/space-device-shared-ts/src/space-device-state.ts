import { createAttrNamespace } from '@pkgs/attribute-shared-ts/attribute';
import {
  createMessageNamespace,
  isPlainRecord,
  type Message,
} from '@pkgs/message-shared-ts/message';
import { createMessageRouter } from '@pkgs/message-shared-ts/router';
import type { RoomActor, RoomState } from '@pkgs/room-root-shared-ts/types';
import { isViewingSpaceClient } from './space-presence-client-id';

export type SpaceDeviceControl = {
  readonly clientId: string;
  readonly token: string;
};
export type SpaceDeviceControls = Readonly<Record<string, SpaceDeviceControl>>;
const nonempty = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0;
function isControl(value: unknown): value is SpaceDeviceControl {
  return (
    isPlainRecord(value) &&
    nonempty(value['clientId']) &&
    nonempty(value['token'])
  );
}
function parseControls(value: unknown): SpaceDeviceControls {
  if (!isPlainRecord(value)) return {};
  const controls: Record<string, SpaceDeviceControl> = {};
  for (const [memberId, control] of Object.entries(value))
    if (isControl(control)) controls[memberId] = control;
  return controls;
}
export function isSpaceDeviceRoster(
  value: unknown
): value is readonly RoomActor[] {
  return (
    Array.isArray(value) &&
    value.every(
      (actor) =>
        isPlainRecord(actor) &&
        nonempty(actor['id']) &&
        nonempty(actor['clientId'])
    )
  );
}
export function initialSpaceDeviceToken(clientId: string): string {
  return `initial:${clientId}`;
}

const attrs = createAttrNamespace('space', 'device-control');
export const SpaceDeviceControlAttr = {
  initialized: attrs.array('initialized', (value): readonly string[] =>
    Array.isArray(value) ? value.filter(nonempty) : []
  ),
  controls: attrs.json('controls', parseControls),
  roster: attrs.array('roster', (value): readonly RoomActor[] =>
    isSpaceDeviceRoster(value) ? value : []
  ),
} as const;
export const spaceDeviceEvtNs = createMessageNamespace('space-device-evt');
export const SpaceDeviceControlChanged = spaceDeviceEvtNs(
  'control-changed',
  (value): value is { memberId: string; clientId: string; token: string } =>
    isPlainRecord(value) && nonempty(value['memberId']) && isControl(value)
);
export const SpaceDeviceRosterChanged = spaceDeviceEvtNs(
  'roster-changed',
  (value): value is { roster: readonly RoomActor[] } =>
    isPlainRecord(value) && isSpaceDeviceRoster(value['roster'])
);
export const spaceDeviceEventReducer = createMessageRouter<
  RoomState,
  void,
  RoomState
>(spaceDeviceEvtNs)
  .on(SpaceDeviceControlChanged, (state, _ctx, { payload }) => ({
    ...state,
    ...SpaceDeviceControlAttr.initialized([
      ...new Set([
        ...SpaceDeviceControlAttr.initialized.from(state),
        payload.memberId,
      ]),
    ]),
    ...SpaceDeviceControlAttr.controls({
      ...SpaceDeviceControlAttr.controls.from(state),
      [payload.memberId]: { clientId: payload.clientId, token: payload.token },
    }),
  }))
  .on(SpaceDeviceRosterChanged, (state, _ctx, { payload }) => ({
    ...state,
    ...SpaceDeviceControlAttr.roster(payload.roster),
  }));

export function spaceDeviceRosterChanges(
  state: RoomState,
  roster: readonly RoomActor[]
): boolean {
  return (
    JSON.stringify(SpaceDeviceControlAttr.roster.from(state)) !==
    JSON.stringify(roster)
  );
}
export function spaceDevicePresenceEvents(
  state: RoomState,
  roster: readonly RoomActor[],
  token: string
): Message[] {
  const controls = { ...SpaceDeviceControlAttr.controls.from(state) };
  const initialized = new Set(SpaceDeviceControlAttr.initialized.from(state));
  const events: Message[] = [SpaceDeviceRosterChanged({ roster })];
  for (const actor of roster) {
    if (
      !isViewingSpaceClient(actor.clientId) ||
      Object.hasOwn(controls, actor.id)
    )
      continue;
    const nextToken = initialized.has(actor.id)
      ? token
      : initialSpaceDeviceToken(actor.clientId);
    controls[actor.id] = { clientId: actor.clientId, token: nextToken };
    events.push(
      SpaceDeviceControlChanged({
        memberId: actor.id,
        clientId: actor.clientId,
        token: nextToken,
      })
    );
  }
  return events;
}
