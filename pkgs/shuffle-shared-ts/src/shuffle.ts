export type RandomSource = () => number;

export function shuffle<T>(items: readonly T[], random: RandomSource): T[] {
  const out = [...items];
  for (let at = out.length - 1; at > 0; at -= 1) {
    const pick = Math.min(at, Math.floor(random() * (at + 1)));
    const from = out[at] as T;
    out[at] = out[pick] as T;
    out[pick] = from;
  }
  return out;
}
