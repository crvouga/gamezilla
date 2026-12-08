export function redact(text: string): string {
  return text
    .replace(/([a-z][a-z0-9+.-]*:\/\/)[^/\s:@]+:[^/\s@]+@/gi, '$1***@')
    .replace(/\b(bearer|basic|token)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 ***')
    .replace(
      /((?:^|[?&;\s,{"'])(?:access_token|api_?key|apikey|auth|key|password|passwd|pwd|secret|sig|signature|token)["']?\s*[=:]\s*["']?)[^&\s;,"'}]+/gi,
      '$1***'
    )
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g, '***')
    .replace(/\b(?:sk|rk|pk|whsec)_(?:live|test)_[A-Za-z0-9]+/g, '***')
    .replace(/\bgh[pousr]_[A-Za-z0-9]{20,}/g, '***')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '<email>')
    .replace(/[A-Za-z0-9_+=-]{32,}/g, (run) =>
      /[0-9]/.test(run) && /[A-Za-z]/.test(run) && !/^[0-9a-f]{32}$/.test(run)
        ? '***'
        : run
    );
}
