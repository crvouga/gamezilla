function visiblePredicateSource(requireBox: boolean): string {
  return `function drawn(el) {
      if (!${requireBox}) return true;
      if (getComputedStyle(el).display === 'contents') return true;
      const box = el.getBoundingClientRect();
      return box.width > 0 && box.height > 0;
    }
    function visible(el) {
      if (el.hasAttribute('hidden') || el.hasAttribute('inert') || el.getAttribute('aria-hidden') === 'true') return false;
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden' || s.visibility === 'collapse') return false;
      for (let parent = el.parentElement; parent; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        if (parent.hasAttribute('hidden') || parent.hasAttribute('inert') || parent.getAttribute('aria-hidden') === 'true' || style.display === 'none' || style.opacity === '0') return false;
      }
      if (s.opacity !== '0') return drawn(el);
      return el instanceof HTMLInputElement && (el.type === 'radio' || el.type === 'checkbox') &&
        Array.from(el.labels ?? []).some(visible);
    }`;
}

export function firstVisibleExpr(
  selectorJson: string,
  requireBox = false
): string {
  return `(function(){
    ${visiblePredicateSource(requireBox)}
    const matches = document.querySelectorAll(${selectorJson});
    for (let i = 0; i < matches.length; i++) {
      if (visible(matches[i])) return matches[i];
    }
    return matches[0] ?? null;
  })()`;
}

export function visibilityScript(
  selectors: readonly string[],
  primary: 'visible' | 'hidden' = 'visible',
  requireBox = false
): string {
  return `(function(){
    ${visiblePredicateSource(requireBox)}
    return ${JSON.stringify(selectors)}.some(function(selector, index) {
      const shown = Array.from(document.querySelectorAll(selector)).some(visible);
      return index === 0 && ${primary === 'hidden'} ? !shown : shown;
    });
  })()`;
}
