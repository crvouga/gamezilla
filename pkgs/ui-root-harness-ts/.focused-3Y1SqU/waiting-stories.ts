export const WAITING_STORY =
  /(?:^|-)(?:loading|downloading|reading|fetching|connecting|checking)(?:-|$)/;

type StoryEntry = {
  readonly id: string;
  readonly type: string;
  readonly importPath: string;
  readonly tags?: readonly string[] | undefined;
};

const SETTLES_ELSEWHERE = 'settles-elsewhere';

export type WaitingStory = {
  readonly id: string;
  readonly settlesInto: readonly string[];
};

function isWaiting(id: string): boolean {
  return WAITING_STORY.test(id.split('--')[1] ?? '');
}

export function waitingStories(
  entries: readonly StoryEntry[]
): readonly WaitingStory[] {
  const stories = entries.filter((entry) => entry.type === 'story');
  return stories
    .filter(
      (story) =>
        isWaiting(story.id) && story.tags?.includes(SETTLES_ELSEWHERE) !== true
    )
    .map((story) => ({
      id: story.id,
      settlesInto: stories
        .filter(
          (other) =>
            other.importPath === story.importPath && !isWaiting(other.id)
        )
        .map((other) => other.id),
    }))
    .filter((story) => story.settlesInto.length > 0);
}
