/**
 * Two faces, self-hosted variable fonts with `font-display: swap`, weight axis
 * only. Each file declares every subset by `unicode-range`, so a page fetches
 * only the subsets its text uses (about 30 KB each for Latin).
 *
 * - Fredoka (600) for display, titles and key labels at 18px and up.
 * - Nunito Sans (400 / 600 / 700) for copy, labels and numbers (its figures
 *   are tabular).
 *
 * Imported once by each app entry (and by `mountApplication`), beside the
 * design-system stylesheets. The product document preloads the Latin
 * Fredoka file (`fredokaPreload` in its Vite config).
 */

import '@fontsource-variable/fredoka/wght.css';
import '@fontsource-variable/nunito-sans/wght.css';
