import type { PongState } from '@libs/pong-shared-ts/pong-state';
import { H3 } from '@pkgs/ui-root-client-ts/heading';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { createMemo } from 'solid-js';

export function useCourtScore(read: () => PongState['score']) {
  const left = createMemo(() => read().left);
  const right = createMemo(() => read().right);
  const score = {
    get left() {
      return left();
    },
    get right() {
      return right();
    },
  };
  const digits = createMemo(() => ({
    first: String(left()),
    second: String(right()),
  }));
  return { score, digits };
}

export function Scoreline(props: {
  score: PongState['score'];
  testId: string;
}): JSX.Element {
  return (
    <StackHorizontal
      gap="md"
      align="center"
      justify="center"
      paddingY="md"
      aria-hidden
      testId={`${props.testId}-scoreline`}
    >
      <H3 size="displayXl" numeral>
        {props.score.left}
      </H3>
      <Text variant="rowTitle" tone="secondary">
        –
      </Text>
      <H3 size="displayXl" numeral>
        {props.score.right}
      </H3>
    </StackHorizontal>
  );
}
