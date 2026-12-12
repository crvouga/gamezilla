import {
  ChangeRelay,
  relayRows,
  roomRelay,
} from '@libs/sokoban-shared-ts/relay-room';
import { type Seat, shifts } from '@libs/sokoban-shared-ts/relay-rules';
import { DefineBackButton } from '@libs/spaces-client-ts/spaces-nav-context';
import {
  useSpaceRoomDispatch,
  useSpaceRoomSelector,
} from '@libs/spaces-client-ts/use-space-room-selector';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useSpaceSessionStatus } from '@pkgs/space-ui-client-ts/space-shell';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { DisclosureCard } from '@pkgs/ui-root-client-ts/disclosure-card';
import { EmbeddedScreen } from '@pkgs/ui-root-client-ts/embedded-screen';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import { createSignal, For, Show } from 'solid-js';
import { holdToRepeat, moveButtons, tapToStep } from './sokoban-preferences';
import { RelayBoard, type RelayProps } from './sokoban-relay-board';
import { RelayEditor } from './sokoban-relay-editor';

function useShifts() {
  const { t } = useLingui();
  return () => [
    [
      t`Twin lanes`,
      t`Push each crate onto its ring. Choose a free robot to switch control.`,
    ],
    [
      t`Hold the line`,
      t`Stand on the arrow switch. Keep it down until the gate is clear.`,
    ],
    [
      t`Key exchange`,
      t`Pick up a key. Either robot can spend it by walking into a lock.`,
    ],
    [
      t`Special delivery`,
      t`Push a crate into a portal. Your partner can finish the delivery at the other end.`,
    ],
    [
      t`Cold storage`,
      t`Ice slides until it hits an obstacle, a portal or a goal.`,
    ],
    [
      t`Heavy lifting`,
      t`Line up behind the weight. The front robot pushes both of you forward.`,
    ],
    [
      t`Night shift`,
      t`Share a key and hold the gate before sending the second crate through the portal.`,
    ],
    [
      t`Cross traffic`,
      t`Keep the switch down until your partner crosses. Leave room to turn.`,
    ],
    [
      t`Back entrance`,
      t`Open a route to the far side before sending the crate through.`,
    ],
    [t`Closing time`, t`Clear the lock before lining up to move the weight.`],
  ];
}
function Seats(props: RelayProps) {
  const { t } = useLingui();
  function label(seat: Seat) {
    const owner = props.run.players[seat];
    if (owner === props.identity) return t`You · Robot ${seat + 1}`;
    if (owner) return t`Partner · Robot ${seat + 1}`;
    return t`Take robot ${seat + 1}`;
  }
  return (
    <StackHorizontal justify="center" gap="xs" wrap>
      <For each={[0, 1] as const}>
        {(seat) => (
          <Button
            size="sm"
            title={label(seat)}
            disabled={props.disabled || !!props.run.players[seat]}
            variant={
              props.run.players[seat] === props.identity ? 'solid' : 'outline'
            }
            onClick={() => props.send({ type: 'join', seat })}
          />
        )}
      </For>
      <Show when={props.run.players.includes(props.identity)}>
        <Button
          size="sm"
          title={t`Leave seat`}
          variant="outline"
          disabled={props.disabled}
          onClick={() => props.send({ type: 'leave' })}
        />
      </Show>
    </StackHorizontal>
  );
}
function ShiftPicker(props: RelayProps & { edit: () => void }) {
  const { t } = useLingui();
  const titles = useShifts();
  const label = (i: number) =>
    i === -1 ? t`Custom` : String(i + 1) + ' · ' + (titles()[i]?.[0] ?? '');
  const levels = () => [...shifts.keys(), ...(props.run.custom ? [-1] : [])];
  return (
    <DisclosureCard
      title={t`Choose a shift · ${props.run.solved.length} solved`}
      defaultOpen={false}
    >
      <StackVertical gap="sm">
        <P variant="caption">
          <Trans>Changing shifts restarts the board for everyone.</Trans>
        </P>
        <StackHorizontal gap="xs" wrap>
          <For each={levels()}>
            {(i) => (
              <Button
                size="sm"
                title={(props.run.solved.includes(i) ? '✓ ' : '') + label(i)}
                disabled={props.run.level === i}
                variant="outline"
                onClick={() => props.send({ type: 'select', level: i })}
              />
            )}
          </For>
          <Button
            size="sm"
            title={t`Build from this shift`}
            onClick={props.edit}
          />
        </StackHorizontal>
      </StackVertical>
    </DisclosureCard>
  );
}
function Play(props: RelayProps & { edit: () => void }) {
  const { t } = useLingui();
  const seated = () =>
    !props.disabled && props.run.players.includes(props.identity);
  const next = () => props.run.level + 1;
  return (
    <StackVertical gap="sm">
      <Seats {...props} />
      <RelayBoard {...props} />
      <Show
        when={seated()}
        fallback={
          <P variant="caption">
            <Trans>
              Take a free seat to play. Invite a partner to this space or switch
              robots between moves.
            </Trans>
          </P>
        }
      >
        <StackHorizontal gap="sm" justify="center" wrap>
          <Button
            title={t`Undo`}
            disabled={!props.run.history.length}
            variant="outline"
            onClick={() => props.send({ type: 'undo' })}
          />
          <Button
            title={t`Restart`}
            disabled={!props.run.frame.moves}
            variant="outline"
            onClick={() => props.send({ type: 'reset' })}
          />
          <Show
            when={
              next() > 0 &&
              next() < shifts.length &&
              props.run.solved.includes(props.run.level)
            }
          >
            <Button
              title={t`Next shift`}
              onClick={() => props.send({ type: 'select', level: next() })}
            />
          </Show>
        </StackHorizontal>
        <ShiftPicker {...props} />
      </Show>
    </StackVertical>
  );
}
export function RelayView(props: RelayProps) {
  const { t } = useLingui();
  const names = useShifts();
  const [draft, setDraft] = createSignal<string[] | null>(null);
  const current = () => names()[props.run.level];
  const title = () =>
    current() ? t`${props.run.level + 1} · ${current()?.[0]}` : t`Custom shift`;
  return (
    <EmbeddedScreen
      screenId="sokoban-relay"
      title={draft() ? t`Build a shift` : title()}
      subtitle={
        draft()
          ? t`Choose a tool, then paint a square.`
          : (current()?.[1] ?? t`Deliver all the crates together.`)
      }
    >
      <Show
        when={draft()}
        keyed
        fallback={
          <Play {...props} edit={() => setDraft(relayRows(props.run))} />
        }
      >
        {(initial) => (
          <RelayEditor
            initial={initial}
            disabled={
              props.disabled || !props.run.players.includes(props.identity)
            }
            cancel={() => setDraft(null)}
            save={(rows) => {
              props.send({ type: 'publish', rows });
              setDraft(null);
            }}
          />
        )}
      </Show>
    </EmbeddedScreen>
  );
}
export function RelayScreen(props: { identity: string; onBack: () => void }) {
  const hold = holdToRepeat.use();
  const pad = moveButtons.use();
  const tap = tapToStep.use();
  const run = useSpaceRoomSelector(roomRelay);
  const dispatch = useSpaceRoomDispatch();
  const device = useSpaceSessionStatus();
  return (
    <>
      <DefineBackButton onPress={props.onBack} label="Sokoban" />
      <RelayView
        {...props}
        run={run()}
        repeat={hold()}
        pad={pad()}
        tap={tap()}
        disabled={!!device?.readOnly}
        send={(action) =>
          dispatch(ChangeRelay({ revision: run().revision, action }))
        }
      />
    </>
  );
}
