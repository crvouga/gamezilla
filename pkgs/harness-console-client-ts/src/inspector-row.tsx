import { Divider } from '@pkgs/ui-root-client-ts/divider';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';

export function InspectorRow(props: {
  readonly label: string;
  readonly leading?: JSX.Element;
  readonly trailing?: JSX.Element;
  readonly secondary?: boolean;
}): JSX.Element {
  return (
    <StackVertical>
      <StackHorizontal align="center" gap="sm" paddingY="xs">
        {props.leading}
        <StackHorizontal grow>
          <P
            variant="mono"
            tone={props.secondary === true ? 'secondary' : 'default'}
            lines={1}
          >
            {props.label}
          </P>
        </StackHorizontal>
        {props.trailing}
      </StackHorizontal>
      <Divider />
    </StackVertical>
  );
}

export function InspectorSection(props: {
  readonly title: string;
  readonly children: JSX.Element;
}): JSX.Element {
  return (
    <StackVertical gap="xs">
      <P variant="footnote">{props.title}</P>
      <StackVertical>{props.children}</StackVertical>
    </StackVertical>
  );
}
