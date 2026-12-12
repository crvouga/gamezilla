import { SpaceInGameTemplate } from '@pkgs/space-ui-client-ts/space-in-game-template';
import type {
  SpaceGame,
  SpaceGamePlay,
} from '@pkgs/space-ui-client-ts/space-types';
import type { JSX } from '@solidjs/web';
import { type Component, createMemo, Show } from 'solid-js';
import {
  SpaceExampleFrame,
  type SpaceExampleSpies,
  spaceExampleChrome,
} from '../../storybook/fixtures/space-example-frame';
import {
  type SpaceExamplePlayKey,
  spaceExampleBots,
  spaceExampleGame,
} from '../../storybook/fixtures/space-example-games';
import { spaceExamplePeople } from '../../storybook/fixtures/space-example-people';
import type { SpaceStoryViewpoint } from '../../storybook/fixtures/space-story-viewpoint';

export type SpaceInGameTemplateExampleProps = SpaceExampleSpies & {
  game: SpaceExamplePlayKey;
  viewpoint: SpaceStoryViewpoint;
  onGameAction: (id: string) => void;
};

export type SpaceInGameStoryParameters = {
  spaceInGameChessExample: Component<
    Omit<SpaceInGameTemplateExampleProps, 'game'>
  >;
};

function playing(
  game: SpaceGame
): (SpaceGame & { play: SpaceGamePlay }) | undefined {
  const play = game.play;
  return play === undefined ? undefined : { ...game, play };
}

export default function SpaceInGameTemplateExample(
  props: SpaceInGameTemplateExampleProps
): JSX.Element {
  const game = createMemo(() =>
    playing(
      spaceExampleGame(props.game, props.viewpoint.seat, (id) =>
        props.onGameAction(id)
      )
    )
  );
  return (
    <SpaceExampleFrame viewpoint={props.viewpoint}>
      <Show when={game()}>
        {(current) => (
          <SpaceInGameTemplate
            {...spaceExampleChrome(props)}
            game={current()}
            can={props.viewpoint.can}
            people={spaceExamplePeople({
              role: props.viewpoint.seat,
              phase: 'inGame',
              bots: spaceExampleBots(props.game),
            })}
          />
        )}
      </Show>
    </SpaceExampleFrame>
  );
}
