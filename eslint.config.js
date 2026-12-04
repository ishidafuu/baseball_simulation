import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default [
  {
    files: ['src/**/*.{js,jsx}'],
    languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  // 名前の打ち間違い・import の忘れ（実行して初めて ReferenceError になる）を機械で拾う。
  // サーバー・道具は lint していなかった（監査22）。使っていない変数（no-unused-vars）はいま966件あるので、まだ入れない
  {
    files: ['src/**/*.{js,jsx}', 'server/**/*.mjs', 'api/**/*.mjs', 'tools/**/*.mjs'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.node },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: { 'no-undef': 'error' },
  },
];
