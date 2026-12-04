import { present } from '@pkgs/assert-root-shared-ts/present';

export type Frame<Request, Result> = Generator<Request, Result, Result>;

type Resume<Result> =
  | { readonly kind: 'start' }
  | { readonly kind: 'value'; readonly value: Result }
  | { readonly kind: 'error'; readonly error: unknown };

function advance<Request, Result>(
  frame: Frame<Request, Result>,
  resume: Resume<Result>
): IteratorResult<Request, Result> {
  if (resume.kind === 'value') return frame.next(resume.value);
  if (resume.kind === 'error') return frame.throw(resume.error);
  return frame.next();
}

export function runFrames<Request, Result>(
  root: Frame<Request, Result>,
  open: (request: Request) => Frame<Request, Result>,
  stepLimit: number
): Result {
  const frames: Frame<Request, Result>[] = [root];
  let resume: Resume<Result> = { kind: 'start' };
  for (let step = 0; step < stepLimit; step++) {
    const frame = present(frames.at(-1), 'the active evaluation frame');
    let outcome: IteratorResult<Request, Result>;
    try {
      outcome = advance(frame, resume);
    } catch (error) {
      frames.pop();
      if (frames.length === 0) throw error;
      resume = { kind: 'error', error };
      continue;
    }
    if (!outcome.done) {
      frames.push(open(outcome.value));
      resume = { kind: 'start' };
      continue;
    }
    frames.pop();
    if (frames.length === 0) return outcome.value;
    resume = { kind: 'value', value: outcome.value };
  }
  throw new RangeError(
    `evaluation exceeded its step limit of ${stepLimit} steps`
  );
}
