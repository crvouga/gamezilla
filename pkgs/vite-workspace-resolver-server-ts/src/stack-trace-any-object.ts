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
