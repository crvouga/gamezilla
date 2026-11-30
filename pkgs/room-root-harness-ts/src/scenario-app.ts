import type {
  RoomCommandPayload,
  RoomEvent,
  RoomModule,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import type fc from 'fast-check';

import type { DomainOp } from './actions';

export type RoomApp = {
  readonly module: RoomModule<RoomState, RoomCommandPayload, RoomEvent, string>;
  readonly domainOpArbs: (ctx: {
    readonly clientIds: readonly string[];
  }) => fc.Arbitrary<DomainOp>[];
  readonly toPayload: (op: DomainOp) => RoomCommandPayload;
};
