import {
  byDifficulty,
  parseBoxobanFile,
  scanBoxobanLevels,
  spreadEvenly,
} from './boxoban-import';
import {
  BOXOBAN_PACK_SIZE,
  BOXOBAN_SCAN,
  BOXOBAN_SETS,
  BOXOBAN_SOURCE,
  type BoxobanSet,
} from './boxoban-sources';

export type BoxobanCatalogPack = {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly difficulty: string;
  readonly puzzles: readonly {
    readonly id: string;
    readonly title: string;
    readonly board: string;
    readonly solution: string;
  }[];
};

/** `catalog/boxoban.json`: the packs and exactly which upstream bytes they came from. */
export type BoxobanCatalogFile = {
  readonly format: 1;
  readonly source: typeof BOXOBAN_SOURCE & {
    readonly files: readonly {
      readonly path: string;
      readonly sha256: string;
      readonly examined: number;
      readonly proven: number;
      readonly kept: number;
    }[];
  };
  readonly packs: readonly BoxobanCatalogPack[];
};

function packsOf(
  set: BoxobanSet,
  kept: readonly { board: string; solution: string }[]
): BoxobanCatalogPack[] {
  return set.difficulties.map((difficulty, index) => {
    const id = `sokoban-boxoban-${set.key}-${index + 1}`;
    const slice = kept.slice(
      index * BOXOBAN_PACK_SIZE,
      (index + 1) * BOXOBAN_PACK_SIZE
    );
    return {
      id,
      title: `${set.title} ${index + 1}`,
      description: set.description,
      difficulty,
      puzzles: slice.map((puzzle, position) => ({
        id: `${id}-${String(position + 1).padStart(2, '0')}`,
        title: `${set.title.replace('Boxoban ', '')} ${
          index * BOXOBAN_PACK_SIZE + position + 1
        }`,
        board: puzzle.board,
        solution: puzzle.solution,
      })),
    };
  });
}

/**
 * Build the whole catalog from the pinned files' text. `taken` holds boards
 * other packs already ship, which are never repeated. Pure and deterministic:
 * the same files give the same catalog byte for byte.
 */
export function buildBoxobanCatalog(
  texts: ReadonlyMap<string, string>,
  taken: ReadonlySet<string>
): BoxobanCatalogFile {
  const used = new Set(taken);
  const files: BoxobanCatalogFile['source']['files'][number][] = [];
  const packs: BoxobanCatalogPack[] = [];
  for (const set of BOXOBAN_SETS) {
    const text = texts.get(set.path);
    if (text === undefined) throw new Error(`Missing Boxoban file ${set.path}`);
    const scan = scanBoxobanLevels(parseBoxobanFile(text), used, {
      pool: Number.POSITIVE_INFINITY,
      ...BOXOBAN_SCAN,
    });
    const wanted = set.difficulties.length * BOXOBAN_PACK_SIZE;
    if (scan.solved.length < wanted)
      throw new Error(
        `${set.path}: only ${scan.solved.length} of ${wanted} levels were proven`
      );
    const kept = spreadEvenly(scan.solved.toSorted(byDifficulty), wanted);
    for (const level of kept) used.add(level.board);
    files.push({
      path: set.path,
      sha256: set.sha256,
      examined: scan.examined,
      proven: scan.solved.length,
      kept: kept.length,
    });
    packs.push(...packsOf(set, kept));
  }
  return { format: 1, source: { ...BOXOBAN_SOURCE, files }, packs };
}
