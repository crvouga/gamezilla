export type Slices<T> = Generator<void, T, void>;

const MOST_SLICES = 1_000_000;

export function finished<T>(work: Slices<T>): T {
  for (let slice = 0; slice < MOST_SLICES; slice++) {
    const step = work.next();
    if (step.done === true) return step.value;
  }
  throw new Error('The work never finished');
}
