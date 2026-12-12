import type { JSX } from '@solidjs/web';
import { createMemo, For } from 'solid-js';
import type { PathGridEndpoint } from '../path-grid-pointer';
import styles from './path-grid-board.module.css';

export function endpointLines(label: string): readonly string[] {
  if (label.length <= 4) return [label];
  const middle = label.length / 2;
  const spaces = [...label.matchAll(/ /g)].map((match) => match.index);
  const space = spaces.sort(
    (a, b) => Math.abs(a - middle) - Math.abs(b - middle)
  )[0];
  if (space !== undefined)
    return [label.slice(0, space), label.slice(space + 1)];
  const split = Math.ceil(middle);
  return [`${label.slice(0, split)}-`, label.slice(split)];
}

export function EndpointGlyph(props: {
  endpoint: PathGridEndpoint;
}): JSX.Element {
  const lines = createMemo(() => endpointLines(props.endpoint.label));
  return (
    <span
      class={styles['endpoint']}
      aria-hidden="true"
      data-tracing={String(props.endpoint.tracing === true)}
      data-shape={props.endpoint.label.length > 2 ? 'tag' : 'ring'}
      style={{
        '--endpoint-lines': lines().length,
        '--endpoint-columns': Math.max(...lines().map((line) => line.length)),
        '--endpoint-glyph': /^\d+$/.test(props.endpoint.label) ? 0.6 : 0.8,
      }}
    >
      <For each={lines()}>
        {(line) => <span class={styles['endpoint-line']}>{line}</span>}
      </For>
    </span>
  );
}
