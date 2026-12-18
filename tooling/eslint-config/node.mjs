export default [
  {
    files: ['packages/**/*.ts', 'apps/server/**/*.ts', 'tests/**/*.ts', 'scripts/benchmark.ts'],
    rules: {
      'node/prefer-global/process': ['error', 'always'],
      'node/prefer-global/buffer': ['error', 'always'],
    },
  },
  {
    files: ['packages/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/apps/**', '@gitpulse/server', '@gitpulse/web', '@gitpulse/desktop'],
              message: 'Shared packages cannot depend on application code.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['scripts/**/*.mjs', 'scripts/**/*.ts', 'apps/server/src/main.ts'],
    rules: { 'no-console': 'off' },
  },
];
