function isComplete<K extends string, V>(
  partial: Partial<Record<K, V>>,
  names: readonly K[]
): partial is Readonly<Record<K, V>> {
  return names.every((name) => partial[name] !== undefined);
}

export function recordOf<K extends string, V>(
  names: readonly K[],
  read: (name: K) => V
): Readonly<Record<K, V>> {
  const out: Partial<Record<K, V>> = {};
  for (const name of names) out[name] = read(name);
  if (!isComplete(out, names)) {
    throw new Error('recordOf: a name was read without a value');
  }
  return out;
}
