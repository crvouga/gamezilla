export function parseNumberList(text: string | null): number[] {
  const raw: unknown = JSON.parse(text ?? '[]');
  if (!Array.isArray(raw) || !raw.every((item) => typeof item === 'number'))
    throw new Error(`Expected a JSON list of numbers, got ${String(text)}`);
  return raw;
}
