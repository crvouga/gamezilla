import { present } from '@pkgs/assert-root-shared-ts/present';
import type { QueryRow } from './v2';

export type WriteCaptureBag = {
  readonly touch: (table: string) => void;
  readonly addIds: (table: string, rows: readonly QueryRow[]) => void;
  readonly addImages: (table: string, rows: readonly QueryRow[]) => void;
  readonly snapshot: () => WriteCaptureSnapshot;
};

export type WriteCaptureSnapshot = {
  readonly tables: readonly string[];
  readonly ids: Readonly<Record<string, readonly string[]>>;
  readonly images: Readonly<Record<string, readonly QueryRow[]>>;
};

function ensureIdSet(
  idSets: Map<string, Set<string>>,
  table: string
): Set<string> {
  let ids = idSets.get(table);
  if (ids === undefined) {
    ids = new Set();
    idSets.set(table, ids);
  }
  return ids;
}

function ensureImageMap(
  imageMaps: Map<string, Map<string, QueryRow>>,
  table: string
): Map<string, QueryRow> {
  let images = imageMaps.get(table);
  if (images === undefined) {
    images = new Map();
    imageMaps.set(table, images);
  }
  return images;
}

export function createWriteCaptureBag(): WriteCaptureBag {
  const tableSet = new Set<string>();
  const incompleteImages = new Set<string>();
  const idSets = new Map<string, Set<string>>();
  const imageMaps = new Map<string, Map<string, QueryRow>>();

  return {
    touch(table) {
      tableSet.add(table);
      incompleteImages.add(table);
      imageMaps.delete(table);
    },
    addIds(table, rows) {
      tableSet.add(table);
      incompleteImages.add(table);
      imageMaps.delete(table);
      const ids = ensureIdSet(idSets, table);
      for (const row of rows) {
        const id = row['id'];
        if (typeof id === 'string' && id.length > 0) ids.add(id);
      }
    },
    addImages(table, rows) {
      tableSet.add(table);
      const ids = ensureIdSet(idSets, table);
      const images = incompleteImages.has(table)
        ? undefined
        : ensureImageMap(imageMaps, table);
      for (const row of rows) {
        const id = row['id'];
        if (typeof id === 'string' && id.length > 0) {
          ids.add(id);
          if (images !== undefined) images.set(id, { ...row });
        }
      }
    },
    snapshot() {
      const tables = [...tableSet].sort();
      const ids: Record<string, string[]> = {};
      const images: Record<string, QueryRow[]> = {};
      for (const table of tables) {
        const idSet = idSets.get(table);
        if (idSet !== undefined && idSet.size > 0)
          ids[table] = [...idSet].sort();
        const img = imageMaps.get(table);
        if (img !== undefined && img.size > 0) {
          images[table] = [...img.keys()]
            .sort()
            .map((id) => ({ ...present(img.get(id), 'image row') }));
        }
      }
      return { tables, ids, images };
    },
  };
}
