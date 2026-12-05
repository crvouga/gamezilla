import { decodeNumberlinkDefinition } from './numberlink-definition';
import { solveNumberlink } from './numberlink-solver';
import {
  boardSymmetryKey,
  type ImportedLevel,
  importedLevelSolves,
  importTsunagiLevel,
  parseTsunagiLevels,
  spellsBannedWord,
  spreadEvenly,
  type TsunagiLevel,
} from './tsunagi-import';
import {
  TSUNAGI_PACK_SIZE,
  TSUNAGI_SIZES,
  TSUNAGI_SOURCE,
  type TsunagiSize,
} from './tsunagi-sources';

export type TsunagiCatalogPack = {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly difficulty: string;
  readonly puzzles: readonly {
    readonly id: string;
    readonly board: string;
    readonly solution: string;
  }[];
};

export type TsunagiCatalogFile = {
  readonly format: 1;
  readonly source: typeof TSUNAGI_SOURCE & {
    readonly files: readonly {
      readonly path: string;
      readonly sha256: string;
      readonly levels: number;
      readonly plain: number;
      readonly kept: number;
    }[];
  };
  readonly packs: readonly TsunagiCatalogPack[];
};

const UNIQUENESS_CELLS = 49;

function hasSecondAnswer(level: ImportedLevel, cells: number): boolean {
  if (cells > UNIQUENESS_CELLS) return false;
  const board = decodeNumberlinkDefinition(level.board);
  if (!board.valid) return true;
  const result = solveNumberlink(board.value, {
    maxNodes: 200_000,
    checkUniqueness: true,
  });
  return result.status === 'solved' && result.uniqueness === 'multiple';
}

function plainLevelKey(
  imported: ImportedLevel | null,
  size: number,
  used: ReadonlySet<string>
): string | null {
  if (imported === null) return null;
  const key = boardSymmetryKey(imported.board);
  if (key === null || used.has(key)) return null;
  if (
    spellsBannedWord(imported) ||
    !importedLevelSolves(imported) ||
    hasSecondAnswer(imported, size * size)
  )
    return null;
  return key;
}

function plainLevelsOf(
  size: number,
  levels: readonly TsunagiLevel[],
  used: Set<string>
): ImportedLevel[] {
  const plain: ImportedLevel[] = [];
  for (const level of levels) {
    const imported = importTsunagiLevel(size, level);
    const key = plainLevelKey(imported, size, used);
    if (imported === null || key === null) continue;
    used.add(key);
    plain.push(imported);
  }
  return plain;
}

function textOf(texts: ReadonlyMap<string, string>, path: string): string {
  const text = texts.get(path);
  if (text === undefined) throw new Error(`Missing Tsunagi file ${path}`);
  return text;
}

function packOf(
  file: TsunagiSize,
  kept: readonly ImportedLevel[]
): TsunagiCatalogPack {
  return {
    id: `numberlink-tsunagi-${file.size}x${file.size}`,
    title: `Tsunagi ${file.size}×${file.size}`,
    description: `${file.size} by ${file.size} boards with one answer each, easiest first.`,
    difficulty: file.difficulty,
    puzzles: kept.map((level, index) => ({
      id: String(index + 1).padStart(2, '0'),
      ...level,
    })),
  };
}

export function buildTsunagiCatalog(
  texts: ReadonlyMap<string, string>,
  taken: ReadonlySet<string>
): TsunagiCatalogFile {
  const used = new Set(taken);
  const files: TsunagiCatalogFile['source']['files'][number][] = [];
  const packs: TsunagiCatalogPack[] = [];
  for (const file of TSUNAGI_SIZES) {
    const levels = parseTsunagiLevels(textOf(texts, file.path));
    const plain = plainLevelsOf(file.size, levels, used);
    if (plain.length < TSUNAGI_PACK_SIZE)
      throw new Error(
        `${file.path}: only ${plain.length} plain levels were usable`
      );
    const kept = spreadEvenly(plain, TSUNAGI_PACK_SIZE);
    files.push({
      path: file.path,
      sha256: file.sha256,
      levels: levels.length,
      plain: plain.length,
      kept: kept.length,
    });
    packs.push(packOf(file, kept));
  }
  return { format: 1, source: { ...TSUNAGI_SOURCE, files }, packs };
}
