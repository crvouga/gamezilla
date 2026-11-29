type PrepareStackTrace = NonNullable<ErrorConstructor['prepareStackTrace']>;

const isError = (
  Error as unknown as { readonly isError?: (value: unknown) => boolean }
).isError;

function formatStack(target: unknown, trace: readonly NodeJS.CallSite[]) {
  return [String(target), ...trace.map((frame) => `    at ${frame}`)].join(
    '\n'
  );
}

let installed = false;

/**
 * Lets `Error.captureStackTrace` keep working on objects that only inherit
 * from `Error`, once Babel runs in the process.
 *
 * The first Babel transform wraps `Error.prepareStackTrace` and hands every
 * trace to the formatter it found. Bun's built-in one throws "First argument
 * must be an Error object" for an object that is not a real error, such as
 * the error types Vite's bundled follow-redirects builds on load, so Vite
 * could no longer be imported after a Lingui transform. Installed before
 * Babel's first transform, this formatter is the one Babel wraps: real
 * errors still get Bun's formatting, and any other object gets the V8 shape.
 */
export function allowStackTracesOnAnyObject(): void {
  const builtIn = Error.prepareStackTrace;
  if (installed || builtIn === undefined) return;
  installed = true;
  function prepareAnyStackTrace(
    target: Error,
    trace: NodeJS.CallSite[]
  ): unknown {
    if (builtIn !== undefined && (isError?.(target) ?? true))
      return builtIn(target, trace);
    return formatStack(target, trace);
  }
  Error.prepareStackTrace = prepareAnyStackTrace satisfies PrepareStackTrace;
}
