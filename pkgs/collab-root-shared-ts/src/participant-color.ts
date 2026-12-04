const PARTICIPANT_SLOTS = 8;

export type ParticipantColor = {
  readonly css: string;
  readonly paletteIndex: number;
};

function hashKey(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function colorAt(index: number): ParticipantColor {
  const paletteIndex =
    ((index % PARTICIPANT_SLOTS) + PARTICIPANT_SLOTS) % PARTICIPANT_SLOTS;
  return {
    css: `var(--ui-color-player${paletteIndex + 1})`,
    paletteIndex,
  };
}

export function resolveParticipantColor(key: string): ParticipantColor {
  return colorAt(hashKey(key));
}

function findFreeSlot(preferred: number, used: ReadonlySet<number>): number {
  if (!used.has(preferred) || used.size >= PARTICIPANT_SLOTS) {
    return preferred;
  }
  for (let step = 1; step < PARTICIPANT_SLOTS; step++) {
    const candidate = (preferred + step) % PARTICIPANT_SLOTS;
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  return preferred;
}

export function assignParticipantColors(
  keys: readonly string[]
): ReadonlyMap<string, ParticipantColor> {
  const unique = [...new Set(keys)].sort();
  const used = new Set<number>();
  const out = new Map<string, ParticipantColor>();
  for (const key of unique) {
    const idx = findFreeSlot(hashKey(key) % PARTICIPANT_SLOTS, used);
    used.add(idx);
    out.set(key, colorAt(idx));
  }
  return out;
}
