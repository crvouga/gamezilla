import { SPACE_STORY_VIEWPOINTS } from '@pkgs/space-ui-client-ts/fixtures/space-story-viewpoint';
import { BREAKPOINT_MIN_DESKTOP } from '@pkgs/ui-root-shared-ts/breakpoints';
import { viewports } from './preview-options';

type StoryEntry = {
  readonly id: string;
  readonly importPath: string;
  readonly tags?: readonly string[];
};

export function supportsStoryViewport(
  story: Pick<StoryEntry, 'tags'>,
  width: number
): boolean {
  return (
    !story.tags?.includes('viewport-desktop') || width >= BREAKPOINT_MIN_DESKTOP
  );
}

export type StoryGlobalsMatrix = Readonly<Record<string, readonly string[]>>;

const SPACE_GAMES = [
  'light-cycles',
  'chess',
  'hearts',
  'battleship',
  'word-tiles',
] as const;
const ONE_GAME = ['light-cycles'] as const;

function viewpointMatrix(
  games: readonly string[] = ONE_GAME
): StoryGlobalsMatrix {
  return { spaceGame: games, spaceViewpoint: SPACE_STORY_VIEWPOINTS };
}

export const storyGlobalsMatrices: Readonly<
  Record<string, StoryGlobalsMatrix>
> = {
  'space-choosing--screen': viewpointMatrix(),
  'space-setting-up--screen': viewpointMatrix(SPACE_GAMES),
  'space-in-game--screen': viewpointMatrix(SPACE_GAMES),
  'space-person-menu--viewpoint': viewpointMatrix(),
  'screens-space-home--viewpoint': viewpointMatrix(),
  'screens-space-device-control--viewpoint': viewpointMatrix(),
  'screens-spaces-members-viewpoint--viewpoint': viewpointMatrix(),
};

export function storyGlobalsCombinations(
  matrix: StoryGlobalsMatrix | undefined
): Readonly<Record<string, string>>[] {
  return Object.entries(matrix ?? {}).reduce<Record<string, string>[]>(
    (combinations, [name, values]) =>
      combinations.flatMap((combination) =>
        values.map((value) => ({ ...combination, [name]: value }))
      ),
    [{}]
  );
}

export function visualScenarios(story: StoryEntry) {
  const [component, name] = story.id.split('--');
  if (!component || !name)
    throw new Error(`Malformed Storybook story id: ${story.id}`);
  const phone = Number.parseInt(viewports.phone.styles.width, 10);
  const desktop = Number.parseInt(viewports.desktop.styles.width, 10);
  const tablet = Number.parseInt(viewports.tablet.styles.width, 10);
  const responsive =
    /^(templates|layouts|screens)-/.test(story.id) ||
    story.tags?.includes('viewport-responsive');
  const widths = responsive ? [phone, desktop] : [phone];
  const heights: Record<number, number> = {
    [phone]: Number.parseInt(viewports.phone.styles.height, 10),
    [tablet]: Number.parseInt(viewports.tablet.styles.height, 10),
    [desktop]: Number.parseInt(viewports.desktop.styles.height, 10),
  };
  const native = story.tags?.includes('viewport-native-height') === true;
  if (story.id.startsWith('layouts-appframe')) widths.push(tablet);
  return widths
    .filter((width) => supportsStoryViewport(story, width))
    .flatMap((width) =>
      storyGlobalsCombinations(storyGlobalsMatrices[story.id]).map(
        (globals) => ({ width, globals })
      )
    )
    .map(({ width, globals }) => {
      const suffix = [
        width === 390 ? '' : `-${width}`,
        ...Object.values(globals).map((value) => `-${value}`),
      ].join('');
      return {
        width,
        suffix,
        globals,
        height: native
          ? (heights[width] ?? heights[phone] ?? 844)
          : (heights[phone] ?? 844),
      };
    });
}
