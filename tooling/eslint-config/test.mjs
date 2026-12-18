export default [
  {
    files: ['tests/**/*.ts'],
    rules: {
      'test/no-only-tests': 'error',
      // Vitest registers callbacks before the shared fixtures are initialized.
      'ts/no-use-before-define': ['error', { variables: false, functions: false }],
    },
  },
];
