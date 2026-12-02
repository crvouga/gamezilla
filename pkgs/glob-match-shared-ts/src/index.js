const picomatch = require('picomatch');

/** @typedef {import('picomatch').PicomatchOptions & { lookbehinds?: boolean }} GlobOptions */

/**
 * @param {number} depth
 * @param {string} character
 * @returns {number}
 */
function nextNestingDepth(depth, character) {
  if (character === '{' || character === '(' || character === '[') {
    const opened = depth + 1;
    if (opened > 64) throw new TypeError('Glob nesting exceeds 64 levels');
    return opened;
  }
  if (character === '}' || character === ')' || character === ']') {
    return Math.max(0, depth - 1);
  }
  return depth;
}

/** @param {string} pattern */
function validatePattern(pattern) {
  let depth = 0;
  let escaped = false;
  for (const character of pattern) {
    if (escaped) {
      escaped = false;
      continue;
    }
    if (character === '\\') escaped = true;
    else depth = nextNestingDepth(depth, character);
  }
}

/**
 * @param {string} input
 * @param {string | readonly string[]} patterns
 * @param {GlobOptions} [options]
 */
function any(input, patterns, options) {
  const globs = typeof patterns === 'string' ? [patterns] : patterns;
  return globs.some((pattern) => {
    validatePattern(pattern);
    return picomatch(pattern, options)(input);
  });
}

/** @param {string} pattern @param {GlobOptions} [options] */
function makeRe(pattern, options) {
  validatePattern(pattern);
  return picomatch.makeRe(pattern, options);
}

/**
 * @param {string} pattern
 * @param {string} input
 * @param {GlobOptions} [options]
 */
function capture(pattern, input, options) {
  const match = makeRe(pattern, { ...options, capture: true }).exec(input);
  return match ? match.slice(1).map((value) => value ?? '') : null;
}

exports.any = any;
exports.capture = capture;
exports.makeRe = makeRe;
