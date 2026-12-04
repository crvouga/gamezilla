export type Procedure<Request, Result> = Generator<Request, Result, Result>;

const PROCEDURE_STEP_LIMIT = 50_000_000;

export function runProcedure<Request, Result>(
  start: Request,
  open: (request: Request) => Procedure<Request, Result>
): Result {
  const stack: Procedure<Request, Result>[] = [open(start)];
  let resume: [] | [Result] = [];
  for (let steps = 0; steps < PROCEDURE_STEP_LIMIT; steps++) {
    const active = stack.at(-1);
    if (active === undefined) throw new Error('procedure stack is empty');
    const step = active.next(...resume);
    if (step.done !== true) {
      stack.push(open(step.value));
      resume = [];
    } else {
      stack.pop();
      if (stack.length === 0) return step.value;
      resume = [step.value];
    }
  }
  throw new Error('procedure exceeded its step limit');
}
