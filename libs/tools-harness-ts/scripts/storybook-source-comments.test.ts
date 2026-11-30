import { expect, test } from 'bun:test';
import { sourceCommentViolations } from './source-comments';

test('Storybook reads public components and their composed props', () => {
  const module = [
    'type Palette = { /** private */ color: string };',
    'type Size = {',
    '  /** Size in columns. */ width: number;',
    '};',
    'export type BoardProps = Size & {',
    '  /** Visible title. */ title: string;',
    '};',
    '/** Show a board. */',
    'export function Board(props: BoardProps): JSX.Element {',
    '  /** internal */ const padding = 2;',
    '  return <View>{props.title}</View>;',
    '}',
  ].join('\n');
  const findings = sourceCommentViolations(
    'pkgs/board-client-ts/src/board.tsx',
    module
  );
  expect(findings.map((finding) => Number(finding.split(':')[1]))).toEqual([
    1, 10,
  ]);
});

test('CSF exports carry descriptions that local preview helpers cannot carry', () => {
  const csf = [
    '/** Render a helper. */',
    'const Helper = () => <View />;',
    '/** Choose a difficulty. */',
    'export const Interactive: Story = {};',
  ].join('\n');
  const path = 'pkgs/board-client-ts/src/board.stories.tsx';
  expect(sourceCommentViolations(path, csf)).toEqual([
    expect.stringContaining(path + ':1:1'),
  ]);
  expect(
    sourceCommentViolations(path.replace('.stories.', '.example.'), csf)
  ).toHaveLength(2);
});
