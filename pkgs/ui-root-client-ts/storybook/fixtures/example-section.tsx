import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Surface } from '@pkgs/ui-root-client-ts/surface';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';

export function ExampleSection(props: {
  title: string;
  children: JSX.Element;
}): JSX.Element {
  return (
    <StackVertical gap="sm">
      <P variant="footnote" tone="secondary">
        {props.title}
      </P>
      {props.children}
    </StackVertical>
  );
}

export function ExampleTile(props: {
  label: string;
  tall?: boolean | undefined;
  grow?: boolean | undefined;
}): JSX.Element {
  return (
    <Surface
      tone="tint-subtle"
      radius="sm"
      paddingX="sm"
      paddingY={props.tall === true ? 'lg' : 'xs'}
      grow={props.grow}
      align="center"
      justify="center"
    >
      <Text variant="footnote" tone="tint">
        {props.label}
      </Text>
    </Surface>
  );
}
