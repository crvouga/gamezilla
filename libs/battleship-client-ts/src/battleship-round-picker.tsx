import {
  POWERS,
  type Power,
  type Round,
} from '@libs/battleship-shared-ts/battleship-rounds';
import { t } from '@lingui/core/macro';
import { SegmentedControl } from '@pkgs/ui-root-client-ts/segmented-control';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';

function help(round: Round, left: number): string {
  switch (round) {
    case 'pulse':
      return t`Center + four neighbors · one use`;
    case 'column':
      return t`Three down · one use`;
    case 'row':
      return t`Three across · one use`;
    case 'single':
      if (left === 1) return t`Single is unlimited · 1 power-up left`;
      return left
        ? t`Single is unlimited · ${left} power-ups left`
        : t`Power-ups spent · single rounds only`;
  }
}

export function RoundPicker(props: {
  readonly testId: string;
  readonly round: Round;
  readonly spent: readonly Power[];
  readonly select: (round: Round) => void;
  readonly disabled: boolean;
}): JSX.Element {
  const available = () =>
    POWERS.filter((power) => !props.spent.includes(power));
  const labels: Record<Power, string> = {
    row: t`Row`,
    column: t`Column`,
    pulse: t`Pulse`,
  };
  return (
    <StackVertical align="center" gap="xs">
      <SegmentedControl<Round>
        aria-label={t`Round type`}
        dataSet={{
          'battleship-rounds': 'true',
          testid: `${props.testId}-round`,
        }}
        segments={[
          { key: 'single', label: t`Single` },
          ...POWERS.map((key) => ({
            key,
            label: labels[key],
            get disabled() {
              return props.spent.includes(key);
            },
          })),
        ]}
        selected={props.round}
        disabled={props.disabled}
        onSelect={props.select}
      />

      <P variant="caption" role="status" aria-live="polite">
        {help(props.round, available().length)}
      </P>
    </StackVertical>
  );
}
