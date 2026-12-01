import {
  EmbeddedScreen,
  type EmbeddedScreenProps,
} from '@pkgs/ui-root-client-ts/embedded-screen';
import { createScreenSlot } from '@pkgs/ui-root-client-ts/screen-slot';
import type { JSX } from '@solidjs/web';
import { GameSessionLayout } from '../game-session-layout/index';

export type GameReviewScreenProps = Pick<
  EmbeddedScreenProps,
  'screenId' | 'title' | 'subtitle' | 'dataSet' | 'nested'
> & {
  children: JSX.Element;
  timeline?: JSX.Element | undefined;
  actions?: JSX.Element | undefined;
  aside?: JSX.Element | undefined;
};

/** Review any completed round with the same stage and optional record rail. */
export function GameReviewScreen(props: GameReviewScreenProps): JSX.Element {
  const aside = createScreenSlot(() => props.aside);
  return (
    <EmbeddedScreen
      screenId={props.screenId}
      title={props.title}
      subtitle={props.subtitle}
      nested={props.nested}
      width={aside.present() ? 'full' : 'menu'}
      dataSet={{ component: 'GameReviewScreen', ...props.dataSet }}
    >
      <GameSessionLayout
        aside={aside.content()}
        status={props.timeline}
        actions={props.actions}
      >
        {props.children}
      </GameSessionLayout>
    </EmbeddedScreen>
  );
}
