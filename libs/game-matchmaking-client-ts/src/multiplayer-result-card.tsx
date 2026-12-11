import { t } from '@lingui/core/macro';
import {
  type GameResultPlayer,
  GameResultPlayers,
} from '@pkgs/game-ui-client-ts/game-result/game-result-players';
import {
  GameResultCard,
  type GameResultCardProps,
} from '@pkgs/game-ui-client-ts/game-stage-overlay';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

export type MultiplayerResultShown = {
  readonly tone: GameResultCardProps['tone'];
  readonly aborted?: boolean | undefined;
  readonly drawn?: boolean | undefined;
  readonly title: JSX.Element;
  readonly caption?: JSX.Element | undefined;
  readonly rating?: JSX.Element | undefined;
  /** The two sides, the viewer's first; absent at a bigger table. */
  readonly players?: readonly [GameResultPlayer, GameResultPlayer] | undefined;
};

function headline(result: MultiplayerResultShown): string {
  if (result.aborted === true) return t`Aborted`;
  if (result.tone === 'won') return t`Victory`;
  if (result.tone === 'lost') return t`Defeat`;
  if (result.tone === 'drawn' || result.drawn === true) return t`Draw`;
  return t`Final result`;
}

/**
 * How the matched game ended, beside the final board (under it on a
 * phone, heading the rail beside a wide one), never over it: the word, the
 * sentence, why and the rating change, then where else it leads. It is the
 * screen's announcement of how the game ended.
 */
export function MultiplayerResultCard(props: {
  readonly result: MultiplayerResultShown | undefined;
  /** Under the result: where else it leads. */
  readonly children?: JSX.Element | undefined;
}): JSX.Element {
  return (
    <Show when={props.result}>
      {(result) => (
        <GameResultCard
          live
          tone={result().tone}
          eyebrow={headline(result())}
          title={result().title}
          caption={result().caption}
          dataSet={{ testid: 'multiplayer-announcement' }}
        >
          <Show when={result().players}>
            {(players) => (
              <GameResultPlayers
                players={players()}
                aria-label={t`Final score`}
              />
            )}
          </Show>
          <Show when={result().rating}>
            <StackHorizontal justify="center">
              {result().rating}
            </StackHorizontal>
          </Show>
          {props.children}
        </GameResultCard>
      )}
    </Show>
  );
}
