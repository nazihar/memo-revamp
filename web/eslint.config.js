// ESLint flat config (ADR-0009). Formatting is Prettier's job; eslint-config-prettier turns off conflicting rules.
import js from '@eslint/js'
import tanstackQuery from '@tanstack/eslint-plugin-query'
import prettier from 'eslint-config-prettier'
import formatjs from 'eslint-plugin-formatjs'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import security from 'eslint-plugin-security'
import globals from 'globals'
import { defineConfig } from 'eslint/config'
import tseslint from 'typescript-eslint'

// No raw HTML anywhere: names and notes written by people (workflow steps, memos) render as text (E06 threat E1).
const rawHtml = {
  selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
  message: 'Render text, never raw HTML (threat model E06 E1).',
}

// The component kit's guards (redesign E02 design §7 and §4, Rules §1 and §6), with no exceptions outside the kit.
const kitControls = [
  {
    selector: "JSXOpeningElement[name.name='select']",
    message: "Use the kit's SimpleSelect (a fixed list) or ComboboxSelect (the organisation's data), E02 design §5.",
  },
  {
    selector:
      "JSXOpeningElement[name.name=/^(input|Input)$/] > JSXAttribute[name.name='type'][value.value=/^(date|datetime-local|month|week)$/]",
    message: "Use the kit's DatePicker (field.DateField in a form), E02 design §2.",
  },
  {
    selector: "JSXOpeningElement > JSXAttribute[name.name='type'][value.value='time']",
    message: "Use the kit's TimeInput (field.TimeField in a form), E02 T7.",
  },
  {
    selector: "JSXAttribute[name.name='asChild']",
    message: "Radix's asChild went in E02 T7: pass the element as Base UI's render (render={<Link … />}).",
  },
  {
    selector: "JSXOpeningElement[name.name='form']:not(:has(JSXAttribute[name.name='noValidate']))",
    message: 'Every <form> is noValidate: the kit checks fields and says why (E02 design §4, Rules §6).',
  },
]
const restrictedSyntax = [rawHtml, ...kitControls]

const removed = (name, message) => ({ name, message })
const restrictedImports = [
  removed('radix-ui', 'Radix was removed in E02 T7: use the kit in @/components/ui (Base UI, ADR-0071).'),
  removed('@/components/ui/form-controls', 'Removed in E02 T7: use ui/input, ui/textarea, ui/select, ui/checkbox.'),
  removed(
    '@/components/ui/misc',
    'Removed in E02 T7: Tabs are ui/tabs, Skeleton ui/skeleton, Breadcrumbs ui/breadcrumbs.',
  ),
  removed('@/components/page/problem-details', 'Removed in E02 T7: forms take refusals through ui/form (Refusal).'),
]
const restrictedImportPatterns = [
  { group: ['@radix-ui/*'], message: 'Radix was removed in E02 T7: use the kit in @/components/ui (ADR-0071).' },
  {
    group: ['@/components/ui/base', '@/components/ui/base/*'],
    message: 'ui/base went in E02: import from @/components/ui.',
  },
]

export default defineConfig(
  {
    ignores: [
      'dist/**',
      'coverage/**',
      'playwright-report/**',
      'test-results/**',
      '.lighthouseci/**',
      'src/api/generated/**',
      'src/routeTree.gen.ts',
      'public/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  ...tanstackQuery.configs['flat/recommended'],
  security.configs.recommended,
  {
    languageOptions: {
      globals: { ...globals.browser },
      parserOptions: {
        projectService: {
          allowDefaultProject: ['eslint.config.js', 'nginx/*.mjs', 'scripts/*.mjs', 'scripts/*.d.mts'],
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh, formatjs },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['error', { allowConstantExport: true }],
      // AGENTS.md §3.6: every UI string goes through react-intl with an explicit id; ICU must be valid.
      'formatjs/no-literal-string-in-jsx': 'error',
      'formatjs/enforce-id': [
        'error',
        {
          idInterpolationPattern: '[sha512:contenthash:base64:6]',
          idWhitelist: ['^[a-z][a-zA-Z0-9]*(\\.[a-zA-Z0-9]+)+$'],
        },
      ],
      'formatjs/enforce-default-message': ['error', 'literal'],
      'formatjs/enforce-placeholders': 'error',
      'formatjs/no-invalid-icu': 'error',
      'formatjs/no-multiple-whitespaces': 'error',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      // Flags every obj[key]; with typed union keys (our usage) it is pure noise. XSS/injection is covered by React
      // escaping, CSP and the formatjs rules; re-evaluate if untyped user input is ever used as a key.
      'security/detect-object-injection': 'off',
      'no-restricted-syntax': ['error', ...restrictedSyntax],
      // The component kit's guards (redesign E02 design §7): no Radix, no removed parts, no shadcn files outside the kit.
      'no-restricted-imports': ['error', { paths: restrictedImports, patterns: restrictedImportPatterns }],
    },
  },
  {
    // Route files export `Route` (TanStack convention); providers export their hook; test helpers are not hot-reloaded.
    files: ['src/routes/**/*.tsx', 'src/**/*Provider.tsx', 'src/test/**'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
  {
    // The kit's files come from the shadcn CLI (ADR-0071) and export their cva variants, hooks and managers beside the
    // components, as shadcn ships them; keeping that shape lets the CLI's later output diff cleanly against ours.
    files: ['src/components/ui/**'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
  {
    // Tests and tooling: strings in assertions are not UI; Node globals available.
    files: ['**/*.test.{ts,tsx}', 'src/test/**', 'e2e/**', '*.config.{ts,js}', 'nginx/*.mjs', 'scripts/*.mjs'],
    languageOptions: { globals: { ...globals.node } },
    rules: {
      'formatjs/no-literal-string-in-jsx': 'off',
      'security/detect-non-literal-fs-filename': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
  {
    // Playwright fixtures call `use()` — not a React hook.
    files: ['e2e/**'],
    rules: { 'react-hooks/rules-of-hooks': 'off' },
  },
  {
    // Plain JS tooling outside the TS projects (Node scripts run at build time).
    files: ['eslint.config.js', 'nginx/*.mjs', 'scripts/*.mjs'],
    ...tseslint.configs.disableTypeChecked,
    languageOptions: { globals: { ...globals.node } },
  },
  prettier,
)
