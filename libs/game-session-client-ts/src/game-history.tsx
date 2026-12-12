import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { DecisionGate } from '@libs/permissions-client-ts/decision-gate';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { UserUsername } from '@libs/profile-client-ts/user-username';
import { useSpaceRoomSessionId } from '@libs/spaces-client-ts/space-room-context';
import {
  DefineBackButton,
  DefineSpaceTitle,
  useGameChoicesName,
} from '@libs/spaces-client-ts/spaces-nav-context';
import { useSpaceDecision } from '@libs/spaces-client-ts/use-space-decision';
import { t } from '@lingui/core/macro';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  useGamePresentation,
  useTurnGames,
} from '@pkgs/turn-game-client-ts/turn-games-context';
import {
  isRegretted,
  type MoveVerdict,
} from '@pkgs/turn-game-shared-ts/game-coach';
import type { PracticeLine } from '@pkgs/turn-game-shared-ts/game-presentation';
import { dynamic, type JSX } from '@solidjs/web';
import { createMemo, createSignal, Show, untrack } from 'solid-js';
import { browsePly } from './browse-ply';
import { frameSwatch } from './game-frame-look';
import type { FramePeople } from './game-frame-view-types';
import {
  type GameHistoryRow,
  GameHistoryScreenView,
} from './game-history-screen-view';
import { recordOutcome, useGameRecordEnding } from './game-record-label';
import {
  type GameReplayMove,
  type GameReplayPlayer,
  GameReplayScreenView,
} from './game-replay-screen-view';
import { type ReviewedGame, useCoachReading } from './use-coach-reading';
import { useCoachReview } from './use-coach-review';
import { type GameHistoryRecord, useGameRecords } from './use-game-records';

const PEOPLE: FramePeople = {
  name: (person) => <UserUsername profileId={person} withAt={false} />,
};

function historyPlayer(participant: GameHistoryRecord['participants'][number]) {
  return {
    person: participant.person,
    plainName: '',
    bot: participant.bot,
    local: participant.local,
  };
}

function useReplayMoves() {
  const rules = useTurnGames();
  const presentation = useGamePresentation();
  return (record: GameHistoryRecord): readonly GameReplayMove[] => {
    const turns = rules.turnsForPosition(record.position);
    const game = presentation(record.position);
    if (
      turns === undefined ||
      turns.turnOrder === 'rules' ||
      turns.hands !== undefined
    )
      return record.moves.map((move) => ({ label: move.label }));
    const seats = record.participants.map((participant) => ({
      sideLabel: game.sideLabel(participant.side),
      swatch: frameSwatch(game.frame.seats.look(participant.side)),
    }));
    return record.moves.map((move, index) => ({
      label: move.label,
      ...seats[index % seats.length],
    }));
  };
}

type GamePresentationAt = ReturnType<ReturnType<typeof useGamePresentation>>;

function reviewPosition(record: GameHistoryRecord, ply: number): string {
  if (ply === 0) return record.moves[0]?.before ?? record.position;
  return present(record.moves[ply - 1], 'props.record.moves[ply() - 1]').after;
}

function reviewPlayers(
  record: GameHistoryRecord,
  game: GamePresentationAt,
  myId: string
): readonly GameReplayPlayer[] {
  return record.participants.map((participant) => ({
    ...historyPlayer(participant),
    sideLabel: game.sideLabel(participant.side),
    swatch: frameSwatch(game.frame.seats.look(participant.side)),
    winner:
      record.result === 'won' && record.winners.includes(participant.side),
    you: participant.person !== '' && participant.person === myId,
  }));
}

function RecordBoard(props: {
  readonly record: GameHistoryRecord;
  readonly ply: number;
  readonly side: GameHistoryRecord['participants'][number]['side'];
  readonly suggested: string | null;
  readonly seek: (ply: number) => void;
}): JSX.Element {
  const presentation = useGamePresentation();
  const position = () => reviewPosition(props.record, props.ply);
  const Board = dynamic(() => presentation(position()).Board);
  return (
    <Board
      onBrowse={
        presentation(position()).directBoard
          ? browsePly(props.ply, props.record.moves.length, props.seek)
          : undefined
      }
      position={position()}
      suggested={props.suggested}
      lastAction={props.record.moves[props.ply - 1]?.action ?? null}
      orientation={props.side}
      interactive={false}
      sound={false}
      syncKey={0}
      onAction={() => {}}
      testId="game-history-board"
      setup={props.record.setup}
      hand={props.record.hand}
      committed={[]}
      commitment={null}
    />
  );
}

function reviewedOutcome(
  outcome: ReturnType<typeof recordOutcome>
): ReviewedGame['outcome'] {
  if (outcome === 'draw') return 'drawn';
  return outcome === 'cancelled' ? null : outcome;
}

function useRecordCoach(
  record: () => GameHistoryRecord,
  shown: {
    readonly game: () => GamePresentationAt;
    readonly myId: () => string;
    readonly seek: (ply: number) => void;
  }
) {
  const reading = useCoachReading(() => ({
    id: record().id,
    position: record().position,
    moves: record().moves,
    viewer:
      record().participants.find(({ person }) => person === shown.myId())
        ?.side ?? null,
    outcome: reviewedOutcome(recordOutcome(record(), shown.myId())),
  }));
  const sides = createMemo(() =>
    record().participants.map(({ side, person }) => ({
      side,
      name: person === shown.myId() ? t`You` : shown.game().sideLabel(side),
      you: person === shown.myId(),
    }))
  );
  return useCoachReview(reading, () => record().id, sides, shown.seek);
}

function retryLines(
  record: GameHistoryRecord,
  verdicts: readonly MoveVerdict[],
  side: string,
  ply: number
): PracticeLine[] {
  const lines = verdicts.filter(
    (v) => v.side === side && isRegretted(v.grade) && v.better !== null
  );
  return lines
    .sort((a, b) => Math.abs(a.ply - ply) - Math.abs(b.ply - ply))
    .flatMap((v) => {
      const move = record.moves[v.ply - 1];
      if (!move || !v.better) return [];
      const number = Math.ceil(v.ply / 2);
      return [
        {
          position: move.before,
          actions: [v.better.action],
          title: t`Retry move ${number}`,
          explanation: v.better.reason,
        },
      ];
    });
}

type RecordReviewProps = {
  record: GameHistoryRecord;
  onBack: () => void;
};
function useRecordReview(props: RecordReviewProps) {
  const [studying, setStudying] = createSignal(false);
  const [ply, setPly] = createSignal(untrack(() => props.record.moves.length));
  const presentation = useGamePresentation();
  const replayMoves = useReplayMoves();
  const myId = useMyId();
  const game = () => presentation(props.record.position);
  const side = () =>
    props.record.participants.find(
      (participant) => participant.person === myId()
    )?.side ?? 'white';
  const position = () => reviewPosition(props.record, ply());
  const players = createMemo((): readonly GameReplayPlayer[] =>
    reviewPlayers(props.record, game(), myId())
  );
  const replay = createMemo(() => replayMoves(props.record));
  const coach = useRecordCoach(() => props.record, {
    game,
    myId,
    seek: setPly,
  });
  return {
    studying,
    setStudying,
    ply,
    myId,
    game,
    side,
    position,
    players,
    replay,
    coach,
  };
}
function RecordReview(props: RecordReviewProps): JSX.Element {
  const r = useRecordReview(props);
  return (
    <Show
      when={r.studying() && r.game().Study}
      keyed
      fallback={
        <>
          <DefineBackButton onPress={props.onBack} label={t`Game history`} />
          <DefineSpaceTitle title={t`Game replay`} />
          <GameReplayScreenView
            directBoard={r.game().directBoard}
            onStudy={r.game().Study ? () => r.setStudying(true) : undefined}
            players={r.players()}
            outcome={recordOutcome(props.record, r.myId())}
            endedAt={props.record.endedAt}
            ply={r.ply()}
            moves={r.replay()}
            moveHeading={r.game().moveHeading?.() ?? ''}
            position={r.position()}
            people={PEOPLE}
            onSeek={r.coach.seek}
            review={r.coach.review()}
            onBack={props.onBack}
            board={
              <RecordBoard
                seek={r.coach.seek}
                record={props.record}
                ply={r.ply()}
                side={r.side()}
                suggested={r.coach.pointed(r.ply())}
              />
            }
          />
        </>
      }
    >
      {(Study) => (
        <>
          <DefineBackButton
            onPress={() => r.setStudying(false)}
            label={t`Game replay`}
          />
          <Study
            position={r.position()}
            exercises={retryLines(
              props.record,
              r.coach.review()?.verdicts ?? [],
              r.side(),
              r.ply()
            )}
            onExit={() => r.setStudying(false)}
          />
        </>
      )}
    </Show>
  );
}

type RecordEnding = ReturnType<typeof useGameRecordEnding>;

function historyRow(
  record: GameHistoryRecord,
  myId: string,
  recordEnding: RecordEnding
): GameHistoryRow {
  const outcome = recordOutcome(record, myId);
  const unclaimedWin = outcome === null && record.result === 'won';
  return {
    id: record.id,
    players: record.participants
      .filter(
        (participant) =>
          (outcome === null || participant.person !== myId) &&
          (participant.person !== '' || participant.bot || participant.local)
      )
      .map(historyPlayer),
    outcome,
    label: unclaimedWin ? '' : recordEnding(record),
    winners: unclaimedWin
      ? record.participants
          .filter((participant) => record.winners.includes(participant.side))
          .map(historyPlayer)
      : [],
    endedAt: record.endedAt,
  };
}

function AllowedGameHistory(props: {
  gameId: string;
  onBack: () => void;
  backLabel?: string | undefined;
}): JSX.Element {
  const model = useGameRecords(() => props.gameId);
  const recordEnding = useGameRecordEnding();
  const myId = useMyId();
  const [selected, select] = createSignal<GameHistoryRecord | null>(null);
  const choices = useGameChoicesName();
  const rows = createMemo((): readonly GameHistoryRow[] =>
    model.records().map((record) => historyRow(record, myId(), recordEnding))
  );
  return (
    <Show
      when={selected()}
      keyed
      fallback={
        <>
          <DefineBackButton
            onPress={props.onBack}
            label={props.backLabel ?? choices()}
          />
          <DefineSpaceTitle title={t`Game history`} />
          <GameHistoryScreenView
            loading={model.isLoading()}
            statistics={model.statistics()}
            records={rows()}
            people={PEOPLE}
            onSelect={(id) =>
              select(model.records().find((record) => record.id === id) ?? null)
            }
            onPlay={props.onBack}
          />
        </>
      }
    >
      {(record) => <RecordReview record={record} onBack={() => select(null)} />}
    </Show>
  );
}

/** A game's History and stats: wires `GameHistoryScreenView` to the space. */
export function GameHistory(props: {
  gameId: string;
  onBack: () => void;
  /** Where Back leads, when it is not the game's choices. */
  backLabel?: string | undefined;
}): JSX.Element {
  const space = useSpaceRoomSessionId();
  const decision = useSpaceDecision(
    () => space() ?? '',
    PERMISSION.gameSessionWatch
  );
  return (
    <DecisionGate
      decision={decision()}
      testId="game-history-denial"
      denied={(denial) => (
        <GameHistoryScreenView
          denial={denial}
          loading={false}
          statistics={{ wins: 0, losses: 0, draws: 0 }}
          records={[]}
          onSelect={() => undefined}
        />
      )}
    >
      <AllowedGameHistory {...props} />
    </DecisionGate>
  );
}
