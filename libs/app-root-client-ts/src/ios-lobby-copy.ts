export type IosLobbyLabels = {
  readonly empty: string | null;
  readonly hosting: string | null;
};

export function countValue(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value !== 'string') return 0;
  const parsed = Number(value.trim());
  return Number.isFinite(parsed) ? parsed : 0;
}

export function iosLobbyLabels(
  hosted: number,
  liveSpaces: number
): IosLobbyLabels {
  const safeHosted = hosted > 0 ? Math.floor(hosted) : 0;
  if (safeHosted <= 0 && liveSpaces <= 0) {
    return { empty: 'No spaces yet', hosting: null };
  }
  if (safeHosted === 1) return { empty: null, hosting: 'Hosting 1 space' };
  if (safeHosted > 1) {
    return {
      empty: null,
      hosting: `Hosting ${String(safeHosted)} spaces`,
    };
  }
  return { empty: null, hosting: null };
}
