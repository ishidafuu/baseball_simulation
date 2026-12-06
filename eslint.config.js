import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

// JSX の部品の名前（`<Foo />`）が定義されているか。ESLint 9 の no-undef は JSX の名前を数えないので、
// .jsx でいちばん起きやすい「部品の import 忘れ」が描いたときの ReferenceError まで分からなかった（監査23）。
// eslint-plugin-react の jsx-no-undef と同じことだけを、依存を足さずに行う
const jsxNoUndef = {
  meta: { type: 'problem', messages: { undef: "'{{name}}' is not defined (JSX)" } },
  create(context) {
    // ⚠ 設定の globals（Image・Map・History…）も一番外の scope の set に入るので、一番外ではファイルで
    //    宣言した名前（defs のあるもの）だけを定義ありとする（部品の名前と同じグローバルで見落とさない）
    const defined = (scope, name) => {
      for (let s = scope; s; s = s.upper) {
        const v = s.set.get(name);
        // `/* global Foo */` で書いた名前も定義あり（defs は無いが、コメントで宣言してある）
        if (v && (s.type !== 'global' || v.defs.length > 0 || v.eslintExplicitGlobalComments?.length > 0)) return true;
      }
      return false;
    };
    return {
      JSXOpeningElement(node) {
        // <Foo> と <foo.Bar>・<Foo.Bar> の頭だけを見る（<div> のような小文字1語の要素・<a:b> は見ない）。
        // ⚠ 点の付く名前は頭が小文字でも変数（<motion.div> の motion の import 忘れは ReferenceError。監査24）
        let name = node.name;
        const member = name.type === 'JSXMemberExpression';
        while (name.type === 'JSXMemberExpression') name = name.object;
        if (name.type !== 'JSXIdentifier' || name.name === 'this' || (!member && !/^[A-Z]/.test(name.name))) return;
        const scope = context.sourceCode.getScope(node);
        if (!defined(scope, name.name))
          context.report({ node: name, messageId: 'undef', data: { name: name.name } });
      },
    };
  },
};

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
    plugins: { local: { rules: { 'jsx-no-undef': jsxNoUndef } } },
    rules: { 'no-undef': 'error', 'local/jsx-no-undef': 'error' },
  },
  // 乱数を返す比較関数での並べ替え（`arr.sort(() => Math.random() - 0.5)`）は、ブラウザでは同じ乱数列でも
  // 回すたびに並びが変わることがあった（2026-12-05、開幕日の早送りが揺れた）。混ぜるときは
  // src/game/rng.js の shuffleInPlace（Node の並べ替えと同じ結果をどこでも同じに出す）を使う。
  // 検査の道具（tools/）は Node で回すだけなので対象外
  {
    files: ['src/**/*.{js,jsx}', 'server/**/*.mjs', 'api/**/*.mjs'],
    rules: {
      'no-restricted-syntax': ['error', {
        selector: "CallExpression[callee.property.name='sort'] > :function CallExpression[callee.object.name='Math'][callee.property.name='random']",
        message: '乱数で並べ替えて混ぜない。src/game/rng.js の shuffleInPlace を使う',
      }],
    },
  },
];
