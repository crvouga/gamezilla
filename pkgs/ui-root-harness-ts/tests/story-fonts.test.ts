import { expect, test } from 'bun:test';
import { loadStoryFonts, type StoryFontSet } from '../storybook/story-fonts';

function registeredFonts(load: StoryFontSet['load']): StoryFontSet {
  return {
    [Symbol.iterator]: function* () {
      yield { family: '"Fredoka Variable"', weight: '300 700' };
      yield { family: '"Nunito Sans Variable"', weight: '200 1000' };
      yield { family: 'Google Sans', weight: '500' };
    },
    load,
    ready: Promise.resolve(),
  };
}

test('an already-resolved fonts.ready cannot bypass explicit face loads', async () => {
  const held = Promise.withResolvers<Pick<FontFace, 'status'>[]>();
  const requested: string[] = [];
  const fonts = registeredFonts((font) => {
    requested.push(font);
    return held.promise;
  });
  let finished = false;
  const loading = loadStoryFonts(fonts).then(() => {
    finished = true;
  });
  await Promise.resolve();
  expect(finished).toBe(false);
  expect(requested).toEqual([
    '600 16px "Fredoka Variable"',
    '400 16px "Nunito Sans Variable"',
    '600 16px "Nunito Sans Variable"',
    '700 16px "Nunito Sans Variable"',
    '500 16px "Google Sans"',
  ]);
  held.resolve([{ status: 'loaded' }]);
  await loading;
  expect(finished).toBe(true);
});

test('missing CSS registration rejects rather than accepting an empty font set', async () => {
  const fonts = registeredFonts(() => Promise.resolve([]));
  Object.assign(fonts, { [Symbol.iterator]: function* () {} });
  const result: unknown = await loadStoryFonts(fonts).catch(
    (error: unknown) => error
  );
  expect(result).toBeInstanceOf(Error);
  expect(String(result)).toContain('not registered');
});

test('an empty load result rejects rather than silently using fallback copy', async () => {
  const result: unknown = await loadStoryFonts(
    registeredFonts(() => Promise.resolve([]))
  ).catch((error: unknown) => error);
  expect(result).toBeInstanceOf(Error);
  expect(String(result)).toContain('did not load');
});

test('font network failures propagate to the native Storybook loader', async () => {
  const failure = new Error('font response failed');
  const result: unknown = await loadStoryFonts(
    registeredFonts(() => Promise.reject(failure))
  ).catch((error: unknown) => error);
  expect(result).toBe(failure);
});
