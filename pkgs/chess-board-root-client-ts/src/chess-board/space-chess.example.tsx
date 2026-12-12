import {
  SpaceExampleFrame,
  type SpaceExampleSpies,
  spaceExampleChrome,
} from '@pkgs/space-ui-client-ts/fixtures/space-example-frame';
import {
  type SpaceStoryViewpoint,
  spaceStoryCan,
} from '@pkgs/space-ui-client-ts/fixtures/space-story-viewpoint';
import { SpaceInGameTemplate } from '@pkgs/space-ui-client-ts/space-in-game-template';
import type { JSX } from '@solidjs/web';
import { createMemo } from 'solid-js';
import {
  spaceChessGame,
  spaceChessPeople,
} from './space-chess-fixture.example';

export type SpaceInGameChessExampleProps = SpaceExampleSpies & {
  role: SpaceStoryViewpoint;
  onGameAction: (id: string) => void;
};

export default function SpaceInGameChessExample(
  props: SpaceInGameChessExampleProps
): JSX.Element {
  const game = createMemo(() =>
    spaceChessGame(props.role, (id) => props.onGameAction(id))
  );
  return (
    <SpaceExampleFrame>
      <SpaceInGameTemplate
        {...spaceExampleChrome(props)}
        game={game()}
        can={spaceStoryCan(props.role)}
        people={spaceChessPeople(props.role)}
      />
    </SpaceExampleFrame>
  );
}
