/**
 * The Tsunagi levels the imported catalog is built from, pinned so a rebuild
 * reads the same bytes every time: a commit of the upstream repository and
 * the SHA-256 of each level file taken from it. Rights and attribution are
 * in `docs/NUMBERLINK_SOURCES.md`.
 */
export const TSUNAGI_SOURCE = {
  name: 'Tsunagi',
  repository: 'https://github.com/johnmorrisdotca/tsunagi',
  commit: 'dce56fa4e72ce006d2e259d1a5db7d51dce8b7ca',
  license: 'MIT',
} as const;

export type TsunagiSize = {
  /** Cells on each side of the square board. */
  readonly size: number;
  /** Path of the level file inside the upstream repository. */
  readonly path: string;
  readonly sha256: string;
  readonly difficulty: string;
};

export const TSUNAGI_PACK_SIZE = 32;

export const TSUNAGI_SIZES: readonly TsunagiSize[] = [
  [
    4,
    '2e6cd90b8747751f9d3ba8557279c60d9949af7b18178b2b2fc9e0173432dec1',
    'Beginner',
  ],
  [
    5,
    'a9fe04731c0d6200623f2882de8aa07f7c4eedea1036571ad9d1e7c75e90823f',
    'Beginner',
  ],
  [
    6,
    'f391ba670e631a27f76cef968fbcc1b8ffebd90e0d50a7dffe93246491fc9c5a',
    'Easy',
  ],
  [
    7,
    'bd95e79700a27ad9455e6ed2243b3039635e95bc3b0846340a538a821e886356',
    'Easy',
  ],
  [
    8,
    'e9ecae05d28f7e7bce6196cc18054b022402186709bbf24b9420ddb50ea5cfd3',
    'Medium',
  ],
  [
    9,
    '41f5dfd4b658ead2a430951ce23819e734d7fd3020bbe7f874d449d710ba34bc',
    'Medium',
  ],
  [
    10,
    '67058cbcd9eb8c9f819f03992705667d64ffdef691e5761880e7e92f50ec886a',
    'Hard',
  ],
  [
    11,
    'bc0934ccc7bb609526ff1f8693a521f109e8d305d4a693bfb59743d1fe81099e',
    'Hard',
  ],
  [
    12,
    '14ff7ef4481727c9b17660a30296d2337e12967ac5bd94c2a5cc74de7b8d3ef5',
    'Expert',
  ],
  [
    13,
    '0bd02c9edb1bd4be0bcb5fa2efb241c2a6d743ad6dc74137711321387079b656',
    'Expert',
  ],
  [
    14,
    'ddf8a0bce148481536e89945de6b2f8613b45f341a21734b4c86600cbbe44c93',
    'Master',
  ],
  [
    15,
    'b9a80763b9ed17fdfefba3a7c23254d5a87a15471dfde10399aa1d1a5606fdf9',
    'Master',
  ],
].map(([size, sha256, difficulty]) => ({
  size: size as number,
  path: `src/levels/size${size}.data.ts`,
  sha256: sha256 as string,
  difficulty: difficulty as string,
}));

export function tsunagiFileUrl(file: Pick<TsunagiSize, 'path'>): string {
  return `https://raw.githubusercontent.com/johnmorrisdotca/tsunagi/${TSUNAGI_SOURCE.commit}/${file.path}`;
}
