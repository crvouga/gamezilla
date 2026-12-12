import {
  type ConnectFour,
  decodeConnectFour,
  dropDisc,
  encodeConnectFour,
  replayConnectFour,
  winningDrops,
} from '@libs/connect-four-shared-ts/connect-four';
import { chooseConnectFourColumn } from '@libs/connect-four-shared-ts/connect-four-bot';
import { connectFourCues } from '@libs/connect-four-shared-ts/connect-four-cues';
import { practiceStart } from '@libs/connect-four-shared-ts/connect-four-practice';
import { t } from '@lingui/core/macro';
import { useTimers } from '@pkgs/clock-client-ts/solid';
import { GameActionBar } from '@pkgs/game-ui-client-ts/game-action-bar';
import { GameBoardStage } from '@pkgs/game-ui-client-ts/game-board-stage';
import {
  createDiscFocus,
  DiscFocusContext,
} from '@pkgs/game-ui-client-ts/game-board-stage/board-presentation';
import { GameScreen } from '@pkgs/game-ui-client-ts/game-screen';
import { GameSeatSwatch } from '@pkgs/game-ui-client-ts/game-seat-swatch';
import { FixedGameSession } from '@pkgs/game-ui-client-ts/game-session-layout';
import { useGameCuePort } from '@pkgs/turn-game-client-ts/game-cue-port';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { createEffect, createMemo, createSignal } from 'solid-js';
import { ConnectFourBoard } from './connect-four-board';

function useBotReply(
  pending: () => ConnectFour | null,
  place: (before: ConnectFour, column: number) => void
) {
  const timers = useTimers();
  createEffect(pending, (current) => {
    if (!current) return;
    const timer = timers.setTimeout(() => {
      const column = chooseConnectFourColumn(current, 'medium', () => 0);
      if (column !== null) place(current, column);
    }, 420);
    return () => timers.clearTimeout(timer);
  });
}

function usePractice(position: () => string) {
  const port = useGameCuePort();

  const start = createMemo(() => practiceStart(decodeConnectFour(position())));
  const [game, setGame] = createSignal<ConnectFour>(() => start());
  const [hint, setHint] = createSignal<number | null>(null);
  const pending = () => game().result === 0 && game().turn !== start().turn;
  const canPlay = () => game().result === 0 && !pending();
  const changed = () => game().moves.length > start().moves.length;
  function place(before: ConnectFour, column: number) {
    if (before !== game()) return;
    const next = dropDisc(before, column);
    if (!next) return;
    setHint(null);
    setGame(next);
    for (const cue of connectFourCues({
      before: encodeConnectFour(before),
      after: encodeConnectFour(next),
      action: String(column),
      mover: before.turn === start().turn ? 'viewer' : 'opponent',
    }))
      port.play(cue);
    if (next.result !== 0)
      port.play(
        next.result === 3
          ? 'draw'
          : next.result === start().turn
            ? 'win'
            : 'lose'
      );
  }
  useBotReply(() => (pending() ? game() : null), place);
  function reset(undo: boolean) {
    const moves = game().moves;
    const length = Math.max(
      start().moves.length,
      moves.length - (game().turn === start().turn ? 2 : 1)
    );
    setHint(null);
    setGame(undo ? replayConnectFour(moves.slice(0, length)) : start());
  }
  function suggest() {
    if (!canPlay()) return;
    setHint(chooseConnectFourColumn(game(), 'medium', () => 0));
    port.play('puzzle-hint');
  }
  return {
    start,
    game,
    canPlay,
    changed,
    hint,
    suggest,
    reset,
    drop: (column: number) => {
      if (canPlay()) place(game(), column);
    },
  };
}

function status(model: ReturnType<typeof usePractice>): string {
  const game = model.game();
  if (game.result === 3) return t`Draw. The rack is full.`;
  if (game.result !== 0)
    return game.result === model.start().turn
      ? t`You won this line!`
      : t`The bot won. Undo to try a different defense.`;
  if (!model.canPlay()) return t`Bot is thinking…`;
  const hint = model.hint();
  if (hint !== null) {
    if (winningDrops(game).includes(hint))
      return t`Connect four in column ${hint + 1}.`;
    if (winningDrops(game, game.turn === 1 ? 2 : 1).includes(hint))
      return t`Block the threat in column ${hint + 1}.`;
    return t`Try column ${hint + 1}.`;
  }
  return game.turn === 1
    ? t`Your turn · Red circle`
    : t`Your turn · Yellow diamond`;
}

export function ConnectFourRematch(props: {
  position: string;
  onExit: () => void;
}): JSX.Element {
  const model = usePractice(() => props.position);
  const focus = createDiscFocus();
  const startMove = () => model.start().moves.length + 1;
  return (
    <DiscFocusContext value={focus}>
      <GameScreen
        screenId="connect-four-practice"
        title={t`Practice vs bot`}
        actions={
          <Button
            size="sm"
            variant="outline"
            intent="neutral"
            title={t`Replay`}
            onClick={props.onExit}
            dataSet={{ testid: 'rematch-exit' }}
          />
        }
        subtitle={t`From move ${startMove()} · Game unchanged`}
      >
        <FixedGameSession
          status={<PracticeStatus model={model} focus={focus} />}
          actions={<PracticeActions model={model} />}
        >
          {(information) => (
            <GameBoardStage information={information}>
              <ConnectFourBoard
                position={encodeConnectFour(model.game())}
                interactive={model.canPlay()}
                testId="rematch-board"
                onDrop={model.drop}
                suggested={model.hint()?.toString()}
              />
            </GameBoardStage>
          )}
        </FixedGameSession>
      </GameScreen>
    </DiscFocusContext>
  );
}

function PracticeActions(props: { model: ReturnType<typeof usePractice> }) {
  return (
    <GameActionBar
      aria-label={t`Practice controls`}
      items={[
        {
          id: 'hint',
          icon: 'move',
          label: t`Hint`,
          testId: 'rematch-hint',
          onPress: props.model.suggest,
          disabled: !props.model.canPlay(),
        },
        {
          id: 'undo',
          label: t`Undo`,
          testId: 'rematch-undo',
          onPress: () => props.model.reset(true),
          disabled: !props.model.changed(),
        },
        {
          id: 'restart',
          icon: 'redo',
          label: t`Restart`,
          testId: 'rematch-restart',
          onPress: () => props.model.reset(false),
          disabled: !props.model.changed(),
        },
      ]}
    />
  );
}

function PracticeStatus(props: {
  model: ReturnType<typeof usePractice>;
  focus: ReturnType<typeof createDiscFocus>;
}) {
  return (
    <StackHorizontal align="center" role="status" gap="sm">
      <Button
        size="sm"
        variant="ghost"
        aria-label={
          props.model.start().turn === 1 ? t`Focus on Red` : t`Focus on Yellow`
        }
        aria-pressed={props.focus.side() === props.model.start().turn}
        onClick={() => props.focus.toggle(props.model.start().turn)}
        title={
          <GameSeatSwatch
            look={
              props.model.start().turn === 1
                ? { color: 'disc-one', mark: '●' }
                : { color: 'disc-two', mark: '◆' }
            }
          />
        }
      />
      <P variant="bodyBold">{status(props.model)}</P>
    </StackHorizontal>
  );
}
