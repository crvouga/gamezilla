export async function runVerifyPhaseGroup<P, T>(
  phases: readonly P[],
  runPhase: (phase: P) => Promise<T | undefined>,
  configured: string | undefined
): Promise<T | undefined> {
  const count = Number(configured);
  const limit = Number.isInteger(count) && count > 0 ? Math.min(2, count) : 2;
  let next = 0;
  let failure: T | undefined;
  const worker = async () => {
    for (
      let claims = 0;
      claims < phases.length && failure === undefined;
      claims++
    ) {
      const phase = phases[next++];
      if (phase === undefined) return;
      const result = await runPhase(phase);
      if (result !== undefined) failure ??= result;
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, phases.length) }, worker)
  );
  return failure;
}
