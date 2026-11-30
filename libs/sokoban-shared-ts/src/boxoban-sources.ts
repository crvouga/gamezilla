/**
 * The Boxoban levels the catalog is built from, pinned so a rebuild reads the
 * same bytes every time: a commit of the upstream repository and the SHA-256
 * of each file taken from it. Rights and attribution are in
 * `docs/SOKOBAN_SOURCES.md`.
 */
export const BOXOBAN_SOURCE = {
  name: 'Boxoban levels',
  repository: 'https://github.com/google-deepmind/boxoban-levels',
  commit: '78011d8c86ad423bfb2e1005012393b4c3c24409',
  license: 'Apache-2.0',
} as const;

export type BoxobanSet = {
  /** Path of the file inside the upstream repository. */
  readonly path: string;
  readonly sha256: string;
  /** Names the pack ids, and the titles its puzzles carry. */
  readonly key: 'unfiltered' | 'medium' | 'hard';
  readonly title: string;
  readonly description: string;
  /** The difficulty of each pack, easiest first: one pack per entry. */
  readonly difficulties: readonly string[];
};

export const BOXOBAN_PACK_SIZE = 64;

/** Every level of a file is examined; the proven ones are ranked and spread across the packs. */
export const BOXOBAN_SCAN = {
  examine: 1000,
  maxExpansions: 200_000,
} as const;

export const BOXOBAN_SETS: readonly BoxobanSet[] = [
  {
    path: 'unfiltered/valid/000.txt',
    sha256: '52cd811af721d69eef71a4e3cfc40cd4f635269a8e26d42ec017aa43af02b8a9',
    key: 'unfiltered',
    title: 'Boxoban unfiltered',
    description:
      'Four crates in a ten by ten room, generated at random and ordered by pushes.',
    difficulties: ['Easy', 'Easy', 'Medium'],
  },
  {
    path: 'medium/valid/000.txt',
    sha256: 'b30ccde2aeb8192a0b49e53a016fe744ae4a67eb01560b1d0bec251695e03e5b',
    key: 'medium',
    title: 'Boxoban medium',
    description:
      'Four crates in a ten by ten room, filtered to rooms that took a planner longer to solve.',
    difficulties: ['Medium', 'Medium', 'Hard'],
  },
  {
    path: 'hard/000.txt',
    sha256: 'c320e8b1f5a26be7a85dff18147a7decae3c5e765c38ff56e30ebf8551d331f4',
    key: 'hard',
    title: 'Boxoban hard',
    description:
      'Four crates in a ten by ten room, picked because planners often failed them.',
    difficulties: ['Hard', 'Expert', 'Expert'],
  },
];

export function boxobanFileUrl(set: Pick<BoxobanSet, 'path'>): string {
  return `https://raw.githubusercontent.com/google-deepmind/boxoban-levels/${BOXOBAN_SOURCE.commit}/${set.path}`;
}
