/** Named specs and scenario filters belong to the suite, as do arguments after `--`. */
export function stackSuiteArgs(argv: readonly string[]) {
  const separator = argv.indexOf('--');
  const stack = separator < 0 ? argv : argv.slice(0, separator);
  const isSpec = (value: string) =>
    /(?:\.test\.[cm]?[jt]sx?|\.feature)$/.test(value);
  const controls: string[] = [];
  const suite: string[] = [];
  for (let i = 0; i < stack.length; i++) {
    const value = stack[i]!;
    if (isSpec(value)) suite.push(value);
    else if (value === '-t' || value === '--test-name-pattern') {
      const pattern = stack[++i];
      if (pattern === undefined)
        throw new Error(`${value} needs a scenario pattern`);
      suite.push(value, pattern);
    } else controls.push(value);
  }
  // The suite supplies puzzle fixtures before opening its first board.
  controls.push('--no-local-seed');
  const populationSpecified = controls.some(
    (value) =>
      value === '--synthetic-population-workers' ||
      value.startsWith('--synthetic-population-workers=')
  );
  return {
    // Spec fixtures own their participants; explicit worker checks can opt in.
    stack: populationSpecified
      ? controls
      : [...controls, '--synthetic-population-workers=0'],
    suite: [...suite, ...(separator < 0 ? [] : argv.slice(separator + 1))],
  };
}
