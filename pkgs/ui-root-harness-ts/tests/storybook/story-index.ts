import { readFileSync } from 'node:fs';

export type StoryIndexEntry = {
  readonly id: string;
  readonly type: string;
  readonly importPath: string;
  readonly tags: readonly string[];
};

export type StoryIndex = {
  readonly entries: Readonly<Record<string, StoryIndexEntry>>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function storyIndexEntryOf(value: unknown): StoryIndexEntry | undefined {
  if (!isRecord(value)) return undefined;
  const { id, type, importPath, tags } = value;
  if (!isString(id) || !isString(type) || !isString(importPath))
    return undefined;
  const tagNames = Array.isArray(tags) ? tags.filter(isString) : [];
  return { id, type, importPath, tags: tagNames };
}

export function parseStoryIndex(text: string): StoryIndex {
  const parsed: unknown = JSON.parse(text);
  if (!isRecord(parsed) || !isRecord(parsed['entries']))
    throw new Error('Malformed Storybook index: no entries object');
  const entries: Record<string, StoryIndexEntry> = {};
  for (const [storyId, value] of Object.entries(parsed['entries'])) {
    const entry = storyIndexEntryOf(value);
    if (entry) entries[storyId] = entry;
  }
  return { entries };
}

export function readStoryIndex(path: URL): StoryIndex {
  return parseStoryIndex(readFileSync(path, 'utf8'));
}
