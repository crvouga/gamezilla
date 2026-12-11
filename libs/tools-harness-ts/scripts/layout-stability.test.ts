import { expect, test } from 'bun:test';
import { layoutStabilityViolations } from './layout-stability';

const screen = (body: string) => [
  { path: 'libs/x-client-ts/src/x-screen.tsx', text: body },
];

test('a Show that draws nothing until the data settles is refused', () => {
  const found = layoutStabilityViolations(
    screen(
      'export const A = () => <Show when={!rows.isLoading()}><List /></Show>;'
    )
  );
  expect(found).toHaveLength(1);
  expect(found[0]).toContain('x-screen.tsx:1');
});

test('a Show with a placeholder is accepted', () => {
  expect(
    layoutStabilityViolations(
      screen(
        'export const A = () => <Show when={!rows.isLoading()} fallback={<LoadingState />}><List /></Show>;'
      )
    )
  ).toEqual([]);
});

test('a null fallback is the same as none', () => {
  expect(
    layoutStabilityViolations(
      screen(
        'export const A = () => <Show when={!loading()} fallback={null}><List /></Show>;'
      )
    )
  ).toHaveLength(1);
});

test('a Show that waits on a ready signal is judged the same way', () => {
  expect(
    layoutStabilityViolations(
      screen(
        'export const A = () => <Show when={paintReady() && mode()}><List /></Show>;'
      )
    )
  ).toHaveLength(1);
});

test('a conditional or && that draws nothing while pending is refused', () => {
  const text = [
    'export const A = () => isLoading() ? null : <List />;',
    'export const B = () => !isLoading() && <List />;',
    'export const C = () => hydrated() ? <List /> : undefined;',
  ].join('\n');
  expect(layoutStabilityViolations(screen(text))).toHaveLength(3);
});

test('a conditional that draws a placeholder is accepted', () => {
  expect(
    layoutStabilityViolations(
      screen(
        'export const A = () => isLoading() ? <LoadingState /> : <List />;'
      )
    )
  ).toEqual([]);
});

test('a component that returns nothing while pending is refused', () => {
  const text =
    'export function A() {\n  if (isLoading()) return null;\n  return <List />;\n}';
  expect(layoutStabilityViolations(screen(text))).toHaveLength(1);
});

test('a hook that returns nothing while pending is not a component', () => {
  const text =
    'export function useA() {\n  if (isLoading()) return null;\n  return rows();\n}';
  expect(layoutStabilityViolations(screen(text))).toEqual([]);
});

test('a Show on an ordinary condition is accepted', () => {
  expect(
    layoutStabilityViolations(
      screen('export const A = () => <Show when={open()}><Sheet /></Show>;')
    )
  ).toEqual([]);
});

test('stories and tests are not product screens', () => {
  expect(
    layoutStabilityViolations([
      {
        path: 'libs/x-client-ts/src/x.stories.tsx',
        text: 'export const A = () => <Show when={!loading()}><List /></Show>;',
      },
    ])
  ).toEqual([]);
});

test('a query availability compared by hand is refused outside the engine', () => {
  const text = "export const A = (r) => r.availability === 'reading' ? 1 : 2;";
  expect(layoutStabilityViolations(screen(text))).toHaveLength(1);
  expect(
    layoutStabilityViolations([
      { path: 'pkgs/sync-engine-snapshots-client-ts/src/x.ts', text },
    ])
  ).toEqual([]);
});

test('a local alias of a pending signal is followed', () => {
  const text = [
    'export function A(props) {',
    '  const settled = () => !hand.isLoading() && !props.setup.isLoading();',
    '  return <Show when={settled() && props.game()}><Board /></Show>;',
    '}',
  ].join('\n');
  expect(layoutStabilityViolations(screen(text))).toHaveLength(1);
});

test('an alias built with createMemo is followed through several steps', () => {
  const text = [
    'export function A() {',
    '  const answered = createMemo(() => !receiptsLoading());',
    '  const ready = () => answered();',
    '  return <Show when={ready()}><Board /></Show>;',
    '}',
  ].join('\n');
  expect(layoutStabilityViolations(screen(text))).toHaveLength(1);
});

test('any name that ends in a loading word is a pending signal', () => {
  expect(
    layoutStabilityViolations(
      screen(
        'export const A = () => <Show when={!searchingLoading()}><List /></Show>;'
      )
    )
  ).toHaveLength(1);
});

test('an action flag is not a pending signal', () => {
  expect(
    layoutStabilityViolations(
      screen(
        'export const A = (props) => <Show when={!props.pending}><Button /></Show>;'
      )
    )
  ).toEqual([]);
});

test('an overlay takes no room in the page, so it may wait for its data', () => {
  expect(
    layoutStabilityViolations(
      screen(
        'export const A = () => <Show when={!loading()}><SignInModal visible /></Show>;'
      )
    )
  ).toEqual([]);
  expect(
    layoutStabilityViolations(
      screen(
        'export const A = () => <Show when={!loading()}><SignInModal visible /><List /></Show>;'
      )
    )
  ).toHaveLength(1);
});

test('no component excuses a region that draws nothing', () => {
  expect(
    layoutStabilityViolations(
      screen(
        'export const A = () => <Show when={!loading()} fallback={null}><List data-allow-layout-shift /></Show>;'
      )
    )
  ).toHaveLength(1);
});
