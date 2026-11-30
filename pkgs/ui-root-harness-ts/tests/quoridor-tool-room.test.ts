import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// regression: quoridor-tablet-board-clips-tools — at 768x1024 the fixed
// stage sized the Quoridor board for its tool rows as 44px controls less
// half a rem, but each row also takes the 4px gap above it: three rows
// (mode, picker, Place and Cancel) drew 144px under a board budgeted 124px,
// so the board's box scrolled 20px and the board was cut at its top.
test('the Quoridor board leaves each tool row a control and its gap', () => {
  const css = readFileSync(
    join(
      import.meta.dirname,
      '../../ui-root-client-ts/src/cell-grid-board/cell-grid-board-quoridor.module.css'
    ),
    'utf8'
  ).replace(/\s+/g, ' ');
  // Precise coordinates also reserve a row for wrapped guidance.
  for (const rows of [2, 4])
    expect(css).toContain(
      `--under: calc((var(--ui-control-size-md) + var(--ui-space-1)) * ${rows});`
    );
  expect(css).toContain(
    'calc(100cqb - var(--quoridor-tool-room, var(--under)))'
  );
});
