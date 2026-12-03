import type { SokobanPosition } from '@libs/sokoban-shared-ts/sokoban-types';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import { ToastStack } from '@pkgs/ui-root-client-ts/toast-stack';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { Match, Show, Switch } from 'solid-js';
import { useSokobanWords } from './use-sokoban-words';

export type SokobanFeedback =
  | { readonly kind: 'overflow' }
  | {
      readonly kind: 'refusal';
      readonly code: string;
      readonly message: string;
    }
  | null;

/**
 * What a move that did not happen says: a refused move's reason (the way is
 * blocked, a crate cannot move) or a full queue of waiting moves, as an
 * alert floating over the screen until the next move, so neither the board
 * nor the pad ever moves for it.
 */
export function SokobanRefusal(props: {
  readonly feedback: SokobanFeedback;
}): JSX.Element {
  const words = useSokobanWords();
  return (
    <ToastStack placement="bottom">
      <Switch>
        <Match when={props.feedback?.kind === 'overflow'}>
          <Notice tone="warning">
            <P
              role="status"
              variant="label"
              dataSet={{ testid: 'sokoban-saving', state: 'full' }}
            >
              <Trans>Not added: four moves waiting.</Trans>
            </P>
          </Notice>
        </Match>
        <Match when={props.feedback?.kind === 'refusal' && props.feedback}>
          {(refused) => (
            <Notice tone="warning">
              <P
                role="status"
                variant="label"
                dataSet={{ testid: 'sokoban-refusal', code: refused().code }}
              >
                {words.refusal(refused().code, refused().message)}
              </P>
            </Notice>
          )}
        </Match>
      </Switch>
    </ToastStack>
  );
}

/**
 * The announcement for assistive technology when the last crate lands on a
 * goal. It shows nothing and takes no room; the screen celebrates.
 */
export function SokobanLive(props: {
  readonly position: SokobanPosition;
  readonly complete: boolean;
}): JSX.Element {
  return (
    <VisuallyHidden
      role="status"
      testId="sokoban-counts"
      dataSet={{
        moves: String(props.position.moves),
        pushes: String(props.position.pushes),
        solved: String(props.complete),
      }}
    >
      <Show when={props.complete}>
        <Text variant="inherit" testId="sokoban-solved">
          <Trans>All crates are on goals</Trans>
        </Text>
      </Show>
    </VisuallyHidden>
  );
}
