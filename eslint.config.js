// ESLint flat config for the browser tools under site/ and the test files.
const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  { ignores: ['node_modules/', 'test-results/', 'playwright-report/', 'tools/'] },
  js.configs.recommended,
  {
    // Browser tools are ES modules (<script type="module">).
    files: ['site/**/*.js'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'module', globals: globals.browser },
  },
  {
    // The hub's two small scripts load as classic scripts.
    files: ['site/*.js'],
    languageOptions: { sourceType: 'script' },
  },
  {
    files: ['eslint.config.js', 'playwright.config.js', 'scripts/**/*.js'],
    languageOptions: { sourceType: 'commonjs', globals: globals.node },
  },
  {
    // Code inside page.evaluate() runs in the browser.
    files: ['tests/**/*.js'],
    languageOptions: { sourceType: 'commonjs', globals: { ...globals.node, ...globals.browser } },
  },
  {
    rules: {
      'no-var': 'error',
      'prefer-const': 'error',
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-alert': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
    },
  },
];
