import antfu from '@antfu/eslint-config';

export default antfu(
  {
    typescript: true,
    vue: true,
    stylistic: true,
    test: true,
    pnpm: false,
    markdown: false,
    formatters: {
      css: 'prettier',
      html: 'prettier',
      prettierOptions: {
        printWidth: 100,
        semi: true,
        singleQuote: true,
        trailingComma: 'all',
        arrowParens: 'avoid',
        endOfLine: 'auto',
      },
    },
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      '.local/**',
      'release/**',
      'playwright-report/**',
      'test-results/**',
      'docs/preview/**',
      'apps/web/prototype/**',
      'docs/openapi.json',
      'pnpm-lock.yaml',
      '**/*.md',
    ],
  },
  {
    rules: {
      'style/semi': ['error', 'always'],
      'style/comma-dangle': ['error', 'always-multiline'],
      'unused-imports/no-unused-imports': 'error',
      'unused-imports/no-unused-vars': [
        'error',
        { vars: 'all', varsIgnorePattern: '^_', args: 'after-used', argsIgnorePattern: '^_' },
      ],
    },
  },
);
