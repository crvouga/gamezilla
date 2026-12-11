import { expect, test } from 'bun:test';
import { waitingStories } from '../storybook/waiting-stories';

const entry = (id: string, importPath = 'a.tsx') => ({
  id,
  type: 'story',
  importPath,
});

test('a loading story settles into every other story of its file', () => {
  expect(
    waitingStories([
      entry('home--loading'),
      entry('home--loading-more'),
      entry('home--ready'),
      entry('home--empty'),
      entry('other--ready', 'b.tsx'),
    ])
  ).toEqual([
    { id: 'home--loading', settlesInto: ['home--ready', 'home--empty'] },
    { id: 'home--loading-more', settlesInto: ['home--ready', 'home--empty'] },
  ]);
});

test('a story whose component is named for loading is not itself waiting', () => {
  expect(waitingStories([entry('loading--ready'), entry('x--ready')])).toEqual(
    []
  );
});
