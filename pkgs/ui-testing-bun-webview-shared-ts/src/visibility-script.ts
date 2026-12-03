export function visibilityScript(
  selectors: readonly string[],
  primary: 'visible' | 'hidden' = 'visible',
  requireBox = false
): string {
  return `(function(){
    function drawn(el) {
      if (!${requireBox}) return true;
      if (getComputedStyle(el).display === 'contents') return true;
      const box = el.getBoundingClientRect();
      return box.width > 0 && box.height > 0;
    }
    function visible(el) {
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden' || s.visibility === 'collapse') return false;
      for (let parent = el.parentElement; parent; parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        if (parent.hasAttribute('hidden') || style.display === 'none' || style.opacity === '0') return false;
      }
      if (s.opacity !== '0') return drawn(el);
      return el instanceof HTMLInputElement && (el.type === 'radio' || el.type === 'checkbox') &&
        Array.from(el.labels ?? []).some(visible);
    }
    return ${JSON.stringify(selectors)}.some(function(selector, index) {
      const el = document.querySelector(selector);
      const shown = el !== null && visible(el);
      return index === 0 && ${primary === 'hidden'} ? !shown : shown;
    });
  })()`;
}
