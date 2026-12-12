import type { SokobanPosition } from '@libs/sokoban-shared-ts/sokoban-types';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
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

export function SokobanRefusal(props: {
  readonly feedback: SokobanFeedback;
}): JSX.Element {
  const words = useSokobanWords();
  return (
    <Switch>
      <Match when={props.feedback?.kind === 'overflow'}>
        <P
          role="status"
          variant="caption"
          tone="default"
          dataSet={{ testid: 'sokoban-saving', state: 'full' }}
        >
          <Trans>Not added: four moves waiting.</Trans>
        </P>
      </Match>
      <Match when={props.feedback?.kind === 'refusal' && props.feedback}>
        {(refused) => (
          <P
            role="status"
            variant="caption"
            tone="default"
            dataSet={{
              testid: 'sokoban-refusal',
              'warehouse-blocked': 'true',
              code: refused().code,
            }}
          >
            {words.refusal(refused().code, refused().message)}
          </P>
        )}
      </Match>
    </Switch>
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
