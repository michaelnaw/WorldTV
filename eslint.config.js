// The TV runs Chromium 56, so everything under app/ is held to ES5 syntax:
// the linter fails on arrow functions, let/const, template strings, etc.
const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  { ignores: ['build/', 'site/', 'node_modules/'] },
  js.configs.recommended,
  {
    files: ['app/**/*.js'],
    languageOptions: {
      ecmaVersion: 5,
      sourceType: 'script',
      globals: { ...globals.browser, tizen: 'readonly', webapis: 'readonly', Catalog: 'readonly', M3U: 'readonly', Favorites: 'readonly', Search: 'readonly', Guide: 'readonly', module: 'writable' }
    },
    rules: { 'no-empty': ['error', { allowEmptyCatch: true }], 'no-unused-vars': ['error', { caughtErrors: 'none' }] }
  },
  {
    files: ['tests/**/*.js', 'scripts/**/*.js', 'tools/**/*.js', 'eslint.config.js'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'commonjs', globals: globals.node }
  }
];
