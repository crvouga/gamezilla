/**
 * Preview imports the production font CSS before this loader runs. Reject a
 * missing registration: fonts.ready alone can resolve before any face exists.
 * Keep failures native to Storybook; never mark the canvas successful here.
 */

/** Every face and weight the design system paints. */
export const STORY_FONTS = [
  { family: 'Fredoka Variable', weight: '600' },
  { family: 'Nunito Sans Variable', weight: '400' },
  { family: 'Nunito Sans Variable', weight: '600' },
  { family: 'Nunito Sans Variable', weight: '700' },
] as const;

/** Whether a registered `font-weight` (`600` or a variable `300 700`) covers `weight`. */
function covers(registered: string, weight: string): boolean {
  const [low, high = low] = registered.split(/\s+/).map(Number);
  const value = Number(weight);
  return low !== undefined && value >= low && value <= high;
}

export async function loadStoryFonts(fonts: FontFaceSet): Promise<void> {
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
