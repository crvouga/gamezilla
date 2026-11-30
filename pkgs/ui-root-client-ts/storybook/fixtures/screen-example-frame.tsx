import type { JSX } from '@solidjs/web';
import { ExampleRoot } from './example-root';

export function ScreenExampleFrame(props: {
  children: JSX.Element;
}): JSX.Element {
  return <ExampleRoot bounded>{props.children}</ExampleRoot>;
}
