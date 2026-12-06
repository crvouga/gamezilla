import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import './connection-layout.css';

export function ConnectionValue(props: {
  readonly value: string;
  readonly trailing?: JSX.Element;
}): JSX.Element {
  return (
    <StackHorizontal
      align="center"
      gap="sm"
      dataSet={{ 'connection-value': '' }}
    >
      <Text
        variant="inherit"
        tone="secondary"
        align="start"
        lines={1}
        dataSet={{ 'connection-value-label': '' }}
      >
        {props.value}
      </Text>
      {props.trailing}
    </StackHorizontal>
  );
}
