import { SpaceInGameTemplate } from '@pkgs/ui-root-client-ts/space-in-game-template';
import type { SpaceRole } from '@pkgs/ui-root-client-ts/space-types';
import type { JSX } from '@solidjs/web';
import { createMemo } from 'solid-js';
import {
  SpaceExampleFrame,
  type SpaceExampleSpies,
  spaceExampleChrome,
} from '../../../ui-root-client-ts/storybook/fixtures/space-example-frame';
import {
  spaceChessGame,
  spaceChessPeople,
} from './space-chess-fixture.example';

export type SpaceInGameChessExampleProps = SpaceExampleSpies & {
  role: SpaceRole;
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
        role={props.role}
        people={spaceChessPeople(props.role)}
      />
    </SpaceExampleFrame>
  );
}
