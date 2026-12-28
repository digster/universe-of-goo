import js from '@eslint/js';
import globals from 'globals';

// -----------------------------------------------------------------------------
// ESLint — one flat config for the whole repo.
// -----------------------------------------------------------------------------
// The layering rule from ARCHITECTURE.md is enforced here rather than by
// convention: `src/physics` and `src/game` must stay DOM-free, so they get NO
// browser globals. Touching `document` or `window` from either is a lint error.
// -----------------------------------------------------------------------------
export default [
  { ignores: ['dist/', 'node_modules/', 'coverage/', 'test-results/', 'playwright-report/'] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 2023, sourceType: 'module' },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      'prefer-const': 'error',
      eqeqeq: ['error', 'always'],
    },
  },
  {
    files: ['src/*.js', 'src/render/**', 'src/input/**', 'docs/demos/**'],
    languageOptions: { globals: globals.browser },
  },
  {
    // The platform APIs the game layer is allowed: level loading over HTTP and
    // the sandbox snapshot. Neither is the DOM, and Node can stub both.
    files: ['src/game/level.js', 'src/game/sandboxController.js'],
    languageOptions: { globals: { fetch: 'readonly', localStorage: 'readonly', console: 'readonly' } },
  },
  {
    files: ['tests/**', 'scripts/**', '*.config.js'],
    languageOptions: { globals: globals.node },
  },
  {
    // Playwright specs run in Node but pass callbacks into the page.
    files: ['e2e/**'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
];
