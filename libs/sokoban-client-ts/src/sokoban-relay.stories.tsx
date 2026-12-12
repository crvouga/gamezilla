import {
  ChangeRelay,
  type RelayAction,
  roomRelay,
} from '@libs/sokoban-shared-ts/relay-room';
import { sokobanGameShared } from '@libs/sokoban-shared-ts/sokoban-game';
import { gameRoomFixture } from '@libs/spaces-shared-ts/game-room.example';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { createMemo, createSignal, Show } from 'solid-js';
import { expect, fn, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import type { RelayProps } from './sokoban-relay-board';
import { RelayView } from './sokoban-relay-screen';

function RelayExample(props: { pair: boolean; controls: RelayProps }) {
  const room = () => gameRoomFixture(sokobanGameShared, ['alex', 'bea']);
  const host = gameRoomFixture(sokobanGameShared, ['alex', 'bea'], true);
  let serial = 0;
  let state = host.initial;
  const players = [room(), room()].map((device) => {
    const [snapshot, setSnapshot] = createSignal(device.initial);
    return { device, snapshot, setSnapshot };
  });
  function send(identity: string, action: RelayAction, revision: number) {
    const result = host.commands.handleCommand(
      state,
      host.envelope(identity, ChangeRelay({ action, revision }), ++serial),
      identity
    );
    if (!result.ok) return;
    for (const event of result.events) {
      state = host.commands.applyEvent(state, event);
      for (const player of players)
        player.setSnapshot((old) =>
          player.device.commands.applyEvent(old, structuredClone(event))
        );
    }
  }
  function viewer(i: number, identity: string) {
    const player = players[i];
    if (!player) return null;
    const run = createMemo(() => roomRelay(player.snapshot()));
    return (
      <StackVertical grow shrink>
        <RelayView
          run={run()}
          identity={identity}
          send={(action) => {
            props.controls.send(action);
            send(identity, action, run().revision);
          }}
          disabled={props.controls.disabled}
          repeat={props.controls.repeat}
          tap={props.controls.tap}
        />
      </StackVertical>
    );
  }
  return (
    <StackHorizontal grow>
      {viewer(0, 'alex')}
      <Show when={props.pair}>{viewer(1, 'bea')}</Show>
    </StackHorizontal>
  );
}

const meta = {
  id: 'screens-games-sokoban-relay',
  title: 'Screens/Space/Boards/Sokoban/Relay',
  component: RelayView,
  parameters: {
    appRouter: true,
    controls: { exclude: ['identity', 'run', 'send'] },
  },
  args: {
    run: roomRelay({}),
    identity: 'alex',
    send: fn(),
    repeat: true,
    tap: true,
    disabled: false,
  },
  render: (args) => <RelayExample controls={args} pair={false} />,
} satisfies Meta<typeof RelayView>;
export default meta;
export const Together: StoryObj<typeof meta> = {};
export const TwoClients: StoryObj<typeof meta> = {
  render: (args) => <RelayExample controls={args} pair />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    canvas.getAllByRole('button', { name: 'Take robot 1' })[0]?.focus();
    await userEvent.keyboard('{Enter}');
    canvas.getAllByRole('button', { name: 'Take robot 2' })[1]?.focus();
    await userEvent.keyboard('{Enter}');
    await expect(canvas.getByText('Partner · Robot 1')).toBeVisible();
    await expect(canvas.getByText('Partner · Robot 2')).toBeVisible();
  },
};
