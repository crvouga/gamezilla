'use strict';

const SQLITE_WEB_COOP = 'same-origin';
const SQLITE_WEB_COEP = 'require-corp';

/** @param {Headers} headers */
function applySqliteWebIsolationHeadersToFetch(headers) {
  headers.set('Cross-Origin-Embedder-Policy', SQLITE_WEB_COEP);
  headers.set('Cross-Origin-Opener-Policy', SQLITE_WEB_COOP);
}

module.exports = {
  applySqliteWebIsolationHeadersToFetch,
};
