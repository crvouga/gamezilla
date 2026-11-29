/** Installed before app startup so a handled crash retains its exception in evidence. */
export const LIVE_CRASH_EVIDENCE_SCRIPT = `
  document.addEventListener('product-crash', (event) => {
    const error = event.detail;
    console.error(JSON.stringify({
      event: 'product-crash',
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
      cause: error instanceof Error && error.cause !== undefined ? String(error.cause) : undefined
    }));
  });
`;
