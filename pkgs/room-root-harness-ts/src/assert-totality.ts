import type {
  RoomCommand,
  RoomCommandPayload,
  RoomEvent,
  RoomModule,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';

function assertCommandOutcome<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(
  module: RoomModule<S, C, E, string>,
  state: S,
  command: RoomCommand<C>,
  identity: string
): void {
  let result: ReturnType<typeof module.commands.handleCommand>;
  try {
    result = module.commands.handleCommand(state, command, identity);
  } catch (err: unknown) {
    throw new Error(
      `assertTotality: handle threw identity=${identity} cmd=${command.id}: ${String(err)}`
    );
  }
  if (result.ok && result.events.length === 0) {
    throw new Error(
      `assertTotality: success with empty events cmd=${command.id}`
    );
  }
}

export function assertTotality<
  S extends RoomState,
  C extends RoomCommandPayload,
  E extends RoomEvent,
>(args: {
  readonly module: RoomModule<S, C, E, string>;
  readonly states: readonly S[];
  readonly actions: readonly RoomCommand<C>[];
  readonly identities: readonly string[];
}): void {
  for (const state of args.states) {
    for (const command of args.actions) {
      for (const identity of args.identities) {
        assertCommandOutcome(args.module, state, command, identity);
      }
    }
  }
}
