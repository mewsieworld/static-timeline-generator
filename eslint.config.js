// ESLint "flat" config (ESLint 9+). Run with: npm run lint
const js = require('@eslint/js');
const globals = require('globals');
const prettier = require('eslint-config-prettier');

module.exports = [
  // classlist-polyfill.js is third-party code, bundled as-is.
  { ignores: ['_site/**', 'node_modules/**', 'editor/backups/**', 'src/js/classlist-polyfill.js'] },
  js.configs.recommended,
  // Code that runs in the browser: the published site and the editor page.
  {
    files: ['src/js/**/*.js', 'editor/public/**/*.js'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'script', globals: { ...globals.browser } },
  },
  // Code that runs in Node: build config, data files, editor server and scripts.
  {
    files: ['*.js', 'src/_data/**/*.js', 'editor/*.js', 'scripts/**/*.js'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'commonjs', globals: { ...globals.node } },
  },
  prettier,
];
