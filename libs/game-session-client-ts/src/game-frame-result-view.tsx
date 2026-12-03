import { t } from '@lingui/core/macro';
import {
  GameResultHeadline,
  type GameStandingRow,
  GameStandings,
} from '@pkgs/game-ui-client-ts/game-result';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { createMemo } from 'solid-js';
import { FrameHolderAvatar } from './game-frame-people';
import type { FramePeople, FrameResult } from './game-frame-view-types';

const STANDING_AVATAR_SIZE = 'sm';

/**
 * Final standings below the board or in its rail: every player in finishing
 * order, their score and whether they are ready for a rematch.
 */
export function FrameResultView(props: {
  readonly result: FrameResult;
  readonly people?: FramePeople | undefined;
}): JSX.Element {
  const tied = (): boolean => {
    const standings = props.result.standings;
    return (
      standings.length > 1 &&
      standings.every((standing) => standing.place === standings[0]?.place)
    );
  };
  const rows = createMemo((): readonly GameStandingRow[] =>
    props.result.standings.map((standing) => ({
      id: standing.id,
      place: standing.place,
      ordinal: tied() ? t`Tied` : undefined,
      name: standing.you ? t`You` : standing.name,
      score: standing.score,
      you: standing.you,
      testId: standing.testId,
      avatar: (
        <FrameHolderAvatar
          holder={standing.holder}
          plainName={standing.name}
          size={STANDING_AVATAR_SIZE}
          people={props.people}
        />
      ),
      readiness:
        standing.readiness === null
          ? null
          : {
              label: <>{standing.readiness.label}</>,
              ready: standing.readiness.ready,
            },
    }))
  );
  return (
    <StackVertical gap="md" testId="game-session-result">
      <GameStandings
        aria-label={t`Standings`}
        scoreLabel={props.result.scoreLabel}
        rows={rows()}
      />
    </StackVertical>
  );
}

/** The outcome and reason lead the completed board; standings stay in the rail. */
export function FrameResultHeadlineView(props: {
  readonly result: FrameResult;
}): JSX.Element {
  return (
    <GameResultHeadline
      title={props.result.headline}
      caption={props.result.note ?? undefined}
      dataSet={{ testid: 'game-session-result-headline' }}
    />
  );
}
