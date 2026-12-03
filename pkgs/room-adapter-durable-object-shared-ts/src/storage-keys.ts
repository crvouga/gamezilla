import type { Keyword } from '@pkgs/keyword-shared-ts/keyword';
import { asKeyword } from '@pkgs/keyword-shared-ts/keyword';
import type { RoomModuleName } from '@pkgs/room-root-shared-ts/types';

export const SEQ_KEY_PAD = 16;

export const DO_KV_MULTI_KEY_LIMIT = 128;

export type RoomDoKeyNs = {
  liveCheckpoint: string;
  meta: string;
  topic: string;
  eventPrefix: string;
  dedupPrefix: string;
  schedulePrefix: string;
  legacyBlob: Keyword;
};

export function roomDoKeyNs(moduleName?: RoomModuleName): RoomDoKeyNs {
  const scope = moduleName !== undefined ? String(moduleName) : '_';
  const base = `room.do.v3.${scope}`;
  const legacy =
    moduleName !== undefined
      ? asKeyword(`room.do/state-v2-${String(moduleName)}`)
      : asKeyword('room.do/state-v2');
  return {
    liveCheckpoint: `${base}.live-checkpoint`,
    meta: `${base}.meta`,
    topic: `${base}.topic`,
    eventPrefix: `${base}.e.`,
    dedupPrefix: `${base}.d.`,
    schedulePrefix: `${base}.s.`,
    legacyBlob: legacy,
  };
}

export function eventKey(ns: RoomDoKeyNs, seq: number): string {
  return `${ns.eventPrefix}${String(seq).padStart(SEQ_KEY_PAD, '0')}`;
}

export function dedupKey(ns: RoomDoKeyNs, commandId: string): string {
  return `${ns.dedupPrefix}${commandId}`;
}

export function scheduleKey(ns: RoomDoKeyNs, scheduleId: string): string {
  return `${ns.schedulePrefix}${scheduleId}`;
}
