import type { LocalizedString } from '@pkgs/i18n-shared-ts/localized-string';
import type { RoomActor } from '@pkgs/room-root-shared-ts/types';

export type LogLine = {
  readonly seq: number;
  readonly ts: number;
  readonly actor: RoomActor | null;
  readonly text: LocalizedString;
  readonly icon?: string;
  readonly targetKeys?: readonly string[];
};

export type LogLineDraft = {
  readonly text: LocalizedString;
  readonly icon?: string;
  readonly targetKeys?: readonly string[];
};

export type LogLineContext = {
  readonly resolveParticipantLabel?: (actorId: string) => LocalizedString;
};
