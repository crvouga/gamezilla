export type StoryFontSet = Iterable<Pick<FontFace, 'family' | 'weight'>> & {
  load: (font: string) => Promise<readonly Pick<FontFace, 'status'>[]>;
  ready: PromiseLike<unknown>;
};

export const STORY_FONTS = [
  { family: 'Fredoka Variable', weight: '600' },
  { family: 'Nunito Sans Variable', weight: '400' },
  { family: 'Nunito Sans Variable', weight: '600' },
  { family: 'Nunito Sans Variable', weight: '700' },
  { family: 'Google Sans', weight: '500' },
] as const;

function covers(registered: string, weight: string): boolean {
  const [low = Number.NaN, high = low] = registered.split(/\s+/).map(Number);
  const value = Number(weight);
  return value >= low && value <= high;
}

export async function loadStoryFonts(fonts: StoryFontSet): Promise<void> {
  const registered = [...fonts];
  for (const { family, weight } of STORY_FONTS) {
    if (
      !registered.some(
        (face) =>
          face.family.replaceAll('"', '') === family &&
          covers(face.weight, weight)
      )
    )
      throw new Error(`Storybook font ${family} ${weight} is not registered`);
  }
  await Promise.all(
    STORY_FONTS.map(async ({ family, weight }) => {
      const faces = await fonts.load(`${weight} 16px "${family}"`);
      if (faces.length === 0 || faces.some((face) => face.status !== 'loaded'))
        throw new Error(`Storybook font ${family} ${weight} did not load`);
    })
  );
  await fonts.ready;
}
