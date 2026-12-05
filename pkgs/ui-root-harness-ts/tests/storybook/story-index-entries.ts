export type StoryIndexEntry = {
  id: string;
  type: string;
  importPath: string;
  tags: string[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isStoryIndexEntry(value: unknown): value is StoryIndexEntry {
  if (!isRecord(value)) return false;
  const tags = value['tags'];
  return (
    typeof value['id'] === 'string' &&
    typeof value['type'] === 'string' &&
    typeof value['importPath'] === 'string' &&
    Array.isArray(tags) &&
    tags.every((tag) => typeof tag === 'string')
  );
}

export type StoryIndex = { entries: Record<string, StoryIndexEntry> };

export function parseStoryIndex(index: unknown): StoryIndex {
  const entries = isRecord(index) ? index['entries'] : undefined;
  if (!isRecord(entries)) throw new Error('Storybook index has no entries');
  const parsed: Record<string, StoryIndexEntry> = {};
  for (const [key, entry] of Object.entries(entries)) {
    if (!isStoryIndexEntry(entry))
      throw new Error(`Storybook index entry ${key} is malformed`);
    parsed[key] = entry;
  }
  return { entries: parsed };
}
